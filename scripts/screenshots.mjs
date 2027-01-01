// 用範例資料拍 README 的中英文截圖和動圖：npm run screenshots（電腦要有 Chrome）
import { mkdirSync } from 'node:fs';
import { chromium, devices, webkit } from '@playwright/test';
import sharp from 'sharp';
import { preview } from 'vite';

const OUT = 'docs/screenshots';
mkdirSync(OUT, { recursive: true });
const server = await preview({ build: { outDir: 'node_modules/.builds/demo' }, preview: { port: 5285, strictPort: true } });
const browser = await webkit.launch();
const TEXT = {
  zh: { locale: 'zh-TW', later: '先關閉，下次再提醒我', mark: '標記完成', yes: '確定完成', keep: '收下，之後兌換', rewards: '獎勵', plus: '記錄 +1', settings: '設定', pink: '粉紅奶油', board: '賓果板', next: '下一步：寫目標', parse: '解析並檢查', motto: '慢慢來，\n也會走到。', goals: '健康｜運動 100 次，12/31\n學習｜讀 12 本書，5/6\n健康｜每週跑步 3 次，11/30' },
  en: { locale: 'en-US', later: 'Close and remind me next time', mark: 'Mark as done', yes: 'Yes, it’s done', keep: 'Keep it for later', rewards: 'Rewards', plus: 'Add +1', settings: 'Settings', pink: 'Pink cream', board: 'Board', next: 'Next: write your goals', parse: 'Read and check', motto: 'Slow is fine.\nKeep going.', goals: 'Health | Run 100 times, 12/31\nLearning | Read 12 books, 5/6\nHealth | Stretch 3 times a week, Nov 30' },
};
await Promise.all(Object.entries(TEXT).map(async ([lang, x]) => {
  const open = async (hash) => {
    const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, locale: x.locale, reducedMotion: 'reduce', baseURL: 'http://localhost:5285' });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2027-01-02T20:00:00'));
    await page.goto('/' + hash);
    return page;
  };
  const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
  const shot = async (page, name) => { await page.waitForTimeout(500); await sharp(await page.screenshot()).resize(780).jpeg({ quality: 86, mozjpeg: true }).toFile(`${OUT}/${lang}-${name}.jpg`); };

  const start = await open('');
  await shot(start, 'start');
  const example = await open('#example');
  await click(example, x.later);
  const finish = async (i) => {
    await example.locator(`[data-cell="${i}"]`).click();
    await example.getByRole('button', { name: x.mark, exact: true }).or(example.getByRole('button', { name: x.plus, exact: true })).click();
    await click(example, x.yes);
  };
  await finish(3);
  await shot(example, 'reveal');
  await click(example, x.keep);
  await finish(15);
  for (let i = 0; i < 3; i++) await click(example, x.keep);
  await shot(example, 'board');
  await click(example, x.rewards);
  await example.locator('.dock.more').waitFor();
  await shot(example, 'rewards');
  await click(example, x.settings);
  await click(example, x.pink);
  await click(example, x.board);
  await shot(example, 'pink');

  const mine = await open('#mine');
  await mine.locator('textarea').fill(x.motto);
  await mine.locator('textarea').blur();
  await shot(mine, 'setup');
  await click(mine, x.next);
  await mine.locator('textarea').fill(x.goals);
  await click(mine, x.parse);
  await shot(mine, 'check');
}));
await browser.close();

// 動圖：完成目標 → 連線 → 揭曉。一次錄一種語言，畫面才順
const chrome = await chromium.launch({ channel: 'chrome' });
for (const [lang, x] of Object.entries(TEXT)) {
  const page = await chrome.newPage({ viewport: { width: 390, height: 844 }, locale: x.locale, baseURL: 'http://localhost:5285' });
  await page.clock.setFixedTime(new Date('2027-01-02T20:00:00'));
  await page.goto('/#example');
  await page.getByRole('button', { name: x.later, exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.waitForTimeout(600); // 等前一個視窗完全消失
  // 看得出點了哪裡的圓點
  await page.evaluate(() => {
    const dot = document.createElement('div');
    Object.assign(dot.style, { position: 'fixed', zIndex: '99', width: '44px', height: '44px', margin: '-22px', borderRadius: '50%', background: 'rgba(255,255,255,.45)', border: '2px solid #fff', pointerEvents: 'none', opacity: '0', transition: 'opacity .15s' });
    document.body.append(dot);
    window.showTap = (x, y, on) => { dot.style.left = x + 'px'; dot.style.top = y + 'px'; dot.style.opacity = on ? '1' : '0'; };
  });
  const tap = async (target) => {
    const b = await target.boundingBox(), at = [b.x + b.width / 2, b.y + b.height / 2];
    await page.evaluate(([x, y]) => window.showTap(x, y, true), at);
    await page.waitForTimeout(350);
    await page.mouse.click(...at);
    await page.evaluate(([x, y]) => window.showTap(x, y, false), at);
  };
  const button = (name) => page.getByRole('button', { name, exact: true });
  const cdp = await page.context().newCDPSession(page), frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ at: metadata.timestamp * 1000, data: Buffer.from(data, 'base64') });
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); // 停止錄影後才到的那格不用回
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 390, maxHeight: 844 });
  await page.waitForTimeout(900);
  await tap(page.locator('[data-cell="3"]'));
  await page.waitForTimeout(800);
  await tap(button(x.mark));
  await page.waitForTimeout(900);
  await tap(button(x.yes));
  await page.waitForTimeout(3600);
  await cdp.send('Page.stopScreencast');
  await page.close();
  // 固定每秒 10 格，每格取當時最新的畫面
  const step = 100, first = frames[0].at, last = frames.at(-1).at, picked = [];
  for (let at = first, i = 0; at <= last; at += step) {
    while (frames[i + 1] && frames[i + 1].at <= at) i++;
    picked.push(await sharp(frames[i].data).resize(300).png().toBuffer());
  }
  const delay = picked.map((_, i) => (i === picked.length - 1 ? 1500 : step));
  const info = await sharp(picked, { join: { animated: true } }).gif({ delay, loop: 0, colours: 128, dither: 0.4, interFrameMaxError: 6, effort: 8 }).toFile(`${OUT}/${lang}-reveal.gif`);
  console.log(lang, `${picked.length} 格`, `${(delay.reduce((a, b) => a + b) / 1000).toFixed(1)} 秒`, `${(info.size / 1e6).toFixed(1)} MB`, `原始 ${frames.length} 格`);
}
await chrome.close();
await new Promise((done) => server.httpServer.close(done));
process.exit(0);
