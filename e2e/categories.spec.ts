import { expect, test, type Page } from '@playwright/test';
import { clearAll } from './site';

const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const cell = (page: Page, i: number) => page.locator(`.board [data-cell="${i}"]`);
async function open(page: Page) {
  await page.goto('/#example');
  await btn(page, '先關閉，下次再提醒我').click();
}

// 範例的年份跟著今天，固定時間才不會明年就測不過
test.beforeEach(({ page }) => page.clock.setFixedTime(new Date('2027-03-31T18:00:00Z')));
const lit = (page: Page) => page.locator('.cell:not(.dim)').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-cell'))));

test('同一列切換月份和分類，顯示完成數，不多佔高度', async ({ page }) => {
  await open(page);
  const bar = page.locator('.months');
  const height = (await bar.boundingBox())!.height, board = (await page.locator('.board').boundingBox())!.y;
  await btn(page, '5 月').click();
  expect(await lit(page)).toEqual([4, 6, 7, 9]);
  await btn(page, '改成依分類查看').click();
  expect(await lit(page)).toHaveLength(16);
  expect((await bar.boundingBox())!.height).toBe(height);
  expect((await page.locator('.board').boundingBox())!.y).toBe(board);
  await expect(bar.locator('.pill')).toHaveText(['全部', '健康 1/4', '學習 1/2', '工作 1/1', '生活 2/3', '人際 2/2', '興趣 3/3', '未分類 0/1']);
  await btn(page, '健康 1/4').click();
  expect(await lit(page)).toEqual([1, 3, 8, 15]);
  await cell(page, 3).click();
  await btn(page, '標記完成').click();
  await expect(page.getByRole('dialog')).toContainText('健康　完成後分類也不能改');
  await btn(page, '確定完成').click();
  await btn(page, '收下，之後兌換').click();
  await expect(btn(page, '健康 2/4')).toBeVisible();
  await cell(page, 3).click(); // 鎖定後看得到分類，但沒有修改
  await expect(page.getByRole('dialog')).toContainText('健康');
  await expect(btn(page, '修改')).toHaveCount(0);
});

test('改分類、改名、調整順序、新增；重開後都在', async ({ page }) => {
  await open(page);
  await cell(page, 15).click();
  await btn(page, '修改').click();
  await page.getByLabel('分類', { exact: true }).selectOption({ label: '生活' });
  await btn(page, '儲存修改').click();
  await expect(page.getByRole('dialog')).toContainText('生活');
  await expect(page.getByRole('dialog')).toContainText('99 / 100');
  await btn(page, '關閉').click();
  await expect(cell(page, 15)).toContainText('生活');
  await btn(page, '設定').click();
  await page.getByLabel('分類「生活」的名稱').fill('考試');
  await page.getByLabel('分類「生活」的名稱').blur();
  await btn(page, '「考試」往上移').click();
  await page.getByLabel('新分類的名稱').fill('工作');
  await btn(page, '新增').click();
  await expect(page.getByRole('status')).toContainText('已經有「工作」了');
  await page.getByLabel('新分類的名稱').fill('理財');
  await btn(page, '新增').click();
  await expect(page.getByLabel('分類「理財」的名稱')).toBeVisible();
  await page.reload();
  await btn(page, '先關閉，下次再提醒我').click();
  await expect(cell(page, 15)).toContainText('考試');
  await expect(cell(page, 4)).toContainText('考試');
  await btn(page, '設定').click();
  expect(await page.getByRole('region', { name: '分類' }).locator('.row input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['健康', '學習', '考試', '工作', '人際', '興趣', '理財', '']);
});

test('貼上「分類｜目標」，沒有的分類可以一鍵新增', async ({ page }) => {
  await open(page);
  await clearAll(page);
  const lines = ['健康｜學會攝影，6/30', '理財｜存錢，12/31', '理財｜記帳 50 次，12/31', '散步，12/31', ...Array.from({ length: 12 }, (_, i) => `生活｜目標${i + 5}，12/31`)];
  await page.getByLabel('一行一個，可以一次貼上').fill(lines.join('\n'));
  await btn(page, '解析並檢查').click();
  const label = (i: number) => page.getByRole('region', { name: `目標 ${i}`, exact: true }).getByLabel('分類', { exact: true }).evaluate((s) => (s as HTMLSelectElement).selectedOptions[0]!.text);
  expect([await label(1), await label(2), await label(4), await label(5)]).toEqual(['健康', '未分類', '未分類', '生活']);
  await expect(page.getByLabel('目標名稱').first()).toHaveValue('學會攝影');
  await btn(page, '新增「理財」').first().click();
  await expect(btn(page, '新增「理財」')).toHaveCount(0); // 同名的一起歸類
  expect([await label(2), await label(3)]).toEqual(['理財', '理財']);
  await btn(page, '下一步：調整位置').click();
  await btn(page, '完成設定').click();
  await expect(cell(page, 1)).toContainText('理財');
  await btn(page, '改成依分類查看').click();
  await expect(page.locator('.months .pill')).toHaveText(['全部', '健康 0/1', '生活 0/12', '理財 0/2', '未分類 0/1']);
});
