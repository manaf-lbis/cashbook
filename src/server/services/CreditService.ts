import { FilterQuery } from 'mongoose';
import { CreditRepository } from '@/server/repositories/CreditRepository';
import { AccountRepository } from '@/server/repositories/AccountRepository';
import { TransactionRepository } from '@/server/repositories/TransactionRepository';
import { ICredit, ICreditEntry } from '@/server/models/Credit';
import {
  CreditTransactionType,
  TransactionType,
  TransactionSource,
} from '@/shared/constants/enums';
import { ApiError } from '@/server/utils/ApiError';
import { ReconciliationLockService } from './ReconciliationLockService';
import { parseEntryDate } from '@/server/utils/dateUtils';

export class CreditService {
  private creditRepo = new CreditRepository();
  private accountRepo = new AccountRepository();
  private transactionRepo = new TransactionRepository();

  public syncCreditTotals(credit: ICredit) {
    const activeEntries = (credit.entries || []).filter((e) => !e.isDeleted);
    const totalGiven = activeEntries
      .filter((e) => e.type === CreditTransactionType.GIVEN)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const totalRepaid = activeEntries
      .filter((e) => e.type === CreditTransactionType.REPAYMENT)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    credit.totalGiven = totalGiven;
    credit.totalRepaid = totalRepaid;
    credit.balanceDue = totalGiven - totalRepaid;
    credit.status = credit.balanceDue === 0 ? 'SETTLED' : 'ACTIVE';
    return credit;
  }

  async createCustomer(dto: {
    partyName: string;
    phone?: string;
    amount?: number;
    accountId?: string;
    date?: Date | string;
    remarks?: string;
    dueDate?: Date | string;
  }) {
    const trimmedName = dto.partyName.trim();
    if (!trimmedName) throw ApiError.badRequest('Party name is required');

    if (dto.amount && dto.amount > 0) {
      return this.giveCredit({
        partyName: trimmedName,
        phone: dto.phone?.trim() || undefined,
        amount: dto.amount,
        accountId: dto.accountId,
        date: dto.date ? parseEntryDate(dto.date) : undefined,
        remarks: dto.remarks?.trim() || 'Opening credit balance',
        dueDate: dto.dueDate ? parseEntryDate(dto.dueDate) : undefined,
      });
    }

    const credit = await this.creditRepo.findOne({
      partyName: { $regex: new RegExp(`^${trimmedName}$`, 'i') },
    });

    if (credit) {
      if (dto.phone && !credit.phone) {
        credit.phone = dto.phone.trim();
        await credit.save();
      }
      return credit;
    }

    return await this.creditRepo.create({
      partyName: trimmedName,
      phone: dto.phone?.trim() || undefined,
      totalGiven: 0,
      totalRepaid: 0,
      balanceDue: 0,
      status: 'ACTIVE',
      entries: [],
      dueDate: dto.dueDate ? parseEntryDate(dto.dueDate) : undefined,
    });
  }

  async giveCredit(dto: {
    partyName: string;
    phone?: string;
    amount: number;
    accountId?: string;
    date?: string | Date;
    remarks?: string;
    dueDate?: string | Date;
  }) {
    if (dto.amount <= 0) throw ApiError.badRequest('Credit amount must be greater than zero');

    const account = dto.accountId
      ? await this.accountRepo.findById(dto.accountId)
      : (await this.accountRepo.getCashAccount()) ||
        (await this.accountRepo.findOne({ isActive: true }));
    if (!account) throw ApiError.notFound('Cash drawer account not found');

    const txDate = parseEntryDate(dto.date);
    await ReconciliationLockService.assertCanCreateEntry(txDate);

    const updatedAccount = await this.accountRepo.adjustBalance(
      account._id.toString(),
      -dto.amount
    );

    let credit = await this.creditRepo.findOne({
      partyName: { $regex: new RegExp(`^${dto.partyName.trim()}$`, 'i') },
    });

    const afterClosing = await ReconciliationLockService.isAfterClosing(txDate);
    const newEntry: ICreditEntry = {
      type: CreditTransactionType.GIVEN,
      amount: dto.amount,
      accountId: account._id,
      date: txDate,
      remarks: dto.remarks,
      afterClosing,
    };

    const parsedDueDate = dto.dueDate ? parseEntryDate(dto.dueDate) : undefined;

    if (credit) {
      credit.entries.push(newEntry);
      if (dto.phone) credit.phone = dto.phone;
      if (parsedDueDate) credit.dueDate = parsedDueDate;
      this.syncCreditTotals(credit);
      await credit.save();
    } else {
      credit = await this.creditRepo.create({
        partyName: dto.partyName.trim(),
        phone: dto.phone,
        totalGiven: dto.amount,
        totalRepaid: 0,
        balanceDue: dto.amount,
        dueDate: parsedDueDate,
        status: 'ACTIVE',
        entries: [newEntry],
      });
    }

    await this.transactionRepo.create({
      accountId: account._id,
      type: TransactionType.OUTFLOW,
      amount: dto.amount,
      source: TransactionSource.CREDIT_GIVEN,
      referenceId: credit._id,
      description: `Credit Given to ${credit.partyName}${dto.remarks ? ` (${dto.remarks})` : ''}`,
      balanceAfter: updatedAccount?.balance || 0,
      date: txDate,
    });

    return credit;
  }

