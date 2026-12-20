import dayjs from 'dayjs';
import {
  DailyCashLogModel,
  IDailyCashLog,
  IOpeningSplit,
  IOpeningSnapshot,
  ISplitUpItem,
} from '@/server/models/DailyCashLog';
import { DayBookEntryModel } from '@/server/models/DayBookEntry';
import { ExpenseModel } from '@/server/models/Expense';
import { CreditModel } from '@/server/models/Credit';
import { CreditEntryModel } from '@/server/models/CreditEntry';
import { CreditTransactionType } from '@/shared/constants/enums';
import { getStartOfDayIST, getEndOfDayIST, getTodayIST, TIMEZONE } from '@/server/utils/dateUtils';
import { ApiError } from '@/server/utils/ApiError';
import {
  ReconciliationExpenseService,
  type ReconciliationExpenseDTO,
} from './reconciliation/ReconciliationExpenseService';

export type DayLifecycleStatus = 'NOT_OPENED' | 'DAY_OPENED' | 'CLOSED' | 'NOT_CLOSED';

export interface LiveDailyLogDTO {
  _id: string;
  logId: string;
  date: string;
  isOpened: boolean;
  openedAt?: string;
  isClosed: boolean;
  closedAt?: string;
  dayStatus: DayLifecycleStatus;
  openingSplit: IOpeningSplit;
  openingSplitItems: ISplitUpItem[];
  openingBalance: number;
  expectedOpeningBalance?: number;
  openingVariance?: number;
  closingSplit: IOpeningSplit;
  closingSplitItems: ISplitUpItem[];
  expectedClosingCash: number;
  actualClosingBalance?: number;
  variance?: number;
  paymentsBookTotal?: number;
  myMoney?: number;
  isOpeningManual: boolean;
  isClosingOverridden: boolean;
  closingOverrideAmount?: number;
  overrideNotes?: string;
  totalSales: number;
  paymentsGiven: number;
  paymentsGot: number;
  paymentsNet: number;
  totalExpenses: number;
  netBalance: number;
  closingCash: number;
  overrideHistory: Array<{
    editedAt: string;
    field: 'OPENING' | 'CLOSING';
    previousValue: number;
    newValue: number;
    reason?: string;
  }>;
}

export type { ReconciliationExpenseDTO };

function validateDateStr(dateStr: string): void {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw ApiError.badRequest('Invalid date format. Expected YYYY-MM-DD');
  }
}

