// node scripts/build.mjs          → 自己架設的版本，沒有推播，輸出到 dist 並檢查
// node scripts/build.mjs --push   → 同上，加上推播（要先設定好 wrangler.jsonc）
// node scripts/build.mjs --demo   → 試玩網站，輸出到 dist-demo 並檢查
// node scripts/build.mjs tests    → 自動測試要用的各種版本
import { execFileSync } from 'node:child_process';
import { build } from 'vite';

const make = async (outDir, { demo = false, push = false, version } = {}) => {
  process.env.BINGO_MODE = demo ? 'demo' : 'app';
  process.env.BINGO_PUSH = push ? '1' : '0';
  if (version) process.env.BINGO_VERSION = version;
  else delete process.env.BINGO_VERSION;
  await build({ logLevel: 'warn', build: { outDir, emptyOutDir: true } });
};
const args = process.argv.slice(2);
if (args[0] === 'tests') {
  const at = 'node_modules/.builds/';
  await make(at + 'demo', { demo: true });
  await make(at + 'plain');
  await make(at + 'plain-next', { version: '99.0.0' });
  await make(at + 'push', { push: true });
  await make(at + 'push-next', { push: true, version: '99.0.0' });
} else {
  const demo = args.includes('--demo'), outDir = demo ? 'dist-demo' : 'dist';
  await make(outDir, { demo, push: args.includes('--push') });
  execFileSync(process.execPath, ['scripts/check-release.mjs', outDir, ...(demo ? ['--demo'] : [])], { stdio: 'inherit' });
}
