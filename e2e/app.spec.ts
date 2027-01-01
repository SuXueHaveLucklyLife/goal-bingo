import { chromium, expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { clearAll } from './site';

const ASK = '完成後就不能再更改，確定完成了嗎？';
const cell = (page: Page, i: number) => page.locator(`.board [data-cell="${i}"]`);
const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });
const later = (page: Page) => btn(page, '先關閉，下次再提醒我').click();
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: '主選單' }).getByRole('button', { name }).click();

async function start(page: Page) {
  await page.goto('/#example');
  await expect(dialog(page, '目標逾期')).toBeVisible();
}
async function finish(page: Page, i: number) {
  await cell(page, i).click();
  await btn(page, /^(標記完成|記錄 \+1)$/).click();
  await btn(page, '確定完成').click();
}

// 範例的年份跟著今天，固定時間才不會明年就測不過
test.beforeEach(({ page }) => page.clock.setFixedTime(new Date('2027-03-31T18:00:00Z')));

test('標明是範例，句子照自己的換行顯示，沒有左右捲動', async ({ page }) => {
  await start(page);
  await expect(page.locator('.example-banner')).toHaveText('範例資料｜模擬日期 2027/5/20');
  await later(page);
  expect(await page.locator('h1').textContent()).toBe('慢慢來，也會走到。');
  await expect(cell(page, 8)).toContainText('延1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('連成一條線：先確認，選「還沒」不變，確定後揭曉並鎖定', async ({ page }) => {
  await start(page);
  await later(page);
  await cell(page, 3).click();
  await btn(page, '標記完成').click();
  await expect(page.getByRole('heading', { name: ASK })).toBeVisible();
  await btn(page, '還沒').click();
  await expect(dialog(page, '目標內容')).toContainText('0 / 1');
  await btn(page, '標記完成').click();
  await btn(page, '確定完成').click();
  await expect(dialog(page, '連線獎勵')).toContainText('第 1 橫排連線了');
  await page.reload(); // 揭曉途中關掉，再開仍會回到揭曉
  await expect(dialog(page, '連線獎勵')).toContainText('第 1 橫排連線了');
  await btn(page, '收下，之後兌換').click();
  await later(page);
  await expect(page.locator('.stats')).toContainText('連線 1/10');
  await cell(page, 3).click();
  await expect(dialog(page, '目標內容')).toContainText('2027/5/20 完成，已鎖定');
  for (const name of ['減少一次', '標記完成', '修改', '延期', '換目標']) await expect(btn(page, name)).toHaveCount(0);
});

test('一次連成多條線會逐一揭曉，獎勵頁列出兌換狀態', async ({ page }) => {
  await start(page);
  await later(page);
  await finish(page, 3);
  await btn(page, '收下，之後兌換').click();
  await finish(page, 15);
  for (const [line, pick] of [['第 4 橫排', '收下，之後兌換'], ['第 4 直排', '已經兌換了'], ['左上到右下斜線', '收下，之後兌換']] as const) {
    await expect(dialog(page, '連線獎勵')).toContainText(line + '連線了');
    await btn(page, pick).click();
  }
  await expect(dialog(page, '連線獎勵')).toHaveCount(0);
  await tab(page, '獎勵');
  const won = page.getByRole('region', { name: '已獲得' });
  await expect(btn(page, '兌換')).toHaveCount(3);
  await expect(won.getByRole('button', { name: '已兌換' })).toHaveCount(1);
  await expect(page.locator('.slot input:disabled')).toHaveCount(4);
});

test('逾期一次處理一個：延期、換成「每週」目標、下次開啟再提醒', async ({ page }) => {
  await start(page);
  await expect(dialog(page, '目標逾期')).toContainText('聽 3 場講座');
  await later(page);
  await expect(dialog(page, '目標逾期')).toHaveCount(0);
  await page.reload();
  await btn(page, '延期').click();
  await expect(btn(page, '確認延期')).toBeDisabled();
  await btn(page, '延 1 週').click();
  await expect(page.getByLabel('新期限')).toHaveValue('2027-05-27');
  await btn(page, '確認延期').click();

  await expect(dialog(page, '目標逾期')).toContainText('寫信給自己');
  await btn(page, '換一個目標').click();
  await page.getByLabel('目標名稱').fill('每週運動 3 次');
  await page.getByLabel('期限', { exact: true }).fill('2027-12-31');
  await expect(page.getByLabel('總共幾次')).toHaveValue('');
  await expect(btn(page, '換成這個')).toBeDisabled();
  await btn(page, '用建議的 96 次').click();
  await page.getByLabel('總共幾次').fill('80');
  await btn(page, '換成這個').click();
  await expect(cell(page, 6)).toContainText('5/27 延1');
  await expect(cell(page, 9)).toContainText('0/80');
  await cell(page, 9).click();
  await expect(dialog(page, '目標內容')).toContainText('換掉「寫信給自己」');
});

test('「忘了記錄」也要確認；選「還沒」回到逾期通知', async ({ page }) => {
  await start(page);
  await btn(page, '其實已經完成，忘了記錄').click();
  await expect(page.getByRole('heading', { name: ASK })).toBeVisible();
  await btn(page, '還沒').click();
  await expect(dialog(page, '目標逾期')).toContainText('目前 1 / 3');
  await btn(page, '其實已經完成，忘了記錄').click();
  await btn(page, '確定完成').click();
  await expect(cell(page, 6)).toContainText('完成');
});

test('未完成可以 −1；把次數改小會完成時要確認', async ({ page }) => {
  await start(page);
  await later(page);
  await cell(page, 8).click();
  await btn(page, '減少一次').click();
  await expect(dialog(page, '目標內容')).toContainText('79 / 200');
  await btn(page, '修改').click();
  await page.getByLabel('總共幾次').fill('79');
  await btn(page, '儲存修改').click();
  await btn(page, '還沒').click();
  await expect(cell(page, 8)).toContainText('79/200');
  await page.getByLabel('總共幾次').fill('150');
  await btn(page, '儲存修改').click();
  await expect(dialog(page, '目標內容')).toContainText('2027/5/20 修改次數：原本 200 次，改成 150 次');
  await btn(page, '修改').click();
  await page.getByLabel('總共幾次').fill('50');
  await btn(page, '儲存修改').click();
  await btn(page, '確定完成').click();
  await expect(cell(page, 8)).toContainText('完成');
  await cell(page, 8).click(); // 鎖定後仍看得到紀錄
  await expect(dialog(page, '目標內容')).toContainText('原本 150 次，改成 50 次');
});

/** 網頁原始碼，加上去掉標籤後的文字：名稱會分段顯示，只看原始碼會漏掉 */
const source = async (page: Page) => {
  const html = await page.locator('#app').innerHTML();
  return html + '\n' + html.replace(/<[^>]+>/g, '');
};

test('獎勵在連線前，任何畫面都看不出哪條線是什麼', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(m.text()));
  await start(page);
  const REWARD = /喝一杯手沖咖啡|看一場電影|吃一頓好的|買一本書|睡到自然醒|一日小旅行|買一束花|按摩一次|換一組新床單|什麼都不做的一天/;
  const LINE = /橫排|直排|斜線/;
  // 檢查整份網頁原始碼，包含看不到的屬性；輸入框的值另外檢查
  const noReward = async (where: string) => {
    const html = await source(page);
    const values = await page.locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value).join());
    expect(html + values, where).not.toMatch(REWARD);
  };
  await noReward('逾期通知');
  await btn(page, '延期').click(); await noReward('延期'); await btn(page, '返回').click();
  await btn(page, '換一個目標').click(); await noReward('換目標'); await btn(page, '返回').click();
  await btn(page, '其實已經完成，忘了記錄').click(); await noReward('確認完成'); await btn(page, '還沒').click();
  await later(page);
  await noReward('賓果板');
  await page.getByRole('button', { name: '12 月' }).click(); await noReward('月份篩選');
  for (const i of [0, 3]) { await cell(page, i).click(); await noReward('目標內容'); if (i) { await btn(page, '修改').click(); await noReward('修改'); await btn(page, '返回').click(); } await btn(page, '關閉').click(); }
  await tab(page, '設定'); await noReward('設定');
  await btn(page, '開始新的一年').click(); await noReward('開始新的一年'); await btn(page, '取消').click();

  // 獎勵頁有自己寫的內容，但不能出現任何線的名稱，重新分配後畫面順序也不變
  await tab(page, '獎勵');
  const slots = () => page.locator('.slot input.field').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  const before = await slots();
  expect(before.filter((v) => REWARD.test(v))).toHaveLength(10);
  expect(await source(page)).not.toMatch(LINE);
  await btn(page, '重新隨機分配還沒連成的線').click();
  await expect(page.getByText('已經重新藏好')).toBeVisible();
  expect(await slots()).toEqual(before);
  expect(await source(page)).not.toMatch(LINE);

  // 連成一條後只透露那一條
  await tab(page, '賓果板');
  await finish(page, 3);
  await expect(dialog(page, '連線獎勵')).toBeVisible();
  expect((await page.locator('#app').evaluate((el) => el.textContent!)).split(REWARD).length - 1).toBe(1);
  expect(logs.join()).not.toMatch(REWARD);
});

