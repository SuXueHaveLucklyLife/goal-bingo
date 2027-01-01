import { expect, type Page } from '@playwright/test';
import { begin, btn, cell, DEMO, PUSH, setUp, stored, test } from './site';

const DAY = new Date('2027-03-31T18:00:00Z');
const dbs = (page: Page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort());
const HAN = /[\u4e00-\u9fff]/;
/** 看得到的文字、提示文字和給螢幕閱讀器的名稱 */
const words = (page: Page) => page.evaluate(() => [
  document.querySelector<HTMLElement>('#app')!.innerText,
  ...[...document.querySelectorAll('#app *')].flatMap((e) => [e.getAttribute('aria-label') ?? '', e.getAttribute('placeholder') ?? '']),
].join('\n').replaceAll('繁體中文', '').replaceAll('Language 語言', ''));
/** 375 寬的畫面：沒有左右捲動，按鈕文字沒有被切掉，格子裡的字沒有超出 */
const fits = async (page: Page, where: string) => {
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push('可以左右捲動');
    for (const el of document.querySelectorAll<HTMLElement>('#app button, #app a, #app label, #app h1, #app h2, #app p')) {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('.track')) continue;
      if (r.left < -0.5 || r.right > innerWidth + 0.5) out.push('超出畫面 ' + el.textContent);
      if (el.matches('button,a') && !el.matches('.cell') && el.scrollWidth > el.clientWidth + 1) out.push('按鈕文字太長 ' + el.textContent);
    }
    for (const el of document.querySelectorAll<HTMLElement>('.board .cell')) {
      const box = el.getBoundingClientRect();
      for (const c of el.querySelectorAll('.cell-name,.cell-meta>*,.cell-due')) { const r = c.getBoundingClientRect(); if (r.left < box.left + 1 || r.right > box.right - 1 || r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5) out.push('超出格子 ' + el.textContent); }
      const name = el.querySelector<HTMLElement>('.cell-name');
      if (name && name.scrollHeight > name.clientHeight + 4) out.push('名稱被切掉 ' + name.textContent);
    }
    for (const two of document.querySelectorAll('.two')) {
      const [a, b] = [...two.querySelectorAll('.field')].map((f) => f.getBoundingClientRect().top);
      if (b !== undefined && Math.abs(a! - b) > 0.5) out.push('次數和期限沒對齊');
    }
    return [...new Set(out)];
  });
  expect(bad, where).toEqual([]);
};

