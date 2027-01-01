// 上傳前檢查：dist 裡只能有 App 需要的檔案，而且不能夾帶個人資料、金鑰或電腦路徑。
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { hostname } from 'node:os';

const dir = process.argv[2] ?? 'dist';
const demo = process.argv.includes('--demo');
const ALLOWED = [/^index\.html$/, /^sw\.js$/, /^manifest\.webmanifest$/, /^_headers$/, /^licenses\.txt$/, /^icons\/(180|192|512)\.png$/, /^assets\/index-[\w-]+\.(js|css)$/, /^assets\/numbers-[\w-]+\.woff2$/, ...(demo ? [/^assets\/sample-[\w-]+\.js$/] : [])];
const BANNED = {
  '電腦路徑': /[A-Za-z]:[\\/]+Users|\/Users\/|\/home\/|AppData|file:\/\//i,
  'email': /[\w.+-]+@[\w-]+\.[a-z]{2,}/i,
  '金鑰': /-----BEGIN|api[_-]?key|secret[_-]?key|private[_-]?key|bearer\s+[\w-]{20}|CLOUDFLARE_|VAPID/i,
  '備份檔內容': /"app":\s*"goal-bingo"/,
  '原始碼對照檔': /sourceMappingURL/,
};
const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').slice(dir.length + 1));
const problems = [];
for (const f of files) {
  if (!ALLOWED.some((r) => r.test(f))) problems.push(`${f}：不在允許清單裡`);
  const text = readFileSync(`${dir}/${f}`).toString(/\.(png|woff2)$/.test(f) ? 'latin1' : 'utf8');
  const checks = /\.(png|woff2)$/.test(f) ? { '電腦路徑': BANNED['電腦路徑'] } : BANNED;
  for (const [what, re] of Object.entries(checks)) if (re.test(text)) problems.push(`${f}：含有${what}（${text.match(re)[0]}）`);
  if (hostname().length > 3 && text.toLowerCase().includes(hostname().toLowerCase())) problems.push(`${f}：含有電腦名稱`);
  console.log(`${String(statSync(`${dir}/${f}`).size).padStart(7)}  ${f}`);
}
for (const need of ['index.html', 'sw.js', 'manifest.webmanifest', '_headers', 'icons/180.png', 'licenses.txt']) if (!files.includes(need)) problems.push(`缺少 ${need}`);
if (!demo && !/noindex/.test(readFileSync(`${dir}/index.html`, 'utf8'))) problems.push('沒有設定不讓搜尋引擎收錄');
if (problems.length) {
  console.error('\n不能上傳：\n' + problems.join('\n'));
  process.exit(1);
}
console.log(`\n檢查通過，共 ${files.length} 個檔案`);
