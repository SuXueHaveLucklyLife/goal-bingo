/** 日期一律用 'YYYY-MM-DD' 字串，可直接比大小。「今天」以手機的時區為準。 */
export const yearStart = (year: number) => `${year}-01-01`;
export const yearEnd = (year: number) => `${year}-12-31`;
export const yearOf = (date: string) => Number(date.slice(0, 4));

const DAY = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');
const toUtc = (date: string) => Date.parse(date + 'T00:00:00Z');
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const localToday = (now: Date = new Date()): string =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

/** 不存在的日期（例如 2/30）回傳 null。 */
export function makeDate(year: number, month: number, day: number): string | null {
  const date = `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
  return isRealDate(date) ? date : null;
}

export function isRealDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = toUtc(date);
  return !Number.isNaN(ms) && fromUtc(ms) === date;
}

export const isInYear = (date: string, year: number) => isRealDate(date) && yearOf(date) === year;

export const addDays = (date: string, days: number) => fromUtc(toUtc(date) + days * DAY);

/** 加一個月；目標月份沒有那一天時取月底（1/31 → 2/28）。 */
export function addOneMonth(date: string): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7)); // 1–12，剛好是下個月的 0 起算索引
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return fromUtc(Date.UTC(y, m, Math.min(Number(date.slice(8)), lastDay)));
}

export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / DAY);

export const later = (a: string, b: string) => (a > b ? a : b);
