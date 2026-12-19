import dayjs from 'dayjs';
import { formatDateIST, getTodayIST, TIMEZONE } from '@/server/utils/dateUtils';
import { DailyCashLogModel } from '@/server/models/DailyCashLog';
import { ApiError } from '@/server/utils/ApiError';

export interface ILockStatus {
  isLocked: boolean;
  reason?: string;
  closedAt?: Date;
  closingDate?: string;
}

export class ReconciliationLockService {
  private static async getAllClosedRecords(): Promise<Array<{ date: string; closedAt: Date }>> {
    const cashLogs = await DailyCashLogModel.find({
      isClosed: true,
      closedAt: { $exists: true },
    })
      .select('date closedAt')
      .lean();

    const map = new Map<string, Date>();
    for (const log of cashLogs) {
      if (log.closedAt) {
        const d = new Date(log.closedAt);
        const existing = map.get(log.date);
        if (!existing || d.getTime() < existing.getTime()) {
          map.set(log.date, d);
        }
      }
    }

    return Array.from(map.entries())
      .map(([date, closedAt]) => ({ date, closedAt }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  static async isAfterClosing(entryDate: Date | string): Promise<boolean> {
    const dateStr = formatDateIST(entryDate);
    const closedLog = await DailyCashLogModel.findOne({
      date: dateStr,
      isClosed: true,
      closedAt: { $exists: true },
    })
      .select('closedAt')
      .lean();
    if (!closedLog?.closedAt) return false;
    return Date.now() > new Date(closedLog.closedAt).getTime();
  }

  static async checkLockStatus(
    entryDate: Date | string,
    entryCreatedAt?: Date | string
  ): Promise<ILockStatus> {
    const entryDateStr = formatDateIST(entryDate);
    const entryTime = entryCreatedAt
      ? new Date(entryCreatedAt).getTime()
      : new Date(entryDate).getTime();

    const closedRecords = await this.getAllClosedRecords();
    const closingOnDate = closedRecords.find((r) => r.date === entryDateStr);
    const laterClosing = closedRecords.find((r) => r.date > entryDateStr);

    if (closingOnDate) {
      if (entryTime <= closingOnDate.closedAt.getTime()) {
        const timeFormatted = dayjs(closingOnDate.closedAt).tz(TIMEZONE).format('hh:mm A');
        return {
          isLocked: true,
          reason: `Locked: This entry was reconciled in Cash-End Closing on ${entryDateStr} at ${timeFormatted}. Modifying or deleting entries recorded before closing is blocked.`,
          closedAt: closingOnDate.closedAt,
          closingDate: entryDateStr,
        };
      }

      if (laterClosing) {
        const laterTimeFormatted = dayjs(laterClosing.closedAt).tz(TIMEZONE).format('hh:mm A');
        return {
          isLocked: true,
          reason: `Locked: This entry belongs to a past period finalized on ${laterClosing.date} (${laterTimeFormatted}).`,
          closedAt: laterClosing.closedAt,
          closingDate: laterClosing.date,
        };
      }

      return { isLocked: false };
    }

    if (laterClosing) {
      const laterTimeFormatted = dayjs(laterClosing.closedAt).tz(TIMEZONE).format('hh:mm A');
      return {
        isLocked: true,
        reason: `Locked: This entry belongs to a past period prior to Cash-End Closing on ${laterClosing.date} (${laterTimeFormatted}).`,
        closedAt: laterClosing.closedAt,
        closingDate: laterClosing.date,
      };
    }

    return { isLocked: false };
  }

  static async assertNotLocked(entryDate: Date | string, entryCreatedAt?: Date | string) {
    const status = await this.checkLockStatus(entryDate, entryCreatedAt);
    if (status.isLocked) {
      throw ApiError.badRequest(
        status.reason ||
          'This entry is locked after daily closing / reconciliation and cannot be modified or deleted.'
      );
    }
  }

  static async assertCanCreateEntry(targetDate: Date | string) {
    const todayStr = getTodayIST();
    const targetDateStr = formatDateIST(targetDate);

    if (targetDateStr === todayStr) {
      return;
    }

    const closedRecords = await this.getAllClosedRecords();
    const closing = closedRecords.find((r) => r.date === targetDateStr);
    if (closing) {
      throw ApiError.badRequest(
        `Cannot record entries into a past closed day (${targetDateStr}). Cash-End Closing for this date has already been finalized.`
      );
    }

    const laterClosing = closedRecords.find((r) => r.date > targetDateStr);
    if (laterClosing) {
      throw ApiError.badRequest(
        `Cannot record entries into ${targetDateStr}. A subsequent Cash-End Closing on ${laterClosing.date} has already finalized the ledger.`
      );
    }
  }

  static async getLockedEntryIds(
    entries: Array<{ _id?: { toString(): string }; date: Date | string; createdAt?: Date | string }>
  ): Promise<Set<string>> {
    const lockedIds = new Set<string>();
    if (!entries || entries.length === 0) return lockedIds;

    const closings = await this.getAllClosedRecords();
    if (closings.length === 0) return lockedIds;

    const closingMap = new Map<string, { date: string; closedAt: Date }>();
    let maxClosingDate = '';

    for (const c of closings) {
      closingMap.set(c.date, c);
      if (!maxClosingDate || c.date > maxClosingDate) {
        maxClosingDate = c.date;
      }
    }

    for (const entry of entries) {
      const entryId = entry._id?.toString();
      if (!entryId) continue;

      const entryDateStr = formatDateIST(entry.date);
      const entryTime = entry.createdAt
        ? new Date(entry.createdAt).getTime()
        : new Date(entry.date).getTime();

      const sameDayClosing = closingMap.get(entryDateStr);
      if (sameDayClosing) {
        if (entryTime <= sameDayClosing.closedAt.getTime()) {
          lockedIds.add(entryId);
          continue;
        }
        if (maxClosingDate > entryDateStr) {
          lockedIds.add(entryId);
        }
      } else {
        if (maxClosingDate > entryDateStr) {
          lockedIds.add(entryId);
        }
      }
    }

    return lockedIds;
  }
}
