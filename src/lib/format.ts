import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);

const IST = 'Asia/Kolkata';

export function formatINR(amount: number | undefined | null): string {
  const val = Number(amount || 0);
  const abs = Math.abs(val);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${val < 0 ? '-' : ''}₹${formatted}`;
}

export function formatDate(date: string | Date | undefined | null, fmt = 'DD MMM YYYY'): string {
  if (!date) return '—';
  return dayjs(date).tz(IST).format(fmt);
}

export function formatDateTime(date: string | Date | undefined | null): string {
  if (!date) return '—';
  return dayjs(date).tz(IST).format('DD MMM, hh:mm A');
}

export function getTodayISTClient(): string {
  return dayjs().tz(IST).format('YYYY-MM-DD');
}

export function getCurrentMonthISTClient(): string {
  return dayjs().tz(IST).format('YYYY-MM');
}