test('匯出、清除（可取消）、再匯入：進度、鎖定、獎勵與圖片都回來', async ({ page }) => {
  await start(page);
  await later(page);
  await tab(page, '獎勵');
  await page.getByLabel('獎勵 1 的圖片檔').setInputFiles({
    name: 'a.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
  });
  await expect(page.getByAltText('獎勵 1 的圖片')).toBeVisible();
  await tab(page, '賓果板');
  await finish(page, 3);
  const prize = await page.locator('.prize').textContent();
  await btn(page, '收下，之後兌換').click();

  await tab(page, '設定');
  const downloading = page.waitForEvent('download');
  // 測試環境沒有 iPhone 的分享選單，改走下載
  await btn(page, '匯出備份').click();
  const file = await (await downloading).path();
  expect(await readFile(file, 'utf8')).not.toContain('買一束花');

  await btn(page, '開始新的一年').click();
  await expect(btn(page, '檔案存好了，下一步')).toBeDisabled(); // 之前匯出過也不算，要這次匯出
  await btn(page, '取消').click();
  await tab(page, '賓果板');
  await expect(page.locator('.stats')).toContainText('完成 11/16');
  await clearAll(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: '設定你的賓果板' })).toBeVisible();

  await page.getByLabel('選擇備份檔').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByText('這不是賓果板的備份檔')).toBeVisible();
  await page.getByLabel('選擇備份檔').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: await readFile(file) });
  await expect(dialog(page, '要匯入這份備份嗎？')).toContainText('已完成 11/16 個目標，圖片 1 張');
  await btn(page, '確定匯入').click();
  await later(page);
  await expect(page.locator('.stats')).toContainText('完成 11/16');
  await cell(page, 3).click();
  await expect(dialog(page, '目標內容')).toContainText('已鎖定');
  await expect(btn(page, '減少一次')).toHaveCount(0);
  await btn(page, '關閉').click();
  await tab(page, '獎勵');
  await expect(page.getByRole('region', { name: '已獲得' })).toContainText(prize!);
  await expect(page.getByAltText('獎勵 1 的圖片')).toBeVisible();
});