test.describe('試玩網站', () => {
  test.use({ build: DEMO });
  test.beforeEach(({ page }) => page.clock.setFixedTime(DAY));

  test('兩個入口；範例和自己的資料分開；不碰同網域的其他作品', async ({ page, site }) => {
    const origin = new URL(site.url).origin;
    await page.goto(origin + '/other/');
    await page.evaluate(async () => { localStorage.setItem('theirs', '1'); await caches.open('bingo'); await new Promise((r) => { indexedDB.open('bingo').onsuccess = r; }); });
    await page.goto(site.url);
    await expect(page.getByRole('heading', { name: '你的資料只存在這台裝置' })).toBeVisible();
    await page.getByRole('link', { name: '看範例' }).click();
    await expect(page.locator('.example-banner')).toBeVisible();
    await btn(page, '先關閉，下次再提醒我').click();
    await cell(page, 8).click();
    await btn(page, '記錄 +1').click();
    await expect(page.getByRole('dialog')).toContainText('81 / 200');
    await btn(page, '關閉').click();
    const example = await stored(page, 'goal-bingo-example');
    await btn(page, '設定').click();
    await page.getByRole('link', { name: '回到開始頁' }).click();

    await page.getByRole('link', { name: '建立自己的賓果板' }).click();
    await expect(page.locator('.example-banner')).toHaveCount(0);
    await setUp(page);
    await btn(page, '設定').click();
    await expect(page.getByRole('region', { name: '範例工具' })).toHaveCount(0);
    expect(await page.locator('#app').textContent()).not.toContain('通知');
    await expect(page.getByText('沒有網路也可以使用')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('link', { name: '回到開始頁' }).click();
    await expect(page.getByRole('link', { name: '打開我的賓果板' })).toBeVisible();

    const mine = await stored(page);
    await page.getByRole('link', { name: '看範例' }).click();
    await btn(page, '先關閉，下次再提醒我').click();
    await expect(cell(page, 8)).toContainText('81/200');
    expect(await stored(page, 'goal-bingo-example')).toBe(example);
    await btn(page, '設定').click();
    await btn(page, '重新開始範例').click();
    await expect(page.getByText('範例已經重新開始')).toBeVisible();
    expect(await stored(page)).toBe(mine);

    // 名稱都有 goal-bingo，別人的都還在；離線功能只管自己的資料夾
    expect(await dbs(page)).toEqual(['bingo', 'goal-bingo', 'goal-bingo-example']);
    expect(await page.evaluate(() => caches.keys())).toEqual(expect.arrayContaining(['bingo', expect.stringMatching(/^goal-bingo:app:\/goal-bingo\/:/)]));
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('goal-bingo:')))).toEqual(['theirs']);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => new URL(r.scope).pathname))).toEqual(['/goal-bingo/']);
    await page.goto(origin + '/other/');
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
  });

  test('從主畫面打開：建立過自己的賓果板就直接進去，離線也可以', async ({ page, site }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await page.goto(site.url);
    await page.getByRole('link', { name: '建立自己的賓果板' }).click();
    await setUp(page);
    await btn(page, '設定').click();
    await expect(page.getByText('沒有網路也可以使用')).toBeVisible({ timeout: 15_000 });
    await site.down();
    await page.goto(site.url);
    await expect(cell(page, 1)).toContainText('0/5');
  });

  test('切換語言：介面、分類和範例一起換，重開後記得，進度不變', async ({ page, site }) => {
    await page.goto(site.url + '#example');
    await btn(page, '先關閉，下次再提醒我').click();
    await cell(page, 0).click();
    await btn(page, '關閉').click();
    await btn(page, '設定').click();
    await page.getByRole('combobox', { name: '語言 Language' }).selectOption('en');
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await btn(page, 'Board').click();
    await expect(page.locator('h1')).toHaveText('Slow is fine.Keep going.');
    await expect(cell(page, 8)).toContainText('Sleep early 200 days');
    await expect(cell(page, 8)).toContainText('80/200');
    await expect(cell(page, 8)).toContainText('Health');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Goal overdue' })).toBeVisible();
    await btn(page, 'Close and remind me next time').click();
    await btn(page, 'Settings').click();
    await page.getByRole('combobox', { name: 'Language 語言' }).selectOption('auto'); // 測試手機是中文
    await expect(page.getByRole('heading', { name: '設定', exact: true })).toBeVisible();
  });

  test.describe('英文手機', () => {
    test.use({ locale: 'en-US', viewport: { width: 375, height: 812 } });

    test('每一頁都是英文、不超出畫面', async ({ page, site }) => {
      test.slow();
      const look = async (where: string) => { expect(await words(page), where).not.toMatch(HAN); await fits(page, where); };
      await page.goto(site.url);
      await expect(btn(page, '繁體中文')).toBeVisible();
      await look('開始頁');
      await page.getByRole('link', { name: 'See an example' }).click();
      await expect(page.getByRole('dialog', { name: 'Goal overdue' })).toBeVisible();
      await look('逾期');
      await btn(page, 'Extend').click(); await look('延期'); await btn(page, 'Back').click();
      await btn(page, 'Replace it').click(); await look('換目標'); await btn(page, 'Back').click();
      await btn(page, 'Close and remind me next time').click();
      await look('賓果板');
      await btn(page, 'Switch to view by category').click(); await look('賓果板，分類');
      await cell(page, 3).click(); await look('目標內容');
      await btn(page, 'Edit').click(); await look('修改'); await btn(page, 'Back').click();
      await btn(page, 'Mark as done').click(); await look('確認完成');
      await btn(page, 'Yes, it’s done').click();
      await expect(page.getByRole('dialog', { name: 'Line reward' })).toContainText('Row 1 complete! Your reward:');
      await look('揭曉');
      await btn(page, 'Keep it for later').click();
      await btn(page, 'Rewards').click(); await look('獎勵');
      await btn(page, 'Settings').click(); await look('設定');
      await btn(page, 'Start a new year').click(); await look('新的一年');
    });

    test('第一次設定：貼上英文、確認日期、沒有句子時顯示一般標題', async ({ page, site }) => {
      await page.goto(site.url + '#mine');
      await expect(page.getByLabel('A quote to keep at the top')).toHaveValue('');
      await fits(page, '年份和句子');
      await btn(page, 'Next: write your goals').click();
      await fits(page, '貼上');
      const lines = ['Health | Run 100 times, 12/31', 'Call grandma, 5/6', 'Stretch 3 times a week, 12/31', ...Array.from({ length: 13 }, (_, i) => `Goal ${i + 4}, Nov 30`)];
      await page.getByLabel('One goal per line. You can paste them all at once').fill(lines.join('\n'));
      await btn(page, 'Read and check').click();
      await expect(page.getByText('1 goal still needs your input')).toBeVisible();
      await expect(page.getByText('Please check that every due date is right.')).toBeVisible();
      const second = page.getByRole('region', { name: 'Goal 2', exact: true });
      await expect(second).toContainText('“5/6” was read as May 6. The month comes first.');
      await expect(page.getByRole('region', { name: 'Goal 1', exact: true }).getByLabel('How many times?')).toHaveValue('100');
      await fits(page, '檢查');
      await second.getByLabel('Due date').fill('2027-06-05'); // 自己改過就不再提醒
      await expect(second).not.toContainText('was read as');
      await btn(page, 'Settings').isVisible().then((v) => expect(v).toBe(false));
      await page.getByRole('button', { name: /^Use \d+ times$/ }).click();
      await btn(page, 'Next: arrange the squares').click();
      await fits(page, '調整位置');
      await btn(page, 'Finish setup').click();
      await expect(page.locator('h1')).toHaveText('2027 Bingo');
      await expect(cell(page, 1)).toContainText('by Jun 5');
      await expect(cell(page, 0)).toContainText('0/100');
      expect(await words(page)).not.toMatch(HAN);
      await fits(page, '賓果板');
    });

    test('很長的英文名稱不會超出格子', async ({ page, site }) => {
      await page.goto(site.url + '#mine');
      await btn(page, 'Next: write your goals').click();
      const long = ['Internationalization certification', 'Spend a whole weekend offline with my family', 'Photography fundamentals course', 'Volunteer at the neighborhood library'];
      await page.getByLabel('One goal per line. You can paste them all at once').fill(Array.from({ length: 16 }, (_, i) => `Learning | ${long[i % 4]} 20 times, 12/31`).join('\n'));
      await btn(page, 'Read and check').click();
      await btn(page, 'Next: arrange the squares').click();
      await btn(page, 'Finish setup').click();
      const out = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.board .cell')].flatMap((c) => {
        const b = c.getBoundingClientRect();
        return [...c.children].some((x) => { const r = x.getBoundingClientRect(); return r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5 || x.scrollWidth > x.clientWidth + 1; }) ? [c.textContent] : [];
      }));
      expect(out).toEqual([]);
    });
  });
});

