import mongoose, { FilterQuery } from 'mongoose';
import { CreditRepository } from '@/server/repositories/CreditRepository';
import { AccountRepository } from '@/server/repositories/AccountRepository';
import { CreditModel, ICredit, ICreditEntry } from '@/server/models/Credit';
import { CreditEntryModel } from '@/server/models/CreditEntry';
import { CreditTransactionType } from '@/shared/constants/enums';
import { ApiError } from '@/server/utils/ApiError';
import { ReconciliationLockService } from './ReconciliationLockService';
import { parseEntryDate } from '@/server/utils/dateUtils';

export class CreditService {
  private creditRepo = new CreditRepository();
  private accountRepo = new AccountRepository();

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

  /**
   * Lazily migrates any legacy embedded `credit.entries` into the referenced `CreditEntry` collection
   * so existing data is preserved seamlessly with zero manual migration step.
   */
  private async migrateLegacyEntriesIfNeeded(creditId: string): Promise<void> {
    const legacyDoc = await CreditModel.findOne({
      _id: creditId,
      'entries.0': { $exists: true },
    })
      .select('entries')
      .lean();

    if (!legacyDoc || !legacyDoc.entries || legacyDoc.entries.length === 0) return;

    const docs = legacyDoc.entries.map((e) => ({
      _id: e._id || new mongoose.Types.ObjectId(),
      creditId: new mongoose.Types.ObjectId(creditId),
      type: e.type,
      amount: e.amount,
      accountId: e.accountId,
      date: e.date,
      remarks: e.remarks,
      isDeleted: !!e.isDeleted,
      deletedAt: e.deletedAt,
      afterClosing: !!e.afterClosing,
      createdAt: e.createdAt || e.date,
    }));

    await CreditEntryModel.insertMany(docs, { ordered: false }).catch(() => {});
    await CreditModel.updateOne({ _id: creditId }, { $set: { entries: [] } });
  }

  private async migrateAllLegacyCreditsIfAny(): Promise<void> {
    const legacyIds = await CreditModel.find({ 'entries.0': { $exists: true } })
      .select('_id')
      .lean();
    if (legacyIds.length === 0) return;
    await Promise.all(legacyIds.map((doc) => this.migrateLegacyEntriesIfNeeded(doc._id.toString())));
  }

  private async recomputeAndSaveTotals(creditId: string) {
    const agg = await CreditEntryModel.aggregate<{ _id: CreditTransactionType; total: number }>([
      {
        $match: {
          creditId: new mongoose.Types.ObjectId(creditId),
          isDeleted: { $ne: true },
        },
      },
      { $group: { _id: '$type', total: { $sum: '$amount' } } },
    ]);

    let totalGiven = 0;
    let totalRepaid = 0;
    for (const row of agg) {
      if (row._id === CreditTransactionType.GIVEN) totalGiven = Number(row.total || 0);
      else if (row._id === CreditTransactionType.REPAYMENT) totalRepaid = Number(row.total || 0);
    }

    const balanceDue = totalGiven - totalRepaid;
    const status = balanceDue === 0 ? 'SETTLED' : 'ACTIVE';

    return await CreditModel.findByIdAndUpdate(
      creditId,
      { $set: { totalGiven, totalRepaid, balanceDue, status } },
      { new: true }
    )
      .select('-entries')
      .lean();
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

    const txDate = parseEntryDate(dto.date);
    await ReconciliationLockService.assertCanCreateEntry(txDate);

    let credit: ICredit | null = await CreditModel.findOne({
      partyName: { $regex: new RegExp(`^${dto.partyName.trim()}$`, 'i') },
    });

    const parsedDueDate = dto.dueDate ? parseEntryDate(dto.dueDate) : undefined;
    if (!credit) {
      credit = await CreditModel.create({
        partyName: dto.partyName.trim(),
        phone: dto.phone,
        totalGiven: 0,
        totalRepaid: 0,
        balanceDue: 0,
        dueDate: parsedDueDate,
        status: 'ACTIVE',
        entries: [],
      });
    } else {
      await this.migrateLegacyEntriesIfNeeded(credit._id.toString());
      if (dto.phone || parsedDueDate) {
        if (dto.phone) credit.phone = dto.phone;
        if (parsedDueDate) credit.dueDate = parsedDueDate;
        await credit.save();
      }
    }

    const afterClosing = await ReconciliationLockService.isAfterClosing(txDate);
    await CreditEntryModel.create({
      creditId: credit._id,
      type: CreditTransactionType.GIVEN,
      amount: dto.amount,
      date: txDate,
      remarks: dto.remarks,
      afterClosing,
    });

    return await this.recomputeAndSaveTotals(credit._id.toString());
  }

