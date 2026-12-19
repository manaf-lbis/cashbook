import { FilterQuery } from 'mongoose';
import { PayableRepository } from '@/server/repositories/PayableRepository';
import { AccountRepository } from '@/server/repositories/AccountRepository';
import { TransactionRepository } from '@/server/repositories/TransactionRepository';
import { IPayable, IPayableEntry } from '@/server/models/Payable';
import {
  PayableTransactionType,
  TransactionType,
  TransactionSource,
} from '@/shared/constants/enums';
import { ApiError } from '@/server/utils/ApiError';
import { ReconciliationLockService } from './ReconciliationLockService';
import { parseEntryDate } from '@/server/utils/dateUtils';

export class PayableService {
  private payableRepo = new PayableRepository();
  private accountRepo = new AccountRepository();
  private transactionRepo = new TransactionRepository();

  public syncPayableTotals(payable: IPayable) {
    const activeEntries = (payable.entries || []).filter((e) => !e.isDeleted);
    const totalBorrowed = activeEntries
      .filter((e) => e.type === PayableTransactionType.BORROWED)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const totalPaid = activeEntries
      .filter((e) => e.type === PayableTransactionType.PAID)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    payable.totalBorrowed = totalBorrowed;
    payable.totalPaid = totalPaid;
    payable.balancePending = totalBorrowed - totalPaid;
    payable.status = payable.balancePending === 0 ? 'SETTLED' : 'ACTIVE';
    return payable;
  }

  async createSupplier(dto: {
    partyName: string;
    phone?: string;
    amount?: number;
    accountId?: string;
    date?: Date | string;
    remarks?: string;
    dueDate?: Date | string;
  }) {
    const trimmedName = dto.partyName.trim();
    if (!trimmedName) throw ApiError.badRequest('Creditor name is required');

    if (dto.amount && dto.amount > 0) {
      return this.borrowFunds({
        partyName: trimmedName,
        phone: dto.phone?.trim() || undefined,
        amount: dto.amount,
        accountId: dto.accountId,
        date: dto.date ? parseEntryDate(dto.date) : undefined,
        remarks: dto.remarks?.trim() || 'Opening pending balance',
        dueDate: dto.dueDate ? parseEntryDate(dto.dueDate) : undefined,
      });
    }

    const payable = await this.payableRepo.findOne({
      partyName: { $regex: new RegExp(`^${trimmedName}$`, 'i') },
    });

    if (payable) {
      if (dto.phone && !payable.phone) {
        payable.phone = dto.phone.trim();
        await payable.save();
      }
      return payable;
    }

    return await this.payableRepo.create({
      partyName: trimmedName,
      phone: dto.phone?.trim() || undefined,
      totalBorrowed: 0,
      totalPaid: 0,
      balancePending: 0,
      status: 'ACTIVE',
      entries: [],
      dueDate: dto.dueDate ? parseEntryDate(dto.dueDate) : undefined,
    });
  }

  async borrowFunds(dto: {
    partyName: string;
    phone?: string;
    amount: number;
    accountId?: string;
    date?: string | Date;
    remarks?: string;
    dueDate?: string | Date;
  }) {
    if (dto.amount <= 0) throw ApiError.badRequest('Amount must be greater than zero');

    const account = dto.accountId
      ? await this.accountRepo.findById(dto.accountId)
      : (await this.accountRepo.getCashAccount()) ||
        (await this.accountRepo.findOne({ isActive: true }));
    if (!account) throw ApiError.notFound('Cash drawer account not found');

    const txDate = parseEntryDate(dto.date);
    await ReconciliationLockService.assertCanCreateEntry(txDate);

    const updatedAccount = await this.accountRepo.adjustBalance(
      account._id.toString(),
      dto.amount
    );

    let payable = await this.payableRepo.findOne({
      partyName: { $regex: new RegExp(`^${dto.partyName.trim()}$`, 'i') },
    });

    const newEntry: IPayableEntry = {
      type: PayableTransactionType.BORROWED,
      amount: dto.amount,
      accountId: account._id,
      date: txDate,
      remarks: dto.remarks,
    };

    const parsedDueDate = dto.dueDate ? parseEntryDate(dto.dueDate) : undefined;

    if (payable) {
      payable.entries.push(newEntry);
      if (dto.phone) payable.phone = dto.phone;
      if (parsedDueDate) payable.dueDate = parsedDueDate;
      this.syncPayableTotals(payable);
      await payable.save();
    } else {
      payable = await this.payableRepo.create({
        partyName: dto.partyName.trim(),
        phone: dto.phone,
        totalBorrowed: dto.amount,
        totalPaid: 0,
        balancePending: dto.amount,
        dueDate: parsedDueDate,
        status: 'ACTIVE',
        entries: [newEntry],
      });
    }

    await this.transactionRepo.create({
      accountId: account._id,
      type: TransactionType.INFLOW,
      source: TransactionSource.PAYABLE_BORROWED,
      amount: dto.amount,
      referenceId: payable._id,
      description: `Borrowed / Received from ${payable.partyName}${dto.remarks ? ` (${dto.remarks})` : ''}`,
      balanceAfter: updatedAccount?.balance || 0,
      date: txDate,
    });

    return payable;
  }

