import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePhone, makeKeys } from './fake-apple';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));
const { Reminders } = await import('../worker/reminders');

/** 假的儲存和鬧鐘，才能快轉時間 */
function start() {
  const data = new Map<string, unknown>();
  let alarm: number | null = null;
  const storage = {
    get: async (k: string) => structuredClone(data.get(k)), put: async (k: string, v: unknown) => void data.set(k, structuredClone(v)), deleteAll: async () => data.clear(),
    setAlarm: async (t: number) => void (alarm = t), deleteAlarm: async () => void (alarm = null),
  };
  const keys = makeKeys(), phone = fakePhone();
  const got: string[] = [];
  let answer = () => 201;
  let during: (() => Promise<unknown>) | null = null;
  vi.stubGlobal('fetch', async (_: string, init: { body: Uint8Array }) => {
    await during?.();
    const status = answer();
    if (status === 201) got.push(new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16) + ' ' + phone.open(Buffer.from(init.body)).notification.body.replace('\n', '／'));
    return new Response(null, { status });
  });
  const box = new Reminders({ storage } as never, { SITE: 'https://site.example', VAPID_PUBLIC_KEY: keys.pub, VAPID_PRIVATE_KEY: keys.d } as never);
  let rev = 0;
  const sync = (dues: string[], over: object = {}) => box.sync({ rev: ++rev, key: keys.pub, subscription: phone.subscription, hour: 9, tz: 'Asia/Taipei', lang: 'zh' as const, kinds: [-7, -1, 1], goals: dues.map((due, i) => ({ id: String(i), due })), ...over });
  /** 快轉到某個台灣時間，途中鬧鐘該響就響 */
  const until = async (t: string) => {
    const end = Date.parse(t + '+08:00');
    for (let n = 0; alarm !== null && alarm <= end; n++) {
      if (n > 500) throw new Error('鬧鐘停不下來');
      vi.setSystemTime(Math.max(Date.now(), alarm));
      alarm = null;
      await box.alarm();
    }
    vi.setSystemTime(end);
  };
  return { box, sync, until, got, phone, set answer(f: () => number) { answer = f; }, set during(f: typeof during) { during = f; }, get alarm() { return alarm; } };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime('2027-05-01T00:00:00+08:00'); vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const LATE = '有 1 個目標逾期了，要延期還是換一個？', DAY = '有 1 個目標明天到期。', WEEK = '有 1 個目標 7 天後到期。';

describe('到時間自動寄', () => {
  it('一整年只在該通知的早上 9 點寄，每天最多一則', async () => {
    const t = start();
    await t.sync(['2027-05-20', '2027-05-26', '2027-12-31']);
    await t.until('2028-02-01T00:00');
    expect(t.got).toEqual([`2027-05-13T09:00 ${WEEK}`, `2027-05-19T09:00 ${DAY}／${WEEK}`, `2027-05-21T09:00 ${LATE}`, `2027-05-25T09:00 ${DAY}`, `2027-05-27T09:00 ${LATE}`, `2027-12-24T09:00 ${WEEK}`, `2027-12-30T09:00 ${DAY}`, '2028-01-01T09:00 有 1 個目標到期了，打開看看結果。']);
    expect(t.alarm).toBeNull();
  });
  it('完成或延期後，原本的通知取消，改照新期限', async () => {
    const t = start();
    await t.sync(['2027-05-20', '2027-05-20']);
    await t.until('2027-05-14T00:00');
    await t.sync(['2027-06-20']);
    await t.until('2027-06-15T00:00');
    expect(t.got).toEqual(['2027-05-13T09:00 有 2 個目標 7 天後到期。', `2027-06-13T09:00 ${WEEK}`]);
  });
  it('改成晚上 8 點；同一天通知過，改時間也不重複', async () => {
    const t = start();
    await t.sync(['2027-05-20'], { hour: 20 });
    await t.until('2027-05-13T20:30');
    await t.sync(['2027-05-20'], { hour: 22 });
    await t.until('2027-05-20T00:00');
    expect(t.got).toEqual([`2027-05-13T20:00 ${WEEK}`, `2027-05-19T22:00 ${DAY}`]);
  });
  it('Apple 暫時不通會重試，成功後只寄一次；一直不通，過了當天就放棄', async () => {
    const t = start();
    let n = 0;
    t.answer = () => (++n < 4 ? 503 : 201);
    await t.sync(['2027-05-20']);
    await t.until('2027-05-14T00:00');
    expect(t.got).toEqual([`2027-05-13T09:07 ${WEEK}`]);
    t.answer = () => 503;
    await t.until('2027-05-20T12:00');
    t.answer = () => 201;
    await t.until('2027-06-01T00:00');
    expect(t.got.slice(1)).toEqual([`2027-05-21T09:00 ${LATE}`]);
  });
  it('重試途中手機送來新內容：那天的通知不會漏，也不會照舊內容寄', async () => {
    const t = start();
    t.answer = () => 503;
    await t.sync(['2027-05-20', '2027-05-20']);
    await t.until('2027-05-13T09:02');
    await t.sync(['2027-05-20']);
    t.answer = () => 201;
    await t.until('2027-05-14T00:00');
    expect(t.got).toEqual([`2027-05-13T09:03 ${WEEK}`]);
  });
  it('寄送的同時手機改了期限：新期限留著，不會被蓋回去', async () => {
    const t = start();
    await t.sync(['2027-05-20']);
    t.during = async () => { t.during = null; await t.sync(['2027-07-20']); };
    await t.until('2027-08-01T00:00');
    expect(t.got).toEqual([`2027-05-13T09:00 ${WEEK}`, `2027-07-13T09:00 ${WEEK}`, `2027-07-19T09:00 ${DAY}`, `2027-07-21T09:00 ${LATE}`]);
  });
  it('訂閱失效就停止，並告訴手機；換新的訂閱後，當天補寄', async () => {
    const t = start();
    t.answer = () => 410;
    await t.sync(['2027-05-20']);
    await t.until('2027-05-13T10:00');
    expect(t.alarm).toBeNull();
    expect(await t.sync(['2027-05-20'])).toMatchObject({ gone: true });
    expect(await t.box.test()).toBe(false);
    t.answer = () => 201;
    expect(await t.sync(['2027-05-20'], { subscription: { ...t.phone.subscription, endpoint: 'https://web.push.apple.com/new' } })).toEqual({ next: '2027-05-13', gone: false });
    await t.until('2027-05-14T00:00');
    expect(t.got).toEqual([`2027-05-13T10:00 ${WEEK}`]);
  });
  it('測試通知不影響正式的通知；關閉後全部停止', async () => {
    const t = start();
    await t.sync(['2027-05-20']);
    await t.until('2027-05-13T08:59:55');
    await t.box.test();
    await t.until('2027-05-14T00:00');
    expect(t.got).toEqual([`2027-05-13T09:00 ${WEEK}`, expect.stringContaining('測試通知')]);
    await t.box.stop();
    expect(t.alarm).toBeNull();
    await t.until('2027-12-31T00:00');
    expect(t.got).toHaveLength(2);
  });
});
