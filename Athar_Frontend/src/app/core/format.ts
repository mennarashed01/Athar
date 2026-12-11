const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const monthShort = (m: number) => MONTHS[m];
export const monthLong = (m: number) => MONTHS_LONG[m];

export function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  return Math.round(n).toLocaleString('en-US');
}

export function fmtDec(n: number | null | undefined, d = 1): string {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d });
}

export function fmtMoney(n: number | null | undefined, currency = 'EGP'): string {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  return `${currency} ${fmtInt(n)}`;
}

export function fmtPct(n: number | null | undefined, d = 0): string {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  return n.toFixed(d) + '%';
}

export function fmtSigned(n: number | null | undefined): string {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  const v = Math.round(n * 10) / 10;
  const text = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return (v > 0 ? '+' : '') + text + '%';
}

export function pctChange(cur: number, prior: number | undefined | null): number | null {
  if (prior === undefined || prior === null || !isFinite(prior) || prior === 0) return null;
  return ((cur - prior) / prior) * 100;
}

export function fmtBytes(b: number): string {
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / 1024 / 1024).toFixed(1) + ' MB';
}

export function parseIso(iso: string): { y: number; m: number; d: number } {
  const dayPart = iso.slice(0, 10);
  const [y, m, d] = dayPart.split('-').map(Number);
  return { y: y || 1970, m: (m || 1) - 1, d: d || 1 };
}

export function dayToIso(day: number): string {
  const dt = new Date(day * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type DateFmt = 'DD / MM / YYYY' | 'MM / DD / YYYY' | 'YYYY / MM / DD';

/** Format an ISO day (yyyy-mm-dd) as "1 Dec 2025" style, honoring the user's date format. */
export function fmtDay(iso: string | null | undefined, fmt: DateFmt = 'DD / MM / YYYY'): string {
  if (!iso) return '—';
  const { y, m, d } = parseIso(iso);
  if (fmt === 'MM / DD / YYYY') return `${MONTHS[m]} ${d}, ${y}`;
  if (fmt === 'YYYY / MM / DD') return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return `${d} ${MONTHS[m]} ${y}`;
}

export function fmtMonthYear(iso: string): string {
  const { y, m } = parseIso(iso);
  return `${MONTHS[m]} ${y}`;
}

export function fmtTimestamp(iso: string | null | undefined, tz: string, fmt: DateFmt): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '—';
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: 'numeric', minute: '2-digit', hour12: true,
    }).formatToParts(dt);
  } catch {
    parts = new Intl.DateTimeFormat('en-US', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit', hour12: true,
    }).formatToParts(dt);
  }
  const g = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  const day = `${g('year')}-${g('month')}-${g('day')}`;
  return `${fmtDay(day, fmt)} at ${g('hour')}:${g('minute')} ${g('dayPeriod')}`;
}

export function fmtClock(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(iso));
  }
}