  async payBackPending(
    payableId: string,
    dto: { amount: number; accountId?: string; date?: string | Date; remarks?: string }
  ) {
    if (dto.amount <= 0) throw ApiError.badRequest('Payment amount must be greater than zero');

    const payable = await this.payableRepo.findById(payableId);
    if (!payable) throw ApiError.notFound('Pending record not found');

    const account = dto.accountId
      ? await this.accountRepo.findById(dto.accountId)
      : (await this.accountRepo.getCashAccount()) ||
        (await this.accountRepo.findOne({ isActive: true }));
    if (!account) throw ApiError.notFound('Cash drawer account not found');

    if (account.balance < dto.amount) {
      throw ApiError.badRequest(
        `Insufficient funds in ${account.name}. Available: ₹${account.balance}`
      );
    }

    const txDate = parseEntryDate(dto.date);
    await ReconciliationLockService.assertCanCreateEntry(txDate);

    const updatedAccount = await this.accountRepo.adjustBalance(
      account._id.toString(),
      -dto.amount
    );

    payable.entries.push({
      type: PayableTransactionType.PAID,
      amount: dto.amount,
      accountId: account._id,
      date: txDate,
      remarks: dto.remarks,
    });
    this.syncPayableTotals(payable);
    await payable.save();

    await this.transactionRepo.create({
      accountId: account._id,
      type: TransactionType.OUTFLOW,
      source: TransactionSource.PAYABLE_REPAID,
      amount: dto.amount,
      referenceId: payable._id,
      description: `Repaid to ${payable.partyName}${dto.remarks ? ` (${dto.remarks})` : ''}`,
      balanceAfter: updatedAccount?.balance || 0,
      date: txDate,
    });

    return payable;
  }

  async getAllPayables(filter: FilterQuery<IPayable> = {}) {
    const payables = await this.payableRepo.getPayablesWithAccounts(filter);
    const allEntries: IPayableEntry[] = [];
    for (const p of payables) {
      if (p.entries) allEntries.push(...p.entries);
    }
    const lockedIds = await ReconciliationLockService.getLockedEntryIds(allEntries);

    return payables.map((p) => {
      this.syncPayableTotals(p);
      const obj = p.toObject ? p.toObject() : p;
      if (obj.entries) {
        obj.entries = obj.entries.map((e: IPayableEntry) => ({
          ...e,
          isReconciled: e._id ? lockedIds.has(e._id.toString()) : false,
        }));
      }
      return obj;
    });
  }

  async getPayableById(id: string) {
    const payable = await this.payableRepo.findById(id, 'entries.accountId');
    if (!payable) throw ApiError.notFound('Pending record not found');
    const lockedIds = await ReconciliationLockService.getLockedEntryIds(payable.entries || []);

    this.syncPayableTotals(payable);
    await payable.save().catch(() => {});

    const obj = payable.toObject ? payable.toObject() : payable;
    if (obj.entries) {
      obj.entries = obj.entries.map((e: IPayableEntry) => ({
        ...e,
        isReconciled: e._id ? lockedIds.has(e._id.toString()) : false,
      }));
    }
    return obj;
  }

  async getTotalPayables() {
    return await this.payableRepo.getTotalOutstandingPayables();
  }

  async updatePayableEntry(
    payableId: string,
    entryId: string,
    dto: { amount?: number; remarks?: string; date?: Date | string }
  ) {
    const payable = await this.payableRepo.findById(payableId);
    if (!payable) throw ApiError.notFound('Payable record not found');

    const entry = payable.entries.find((e) => e._id?.toString() === entryId);
    if (!entry) throw ApiError.notFound('Payable entry not found');
    if (entry.isDeleted) throw ApiError.badRequest('Cannot edit a deleted payable entry.');

    await ReconciliationLockService.assertNotLocked(entry.date, entry.createdAt);
    if (dto.date) await ReconciliationLockService.assertCanCreateEntry(dto.date);

    const previousAmount = entry.amount;
    const newAmount = dto.amount !== undefined ? dto.amount : previousAmount;
    if (newAmount <= 0) throw ApiError.badRequest('Amount must be greater than zero');

    const delta = newAmount - previousAmount;
    if (delta !== 0 && entry.accountId) {
      const accountId = entry.accountId.toString();
      if (entry.type === PayableTransactionType.BORROWED) {
        await this.accountRepo.adjustBalance(accountId, delta);
      } else {
        await this.accountRepo.adjustBalance(accountId, -delta);
      }
    }

    entry.amount = newAmount;
    if (dto.remarks !== undefined) entry.remarks = dto.remarks.trim();
    if (dto.date) entry.date = parseEntryDate(dto.date);

    this.syncPayableTotals(payable);
    await payable.save();
    return await this.payableRepo.findById(payableId, 'entries.accountId');
  }

  async deletePayableEntry(payableId: string, entryId: string) {
    const payable = await this.payableRepo.findById(payableId);
    if (!payable) throw ApiError.notFound('Payable record not found');

    const entry = payable.entries.find((e) => e._id?.toString() === entryId);
    if (!entry) throw ApiError.notFound('Payable entry not found');
    if (entry.isDeleted) throw ApiError.badRequest('Payable entry is already deleted');

    await ReconciliationLockService.assertNotLocked(entry.date, entry.createdAt);

    if (entry.accountId) {
      const accountId = entry.accountId.toString();
      if (entry.type === PayableTransactionType.BORROWED) {
        await this.accountRepo.adjustBalance(accountId, -entry.amount);
      } else {
        await this.accountRepo.adjustBalance(accountId, entry.amount);
      }
    }

    entry.isDeleted = true;
    entry.deletedAt = new Date();

    this.syncPayableTotals(payable);
    await payable.save();
    return await this.payableRepo.findById(payableId, 'entries.accountId');
  }
}