export class CashReconciliationService {
  /**
   * Computes live Total Sales (DayBookEntry), Payments Net (CreditModel: Got - Gave),
   * and Total Expenses (Expense) for a specific YYYY-MM-DD date in IST.
   * When `closedAtCutoff` is supplied (for a closed day), excludes afterClosing entries.
   */
  static async computeDayMovements(
    dateStr: string,
    closedAtCutoff?: Date
  ): Promise<{
    totalSales: number;
    paymentsGiven: number;
    paymentsGot: number;
    paymentsNet: number;
    totalExpenses: number;
    netBalance: number;
  }> {
    const startOfDay = getStartOfDayIST(dateStr);
    const endOfDay = closedAtCutoff
      ? new Date(Math.min(getEndOfDayIST(dateStr).getTime(), closedAtCutoff.getTime()))
      : getEndOfDayIST(dateStr);

    const salesMatch: Record<string, unknown> = {
      date: { $gte: startOfDay, $lte: endOfDay },
      isDeleted: { $ne: true },
    };
    const expenseMatch: Record<string, unknown> = {
      isDeleted: { $ne: true },
      $or: [
        { expenseDate: dateStr },
        {
          expenseDate: { $exists: false },
          date: { $gte: startOfDay, $lte: endOfDay },
        },
      ],
    };
    const creditMatch: Record<string, unknown> = {
      date: { $gte: startOfDay, $lte: endOfDay },
      isDeleted: { $ne: true },
    };

    if (closedAtCutoff) {
      salesMatch.afterClosing = { $ne: true };
      expenseMatch.afterClosing = { $ne: true };
      creditMatch.afterClosing = { $ne: true };
    }

    const [salesAgg, expensesAgg, creditsAgg] = await Promise.all([
      DayBookEntryModel.aggregate([
        { $match: salesMatch },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      ExpenseModel.aggregate([
        { $match: expenseMatch },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      CreditEntryModel.aggregate([
        { $match: creditMatch },
        { $group: { _id: '$type', total: { $sum: '$amount' } } },
      ]),
    ]);

    const totalSales = Number(salesAgg[0]?.total || 0);
    const totalExpenses = Number(expensesAgg[0]?.total || 0);
    let paymentsGiven = 0;
    let paymentsGot = 0;
    for (const c of creditsAgg) {
      if (c._id === CreditTransactionType.GIVEN) paymentsGiven += Number(c.total || 0);
      else if (c._id === CreditTransactionType.REPAYMENT) paymentsGot += Number(c.total || 0);
    }
    const paymentsNet = paymentsGot - paymentsGiven;
    const netBalance = totalSales + paymentsNet - totalExpenses;

    return { totalSales, paymentsGiven, paymentsGot, paymentsNet, totalExpenses, netBalance };
  }

  /**
   * Zero-cron 12:00 AM automated opening engine:
   * Fetches or atomically creates the DailyCashLog for `dateStr`.
   * If missing, automatically carries forward Day N-1's live Closing Cash
   * (or the most recent prior log's Closing Cash, or 0 if no prior log exists).
   */
  static async ensureDayLog(dateStr: string): Promise<IDailyCashLog> {
    validateDateStr(dateStr);

    const existing = await DailyCashLogModel.findOne({ date: dateStr });
    if (existing) {
      return existing;
    }

    const prevLog = await DailyCashLogModel.findOne({ date: { $lt: dateStr } })
      .sort({ date: -1 })
      .exec();

    let openingBalance = 0;
    let openingSplit: IOpeningSplit = { bank: 0, hand: 0, wallet: 0 };

    if (prevLog) {
      const prevLive = await this.buildLiveLog(prevLog);
      openingBalance = prevLive.closingCash;
      // Carry forward previous bank/wallet base and place net cash delta in hand
      const prevBase = prevLog.openingSplit || { bank: 0, hand: 0, wallet: 0 };
      const delta = openingBalance - prevLog.openingBalance;
      openingSplit = {
        bank: prevBase.bank || 0,
        hand: (prevBase.hand || 0) + delta,
        wallet: prevBase.wallet || 0,
      };
    }

    const movements = await this.computeDayMovements(dateStr);
    const closingCash = openingBalance + movements.netBalance;

    const created = await DailyCashLogModel.findOneAndUpdate(
      { date: dateStr },
      {
        $setOnInsert: {
          logId: `LOG-${dateStr}`,
          date: dateStr,
          openingSplit,
          openingBalance,
          isOpeningManual: false,
          isClosingOverridden: false,
          cachedSales: movements.totalSales,
          cachedExpenses: movements.totalExpenses,
          cachedNetBalance: movements.netBalance,
          cachedClosingCash: closingCash,
          overrideHistory: [],
        },
      },
      { upsert: true, new: true }
    );

    return created;
  }

  static summarizeSplitItems(items: ISplitUpItem[]): {
    split: IOpeningSplit;
    total: number;
    cleanItems: ISplitUpItem[];
  } {
    let bank = 0;
    let hand = 0;
    let wallet = 0;
    let other = 0;
    const cleanItems: ISplitUpItem[] = [];

    for (const item of items) {
      const amt = Number(item.amount || 0);
      if (Number.isNaN(amt) || amt < 0) {
        throw ApiError.badRequest(`Invalid amount for ${item.label || 'split item'}`);
      }
      const label = (item.label || item.category).trim();
      if (!label) continue;
      cleanItems.push({
        category: item.category,
        label,
        amount: amt,
        notes: item.notes?.trim() || undefined,
      });
      if (item.category === 'BANK') bank += amt;
      else if (item.category === 'WALLET') wallet += amt;
      else if (item.category === 'HAND') hand += amt;
      else other += amt;
    }

    return {
      split: { bank, hand, wallet, other },
      total: bank + hand + wallet + other,
      cleanItems,
    };
  }

  static computeDayStatus(doc: {
    date: string;
    isOpened?: boolean;
    isClosed?: boolean;
  }, todayStr: string): DayLifecycleStatus {
    if (doc.isClosed) return 'CLOSED';
    if (doc.isOpened) {
      return doc.date < todayStr ? 'NOT_CLOSED' : 'DAY_OPENED';
    }
    return 'NOT_OPENED';
  }

  /**
   * Builds a real-time LiveDailyLogDTO by combining the stored opening/override
   * with live aggregated Sales and Expenses, and syncs cached snapshot fields.
   */
  static async buildLiveLog(
    doc: Pick<
      IDailyCashLog,
      | 'logId'
      | 'date'
      | 'isOpened'
      | 'openedAt'
      | 'isClosed'
      | 'closedAt'
      | 'openingSplit'
      | 'openingSplitItems'
      | 'openingBalance'
      | 'expectedOpeningBalance'
      | 'openingVariance'
      | 'closingSplit'
      | 'closingSplitItems'
      | 'actualClosingBalance'
      | 'variance'
      | 'closedSnapshot'
      | 'isOpeningManual'
      | 'isClosingOverridden'
      | 'closingOverrideAmount'
      | 'overrideNotes'
      | 'cachedSales'
      | 'cachedPaymentsGiven'
      | 'cachedPaymentsGot'
      | 'cachedPaymentsNet'
      | 'cachedExpenses'
      | 'cachedNetBalance'
      | 'expectedClosingCash'
      | 'cachedClosingCash'
      | 'overrideHistory'
    > & { _id: { toString(): string } }
  ): Promise<LiveDailyLogDTO> {
    const todayStr = getTodayIST();
    if (doc.isClosed && doc.closedSnapshot) {
      const snap = doc.closedSnapshot;
      return {
        _id: doc._id.toString(),
        logId: doc.logId,
        date: doc.date,
        isOpened: !!doc.isOpened,
        openedAt: doc.openedAt ? new Date(doc.openedAt).toISOString() : undefined,
        isClosed: true,
        closedAt: doc.closedAt ? new Date(doc.closedAt).toISOString() : undefined,
        dayStatus: 'CLOSED',
        openingSplit: doc.openingSplit || { bank: 0, hand: doc.openingBalance, wallet: 0, other: 0 },
        openingSplitItems: doc.openingSplitItems || [],
        openingBalance: doc.openingBalance,
        expectedOpeningBalance: doc.expectedOpeningBalance,
        openingVariance: doc.openingVariance,
        closingSplit: doc.closingSplit || { bank: 0, hand: 0, wallet: 0, other: 0 },
        closingSplitItems: doc.closingSplitItems || [],
        expectedClosingCash: snap.expectedClosingCash,
        actualClosingBalance: snap.actualClosingBalance,
        variance: snap.variance,
        paymentsBookTotal: snap.paymentsBookTotal,
        myMoney: snap.myMoney,
        isOpeningManual: doc.isOpeningManual,
        isClosingOverridden: doc.isClosingOverridden,
        closingOverrideAmount: doc.closingOverrideAmount,
        overrideNotes: doc.overrideNotes,
        totalSales: snap.totalSales,
        paymentsGiven: snap.paymentsGiven,
        paymentsGot: snap.paymentsGot,
        paymentsNet: snap.paymentsNet,
        totalExpenses: snap.totalExpenses,
        netBalance: snap.totalSales + snap.paymentsNet - snap.totalExpenses,
        closingCash: snap.actualClosingBalance,
        overrideHistory: (doc.overrideHistory || []).map((h) => ({
          editedAt: new Date(h.editedAt).toISOString(),
          field: h.field,
          previousValue: h.previousValue,
          newValue: h.newValue,
          reason: h.reason,
        })),
      };
    }

    if (doc.date < todayStr && doc.cachedClosingCash !== undefined && doc.cachedSales !== undefined) {
      const cachedNet = doc.cachedNetBalance ?? 0;
      const computedClosing = doc.openingBalance + cachedNet;
      return {
        _id: doc._id.toString(),
        logId: doc.logId,
        date: doc.date,
        isOpened: !!doc.isOpened,
        openedAt: doc.openedAt ? new Date(doc.openedAt).toISOString() : undefined,
        isClosed: !!doc.isClosed,
        closedAt: doc.closedAt ? new Date(doc.closedAt).toISOString() : undefined,
        dayStatus: this.computeDayStatus(doc, todayStr),
        openingSplit: doc.openingSplit || { bank: 0, hand: doc.openingBalance, wallet: 0, other: 0 },
        openingSplitItems: doc.openingSplitItems || [],
        openingBalance: doc.openingBalance,
        expectedOpeningBalance: doc.expectedOpeningBalance,
        openingVariance: doc.openingVariance,
        closingSplit: doc.closingSplit || { bank: 0, hand: 0, wallet: 0, other: 0 },
        closingSplitItems: doc.closingSplitItems || [],
        expectedClosingCash: doc.expectedClosingCash ?? computedClosing,
        actualClosingBalance: doc.actualClosingBalance,
        variance: doc.variance,
        isOpeningManual: doc.isOpeningManual,
        isClosingOverridden: doc.isClosingOverridden,
        closingOverrideAmount: doc.closingOverrideAmount,
        overrideNotes: doc.overrideNotes,
        totalSales: doc.cachedSales,
        paymentsGiven: doc.cachedPaymentsGiven ?? 0,
        paymentsGot: doc.cachedPaymentsGot ?? 0,
        paymentsNet: doc.cachedPaymentsNet ?? 0,
        totalExpenses: doc.cachedExpenses ?? 0,
        netBalance: cachedNet,
        closingCash: doc.cachedClosingCash,
        overrideHistory: (doc.overrideHistory || []).map((h) => ({
          editedAt: new Date(h.editedAt).toISOString(),
          field: h.field,
          previousValue: h.previousValue,
          newValue: h.newValue,
          reason: h.reason,
        })),
      };
    }

    const {
      totalSales,
      paymentsGiven,
      paymentsGot,
      paymentsNet,
      totalExpenses,
      netBalance,
    } = await this.computeDayMovements(
      doc.date,
      doc.isClosed && doc.closedAt ? new Date(doc.closedAt) : undefined
    );
    const computedClosing = doc.openingBalance + netBalance;
    const closingCash =
      doc.isClosed && doc.actualClosingBalance !== undefined
        ? doc.actualClosingBalance
        : doc.isClosingOverridden && doc.closingOverrideAmount !== undefined
        ? doc.closingOverrideAmount
        : computedClosing;

    if (
      doc.cachedSales !== totalSales ||
      doc.cachedPaymentsGiven !== paymentsGiven ||
      doc.cachedPaymentsGot !== paymentsGot ||
      doc.cachedPaymentsNet !== paymentsNet ||
      doc.cachedExpenses !== totalExpenses ||
      doc.cachedNetBalance !== netBalance ||
      doc.expectedClosingCash !== computedClosing ||
      doc.cachedClosingCash !== closingCash
    ) {
      await DailyCashLogModel.updateOne(
        { _id: doc._id },
        {
          $set: {
            cachedSales: totalSales,
            cachedPaymentsGiven: paymentsGiven,
            cachedPaymentsGot: paymentsGot,
            cachedPaymentsNet: paymentsNet,
            cachedExpenses: totalExpenses,
            cachedNetBalance: netBalance,
            expectedClosingCash: computedClosing,
            cachedClosingCash: closingCash,
          },
        }
      );
    }

    return {
      _id: doc._id.toString(),
      logId: doc.logId,
      date: doc.date,
      isOpened: !!doc.isOpened,
      openedAt: doc.openedAt ? new Date(doc.openedAt).toISOString() : undefined,
      isClosed: !!doc.isClosed,
      closedAt: doc.closedAt ? new Date(doc.closedAt).toISOString() : undefined,
      dayStatus: this.computeDayStatus(doc, todayStr),
      openingSplit: doc.openingSplit || { bank: 0, hand: doc.openingBalance, wallet: 0, other: 0 },
      openingSplitItems: doc.openingSplitItems || [],
      openingBalance: doc.openingBalance,
      expectedOpeningBalance: doc.expectedOpeningBalance,
      openingVariance: doc.openingVariance,
      closingSplit: doc.closingSplit || { bank: 0, hand: 0, wallet: 0, other: 0 },
      closingSplitItems: doc.closingSplitItems || [],
      expectedClosingCash: computedClosing,
      actualClosingBalance: doc.actualClosingBalance,
      variance:
        doc.isClosed && doc.actualClosingBalance !== undefined
          ? doc.actualClosingBalance - computedClosing
          : doc.variance,
      isOpeningManual: doc.isOpeningManual,
      isClosingOverridden: doc.isClosingOverridden,
      closingOverrideAmount: doc.closingOverrideAmount,
      overrideNotes: doc.overrideNotes,
      totalSales,
      paymentsGiven,
      paymentsGot,
      paymentsNet,
      totalExpenses,
      netBalance,
      closingCash,
      overrideHistory: (doc.overrideHistory || []).map((h) => ({
        editedAt: new Date(h.editedAt).toISOString(),
        field: h.field,
        previousValue: h.previousValue,
        newValue: h.newValue,
        reason: h.reason,
      })),
    };
  }

  static async computeOpeningExpectedBreakdown(
    targetDate: string,
    asOf?: Date
  ): Promise<{
    lastClosedDoc: IDailyCashLog | null;
    breakdown: IOpeningSnapshot;
  }> {
    const lastClosedDoc = await DailyCashLogModel.findOne({
      date: { $lt: targetDate },
      isClosed: true,
    })
      .sort({ date: -1 })
      .exec();

    const previousClosedCash = lastClosedDoc
      ? lastClosedDoc.actualClosingBalance ?? lastClosedDoc.cachedClosingCash ?? 0
      : 0;
    const cutoffDate = lastClosedDoc?.closedAt
      ? new Date(lastClosedDoc.closedAt)
      : lastClosedDoc
      ? getEndOfDayIST(lastClosedDoc.date)
      : null;
    const upperBound = asOf ?? getEndOfDayIST(targetDate);

    const dateRange = cutoffDate ? { $gt: cutoffDate, $lte: upperBound } : { $lte: upperBound };
    const afterClosingOrDate = cutoffDate
      ? {
          $or: [
            { date: dateRange },
            { afterClosing: true, createdAt: dateRange },
          ],
        }
      : { date: dateRange };

    const [unrecSalesAgg, unrecExpAgg, unrecCreditsAgg] = await Promise.all([
      DayBookEntryModel.aggregate([
        { $match: { isDeleted: { $ne: true }, ...afterClosingOrDate } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      ExpenseModel.aggregate([
        { $match: { isDeleted: { $ne: true }, ...afterClosingOrDate } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      CreditEntryModel.aggregate([
        {
          $match: {
            isDeleted: { $ne: true },
            ...afterClosingOrDate,
          },
        },
        { $group: { _id: '$type', total: { $sum: '$amount' } } },
      ]),
    ]);

    const unreconciledSales = Number(unrecSalesAgg[0]?.total || 0);
    const unreconciledExpenses = Number(unrecExpAgg[0]?.total || 0);
    let unreconciledPaymentsGiven = 0;
    let unreconciledPaymentsGot = 0;
    for (const c of unrecCreditsAgg) {
      if (c._id === CreditTransactionType.GIVEN) unreconciledPaymentsGiven += Number(c.total || 0);
      else if (c._id === CreditTransactionType.REPAYMENT) unreconciledPaymentsGot += Number(c.total || 0);
    }
    const unreconciledPaymentsNet = unreconciledPaymentsGot - unreconciledPaymentsGiven;

    return {
      lastClosedDoc,
      breakdown: {
        previousClosedCash,
        previousClosedDate: lastClosedDoc?.date || null,
        unreconciledSales,
        unreconciledPaymentsGiven,
        unreconciledPaymentsGot,
        unreconciledPaymentsNet,
        unreconciledExpenses,
        expectedOpeningCash:
          previousClosedCash +
          unreconciledSales +
          unreconciledPaymentsNet -
          unreconciledExpenses,
      },
    };
  }

  /**
   * Opens Today's Day Log with immutable opening split-up and persists all opening balances in DB.
   * Once opened, opening balance and snapshot cannot be edited or mutated by later entries.
   */
  static async openDay(dto: {
    date: string;
    splitItems: ISplitUpItem[];
    notes?: string;
  }): Promise<LiveDailyLogDTO> {
    validateDateStr(dto.date);
    const todayStr = getTodayIST();
    if (dto.date !== todayStr) {
      throw ApiError.badRequest('Only today can be opened. Past days remain un-opened.');
    }

    const existing = await DailyCashLogModel.findOne({ date: dto.date });
    if (existing?.isOpened) {
      throw ApiError.badRequest('Day is already opened and cannot be edited.');
    }

    const now = new Date();
    const { split, total, cleanItems } = this.summarizeSplitItems(dto.splitItems);
    const movements = await this.computeDayMovements(dto.date);
    const expectedClosingCash = total + movements.netBalance;

    const { breakdown: openingSnapshot } = await this.computeOpeningExpectedBreakdown(dto.date, now);
    const expectedOpeningBalance = openingSnapshot.expectedOpeningCash;
    const openingVariance = total - expectedOpeningBalance;

    const doc = await DailyCashLogModel.findOneAndUpdate(
      { date: dto.date },
      {
        $set: {
          logId: `LOG-${dto.date}`,
          date: dto.date,
          isOpened: true,
          openedAt: now,
          isClosed: false,
          openingSplit: split,
          openingSplitItems: cleanItems,
          openingBalance: total,
          expectedOpeningBalance,
          openingVariance,
          openingSnapshot,
          isOpeningManual: true,
          overrideNotes: dto.notes?.trim() || undefined,
          cachedSales: movements.totalSales,
          cachedPaymentsGiven: movements.paymentsGiven,
          cachedPaymentsGot: movements.paymentsGot,
          cachedPaymentsNet: movements.paymentsNet,
          cachedExpenses: movements.totalExpenses,
          cachedNetBalance: movements.netBalance,
          expectedClosingCash,
          cachedClosingCash: expectedClosingCash,
        },
      },
      { upsert: true, new: true }
    );

    return this.buildLiveLog(doc);
  }

  /**
   * Closes Today's Day Log within 11:59 PM IST.
   * Requires the day to be opened first, and locks closing permanently.
   */
  static async closeDay(dto: {
    date: string;
    splitItems: ISplitUpItem[];
    notes?: string;
  }): Promise<LiveDailyLogDTO> {
    validateDateStr(dto.date);
    const todayStr = getTodayIST();
    if (dto.date !== todayStr) {
      throw ApiError.badRequest(
        'Closing is only allowed within 11:59 PM on the same day. Past unclosed days remain Not Closed.'
      );
    }

    const doc = await DailyCashLogModel.findOne({ date: dto.date });
    if (!doc || !doc.isOpened) {
      throw ApiError.badRequest('Day must be opened before it can be closed.');
    }
    if (doc.isClosed) {
      throw ApiError.badRequest('Day is already closed and cannot be edited.');
    }

    const { split, total, cleanItems } = this.summarizeSplitItems(dto.splitItems);
    const closedAt = new Date();
    const [movements, allCredits] = await Promise.all([
      this.computeDayMovements(dto.date, closedAt),
      CreditModel.find({}, 'balanceDue').lean(),
    ]);
    const expectedClosing = doc.openingBalance + movements.netBalance;
    const variance = total - expectedClosing;

    let totalYoullGet = 0;
    let totalYoullGive = 0;
    for (const c of allCredits) {
      const bal = Number(c.balanceDue || 0);
      if (bal > 0) totalYoullGet += bal;
      else if (bal < 0) totalYoullGive += Math.abs(bal);
    }
    const paymentsBookTotal = totalYoullGive - totalYoullGet;
    const myMoney = total - paymentsBookTotal;

    doc.isClosed = true;
    doc.closedAt = closedAt;
    doc.closingSplit = split;
    doc.closingSplitItems = cleanItems;
    doc.actualClosingBalance = total;
    doc.variance = variance;
    doc.closedSnapshot = {
      totalSales: movements.totalSales,
      paymentsGiven: movements.paymentsGiven,
      paymentsGot: movements.paymentsGot,
      paymentsNet: movements.paymentsNet,
      totalExpenses: movements.totalExpenses,
      expectedClosingCash: expectedClosing,
      actualClosingBalance: total,
      variance,
      paymentsBookTotal,
      myMoney,
    };
    doc.cachedSales = movements.totalSales;
    doc.cachedExpenses = movements.totalExpenses;
    doc.cachedNetBalance = movements.netBalance;
    doc.cachedClosingCash = total;
    if (dto.notes?.trim()) {
      doc.overrideNotes = dto.notes.trim();
    }
    await doc.save();

    return this.buildLiveLog(doc);
  }

  /**
   * Cascades closing balance changes from `fromDateStr` forward through
   * all subsequent existing DailyCashLog rows (Day N+1, Day N+2, ...).
   */
  static async cascadeForward(fromDateStr: string): Promise<void> {
    const baseDoc = await this.ensureDayLog(fromDateStr);
    const baseLive = await this.buildLiveLog(baseDoc);
    let prevClosingCash = baseLive.closingCash;

    const subsequentLogs = await DailyCashLogModel.find({ date: { $gt: fromDateStr } })
      .sort({ date: 1 })
      .exec();

    for (const nextDoc of subsequentLogs) {
      if (!nextDoc.isOpeningManual) {
        const oldOpening = nextDoc.openingBalance;
        const delta = prevClosingCash - oldOpening;
        const split = nextDoc.openingSplit || { bank: 0, hand: 0, wallet: 0 };
        nextDoc.openingSplit = {
          bank: split.bank || 0,
          hand: (split.hand || 0) + delta,
          wallet: split.wallet || 0,
        };
        nextDoc.openingBalance = prevClosingCash;
        await nextDoc.save();
      }
      const nextLive = await this.buildLiveLog(nextDoc);
      prevClosingCash = nextLive.closingCash;
    }
  }

  /**
   * Updates Opening Balance (Bank / Hand / Wallet) for `dateStr`,
   * recalculates Net Balance and Closing Cash, and cascades forward.
   */
  static async updateOpeningBalance(dto: {
    date: string;
    bank: number;
    hand: number;
    wallet: number;
    reason?: string;
  }): Promise<LiveDailyLogDTO> {
    validateDateStr(dto.date);
    const doc = await this.ensureDayLog(dto.date);

    const bank = Number(dto.bank || 0);
    const hand = Number(dto.hand || 0);
    const wallet = Number(dto.wallet || 0);
    if ([bank, hand, wallet].some((v) => Number.isNaN(v) || v < 0)) {
      throw ApiError.badRequest('Opening balance split values must be valid non-negative numbers');
    }

    const newOpening = bank + hand + wallet;
    const previousOpening = doc.openingBalance;

    doc.openingSplit = { bank, hand, wallet };
    doc.openingBalance = newOpening;
    doc.isOpeningManual = true;
    doc.overrideHistory.push({
      editedAt: new Date(),
      field: 'OPENING',
      previousValue: previousOpening,
      newValue: newOpening,
      reason: dto.reason || 'Manual opening balance adjustment',
    });
    await doc.save();

    await this.cascadeForward(dto.date);
    const refreshed = await DailyCashLogModel.findById(doc._id);
    return this.buildLiveLog(refreshed || doc);
  }

  /**
   * Midnight Override: permits editing Closing Cash of a day (e.g. Day N),
   * immediately updating Day N and cascading to Day N+1's Opening Balance,
   * Net Balance, and Closing Cash without data corruption.
   */
  static async overrideClosingCash(dto: {
    date: string;
    closingCash: number;
    reason?: string;
  }): Promise<LiveDailyLogDTO> {
    validateDateStr(dto.date);
    const closingCash = Number(dto.closingCash);
    if (Number.isNaN(closingCash)) {
      throw ApiError.badRequest('Closing cash must be a valid number');
    }

    const doc = await this.ensureDayLog(dto.date);
    const currentLive = await this.buildLiveLog(doc);

    doc.isClosingOverridden = true;
    doc.closingOverrideAmount = closingCash;
    doc.overrideNotes = dto.reason || 'Midnight closing cash override';
    doc.overrideHistory.push({
      editedAt: new Date(),
      field: 'CLOSING',
      previousValue: currentLive.closingCash,
      newValue: closingCash,
      reason: dto.reason || 'Midnight closing cash override',
    });
    await doc.save();

    await this.cascadeForward(dto.date);
    const refreshed = await DailyCashLogModel.findById(doc._id);
    return this.buildLiveLog(refreshed || doc);
  }

  /**
   * Lists active expenses for a specific YYYY-MM-DD date.
   */
  static async listExpensesForDate(dateStr: string): Promise<ReconciliationExpenseDTO[]> {
    return ReconciliationExpenseService.listForDate(dateStr);
  }

  static async listExpensesBook(params?: {
    monthKey?: string;
    year?: number;
    date?: string;
    category?: string;
    search?: string;
    limit?: number;
  }) {
    return ReconciliationExpenseService.listBook(params);
  }

  static async createExpense(dto: {
    date: string;
    category: string;
    amount: number;
    notes?: string;
  }): Promise<ReconciliationExpenseDTO> {
    return ReconciliationExpenseService.create(dto, {
      ensureDayLog: (d) => this.ensureDayLog(d),
      cascadeForward: (d) => this.cascadeForward(d),
    });
  }

  static async updateExpense(
    id: string,
    dto: { category?: string; amount?: number; notes?: string }
  ): Promise<ReconciliationExpenseDTO> {
    return ReconciliationExpenseService.update(id, dto, {
      ensureDayLog: (d) => this.ensureDayLog(d),
      cascadeForward: (d) => this.cascadeForward(d),
    });
  }

  static async deleteExpense(id: string): Promise<void> {
    return ReconciliationExpenseService.remove(id, {
      ensureDayLog: (d) => this.ensureDayLog(d),
      cascadeForward: (d) => this.cascadeForward(d),
    });
  }

  /**
   * Fetches the full reconciliation workspace payload for `dateStr`:
   * - Does NOT auto-open un-opened days silently; returns explicit dayStatus
   * - Returns `previousClosedPrefill` (from most recent closed day) for editable Day Opening autofill
   * - Returns `currentLog`, `canOpen`, `canClose`, and `history`
   */
  static async getWorkspace(dateStr?: string, historyLimit = 21) {
    const todayStr = getTodayIST();
    const targetDate = dateStr || todayStr;
    validateDateStr(targetDate);

    const existingDoc = await DailyCashLogModel.findOne({ date: targetDate });
    let currentLog: LiveDailyLogDTO;

    if (existingDoc) {
      currentLog = await this.buildLiveLog(existingDoc);
    } else {
      const movements = await this.computeDayMovements(targetDate);
      currentLog = {
        _id: `virtual-${targetDate}`,
        logId: `LOG-${targetDate}`,
        date: targetDate,
        isOpened: false,
        isClosed: false,
        dayStatus: 'NOT_OPENED',
        openingSplit: { bank: 0, hand: 0, wallet: 0, other: 0 },
        openingSplitItems: [],
        openingBalance: 0,
        expectedOpeningBalance: 0,
        openingVariance: 0,
        closingSplit: { bank: 0, hand: 0, wallet: 0, other: 0 },
        closingSplitItems: [],
        expectedClosingCash: movements.netBalance,
        isOpeningManual: false,
        isClosingOverridden: false,
        totalSales: movements.totalSales,
        paymentsGiven: movements.paymentsGiven,
        paymentsGot: movements.paymentsGot,
        paymentsNet: movements.paymentsNet,
        totalExpenses: movements.totalExpenses,
        netBalance: movements.netBalance,
        closingCash: movements.netBalance,
        overrideHistory: [],
      };
    }

    const { lastClosedDoc, breakdown: computedOpeningBreakdown } =
      await this.computeOpeningExpectedBreakdown(targetDate);

    const openingExpectedBreakdown =
      existingDoc?.isOpened && existingDoc.openingSnapshot
        ? existingDoc.openingSnapshot
        : computedOpeningBreakdown;

    const previousClosedPrefill = lastClosedDoc
      ? {
          sourceDate: lastClosedDoc.date,
          total: lastClosedDoc.actualClosingBalance ?? lastClosedDoc.cachedClosingCash ?? 0,
          splitItems:
            lastClosedDoc.closingSplitItems && lastClosedDoc.closingSplitItems.length > 0
              ? lastClosedDoc.closingSplitItems
              : lastClosedDoc.openingSplitItems || [],
        }
      : null;

    if (!existingDoc) {
      currentLog.expectedOpeningBalance = openingExpectedBreakdown.expectedOpeningCash;
      currentLog.expectedClosingCash =
        openingExpectedBreakdown.expectedOpeningCash + currentLog.netBalance;
      currentLog.closingCash = currentLog.expectedClosingCash;
    }

    const yesterdayStr = dayjs.tz(targetDate, TIMEZONE).subtract(1, 'day').format('YYYY-MM-DD');
    const prevDoc = await DailyCashLogModel.findOne({ date: yesterdayStr });
    const previousLog = prevDoc ? await this.buildLiveLog(prevDoc) : null;

    const [expenses, historyDocs, allCredits] = await Promise.all([
      this.listExpensesForDate(targetDate),
      DailyCashLogModel.find().sort({ date: -1 }).limit(historyLimit).lean(),
      CreditModel.find({}, 'balanceDue').lean(),
    ]);

    let totalYoullGet = 0;
    let totalYoullGive = 0;
    for (const c of allCredits) {
      const bal = Number(c.balanceDue || 0);
      if (bal > 0) totalYoullGet += bal;
      else if (bal < 0) totalYoullGive += Math.abs(bal);
    }
    // Positive = net borrowed/owe others (reduces closing cash); Negative = net receivable (adds to closing cash)
    const paymentsBookTotal = totalYoullGive - totalYoullGet;
    const netAvailableMyMoney = currentLog.closingCash - paymentsBookTotal;

    const history = await Promise.all(historyDocs.map((d) => this.buildLiveLog(d)));

    return {
      todayStr,
      canOpen: targetDate === todayStr && !currentLog.isOpened,
      canClose: targetDate === todayStr && currentLog.isOpened && !currentLog.isClosed,
      currentLog,
      previousLog,
      previousClosedPrefill,
      openingExpectedBreakdown,
      paymentsBookSummary: {
        totalYoullGet,
        totalYoullGive,
        paymentsBookTotal,
        netAvailableMyMoney,
      },
      expenses,
      history,
    };
  }
}
