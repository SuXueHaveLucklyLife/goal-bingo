import { expect, test as base, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const VERSION = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;
const at = 'node_modules/.builds/';
export const DEMO = at + 'demo', PLAIN = at + 'plain', PUSH = at + 'push', PUSH_NEXT = at + 'push-next', NEXT = at + 'plain-next';
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', txt: 'text/plain', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };

/** 像正式網站一樣提供檔案和標頭，但可以斷線、換成下一版、故意缺檔。 */
export class Site {
  dir = DEMO;
  /** 像 GitHub Pages 一樣放在子資料夾，同一個網域還有別的作品 */
  base = '/goal-bingo/';
  missing = /^$/;
  /** 推播測試時，/api/ 交給真的後端 */
  api: ((method: string, path: string, body?: string, headers?: Record<string, string>) => Promise<{ status: number; text(): Promise<string> }>) | null = null;
  server!: Server;
  port = 0;
  async up() {
    const headers = [...readFileSync('public/_headers', 'utf8').split('\n\n')[0]!.matchAll(/^ {2}([\w-]+): (.+)$/gm)];
    this.server = createServer(async (req, res) => {
      const full = new URL(req.url!, 'http://x').pathname;
      if (full === '/other/') return void res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>other</title>');
      if (!full.startsWith(this.base)) return void res.writeHead(404).end();
      const path = '/' + full.slice(this.base.length);
      if (path.startsWith('/api/') && this.api) {
        let body = '';
        for await (const part of req) body += part;
        const answer = await this.api(req.method!, path, body || undefined, req.headers.authorization ? { Authorization: req.headers.authorization } : {});
        res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(await answer.text());
        return;
      }
      const file = path === '/' ? '/index.html' : path;
      try {
        if (this.missing.test(file)) throw new Error('missing');
        const body = readFileSync(this.dir + file);
        for (const [, k, v] of headers) res.setHeader(k!, v!.trim());
        res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()!]! }).end(body);
      } catch {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((done) => this.server.listen(this.port, 'localhost', done));
    this.port = (this.server.address() as AddressInfo).port;
  }
  async down() {
    this.server.closeAllConnections();
    await new Promise((done) => this.server.close(done));
  }
  get url() { return `http://localhost:${this.port}${this.base}`; }
}

export const test = base.extend<{ site: Site; installed: Page; build: string }>({
  /** 用哪一種版本：PLAIN＝自己架設、沒有推播；PUSH＝有推播 */
  build: [PLAIN, { option: true }],
  site: async ({ build }, use) => {
    const site = new Site();
    site.dir = build;
    if (build === PUSH) site.base = '/'; // Cloudflare 上是整個網域
    await site.up();
    await use(site);
    if (site.server.listening) await site.down();
  },
  // 從主畫面圖示打開的樣子。順便確認安全設定沒有擋到 App 自己
  installed: async ({ page, site }, use) => {
    const blocked: string[] = [];
    page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text()); });
    page.on('pageerror', (e) => blocked.push(e.message));
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await page.clock.setFixedTime(new Date('2027-03-31T18:00:00Z'));
    await page.goto(site.url);
    await use(page);
    expect(blocked).toEqual([]);
  },
});

export const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const cell = (page: Page, i: number) => page.locator(`.board [data-cell="${i}"]`);
export const ready = async (page: Page) => {
  await btn(page, '設定').click();
  await expect(page.getByText('沒有網路也可以使用')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('更新到新版本')).toHaveCount(0); // 剛裝好的自己不是新版本
  await btn(page, '賓果板').click();
};

/** 第一步：年份和句子 */
export async function begin(page: Page, year = 2027) {
  await expect(page.getByRole('heading', { name: '設定你的賓果板' })).toBeVisible();
  await page.getByLabel('哪一年的目標', { exact: true }).selectOption(String(year));
  await btn(page, '下一步：寫目標').click();
}

export async function setUp(page: Page) {
  await begin(page);
  const goals = ['月底前完成，3/31', '讀書 5 本，12/31', ...Array.from({ length: 14 }, (_, i) => `目標${i + 3}，12/31`)];
  await page.getByLabel('一行一個，可以一次貼上').fill(goals.join('\n'));
  await btn(page, '解析並檢查').click();
  await btn(page, '下一步：調整位置').click();
  await btn(page, '完成設定').click();
  await expect(cell(page, 1)).toContainText('0/5');
}

/** 直接讀資料庫裡的原始內容，不經過 App。 */
export const stored = (page: Page, name = 'goal-bingo') => page.evaluate(async (name) => {
  const wait = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const db = await wait(indexedDB.open(name));
  const tx = db.transaction(['doc', 'images']);
  const [doc, keys, images] = await Promise.all([wait(tx.objectStore('doc').get('main')), wait(tx.objectStore('images').getAllKeys()), wait(tx.objectStore('images').getAll())]);
  db.close();
  return JSON.stringify({ doc, keys, images: images.map((i: { type: string; bytes: ArrayBuffer }) => [i.type, [...new Uint8Array(i.bytes)]]), palette: localStorage.getItem('goal-bingo:palette') });
}, name);

/** 有完成並鎖定的目標、進度、揭曉的獎勵、圖片和色系 */
export async function fill(page: Page) {
  await setUp(page);
  await cell(page, 1).click();
  await btn(page, '記錄 +1').click();
  await expect(page.getByRole('dialog')).toContainText('1 / 5');
  await btn(page, '關閉').click();
  await btn(page, '獎勵').click();
  for (let i = 1; i <= 10; i++) await page.getByLabel(`獎勵 ${i}`, { exact: true }).fill(`禮物${i}`);
  await page.getByLabel('獎勵 10', { exact: true }).blur();
  await page.getByLabel('獎勵 1 的圖片檔').setInputFiles('public/icons/180.png');
  await expect(page.getByAltText('獎勵 1 的圖片')).toBeVisible();
  await btn(page, '隨機藏到 10 條線').click();
  await expect(page.getByText('已經重新藏好')).toBeVisible();
  await btn(page, '設定').click();
  await btn(page, '粉紅奶油').click();
  await btn(page, '賓果板').click();
  for (const i of [4, 5, 6, 7]) {
    await cell(page, i).click();
    await btn(page, '標記完成').click();
    await btn(page, '確定完成').click();
    await expect(cell(page, i)).toContainText('完成');
  }
  await btn(page, '收下，之後兌換').click();
  await expect(page.locator('.stats')).toContainText('連線 1/10');
}

/** 範例裡「開始新的一年」，清空後停在貼上目標的那一步 */
export async function clearAll(page: Page) {
  await btn(page, '設定').click();
  await btn(page, '開始新的一年').click();
  const sheet = page.getByRole('dialog', { name: '開始新的一年' });
  await expect(sheet.getByRole('button', { name: '檔案存好了，下一步' })).toBeDisabled();
  const saved = page.waitForEvent('download');
  await sheet.getByRole('button', { name: '匯出備份' }).click();
  await saved;
  await btn(page, '檔案存好了，下一步').click();
  await btn(page, '確定清空，重新開始').click();
  await begin(page);
}