test('匯入較舊的備份時，提醒哪些完成的目標會變回未完成', async ({ page }) => {
  await start(page);
  await later(page);
  await tab(page, '設定');
  const downloading = page.waitForEvent('download');
  await btn(page, '匯出備份').click();
  const old = await readFile(await (await downloading).path());
  await tab(page, '賓果板');
  await finish(page, 3);
  await btn(page, '收下，之後兌換').click();
  await tab(page, '設定');
  await page.getByLabel('選擇備份檔').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: old });
  await expect(dialog(page, '要匯入這份備份嗎？')).toContainText('現在已完成的 1 個目標');
  await expect(dialog(page, '要匯入這份備份嗎？')).toContainText('路跑一次');
});

test('第一次使用：貼上、確認頻率、調整位置、開始記錄後固定、先連線後填獎勵', async ({ page }) => {
  await start(page);
  await later(page);
  await clearAll(page);
  const lines = Array.from({ length: 15 }, (_, i) => `目標${i + 1}，12/31`);
  const box = page.getByLabel('一行一個，可以一次貼上');
  await box.fill([...lines, '每週運動 3 次，12/31', '多的，12/31'].join('\n'));
  await btn(page, '解析並檢查').click();
  await expect(page.getByRole('alert')).toContainText('請刪掉 1 行');
  await box.fill([...lines, '每週運動 3 次，12/31'].join('\n'));
  await btn(page, '解析並檢查').click();
  await expect(page.getByText('還有 1 個需要填寫或確認')).toBeVisible();
  await expect(btn(page, '下一步：調整位置')).toBeDisabled();
  await page.waitForTimeout(300); // 草稿為了打字順暢，是邊顯示邊存
  await page.reload(); // 填到一半關掉也不會不見
  await btn(page, /^用建議的 \d+ 次$/).click();
  await btn(page, '下一步：調整位置').click();
  await cell(page, 0).click();
  await cell(page, 15).click();
  await expect(cell(page, 0)).toContainText('每週運動');
  await btn(page, '完成設定').click();
  await expect(btn(page, '調整位置')).toBeVisible();
  for (const i of [4, 5, 6, 7]) await finish(page, i);
  await expect(btn(page, '調整位置')).toHaveCount(0);
  await page.getByText('已經連成 1 條線').click();
  await expect(btn(page, '還差 10 個獎勵')).toBeDisabled();
  for (let i = 1; i <= 10; i++) await page.getByLabel(`獎勵 ${i}`, { exact: true }).fill(`禮物${i}`);
  await page.getByLabel('獎勵 10', { exact: true }).blur();
  await btn(page, '隨機藏到 10 條線').click();
  await expect(dialog(page, '連線獎勵')).toContainText('第 2 橫排連線了');
});

