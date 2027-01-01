import { expect, test, type Page } from '@playwright/test';

// 量顏色時要插入測試用的樣式，所以這裡略過 App 的安全設定；安全設定在 site.ts 另外檢查
test.use({ bypassCSP: true });

const PALETTES = ['玫瑰夜', '深海', '極光', '暮金', '粉紅奶油'];
const MOTTO = '慢慢來，也會走到。';
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

// 範例的年份跟著今天，固定時間才不會明年就測不過
test.beforeEach(({ page }) => page.clock.setFixedTime(new Date('2027-03-31T18:00:00Z')));

async function open(page: Page) {
  await page.goto('/#example');
  await btn(page, '先關閉，下次再提醒我').click();
}
async function choose(page: Page, name: string) {
  await btn(page, '設定').click();
  await page.getByRole('region', { name: '色系' }).getByRole('button', { name }).click();
  await btn(page, '賓果板').click();
}

/** 把文字藏起來拍底色，再算畫面上每段文字和它背後最不利的顏色的對比。 */
async function worstContrast(page: Page) {
  const spots = await page.evaluate(() => {
    const out: { text: string; color: string; x: number; y: number; w: number; h: number }[] = [];
    const banner = document.querySelector('.example-banner')!.getBoundingClientRect();
    const walk = document.createTreeWalker(document.querySelector('#app')!, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode, el = node.parentElement!;
      if (!node.textContent!.trim() || el.closest('button:disabled')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        if (!r.width || y < 0 || r.bottom > innerHeight || x > innerWidth) continue;
        const top = document.elementFromPoint(x, y); // 被別的東西蓋住的文字不算
        if (!top || !(top.contains(el) || el.contains(top)) || (top.contains(el) && top.matches('.veil,main,.dock'))) continue;
        const tabs = document.querySelector('.dock')?.getBoundingClientRect(), fading = document.querySelector('.dock.more') ? 44 : 0;
      if (tabs && !el.closest('.dock,.veil') && r.bottom > tabs.top - fading) continue; // 捲到選單後面、被蓋住一半的內容
      if (r.bottom > banner.top && r.top < banner.bottom && r.right > banner.left && r.left < banner.right) continue;
        const fade = el.closest('.track')?.getBoundingClientRect();
        if (fade && r.right > fade.right - 44) continue; // 月份列右邊刻意淡出
        const size = parseFloat(getComputedStyle(el).fontSize), trim = Math.max(0, (r.height - size) / 2);
        out.push({ text: node.textContent!, color: getComputedStyle(el).color, x: r.x, y: r.y + trim, w: r.width, h: r.height - trim * 2 });
      }
    }
    return out;
  });
  expect(spots.length).toBeGreaterThan(3);
  const style = await page.addStyleTag({ content: '*{color:transparent!important;text-shadow:none!important}' });
  const shot = (await page.screenshot({ scale: 'css' })).toString('base64');
  await style.evaluate((el) => (el as Element).remove());
  return page.evaluate(async ({ spots, shot }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + shot;
    await image.decode();
    const c = document.createElement('canvas');
    c.width = image.width; c.height = image.height;
    const g = c.getContext('2d')!;
    g.drawImage(image, 0, 0);
    const lum = (v: ArrayLike<number>) => {
      const f = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(v[0]!) + 0.7152 * f(v[1]!) + 0.0722 * f(v[2]!);
    };
    const results = spots.map((s) => {
      const [r, gr, b, a = 1] = s.color.match(/[\d.]+/g)!.map(Number);
      const d = g.getImageData(Math.floor(s.x), Math.floor(s.y), Math.ceil(s.w), Math.ceil(s.h)).data;
      const ratios: number[] = [];
      for (let i = 0; i < d.length; i += 4) {
        const ink = lum([r!, gr!, b!].map((v, k) => v * a + d[i + k]! * (1 - a))), back = lum(d.subarray(i, i + 3));
        ratios.push((Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05));
      }
      ratios.sort((x, y) => x - y);
      return { text: s.text, ratio: ratios[Math.floor(ratios.length * 0.02)]! }; // 忽略零星的邊緣像素
    });
    return results.sort((x, y) => x.ratio - y.ratio).slice(0, 3);
  }, { spots, shot });
}

