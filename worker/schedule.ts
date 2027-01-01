import { addDays, isRealDate, yearOf } from '../src/domain/dates';
import type { Lang } from '../src/i18n/lang';
import { TEXT } from './text';

/** 從期限算起第幾天通知：前 7 天、前 1 天、逾期第一天 */
export const KINDS = [-7, -1, 1] as const;
export type Kind = (typeof KINDS)[number];

export interface DueGoal { id: string; due: string }
/** tz：手機的時區，例如 Asia/Taipei */
export interface Plan { hour: number; tz: string; lang: Lang; kinds: Kind[]; goals: DueGoal[] }
export interface Subscription { endpoint: string; p256dh: string; auth: string }
/** 手機送來的全部內容。沒有名稱、進度、分類或獎勵 */
export interface Sync extends Plan { rev: number; key: string; subscription: Subscription }

const clocks = new Map<string, Intl.DateTimeFormat>();
/** 某個時區當下比 UTC 快多少。會跟著夏令時間變。 */
function offset(ms: number, tz: string): number {
  let clock = clocks.get(tz);
  if (!clock) {
    clock = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    clocks.set(tz, clock);
  }
  const p = Object.fromEntries(clock.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** 那個時區的今天 */
export const dateIn = (tz: string, now: number) => new Date(now + offset(now, tz)).toISOString().slice(0, 10);

/** 那個時區某天某點。算兩次，才能處理剛好換夏令時間的日子 */
export function slotTime(date: string, { hour, tz }: Pick<Plan, 'hour' | 'tz'>): number {
  const wall = Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00Z`);
  return wall - offset(wall - offset(wall, tz), tz);
}

/** 下一個要通知的日子。已經通知過的那天（含）以前都不再通知。 */
export function nextSlot(plan: Plan, now: number, sentOn: string | null, pending: string | null = null): string | null {
  const days = plan.goals.flatMap((g) => plan.kinds.map((k) => addDays(g.due, k)));
  return days.filter((d) => d > (sentOn ?? '') && (slotTime(d, plan) > now || (d === pending && d === dateIn(plan.tz, now)))).sort()[0] ?? null;
}

export interface Message { body: string; goal: string }

/** 同一天的全部合併成一則，最急的放前面。沒有要說的回傳 null。 */
export function messageFor(plan: Plan, date: string): Message | null {
  const on = (k: Kind) => (plan.kinds.includes(k) ? plan.goals.filter((g) => addDays(g.due, k) === date) : []);
  const late = on(1), day = on(-1), week = on(-7);
  const first = [...late, ...day, ...week][0];
  if (!first) return null;
  const say = TEXT[plan.lang];
  const body = [
    // 跨年後不能再延期，所以說法不同
    late.length && (yearOf(date) === yearOf(late[0]!.due) ? say.late : say.over)(late.length),
    day.length && say.day(day.length),
    week.length && say.week(week.length),
  ].filter(Boolean).join('\n');
  return { body, goal: first.id };
}

const exactly = (o: unknown, keys: string[]): o is Record<string, unknown> =>
  typeof o === 'object' && o !== null && !Array.isArray(o) && Object.keys(o).sort().join() === keys.sort().join();
const key = (v: unknown, length: number): v is string => typeof v === 'string' && v.length === length && /^[\w-]+$/.test(v);

/** 真的時區名稱才收，不能用來夾帶文字 */
function isZone(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 50 || !/^[\w+/-]+$/.test(v)) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: v }); return true; } catch { return false; }
}

/** 只收規定的欄位，多一個都不收，所以目標內容不可能存進後端。通知也只能寄到 Apple。 */
export function readSync(x: unknown): Sync | null {
  if (!exactly(x, ['rev', 'key', 'subscription', 'hour', 'tz', 'lang', 'kinds', 'goals'])) return null;
  const { rev, subscription: s, hour, kinds, goals } = x;
  if (!Number.isSafeInteger(rev) || !key(x.key, 87) || !Number.isInteger(hour) || (hour as number) < 0 || (hour as number) > 23) return null;
  if (!isZone(x.tz) || (x.lang !== 'zh' && x.lang !== 'en')) return null;
  if (!Array.isArray(kinds) || new Set(kinds).size !== kinds.length || !kinds.every((k) => KINDS.includes(k))) return null;
  if (!Array.isArray(goals) || goals.length > 16 || !goals.every((g) => exactly(g, ['id', 'due']) && typeof g.id === 'string' && /^[0-9a-f-]{36}$/.test(g.id) && typeof g.due === 'string' && isRealDate(g.due))) return null;
  if (!exactly(s, ['endpoint', 'p256dh', 'auth']) || !key(s.p256dh, 87) || !key(s.auth, 22)) return null;
  if (typeof s.endpoint !== 'string' || s.endpoint.length > 1000 || !URL.canParse(s.endpoint)) return null;
  const url = new URL(s.endpoint);
  if (url.protocol !== 'https:' || url.port || url.username || !url.hostname.endsWith('.push.apple.com')) return null;
  return x as unknown as Sync;
}
