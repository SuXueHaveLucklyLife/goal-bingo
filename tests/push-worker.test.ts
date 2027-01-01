import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encrypt } from '../worker/webpush';
import { checkVapid, fakePhone, startBackend } from './fake-apple';

const b = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));

it('加密結果和規格書 RFC 8291 的範例完全相同', async () => {
  const out = await encrypt('When I grow up, I want to be a watermelon',
    { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, // gitleaks:allow (public example from RFC 8291)
    { salt: b('DGv6ra1nlYgDCS1FRnbzlw'), pub: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' });
  expect(Buffer.from(out).toString('base64url')).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

describe('真的後端', () => {
  let back: Awaited<ReturnType<typeof startBackend>>;
  beforeAll(async () => { back = await startBackend(); }, 60_000);
  afterAll(() => back.mf.dispose());
  const MINE = 'a'.repeat(64), OTHER = 'b'.repeat(64);
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const phone = fakePhone();
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  const body = (rev: number, over: object = {}) => JSON.stringify({ rev, key: back.keys.pub, subscription: phone.subscription, hour: 9, tz: 'Asia/Taipei', lang: 'zh', kinds: [-7, -1, 1], goals: [{ id: ids[0], due: '2027-12-20' }, { id: ids[1], due: '2027-12-10' }], ...over });
  const put = async (text: string, token = MINE) => { const r = await back.call('PUT', '/api/reminders', text, auth(token)); return [r.status, await r.json()] as const; };

  it('沒有鑰匙或鑰匙格式不對，什麼都不能做', async () => {
    for (const [m, p] of [['PUT', '/api/reminders'], ['DELETE', '/api/reminders'], ['POST', '/api/reminders/test']] as const)
      for (const h of [{}, auth('short'), auth('Z'.repeat(64))]) expect((await back.call(m, p, undefined, h as Record<string, string>)).status).toBe(401);
    expect((await back.call('GET', '/api/reminders', undefined, auth(MINE))).status).toBe(404); // 也沒有讀取的入口
  });
  it('存下期限並回覆下次通知；壞資料和太長的內容不收', async () => {
    expect(await put(body(5))).toEqual([200, { next: '2027-12-03', gone: false }]);
    expect((await put('{'))[0]).toBe(400);
    expect((await put(body(6, { name: '秘密' })))[0]).toBe(400);
    expect((await put(' '.repeat(9000) + body(6)))[0]).toBe(400);
  });
  it('晚到的舊內容不會蓋掉新的', async () => {
    expect(await put(body(4, { goals: [] }))).toEqual([200, { next: '2027-12-03', gone: false }]);
  });
  it('用別的鑰匙碰不到我的提醒；金鑰換過會要求重新訂閱', async () => {
    expect((await back.call('POST', '/api/reminders/test', undefined, auth(OTHER))).status).toBe(409);
    expect((await back.call('DELETE', '/api/reminders', undefined, auth(OTHER))).status).toBe(200);
    expect(await put(body(5))).toEqual([200, { next: '2027-12-03', gone: false }]);
    expect(await put(body(1, { key: phone.subscription.p256dh }), OTHER)).toEqual([200, { next: null, gone: true }]);
  });
  it('測試通知：約 10 秒後寄出，簽章正確，手機解得開，不含目標名稱', async () => {
    const from = Date.now();
    expect((await back.call('POST', '/api/reminders/test', undefined, auth(MINE))).status).toBe(200);
    await expect.poll(() => back.pushes.length, { timeout: 20_000 }).toBe(1);
    expect(Date.now() - from).toBeGreaterThan(8_000);
    const { url, headers, body } = back.pushes[0]!;
    expect(url).toBe(phone.subscription.endpoint);
    expect(headers).toMatchObject({ 'content-encoding': 'aes128gcm', ttl: '43200', urgency: 'high' });
    const claims = checkVapid(headers.authorization!, back.keys.pub);
    expect(claims).toMatchObject({ aud: 'https://web.push.apple.com', sub: 'https://site.example' });
    expect(claims.exp - Date.now() / 1000).toBeLessThan(86_400);
    expect(phone.open(body)).toMatchObject({ web_push: 8030, notification: { title: 'Goal Bingo', body: expect.stringContaining('測試通知'), navigate: `https://site.example/?goal=${ids[1]}` } });
  }, 30_000);
  it('關閉後資料刪除，不能再寄', async () => {
    expect((await back.call('DELETE', '/api/reminders', undefined, auth(MINE))).status).toBe(200);
    expect((await back.call('POST', '/api/reminders/test', undefined, auth(MINE))).status).toBe(409);
  });
});
