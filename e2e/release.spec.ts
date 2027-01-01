import { expect } from '@playwright/test';
import { NEXT, VERSION, test, btn, cell, ready, setUp, stored, fill } from './site';

test('從 Safari 打開：只看到安裝引導，不能輸入，也不留下資料', async ({ page, site }) => {
  const res = await page.goto(site.url);
  expect(res!.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByRole('heading', { name: '先加到主畫面' })).toBeVisible();
  await expect(page.locator('input,textarea')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);
});

test('正式版從空白開始，沒有範例和測試工具；沒有推播；用手機的日期判斷逾期', async ({ installed: page, site }) => {
  await expect(page.getByRole('heading', { name: '設定你的賓果板' })).toBeVisible();
  await setUp(page);
  await btn(page, '設定').click();
  expect(await page.locator('#app').textContent()).not.toMatch(/測試|範例|模擬|通知/);
  await expect(page.getByText(`版本 ${VERSION}`)).toBeVisible();
  // 測試電腦設在洛杉磯。當地 3/31 23:59 還沒逾期，4/1 00:01 逾期
  await page.clock.setFixedTime(new Date('2027-04-01T06:59:00Z'));
  await page.goto(site.url);
  await expect(page.getByText('今天到期')).toBeVisible();
  await page.clock.setFixedTime(new Date('2027-04-01T07:01:00Z'));
  await page.goto(site.url);
  await expect(page.getByRole('dialog', { name: '目標逾期' })).toContainText('逾期 1 天');
});

test('斷線後仍能打開、記錄，關掉再開資料還在', async ({ installed: page, site }) => {
  await fill(page);
  await ready(page);
  await site.down();
  await page.reload();
  await cell(page, 1).click();
  await btn(page, '記錄 +1').click();
  await expect(page.getByRole('dialog')).toContainText('2 / 5');
  await page.reload();
  await expect(cell(page, 1)).toContainText('2/5');
  await btn(page, '獎勵').click();
  await expect(page.getByAltText('獎勵 1 的圖片')).toBeVisible();
});

test('更新 App：目標、進度、鎖定、獎勵、圖片和色系一個位元都不變', async ({ installed: page, site }) => {
  await fill(page);
  await ready(page);
  await page.evaluate(() => caches.open('not-mine'));
  const before = await stored(page);
  site.dir = NEXT;
  await page.reload();
  await expect(page.getByText('有新版本，資料會保留')).toBeVisible({ timeout: 15_000 });
  await btn(page, '設定').click();
  await expect(page.getByText(`版本 ${VERSION}`)).toBeVisible(); // 還沒按更新前不會突然換掉
  await btn(page, '更新到新版本（資料會保留）').click();
  await expect(page.getByRole('dialog', { name: '更新前先備份' })).toContainText('還沒有備份過');
  await btn(page, '備份好了，現在更新').click();
  await expect(cell(page, 1)).toContainText('1/5', { timeout: 15_000 });
  await btn(page, '設定').click();
  await expect(page.getByText('版本 99.0.0')).toBeVisible();
  expect(await stored(page)).toBe(before);
  const kept = await page.evaluate(() => caches.keys());
  expect(kept).toContain('not-mine');
  expect(kept.filter((k) => k.startsWith('goal-bingo:app:'))).toHaveLength(1); // 舊的程式檔有清掉
  await btn(page, '賓果板').click();
  await cell(page, 4).click();
  await expect(page.getByRole('dialog')).toContainText('已鎖定');
  await site.down(); // 新版也能離線
  await page.reload();
  await expect(cell(page, 1)).toContainText('1/5');
});

test('更新下載到一半失敗：繼續用舊版，資料不變', async ({ installed: page, site }) => {
  await setUp(page);
  await ready(page);
  const before = await stored(page);
  site.dir = NEXT;
  site.missing = /\.css$/;
  await page.reload();
  await page.waitForTimeout(1500);
  await site.down();
  await page.reload();
  await expect(cell(page, 1)).toContainText('0/5');
  await expect(page.getByText('有新版本，資料會保留')).toHaveCount(0);
  await btn(page, '設定').click();
  await expect(page.getByText(`版本 ${VERSION}`)).toBeVisible();
  expect(await stored(page)).toBe(before);
});