test('開始新的一年：要先匯出；清空後年份往後，句子和分類留著；舊備份能匯回來', async ({ installed: page }) => {
  await expect(page.getByRole('heading', { name: '設定你的賓果板' })).toBeVisible();
  await expect(page.getByLabel('想放在最上方的一句話')).toHaveValue(''); // 自己建立時是空白的
  await page.getByPlaceholder(/./).first().fill('先走再說\n\n慢慢變好');
  await setUp(page);
  expect(await page.locator('h1 span').allTextContents()).toEqual(['先走再說', '', '慢慢變好']);
  await cell(page, 1).click();
  await btn(page, '記錄 +1').click();
  await btn(page, '關閉').click();
  await btn(page, '設定').click();
  await page.getByLabel('分類「健康」的名稱').fill('運動');
  await page.getByLabel('分類「健康」的名稱').blur();

  await btn(page, '開始新的一年').click();
  const sheet = page.getByRole('dialog', { name: '開始新的一年' });
  await expect(sheet.getByRole('button', { name: '檔案存好了，下一步' })).toBeDisabled();
  const saving = page.waitForEvent('download');
  await sheet.getByRole('button', { name: '匯出備份' }).click();
  const file = await (await saving).path();
  await sheet.getByRole('button', { name: '檔案存好了，下一步' }).click();
  await sheet.getByRole('button', { name: '取消' }).click(); // 最後一步還是可以反悔
  await btn(page, '賓果板').click();
  await expect(cell(page, 1)).toContainText('1/5');

  await btn(page, '設定').click();
  await btn(page, '開始新的一年').click();
  const again = page.waitForEvent('download');
  await sheet.getByRole('button', { name: '匯出備份' }).click();
  await again;
  await sheet.getByRole('button', { name: '檔案存好了，下一步' }).click();
  await sheet.getByRole('button', { name: '確定清空，重新開始' }).click();
  await expect(page.getByLabel('哪一年的目標', { exact: true })).toHaveValue('2028');
  await expect(page.getByPlaceholder(/./).first()).toHaveValue('先走再說\n\n慢慢變好');
  expect(JSON.parse(await stored(page)).doc).toMatchObject({ state: null, year: 2028, categories: expect.arrayContaining([expect.objectContaining({ name: '運動' })]) });

  await page.getByLabel('選擇備份檔').setInputFiles(file);
  await expect(page.getByRole('dialog')).toContainText('2027');
  await btn(page, '確定匯入').click();
  await expect(cell(page, 1)).toContainText('1/5');
});

