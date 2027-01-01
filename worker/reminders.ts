import { DurableObject } from 'cloudflare:workers';
import { dateIn, messageFor, nextSlot, slotTime, type Sync } from './schedule';
import { TEXT } from './text';
import { send } from './webpush';

interface Saved extends Sync {
  /** 下一個要通知的日子 */
  slot: string | null;
  /** 最後一次處理完的日子，同一天不會通知兩次 */
  sentOn: string | null;
  /** Apple 說這個訂閱已經失效，等手機送新的來 */
  gone: boolean;
  tries: number;
  retryAt: number | null;
  testAt: number | null;
}

/** 手機需要知道的結果 */
export interface Answer { next: string | null; gone: boolean }

const MINUTE = 60_000;
export const TEST_DELAY = 10_000;

/** 一支手機一份。到時間由 Cloudflare 的鬧鐘叫醒，不需要手機開著。 */
export class Reminders extends DurableObject<Env> {
  private load = async () => (await this.ctx.storage.get('data')) as Saved | undefined;

  private async save(d: Saved) {
    await this.ctx.storage.put('data', d);
    const times = d.gone ? [] : [d.testAt, d.slot && (d.retryAt ?? slotTime(d.slot, d))].filter((t): t is number => typeof t === 'number');
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAlarm();
  }

  async sync(next: Sync): Promise<Answer> {
    const old = await this.load();
    // 網路延遲時，較舊的內容可能比較晚到
    if (old && next.rev < old.rev) return { next: old.slot, gone: old.gone };
    if (next.key !== this.env.VAPID_PUBLIC_KEY) return { next: null, gone: true };
    const gone = Boolean(old?.gone && old.subscription.endpoint === next.subscription.endpoint);
    const sentOn = old?.sentOn ?? null;
    const slot = nextSlot(next, Date.now(), sentOn, old?.slot);
    const same = slot !== null && slot === old?.slot;
    await this.save({ ...next, slot, sentOn, gone, tries: same ? old.tries : 0, retryAt: same && old.hour === next.hour && old.tz === next.tz ? old.retryAt : null, testAt: old?.testAt ?? null });
    return { next: slot, gone };
  }

  /** 10 秒後寄測試通知，來得及鎖上手機 */
  async test(): Promise<boolean> {
    const d = await this.load();
    if (!d || d.gone) return false;
    await this.save({ ...d, testAt: Date.now() + TEST_DELAY });
    return true;
  }

  async stop() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm() {
    const d = await this.load();
    if (!d || d.gone) return;
    const now = Date.now();
    const testing = d.testAt !== null && now >= d.testAt;
    const due = !testing && d.slot !== null && now >= (d.retryAt ?? slotTime(d.slot, d));
    const slot = d.slot;
    let sent: Awaited<ReturnType<typeof this.push>> | null = null;
    if (testing) {
      const goal = [...d.goals].sort((a, b) => (a.due < b.due ? -1 : 1))[0]?.id;
      sent = await this.push(d, TEXT[d.lang].test, goal, 'test', now);
    } else if (due) {
      const message = dateIn(d.tz, now) === slot ? messageFor(d, slot!) : null; // 過了那天，「明天到期」就不對了
      if (message) sent = await this.push(d, message.body, message.goal, slot!, now);
    }
    // 寄送時手機可能剛好送來新的內容，要改在最新的那份上
    const latest = await this.load();
    if (!latest) return;
    if (sent?.result === 'gone' && latest.subscription.endpoint === d.subscription.endpoint) latest.gone = true;
    if (testing) latest.testAt = null;
    else if (due && sent?.result === 'later') {
      latest.tries++;
      latest.retryAt = now + Math.min(60, 2 ** (latest.tries - 1)) * MINUTE;
    } else if (due) {
      // 失效時不算通知過，換新的訂閱後，當天還能補寄
      if (!latest.gone) latest.sentOn = slot;
      latest.tries = 0;
      latest.retryAt = null;
      if (!latest.gone) latest.slot = nextSlot(latest, now, latest.sentOn);
    }
    await this.save(latest);
  }

  private async push(d: Saved, body: string, goal: string | undefined, tag: string, now: number) {
    const site = this.env.SITE.replace(/\/+$/, '');
    const navigate = site + '/' + (goal ? '?goal=' + goal : '');
    // 8030 是「宣告式推播」：iPhone 直接顯示並打開網址，不必先叫醒 App。舊系統由 sw.js 顯示同一份內容
    const sent = await send(d.subscription, { web_push: 8030, notification: { title: 'Goal Bingo', body, navigate, tag: 'goal-bingo-' + tag, lang: d.lang === 'zh' ? 'zh-Hant' : 'en' } }, { pub: this.env.VAPID_PUBLIC_KEY, d: this.env.VAPID_PRIVATE_KEY, site }, now);
    // 只記結果，不記網址、目標編號或內容
    (sent.result === 'ok' ? console.log : console.error)(JSON.stringify({ message: 'push', kind: tag === 'test' ? 'test' : 'due', result: sent.result, status: sent.status, reason: sent.reason }));
    return sent;
  }
}