for (const name of PALETTES) {
  test(`色系「${name}」：文字清楚，沒有截斷或重疊，重開後記得`, async ({ page }) => {
    await open(page);
    await choose(page, name);
    await expect(page.locator('.board')).toHaveAttribute('data-gl');
    await page.waitForTimeout(200);
    const worst = await worstContrast(page);
    console.log(name, worst.map((w) => `${w.text} ${w.ratio.toFixed(1)}`).join('｜'));
    expect(worst[0]!.ratio, worst[0]!.text).toBeGreaterThanOrEqual(4.5);
    const broken = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.cell')].flatMap((cell) => {
      const box = cell.getBoundingClientRect();
      const parts = [...cell.children].map((c) => c.getBoundingClientRect());
      const outside = parts.some((r) => r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom);
      const overlap = parts.some((r, i) => i > 0 && r.top < parts[i - 1]!.bottom - 0.5);
      const cut = [...cell.children].some((c) => c.scrollHeight > c.clientHeight + 4);
      return outside || overlap || cut ? [cell.textContent] : [];
    }));
    expect(broken).toEqual([]);
    await btn(page, '改成依分類查看').click();
    await page.waitForTimeout(200);
    const sorted = (await worstContrast(page))[0]!;
    expect(sorted.ratio, sorted.text).toBeGreaterThanOrEqual(4.5);
    await page.reload();
    await btn(page, '先關閉，下次再提醒我').click();
    await btn(page, '設定').click();
    await expect(page.getByRole('region', { name: '色系' }).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  });
}

for (const [i, name] of PALETTES.entries()) {
  test(`色系「${name}」：獎勵、設定和所有彈出視窗的文字都清楚`, async ({ page }) => {
    await page.addInitScript((id) => localStorage.setItem('goal-bingo:palette', id), ['rose', 'deepsea', 'aurora', 'duskgold', 'pinkcream'][i]!);
    await open(page);
    const look = async (where: string) => {
      const w = (await worstContrast(page))[0]!;
      expect(w.ratio, `${where}：${w.text}`).toBeGreaterThanOrEqual(4.5);
    };
    await btn(page, '獎勵').click(); await look('獎勵頁');
    await btn(page, '設定').click(); await look('設定頁');
    await btn(page, '賓果板').click();
    await page.locator('[data-cell="9"]').click(); await look('逾期');
    await btn(page, '延期').click(); await look('延期');
    await btn(page, '返回').click(); await btn(page, '先關閉，下次再提醒我').click();
    await page.locator('[data-cell="3"]').click(); await look('目標內容');
    await btn(page, '修改').click(); await look('修改');
    await btn(page, '返回').click(); await btn(page, '標記完成').click(); await look('確認完成');
    await btn(page, '確定完成').click(); await expect(page.locator('.prize')).toBeVisible(); await look('揭曉');
    await btn(page, '收下，之後兌換').click();
  });
}

test('那句話捲動時仍在最上方，一字不改', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 560 });
  await open(page);
  const motto = page.locator('h1');
  const before = await motto.boundingBox();
  await page.locator('main').evaluate((m) => m.scrollTo(0, 9999));
  await expect(motto).toHaveClass(/over/);
  expect(await motto.boundingBox()).toEqual(before);
  expect(before!.y).toBe(0);
  await expect(motto).toHaveText(MOTTO);
  // 捲到底時，最急的目標不會被選單蓋住
  const urgent = (await page.locator('.urgent').boundingBox())!, dock = (await page.locator('.dock').boundingBox())!;
  expect(urgent.y + urgent.height).toBeLessThanOrEqual(dock.y);
});

test('手機畫不出玻璃效果時，改用一般樣式，功能照常', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === 'webgl2' ? null : (real as Function).call(this, kind, ...rest);
    } as typeof real;
  });
  await open(page);
  await expect(page.locator('.board')).not.toHaveAttribute('data-gl');
  expect((await worstContrast(page))[0]!.ratio).toBeGreaterThanOrEqual(4.5);
  await page.locator('[data-cell="8"]').click();
  await btn(page, '記錄 +1').click();
  await expect(page.locator('[data-cell="8"]')).toContainText('81/200');
});

test('點按會產生波紋；繪圖中斷後會自己恢復', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page);
  // 直接問畫布：點下去那一刻，格子附近的像素有沒有跟著動
  const cells = page.locator('.board');
  await page.mouse.move(195, 300);
  const before = await cells.screenshot();
  await page.mouse.down();
  await page.waitForTimeout(150);
  const during = await cells.screenshot();
  await page.mouse.move(5, 5);
  await page.mouse.up();
  expect(during.equals(before)).toBe(false);
  await page.evaluate(async () => {
    const lose = document.querySelector<HTMLCanvasElement>('.board canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    lose.loseContext();
    await new Promise((r) => setTimeout(r, 100));
    (window as { off?: boolean }).off = !document.querySelector('.board')!.hasAttribute('data-gl');
    lose.restoreContext();
  });
  expect(await page.evaluate(() => (window as { off?: boolean }).off)).toBe(true);
  await expect(cells).toHaveAttribute('data-gl');
});

