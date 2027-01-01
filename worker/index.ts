import { readSync } from './schedule';

export { Reminders } from './reminders';

const MAX_BODY = 8_000;
const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' } });

/** 讀內容，太長就不讀完 */
async function readJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()); } catch { return null; }
}

export default {
  async fetch(request, env): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    if (route === 'GET /api/push-key') return reply({ key: env.VAPID_PUBLIC_KEY });
    if (!['PUT /api/reminders', 'DELETE /api/reminders', 'POST /api/reminders/test'].includes(route)) return reply({ error: 'not found' }, 404);

    // 手機自己產生的 256 位元亂數就是鑰匙。後端用它的雜湊找資料，沒有鑰匙就碰不到別人的提醒
    const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!token) return reply({ error: 'unauthorized' }, 401);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
    const mine = env.REMINDERS.getByName([...hash].map((b) => b.toString(16).padStart(2, '0')).join(''));

    try {
      if (request.method === 'DELETE') {
        await mine.stop();
        return reply({ ok: true });
      }
      if (request.method === 'POST') return (await mine.test()) ? reply({ ok: true }) : reply({ error: 'not subscribed' }, 409);
      const sync = readSync(await readJson(request));
      return sync ? reply(await mine.sync(sync)) : reply({ error: 'bad request' }, 400);
    } catch (e) {
      console.error(JSON.stringify({ message: 'request failed', route, error: e instanceof Error ? e.message : String(e) }));
      return reply({ error: 'try again later' }, 503);
    }
  },
} satisfies ExportedHandler<Env>;
