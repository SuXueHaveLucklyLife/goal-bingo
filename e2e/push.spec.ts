import { expect, type Page } from '@playwright/test';
import { fakePhone, startBackend } from '../tests/fake-apple';
import { btn, cell, PUSH, PUSH_NEXT, ready, setUp, stored, test as base } from './site';

/** 手機端＋真的後端程式。電腦收不到 Apple 的通知，所以訂閱和權限用假的，實際收到要在 iPhone 確認 */
type Back = Awaited<ReturnType<typeof startBackend>>;
const test = base.extend<{ phone: ReturnType<typeof fakePhone> }, { back: Back }>({
  back: [async ({}, use) => { const back = await startBackend(); await use(back); await back.mf.dispose(); }, { scope: 'worker' }],
  phone: async ({ site, back, context }, use) => {
    const phone = fakePhone();
    site.api = back.call as never;
    await context.addInitScript(({ s, pub }) => {
      const w = window as unknown as { allow: string; PushManager: unknown; Notification: unknown };
      w.allow = localStorage.getItem('test-allow') ?? 'granted';
      const bytes = (t: string) => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
      const sub = () => ({ endpoint: s.endpoint + (localStorage.getItem('test-sub') ?? ''), options: { applicationServerKey: bytes(pub).buffer }, toJSON: () => ({ keys: { p256dh: s.p256dh, auth: s.auth } }), unsubscribe: async () => { localStorage.removeItem('test-sub'); return true; } });
      const manager = {
        getSubscription: async () => (localStorage.getItem('test-sub') === null ? null : sub()),
        subscribe: async () => { localStorage.setItem('test-sub', '-' + Math.random().toString(36).slice(2)); return sub(); },
      };
      w.PushManager = class {};
      Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', { configurable: true, get: () => manager });
      const perm = () => localStorage.getItem('test-perm') ?? 'default';
      w.Notification = class { static get permission() { return perm(); } static async requestPermission() { localStorage.setItem('test-perm', localStorage.getItem('test-allow') ?? 'granted'); return perm(); } };
    }, { s: phone.subscription, pub: back.keys.pub });
    await use(phone);
  },
});

test.use({ build: PUSH });

const card = (page: Page) => page.getByRole('region', { name: '到期通知' });
/** 每次送到後端的內容 */
const watch = (page: Page) => {
  const sent: { method: string; body: string }[] = [];
  page.on('requestfinished', (r) => { if (r.url().includes('/api/reminders')) sent.push({ method: r.method(), body: r.postData() ?? '' }); });
  return sent;
};
const goalIds = async (page: Page) => (JSON.parse(await stored(page)) as { doc: { state: { goals: { id: string }[] } } }).doc.state.goals.map((g) => g.id);