  async collectRepayment(
    creditId: string,
    dto: { amount: number; accountId?: string; date?: string | Date; remarks?: string }
  ) {
    if (dto.amount <= 0) throw ApiError.badRequest('Repayment amount must be greater than zero');

    const credit = await CreditModel.findById(creditId).select('_id').lean();
    if (!credit) throw ApiError.notFound('Credit record not found');

    await this.migrateLegacyEntriesIfNeeded(creditId);

    const txDate = parseEntryDate(dto.date);
    await ReconciliationLockService.assertCanCreateEntry(txDate);

    const afterClosing = await ReconciliationLockService.isAfterClosing(txDate);
    await CreditEntryModel.create({
      creditId: new mongoose.Types.ObjectId(creditId),
      type: CreditTransactionType.REPAYMENT,
      amount: dto.amount,
      date: txDate,
      remarks: dto.remarks,
      afterClosing,
    });

    return await this.recomputeAndSaveTotals(creditId);
  }

  async getAllCredits(filter: FilterQuery<ICredit> = {}) {
    await this.migrateAllLegacyCreditsIfAny();

    const [credits, entryCounts] = await Promise.all([
      CreditModel.find(filter)
        .select('-entries')
        .sort({ balanceDue: -1, updatedAt: -1 })
        .lean(),
      CreditEntryModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
        { $match: { isDeleted: { $ne: true } } },
        { $group: { _id: '$creditId', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map<string, number>();
    for (const row of entryCounts) {
      countMap.set(row._id.toString(), row.count);
    }

    return credits.map((c) => ({
      ...c,
      _id: c._id.toString(),
      entryCount: countMap.get(c._id.toString()) ?? 0,
      entries: [] as ICreditEntry[],
    }));
  }

  async getCreditById(id: string, options?: { limit?: number; skip?: number }) {
    const credit = await CreditModel.findById(id).select('-entries').lean();
    if (!credit) throw ApiError.notFound('Credit record not found');

    await this.migrateLegacyEntriesIfNeeded(id);

    const limit = Math.min(Math.max(options?.limit || 50, 1), 200);
    const skip = Math.max(options?.skip || 0, 0);

    const [rawEntries, totalCount] = await Promise.all([
      CreditEntryModel.find({
        creditId: new mongoose.Types.ObjectId(id),
        isDeleted: { $ne: true },
      })
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      CreditEntryModel.countDocuments({
        creditId: new mongoose.Types.ObjectId(id),
        isDeleted: { $ne: true },
      }),
    ]);

    const lockedIds = await ReconciliationLockService.getLockedEntryIds(rawEntries);
    const entries = rawEntries.map((e) => ({
      ...e,
      _id: e._id.toString(),
      isReconciled: lockedIds.has(e._id.toString()),
    }));

    return {
      ...credit,
      _id: credit._id.toString(),
      entries,
      totalCount,
      hasMore: skip + entries.length < totalCount,
    };
  }

  async getTotalReceivables() {
    return await this.creditRepo.getTotalOutstandingReceivables();
  }

  async updateCreditEntry(
    creditId: string,
    entryId: string,
    dto: { amount?: number; remarks?: string; date?: Date | string }
  ) {
    await this.migrateLegacyEntriesIfNeeded(creditId);

    const entry = await CreditEntryModel.findOne({
      _id: entryId,
      creditId: new mongoose.Types.ObjectId(creditId),
    });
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
    await entry.save();

    await this.recomputeAndSaveTotals(creditId);
    return await this.getCreditById(creditId);
  }

  async deleteCreditEntry(creditId: string, entryId: string) {
    await this.migrateLegacyEntriesIfNeeded(creditId);

    const entry = await CreditEntryModel.findOne({
      _id: entryId,
      creditId: new mongoose.Types.ObjectId(creditId),
    });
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
    await entry.save();

    await this.recomputeAndSaveTotals(creditId);
    return await this.getCreditById(creditId);
  }

  async hardDeleteCreditParty(creditId: string): Promise<{ deletedId: string; partyName: string }> {
    const credit = await CreditModel.findById(creditId).select('partyName balanceDue').lean();
    if (!credit) throw ApiError.notFound('Party record not found');

    await this.migrateLegacyEntriesIfNeeded(creditId);
    const updated = await this.recomputeAndSaveTotals(creditId);
    if ((updated?.balanceDue ?? credit.balanceDue) !== 0) {
      throw ApiError.badRequest(
        'Only settled parties with a ₹0 balance can be permanently deleted.'
      );
    }

    await Promise.all([
      CreditEntryModel.deleteMany({ creditId: new mongoose.Types.ObjectId(creditId) }),
      this.creditRepo.delete(creditId),
    ]);

    return {
      deletedId: creditId,
      partyName: credit.partyName,
    };
  }
}