test('選明年：期限只能在明年，明年以前不算逾期', async ({ installed: page }) => {
  await begin(page, 2028);
  await page.getByLabel('一行一個，可以一次貼上').fill(['早的，1/5', '錯的，2027/12/31', ...Array.from({ length: 14 }, (_, i) => `目標${i + 3}，12/31`)].join('\n'));
  await btn(page, '解析並檢查').click();
  await expect(page.getByText('期限要是 2028 年內的日期')).toBeVisible();
  await page.getByRole('region', { name: '目標 2', exact: true }).getByLabel('期限', { exact: true }).fill('2028-02-29');
  await btn(page, '下一步：調整位置').click();
  await btn(page, '完成設定').click();
  await expect(page.locator('h1')).toHaveText('2028 賓果');
  await expect(cell(page, 1)).toContainText('2/29 前');
});

test('沒設定推播後端：畫面完全沒有通知，也不會連線', async ({ installed: page }) => {
  const calls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) calls.push(r.url()); });
  await setUp(page);
  await expect(page.getByText('快到期時要通知你嗎？')).toHaveCount(0);
  await btn(page, '設定').click();
  expect(await page.locator('#app').textContent()).not.toContain('通知');
  await page.getByRole('combobox', { name: '語言 Language' }).selectOption('en');
  expect(await words(page)).not.toMatch(/reminder|notification/i);
  expect(calls).toEqual([]);
});

test.describe('有推播的安裝說明', () => {
  test.use({ build: PUSH });
  test('多一步開啟通知', async ({ page, site }, info) => {
    test.skip(info.project.name === 'chrome', '電腦上不顯示步驟');
    await page.goto(site.url);
    await expect(page.locator('ol li')).toHaveCount(5);
  });
});