  async collectRepayment(
    creditId: string,
    dto: { amount: number; accountId?: string; date?: string | Date; remarks?: string }
  ) {
    if (dto.amount <= 0) throw ApiError.badRequest('Repayment amount must be greater than zero');

    const credit = await this.creditRepo.findById(creditId);
    if (!credit) throw ApiError.notFound('Credit record not found');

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

    const afterClosing = await ReconciliationLockService.isAfterClosing(txDate);
    credit.entries.push({
      type: CreditTransactionType.REPAYMENT,
      amount: dto.amount,
      accountId: account._id,
      date: txDate,
      remarks: dto.remarks,
      afterClosing,
    });
    this.syncCreditTotals(credit);
    await credit.save();

    await this.transactionRepo.create({
      accountId: account._id,
      type: TransactionType.INFLOW,
      amount: dto.amount,
      source: TransactionSource.CREDIT_REPAID,
      referenceId: credit._id,
      description: `Repayment received from ${credit.partyName}${dto.remarks ? ` (${dto.remarks})` : ''}`,
      balanceAfter: updatedAccount?.balance || 0,
      date: txDate,
    });

    return credit;
  }

  async getAllCredits(filter: FilterQuery<ICredit> = {}) {
    const credits = await this.creditRepo.getCreditsWithAccounts(filter);
    const allEntries: ICreditEntry[] = [];
    for (const c of credits) {
      if (c.entries) allEntries.push(...c.entries);
    }
    const lockedIds = await ReconciliationLockService.getLockedEntryIds(allEntries);

    return credits.map((c) => {
      this.syncCreditTotals(c);
      const obj = c.toObject ? c.toObject() : c;
      if (obj.entries) {
        obj.entries = obj.entries.map((e: ICreditEntry) => ({
          ...e,
          isReconciled: e._id ? lockedIds.has(e._id.toString()) : false,
        }));
      }
      return obj;
    });
  }

  async getCreditById(id: string) {
    const credit = await this.creditRepo.findById(id, 'entries.accountId');
    if (!credit) throw ApiError.notFound('Credit record not found');
    const lockedIds = await ReconciliationLockService.getLockedEntryIds(credit.entries || []);

    this.syncCreditTotals(credit);
    await credit.save().catch(() => {});

    const obj = credit.toObject ? credit.toObject() : credit;
    if (obj.entries) {
      obj.entries = obj.entries.map((e: ICreditEntry) => ({
        ...e,
        isReconciled: e._id ? lockedIds.has(e._id.toString()) : false,
      }));
    }
    return obj;
  }

  async getTotalReceivables() {
    return await this.creditRepo.getTotalOutstandingReceivables();
  }

  async updateCreditEntry(
    creditId: string,
    entryId: string,
    dto: { amount?: number; remarks?: string; date?: Date | string }
  ) {
    const credit = await this.creditRepo.findById(creditId);
    if (!credit) throw ApiError.notFound('Credit record not found');

    const entry = credit.entries.find((e) => e._id?.toString() === entryId);
    if (!entry) throw ApiError.notFound('Credit entry not found');
    if (entry.isDeleted) throw ApiError.badRequest('Cannot edit a deleted credit entry.');

    await ReconciliationLockService.assertNotLocked(entry.date, entry.createdAt);
    if (dto.date) await ReconciliationLockService.assertCanCreateEntry(dto.date);

    const previousAmount = entry.amount;
    const newAmount = dto.amount !== undefined ? dto.amount : previousAmount;
    if (newAmount <= 0) throw ApiError.badRequest('Amount must be greater than zero');

    const delta = newAmount - previousAmount;
    if (delta !== 0 && entry.accountId) {
      const accountId = entry.accountId.toString();
      if (entry.type === CreditTransactionType.GIVEN) {
        await this.accountRepo.adjustBalance(accountId, -delta);
      } else {
        await this.accountRepo.adjustBalance(accountId, delta);
      }
    }

    entry.amount = newAmount;
    if (dto.remarks !== undefined) entry.remarks = dto.remarks.trim();
    if (dto.date) entry.date = parseEntryDate(dto.date);

    this.syncCreditTotals(credit);
    await credit.save();
    return await this.creditRepo.findById(creditId, 'entries.accountId');
  }

  async deleteCreditEntry(creditId: string, entryId: string) {
    const credit = await this.creditRepo.findById(creditId);
    if (!credit) throw ApiError.notFound('Credit record not found');

    const entry = credit.entries.find((e) => e._id?.toString() === entryId);
    if (!entry) throw ApiError.notFound('Credit entry not found');
    if (entry.isDeleted) throw ApiError.badRequest('Credit entry is already deleted');

    await ReconciliationLockService.assertNotLocked(entry.date, entry.createdAt);

    if (entry.accountId) {
      const accountId = entry.accountId.toString();
      if (entry.type === CreditTransactionType.GIVEN) {
        await this.accountRepo.adjustBalance(accountId, entry.amount);
      } else {
        await this.accountRepo.adjustBalance(accountId, -entry.amount);
      }
    }

    entry.isDeleted = true;
    entry.deletedAt = new Date();

    this.syncCreditTotals(credit);
    await credit.save();
    return await this.creditRepo.findById(creditId, 'entries.accountId');
  }

  async hardDeleteCreditParty(creditId: string): Promise<{ deletedId: string; partyName: string }> {
    const credit = await this.creditRepo.findById(creditId);
    if (!credit) throw ApiError.notFound('Party record not found');

    this.syncCreditTotals(credit);
    if (credit.balanceDue !== 0) {
      throw ApiError.badRequest(
        'Only settled parties with a ₹0 balance can be permanently deleted.'
      );
    }

    await this.creditRepo.delete(creditId);
    return {
      deletedId: creditId,
      partyName: credit.partyName,
    };
  }
}