const LONG = ['和家人一起去東部看海三天兩夜', '晚上十一點以前上床睡覺不滑手機', '完成 Python 入門課程並做出作品', '整理房間並捐出 50 件不需要的東西', '學會用日文點餐和問路以及自我介紹'];
for (const width of [375, 390]) {
  test(`12 個字以上的名稱：不溢出、不切掉、不拆詞（寬 ${width}）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    const ids = [3, 4, 8, 15];
    for (const [k, i] of ids.entries()) {
      await page.locator(`[data-cell="${i}"]`).click();
      await btn(page, '修改').click();
      await page.getByLabel('目標名稱').fill(LONG[k]!);
      await btn(page, '儲存修改').click();
      await btn(page, '關閉').click();
    }
    const found = await page.evaluate((ids) => ids.map((i) => {
      const cell = document.querySelector<HTMLElement>(`[data-cell="${i}"]`)!, name = cell.querySelector<HTMLElement>('.cell-name')!;
      const box = cell.getBoundingClientRect();
      return {
        text: name.textContent, size: parseFloat(name.style.fontSize),
        cut: name.scrollHeight > name.clientHeight + 4 || name.scrollWidth > name.clientWidth + 1,
        out: [...cell.children, ...cell.querySelectorAll('.cell-meta>*')].some((c) => { const r = c.getBoundingClientRect(); return r.top < box.top || r.bottom > box.bottom || r.left < box.left - 0.5 || r.right > box.right + 0.5; }),
        split: [...name.querySelectorAll('.w')].filter((w) => [...w.getClientRects()].filter((r) => r.width > 5).length > 1).map((w) => w.textContent),
      };
    }), ids);
    for (const [k, f] of found.entries()) expect(f).toMatchObject({ text: LONG[k], cut: false, out: false, split: [] });
    expect(Math.min(...found.map((f) => f.size))).toBeGreaterThanOrEqual(12);
  });
}

test('標籤文字垂直置中，標題列對齊同一條基線', async ({ page }) => {
  await open(page);
  // 比較有字和沒字的畫面，找出字實際畫在哪裡
  const hide = '*{color:transparent!important;text-shadow:none!important}';
  for (const i of [4, 6, 8]) {
    const chip = page.locator(`[data-cell="${i}"] .cell-due`);
    const withText = (await chip.screenshot()).toString('base64');
    const style = await page.addStyleTag({ content: hide });
    const without = (await chip.screenshot()).toString('base64');
    await style.evaluate((el) => (el as Element).remove());
    const off = await page.evaluate(async (shots) => {
      const [a, b] = await Promise.all(shots.map(async (s) => {
        const im = new Image(); im.src = 'data:image/png;base64,' + s; await im.decode();
        const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
        const g = c.getContext('2d')!; g.drawImage(im, 0, 0);
        return g.getImageData(0, 0, c.width, c.height);
      }));
      let top = -1, bottom = -1;
      for (let y = 0; y < a!.height; y++) for (let x = 0; x < a!.width; x++) {
        const k = (y * a!.width + x) * 4;
        if (Math.abs(a!.data[k + 1]! - b!.data[k + 1]!) > 90) { if (top < 0) top = y; bottom = y; }
      }
      return ((top + bottom + 1) / 2 - a!.height / 2) / (a!.height / 16); // 換算成 CSS 像素
    }, [withText, without]);
    expect(Math.abs(off), `格子 ${i} 偏移 ${off}`).toBeLessThanOrEqual(process.platform === 'linux' ? 2 : 1); // Linux 沒有手機用的中文字型，替代字型的高低略有不同
  }
  const lines = await page.locator('.stats>*').evaluateAll((els) => els.map((el) => {
    const mark = document.createElement('i');
    mark.style.cssText = 'display:inline-block;width:0;height:0';
    el.append(mark);
    const y = mark.getBoundingClientRect().bottom;
    mark.remove();
    return y;
  }));
  expect(Math.max(...lines) - Math.min(...lines)).toBeLessThan(0.6);
});

test('月份列：右邊淡出，滑到底後換左邊淡出', async ({ page }) => {
  await open(page);
  const track = page.locator('.track');
  await expect(track).toHaveClass(/more-right/);
  await track.evaluate((t) => t.scrollTo(9999, 0));
  await expect(track).not.toHaveClass(/more-right/);
  await expect(track).toHaveClass(/more-left/);
});

for (const [shape, w, h] of [['很寬', 1200, 300], ['很高', 300, 1200]] as const) {
  test(`揭曉時${shape}的圖片完整顯示，不裁切、不變形、不擋按鈕`, async ({ page }) => {
    await open(page);
    const png = await page.evaluate(([w, h]) => {
      const c = document.createElement('canvas'); c.width = w!; c.height = h!;
      const g = c.getContext('2d')!; g.fillStyle = '#39c'; g.fillRect(0, 0, w!, h!);
      return c.toDataURL('image/png').split(',')[1]!;
    }, [w, h]);
    await btn(page, '獎勵').click();
    for (let i = 1; i <= 10; i++) {
      await page.getByLabel(`獎勵 ${i} 的圖片檔`).setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      await expect(page.getByAltText(`獎勵 ${i} 的圖片`)).toBeVisible();
    }
    await btn(page, '賓果板').click();
    await page.locator('[data-cell="3"]').click();
    await btn(page, '標記完成').click();
    await btn(page, '確定完成').click();
    const picture = page.locator('.reveal-pic');
    await expect(picture).toBeVisible();
    const r = await picture.evaluate((el: HTMLImageElement) => ({ ratio: el.clientWidth / el.clientHeight, radius: getComputedStyle(el).borderRadius }));
    expect(Math.abs(r.ratio / (w / h) - 1)).toBeLessThan(0.02);
    expect(r.radius).toBe('0px');
    const size = page.viewportSize()!, box = (await picture.boundingBox())!, keep = (await btn(page, '收下，之後兌換').boundingBox())!, used = (await btn(page, '已經兌換了').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y + box.height).toBeLessThanOrEqual(keep.y);
    expect(used.y + used.height).toBeLessThanOrEqual(size.height);
  });
}

test('揭曉動畫：先看到盒子，打開後才出現按鈕；點一下可以馬上打開', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page);
  await page.locator('[data-cell="3"]').click();
  await btn(page, '標記完成').click();
  await btn(page, '確定完成').click();
  const keep = page.locator('.reveal-actions');
  await expect(page.locator('.gift')).toBeVisible();
  await page.locator('.stage').click({ position: { x: 20, y: 20 } });
  await expect(page.locator('.stage')).toHaveClass(/now/);
  await expect(keep).toBeVisible({ timeout: 800 });
  await page.reload(); // 不點也會自己打開
  await expect(keep).toBeHidden();
  await expect(keep).toBeVisible({ timeout: 15_000 }); // 沒有顯示卡的電腦畫得慢
});

test('有彈出視窗時背景停下來，關閉後恢復流動', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const w = window as unknown as { drawn: number };
    w.drawn = 0;
    const real = WebGL2RenderingContext.prototype.drawArrays;
    WebGL2RenderingContext.prototype.drawArrays = function (...args) { w.drawn++; real.apply(this, args); };
  });
  const drawnIn = async (ms: number) => {
    const count = () => page.evaluate(() => (window as unknown as { drawn: number }).drawn);
    const from = await count();
    await page.waitForTimeout(ms);
    return (await count()) - from;
  };
  await page.goto('/#example');
  await expect(btn(page, '延期')).toBeVisible();
  await expect.poll(() => drawnIn(300), { timeout: 15_000 }).toBe(0);
  await btn(page, '先關閉，下次再提醒我').click();
  await expect.poll(() => drawnIn(300)).toBeGreaterThan(0);
});

test('鍵盤打開時，輸入框和按鈕都在鍵盤上方', async ({ page }) => {
  // 電腦上沒有 iPhone 的鍵盤，用假的可視高度模擬
  await page.addInitScript(() => {
    let height: number | null = null;
    const real = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height')!;
    Object.defineProperty(visualViewport!, 'height', { get: () => height ?? real.get!.call(visualViewport) });
    (window as unknown as { kb: (h: number | null) => void }).kb = (h) => { height = h; visualViewport!.dispatchEvent(new Event('resize')); };
  });
  const keyboard = (h: number | null) => page.evaluate((h) => (window as unknown as { kb: (h: number | null) => void }).kb(h), h);
  await page.setViewportSize({ width: 390, height: 760 });
  const SEEN = 390;
  const inside = async (el: ReturnType<Page['locator']>) => {
    const r = (await el.boundingBox())!;
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.height).toBeLessThanOrEqual(SEEN);
  };
  await open(page);
  await page.locator('[data-cell="8"]').click();
  await btn(page, '修改').click();
  await page.getByLabel('總共幾次').focus();
  await keyboard(SEEN);
  await page.waitForTimeout(150);
  await inside(page.getByLabel('總共幾次'));
  await inside(btn(page, '儲存修改'));
  await page.getByLabel('總共幾次').blur();
  await keyboard(null);
  await expect(page.locator('html')).not.toHaveClass(/kb/);
  await btn(page, '返回').click();
  await btn(page, '關閉').click();
  await btn(page, '獎勵').click();
  await page.getByLabel('獎勵 9', { exact: true }).focus();
  await keyboard(SEEN);
  await page.waitForTimeout(150);
  await inside(page.getByLabel('獎勵 9', { exact: true }));
  await expect(page.locator('.dock')).toBeHidden();
});

for (const palette of ['rose', 'pinkcream']) {
  test(`靠近選單的內容會淡出（${palette}）：不和選單、黃色標示重疊；捲到底時最後一項完整`, async ({ page }) => {
    await page.addInitScript((id) => localStorage.setItem('goal-bingo:palette', id), palette);
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    // 剛得到獎勵就切過去，還沒捲動也要淡出；換回不用捲的賓果板就不淡出
    await page.locator('[data-cell="3"]').click();
    await btn(page, '標記完成').click();
    await btn(page, '確定完成').click();
    await btn(page, '收下，之後兌換').click();
    for (let i = 0; i < 4; i++) {
      await btn(page, '獎勵').click();
      await expect(page.locator('.dock')).toHaveClass(/more/);
      await btn(page, '賓果板').click();
      await expect(page.locator('.dock')).not.toHaveClass(/more/);
    }
    for (const tab of ['獎勵', '設定']) {
      await btn(page, tab).click();
      const dock = page.locator('.dock'), main = page.locator('main');
      for (const top of [0, 150, 333]) {
        await main.evaluate((m, y) => { m.scrollTop = y; }, top);
        await expect(dock).toHaveClass(/more/);
        await page.waitForTimeout(300);
        // 拿掉內容的文字前後各拍一次：選單範圍裡應該看不出差別
        const shot = async () => (await dock.screenshot({ animations: 'disabled' })).toString('base64');
        const withText = await shot();
        const style = await page.addStyleTag({ content: 'main{visibility:hidden!important}main *{visibility:hidden!important}' });
        const without = await shot();
        await style.evaluate((el) => (el as Element).remove());
        const diff = await page.evaluate(async (shots) => {
          const [a, b] = await Promise.all(shots.map(async (s) => {
            const im = new Image(); im.src = 'data:image/png;base64,' + s; await im.decode();
            const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
            const g = c.getContext('2d')!; g.drawImage(im, 0, 0);
            return g.getImageData(0, 0, c.width, c.height).data;
          }));
          let most = 0;
          for (let i = 0; i < a!.length; i++) most = Math.max(most, Math.abs(a![i]! - b![i]!));
          return most;
        }, [withText, without]);
        expect(diff, `${tab} 捲到 ${top}`).toBeLessThanOrEqual(8);
      }
      await main.evaluate((m) => { m.scrollTop = m.scrollHeight; });
      await expect(dock).not.toHaveClass(/more/);
      const last = await main.evaluate((m) => [...m.children].filter((c) => !c.matches('.end')).at(-1)!.getBoundingClientRect().bottom);
      expect(last).toBeLessThanOrEqual((await dock.boundingBox())!.y);
    }
  });
}

test('「揭曉」不會拆成兩行', async ({ page }) => {
  for (const width of [375, 390, 393, 402, 430]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('about:blank');
    await open(page);
    await btn(page, '獎勵').click();
    const lines = await page.evaluate(() => {
      const all = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT), out: number[] = [];
      while (all.nextNode()) for (const m of all.currentNode.textContent!.matchAll(/揭曉/g)) {
        const r = document.createRange(); r.setStart(all.currentNode, m.index); r.setEnd(all.currentNode, m.index + 2);
        out.push(new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size);
      }
      return out;
    });
    expect(lines.length).toBeGreaterThan(0);
    expect(Math.max(...lines)).toBe(1);
  }
});