test('一進獎勵頁就馬上打字，內容不會被清掉', async ({ page }) => {
  await start(page);
  await later(page);
  const typed = await page.evaluate(async () => {
    const later = window.requestAnimationFrame;
    const tab = [...document.querySelectorAll<HTMLElement>('.tabs button')].find((b) => b.textContent === '獎勵')!;
    tab.click();
    // 畫面一出現就輸入，搶在頁面初始化完成之前
    const input = await new Promise<HTMLInputElement>((done) => {
      const look = () => { const el = document.querySelector<HTMLInputElement>('.slot input.field'); el ? done(el) : queueMicrotask(look); };
      look();
    });
    input.value = '馬上打的字';
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await new Promise((r) => later(() => setTimeout(r, 300)));
    return input.value;
  });
  expect(typed).toBe('馬上打的字');
});

test('年底逾期只剩「就到這裡」和忘了記錄', async ({ page }) => {
  await start(page);
  await later(page);
  await tab(page, '設定');
  await page.getByLabel('模擬日期').fill('2028-01-01');
  await btn(page, '套用日期').click();
  await expect(dialog(page, '目標逾期')).toContainText('6 個要處理');
  await expect(btn(page, '延期')).toHaveCount(0);
  await btn(page, '沒完成，就到這裡').click();
  await expect(dialog(page, '目標逾期')).toContainText('5 個要處理');
});

test('整個瀏覽器關掉再打開，進度還在', async ({}, info) => {
  test.skip(info.project.name !== 'chrome', '只有 Chrome 能在測試中保留同一份使用者資料');
  const open = () => chromium.launchPersistentContext(info.outputPath('profile'), { channel: 'chrome', baseURL: 'http://localhost:5284' });
  let context = await open();
  let page = context.pages()[0]!;
  await page.clock.setFixedTime(new Date('2027-03-31T18:00:00Z'));
  await start(page);
  await later(page);
  await cell(page, 8).click();
  await btn(page, '記錄 +1').click();
  await expect(dialog(page, '目標內容')).toContainText('81 / 200');
  await context.close();
  context = await open();
  page = context.pages()[0]!;
  await page.clock.setFixedTime(new Date('2027-03-31T18:00:00Z'));
  await start(page);
  await expect(cell(page, 8)).toContainText('81/200');
  await context.close();
});
