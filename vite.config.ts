import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// 建置的種類由 scripts/build.mjs 決定。直接執行 vite（npm run dev）是試玩版。
//   BINGO_MODE=app    自己架設的版本，加到主畫面才能用
//   BINGO_MODE=demo   試玩網站，可以在瀏覽器使用，有範例
//   BINGO_PUSH=1      有設定推播後端。沒有的話，畫面上完全不會出現推播
const demo = process.env.BINGO_MODE !== 'app';
const push = process.env.BINGO_PUSH === '1' && !demo;
const version = process.env.BINGO_VERSION ?? (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;

/** GitHub Pages 不能設定標頭，所以安全設定也寫進網頁裡。只有試玩網站可以被搜尋到。 */
const policy = readFileSync('public/_headers', 'utf8').match(/Content-Security-Policy: (.+)/)![1]!.replace(/; frame-ancestors [^;]+/, '').trim();
const head = (): Plugin => ({
  name: 'bingo-head',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
    ...(demo ? [] : [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow, noarchive, nosnippet' }, injectTo: 'head' as const }]),
  ],
});

/** 產生離線用的 sw.js，裡面列出這一版的所有檔案。路徑都是相對的，放在子資料夾也能用。 */
const offline = (): Plugin => ({
  name: 'bingo-offline',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const hash = createHash('sha256');
    const files = ['./']; // index.html 會被轉址到資料夾，所以存的是資料夾
    for (const [name, item] of Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1))) {
      hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
      if (name !== 'index.html') files.push(name);
    }
    for (const name of readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/')).sort()) {
      hash.update(name).update(readFileSync(name));
      if (name !== 'public/_headers') files.push(name.slice('public/'.length));
    }
    const source = readFileSync('src/sw-template.js', 'utf8')
      .replace('__BUILD__', hash.digest('hex').slice(0, 12))
      .replace('__FILES__', JSON.stringify(files));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});

export default defineConfig({
  base: './',
  define: { __DEMO__: JSON.stringify(demo), __PUSH__: JSON.stringify(push), __VERSION__: JSON.stringify(version) },
  plugins: [head(), offline()],
  build: { assetsInlineLimit: 0, sourcemap: false, modulePreload: { polyfill: false } },
  server: { port: 5283, strictPort: true },
  test: { include: ['tests/**/*.test.ts'], env: { TZ: 'Asia/Taipei' } }, // 有些測試檢查台灣午夜，在哪個時區的電腦上跑都要一樣
});
