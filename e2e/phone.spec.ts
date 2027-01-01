import { expect, test, type Page } from '@playwright/test';
import { begin } from './site';

/**
 * iPhone 11 Pro：375×812，上方安全區 44、下方 34。
 * 電腦沒有真的 iOS 日期欄位和安全區，這裡用最壞的情況模擬，不能代替實機確認。
 */
test.use({ viewport: { width: 375, height: 812 } });
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const TOP = 44, BOTTOM = 34;

// 範例的年份跟著今天，固定時間才不會明年就測不過
test.beforeEach(({ page }) => page.clock.setFixedTime(new Date('2027-03-31T18:00:00Z')));

async function phone(page: Page, palette = 'rose') {
  await page.addInitScript((id) => {
    localStorage.setItem('goal-bingo:palette', id);
    addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.setProperty('--sat', '44px');
      document.documentElement.style.setProperty('--sab', '34px');
      const rules = new CSSStyleSheet();
      rules.replaceSync('input[type=date]{min-width:300px!important;min-height:70px!important}');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, rules];
    });
  }, palette);
  await page.goto('/#example');
  await expect(page.getByRole('dialog', { name: '目標逾期' })).toBeVisible();
}

/** 看得到的部分有沒有超出畫面或所在的卡片 */
const check = async (page: Page, where: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${test.info().title.includes('pink') ? 'pink' : 'rose'}-${where}.png` });
  const found = await page.evaluate(({ TOP, BOTTOM }) => {
    const bad: string[] = [];
    const name = (el: Element) => `${el.tagName}.${el.className} ${(el.textContent ?? '').slice(0, 14)}`;
    const sheet = document.querySelector('.veil');
    for (const el of (sheet ?? document.querySelector('.shell')!).querySelectorAll<HTMLElement>('*')) {
      if (el.closest('.track,.sky,canvas,svg,.unbox') || !el.getClientRects().length) continue;
      const r = el.getBoundingClientRect();
      let left = r.left, right = r.right;
      for (let p = el.parentElement; p && !p.matches('main,.sheet,.card'); p = p.parentElement) {
        if (getComputedStyle(p).overflowX === 'hidden') { const b = p.getBoundingClientRect(); left = Math.max(left, b.left); right = Math.min(right, b.right); }
      }
      if (right <= left) continue;
      if (left < -0.5 || right > innerWidth + 0.5) bad.push('超出畫面 ' + name(el));
      const card = el.parentElement?.closest('.card,.sheet,.field,.cell')?.getBoundingClientRect();
      if (card && (left < card.left - 0.5 || right > card.right + 0.5)) bad.push('超出卡片 ' + name(el));
    }
    // 次數和期限：上緣、高度對齊
    for (const two of document.querySelectorAll('.two')) {
      const [a, b] = [...two.querySelectorAll('.field')].map((f) => f.getBoundingClientRect());
      if (b && (Math.abs(a!.top - b.top) > 0.5 || Math.abs(a!.height - b.height) > 0.5)) bad.push('次數和期限沒對齊');
    }
    // 日期：框的四個角和中間，點到的都是日期欄位
    for (const box of (sheet ?? document).querySelectorAll<HTMLElement>('.date')) {
      box.scrollIntoView({ block: 'center' });
      const r = box.getBoundingClientRect();
      for (const [x, y] of [[20, 24], [r.width / 2, 24], [r.width - 20, 24], [r.width / 2, 3], [r.width / 2, 45]] as const)
        if (document.elementFromPoint(r.left + x, r.top + y)?.getAttribute('type') !== 'date') bad.push('日期框有點不到的地方');
      if (r.height !== 48) bad.push('日期框高度 ' + r.height);
    }
    document.querySelector('main')!.scrollTop = 0;
    if (sheet) {
      const s = (sheet.querySelector('.sheet') ?? sheet.querySelector('.reveal-actions'))!.getBoundingClientRect();
      if (s.top < TOP) bad.push('視窗被上方擋住');
      if (s.bottom > innerHeight - BOTTOM) bad.push('視窗被下方橫條擋住');
    } else {
      const h1 = document.querySelector('h1')!, range = document.createRange();
      const seen = (when: string) => {
        range.selectNodeContents(h1);
        const t = range.getBoundingClientRect();
        if (t.top < TOP) bad.push(when + '標題跑到狀態列底下');
        for (const y of [t.top + 2, t.top + t.height / 2, t.bottom - 2]) {
          const hit = document.elementFromPoint(t.left + 8, y);
          if (!hit || !h1.contains(hit)) bad.push(when + '標題被蓋住');
        }
      };
      seen('');
      const main = document.querySelector('main')!;
      main.scrollTop = 99999;
      seen('捲動後');
      // 捲到底時，最後一個東西不能被選單或橫條擋住
      const last = [...main.children].filter((c) => !c.matches('.end')).at(-1)!.getBoundingClientRect();
      const dock = (document.querySelector('.example-banner') ?? document.querySelector('.dock .tabs'))?.getBoundingClientRect();
      if (last.bottom > (dock ? dock.top : innerHeight - BOTTOM) + 0.5) bad.push('最後的內容被擋住');
      if (dock && dock.bottom > innerHeight - BOTTOM) bad.push('選單被橫條擋住');
      main.scrollTop = 0;
    }
    for (const s of ['.app', '.backdrop']) if (document.querySelector(s)!.getBoundingClientRect().bottom < innerHeight) bad.push(s + ' 沒有延伸到最底');
    if (document.documentElement.scrollWidth > innerWidth) bad.push('可以左右捲動');
    return [...new Set(bad)];
  }, { TOP, BOTTOM });
  expect(found, where).toEqual([]);
};

for (const palette of ['rose', 'pinkcream']) {
  test(`375×812（${palette}）：每一頁和每個彈出視窗都不超出、不被擋住`, async ({ page }) => {
    test.slow();
    await phone(page, palette);
    await check(page, '逾期');
    await btn(page, '延期').click(); await check(page, '延期');
    await expect(page.locator('.date')).toContainText('選擇日期');
    await btn(page, '延到年底').click();
    await expect(page.locator('.date')).toContainText('2027年12月31日');
    await btn(page, '返回').click();
    await btn(page, '換一個目標').click(); await check(page, '換目標');
    await expect(page.locator('.date')).toContainText('選擇日期');
    await btn(page, '返回').click();
    await btn(page, '先關閉，下次再提醒我').click();
    await check(page, '賓果板');
    await btn(page, '改成依分類查看').click(); await check(page, '賓果板，分類');
    await page.locator('[data-cell="3"]').click(); await check(page, '目標內容');
    await btn(page, '修改').click(); await check(page, '修改');
    await btn(page, '返回').click();
    await btn(page, '標記完成').click(); await check(page, '確認完成');
    await btn(page, '確定完成').click(); await expect(page.locator('.prize')).toBeVisible(); await check(page, '揭曉');
    await btn(page, '收下，之後兌換').click();
    await btn(page, '獎勵').click(); await check(page, '獎勵');
    await btn(page, '設定').click();
    await page.getByText('畫面資訊').click(); await check(page, '設定');
    await btn(page, '開始新的一年').click(); await check(page, '新的一年，匯出');
    const saved = page.waitForEvent('download');
    await page.getByRole('dialog').getByRole('button', { name: '匯出備份' }).click();
    await saved;
    await btn(page, '檔案存好了，下一步').click(); await check(page, '新的一年，確認');
    await btn(page, '確定清空，重新開始').click(); await expect(page.getByRole('heading', { name: '設定你的賓果板' })).toBeVisible(); await check(page, '年份和句子');
    await begin(page);
    await expect(page.getByRole('heading', { name: '寫下你的 16 個目標' })).toBeVisible();
    await check(page, '第一次設定');
    const long = '理財規劃｜每週把發票整理好並且記帳一次不拖延';
    await page.getByLabel('一行一個，可以一次貼上').fill([long, ...Array.from({ length: 15 }, (_, i) => `人際｜目標${i + 1}，12/31`)].join('\n'));
    await page.locator('main').evaluate((m) => { m.scrollTop = 200; });
    await btn(page, '解析並檢查').click();
    await expect(page.getByRole('heading', { name: '檢查目標' })).toBeVisible();
    expect(await page.locator('main').evaluate((m) => m.scrollTop)).toBe(0); // 從頭看，不沿用上一步的位置
    await expect(page.locator('.date').first()).toContainText('選擇日期');
    await check(page, '檢查目標');
    await page.getByLabel('期限', { exact: true }).first().fill('2027-12-31');
    await page.getByRole('button', { name: /^用建議的 \d+ 次$/ }).click();
    await btn(page, '下一步：調整位置').click(); await check(page, '調整位置');
    await btn(page, '完成設定').click();
    await page.locator('[data-cell="1"]').click(); await check(page, '開始記錄前，目標內容');
    await btn(page, '修改').click(); await check(page, '開始記錄前，修改');
  });
}

test('主畫面 App 剛打開時少算一個狀態列：網頁會要求和螢幕一樣高', async ({ page }) => {
  await page.goto('/#example');
  // 測試興趣不是從主畫面打開，所以檢查規則有沒有在，真正的效果要在手機上確認
  const rule = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r instanceof CSSMediaRule && r.conditionText.includes('standalone')).map((r) => r.cssText).join());
  expect(rule).toMatch(/html\s*\{\s*min-height:\s*min\(100lvh/);
});
