import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.tz.setDefault('Asia/Kolkata');

export const TIMEZONE = 'Asia/Kolkata';

export const getDayjs = () => dayjs;

export const getTodayIST = (): string => dayjs().tz(TIMEZONE).format('YYYY-MM-DD');

export const getCurrentMonthIST = (): string => dayjs().tz(TIMEZONE).format('YYYY-MM');

export const formatDateIST = (date: Date | string): string =>
  dayjs(date).tz(TIMEZONE).format('YYYY-MM-DD');

export const getStartOfDayIST = (dateStr: string): Date =>
  dayjs.tz(dateStr, TIMEZONE).startOf('day').toDate();

export const getEndOfDayIST = (dateStr: string): Date =>
  dayjs.tz(dateStr, TIMEZONE).endOf('day').toDate();

export const parseEntryDate = (dateInput?: string | Date): Date => {
  if (!dateInput) return new Date();
  if (dateInput instanceof Date) return dateInput;
  const trimmed = dateInput.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const today = getTodayIST();
    if (trimmed === today) {
      return new Date();
    }
    return dayjs.tz(trimmed, TIMEZONE).hour(12).minute(0).second(0).toDate();
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
};