test('開啟通知、只送編號和期限；完成後更新；斷線先留著，連上補送；關閉後刪除', async ({ phone, installed: page, site, back }) => {
  test.slow();
  void phone;
  const sent = watch(page);
  await setUp(page);
  await ready(page);
  await btn(page, '開啟').click(); // 賓果板上的詢問
  await expect(page.getByText('快到期時要通知你嗎？')).toHaveCount(0);
  await btn(page, '設定').click();
  await expect(card(page)).toContainText('下次通知：2027/3/24 9:00'); // 後端用真正的今天計算，不受畫面的假日期影響
  const ids = await goalIds(page);
  const first = JSON.parse(sent.at(-1)!.body);
  expect(Object.keys(first).sort()).toEqual(['goals', 'hour', 'key', 'kinds', 'lang', 'rev', 'subscription', 'tz']);
  expect(first.goals).toEqual(ids.map((id, i) => ({ id, due: i ? '2027-12-31' : '2027-03-31' })));

  expect([first.tz, first.lang]).toEqual(['America/Los_Angeles', 'zh']);

  const n = sent.length;
  await btn(page, '賓果板').click();
  await cell(page, 1).click();
  await btn(page, '記錄 +1').click(); // 進度改變，期限沒變，不用送
  await btn(page, '關閉').click();
  await page.waitForTimeout(300);
  expect(sent).toHaveLength(n);
  await cell(page, 0).click();
  await btn(page, '標記完成').click();
  await btn(page, '確定完成').click();
  await expect.poll(() => sent.length).toBe(n + 1);
  expect(JSON.parse(sent.at(-1)!.body).goals).toHaveLength(15);
  await btn(page, '設定').click();
  await expect(card(page)).toContainText('下次通知：2027/12/24 9:00');

  await page.getByLabel('通知時間', { exact: true }).selectOption('20');
  await expect(card(page)).toContainText('下次通知：2027/12/24 20:00');
  await card(page).getByRole('button', { name: '到期前 7 天' }).click();
  await expect(card(page)).toContainText('下次通知：2027/12/30 20:00');

  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 375, height: 812 });
    await card(page).scrollIntoViewIfNeeded();
    await card(page).screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-push.png` });
  }

  // 斷線時完成一個：先留著，關掉再開也記得，連上後補送
  await site.down();
  await btn(page, '賓果板').click();
  await cell(page, 2).click();
  await btn(page, '標記完成').click();
  await btn(page, '確定完成').click();
  await btn(page, '設定').click();
  await expect(card(page)).toContainText('有變動還沒送出');
  await page.reload();
  await btn(page, '設定').click();
  await expect(card(page)).toContainText('有變動還沒送出');
  await expect(btn(page, '傳一則測試通知')).toBeDisabled();
  await site.up();
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect(card(page)).toContainText('下次通知：2027/12/30 20:00');
  expect(JSON.parse(sent.at(-1)!.body)).toMatchObject({ hour: 20, kinds: [-1, 1] });
  expect(JSON.parse(sent.at(-1)!.body).goals).toHaveLength(14);
  for (const s of sent) expect(s.body).not.toMatch(/目標|讀書|月底/);

  // 測試通知真的寄出，點開會看到最近到期的目標
  const before = back.pushes.length;
  await btn(page, '傳一則測試通知').click();
  await expect(page.getByRole('status').filter({ hasText: '10 秒後送出' })).toBeVisible();
  await expect.poll(() => back.pushes.length, { timeout: 20_000 }).toBeGreaterThan(before);
  const mine = back.pushes.find((p) => p.url.startsWith(phone.subscription.endpoint))!;
  const link = new URL(phone.open(mine.body).notification.navigate);
  await page.goto(site.url.slice(0, -1) + link.pathname + link.search);
  await expect(page.getByRole('dialog', { name: '目標內容' })).toContainText('1 / 5');
  expect(new URL(page.url()).search).toBe(''); // 重新整理不會再跳一次
  await btn(page, '關閉').click();

  await btn(page, '設定').click();
  await btn(page, '關閉通知').click();
  await expect(btn(page, '開啟通知')).toBeVisible();
  await expect.poll(() => sent.at(-1)!.method).toBe('DELETE');
});

test('不允許通知時說明怎麼打開；按「不用」不再詢問', async ({ phone, installed: page }) => {
  void phone;
  await page.evaluate(() => localStorage.setItem('test-allow', 'denied'));
  await setUp(page);
  await btn(page, '不用').click();
  await expect(page.getByText('快到期時要通知你嗎？')).toHaveCount(0);
  await page.reload();
  await expect(cell(page, 1)).toBeVisible();
  await expect(page.getByText('快到期時要通知你嗎？')).toHaveCount(0);
  await btn(page, '設定').click();
  await btn(page, '開啟通知').click();
  await expect(card(page)).toContainText('iPhone 沒有允許通知');
});

test('點逾期通知直接進入處理畫面；App 開著時收到點擊訊息也會', async ({ phone, installed: page, site }) => {
  void phone;
  await setUp(page);
  await ready(page);
  const ids = await goalIds(page);
  await cell(page, 1).click(); // 開始記錄，才會有延期和換目標
  await btn(page, '記錄 +1').click();
  await btn(page, '關閉').click();
  await page.evaluate((id) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { open: '/?goal=' + id } })), ids[3]!);
  await expect(page.getByRole('dialog', { name: '目標內容' })).toContainText('目標4');
  await page.clock.setFixedTime(new Date('2027-04-01T18:00:00Z'));
  await page.goto(site.url + '?goal=' + ids[0]);
  await expect(page.getByRole('dialog', { name: '目標逾期' })).toContainText('月底前完成');
  await btn(page, '換一個目標').click();
  await page.getByLabel('目標名稱').fill('新的目標');
  await page.getByLabel('期限', { exact: true }).fill('2027-12-31');
  await btn(page, '換成這個').click();
  await expect(cell(page, 0)).toContainText('新的目標');
  await page.goto(site.url + '?goal=' + ids[0]); // 舊通知指到已經換掉的目標
  await expect(cell(page, 0)).toContainText('新的目標');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('更新後通知設定還在；改成英文會告訴後端，之後的通知用英文', async ({ phone, installed: page, site, back }) => {
  test.slow();
  const sent = watch(page);
  await setUp(page);
  await ready(page);
  await btn(page, '設定').click();
  await btn(page, '開啟通知').click();
  await expect(card(page)).toContainText('下次通知：2027/3/24 9:00');
  const before = await stored(page);
  site.dir = PUSH_NEXT;
  await page.reload();
  await expect(page.getByText('有新版本，資料會保留')).toBeVisible({ timeout: 15_000 });
  await btn(page, '更新').click();
  await btn(page, '備份好了，現在更新').click();
  await expect(page.getByText('有新版本，資料會保留')).toHaveCount(0, { timeout: 15_000 });
  await expect(cell(page, 1)).toContainText('0/5');
  expect(await stored(page)).toBe(before);
  await btn(page, '設定').click();
  await expect(card(page)).toContainText('下次通知：2027/3/24 9:00');
  await page.getByRole('combobox', { name: '語言 Language' }).selectOption('en');
  await expect(page.getByRole('region', { name: 'Due date reminders' })).toContainText('Next reminder: Mar 24, 2027, 9:00 AM');
  await expect.poll(() => JSON.parse(sent.at(-1)!.body).lang).toBe('en');
  const count = back.pushes.length;
  await btn(page, 'Send a test reminder').click();
  await expect.poll(() => back.pushes.length, { timeout: 20_000 }).toBeGreaterThan(count);
  const mine = back.pushes.find((p) => p.url.startsWith(phone.subscription.endpoint))!;
  expect(JSON.stringify(phone.open(mine.body).notification)).not.toMatch(/[\u4e00-\u9fff]/);
});
