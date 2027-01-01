import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { createECDH, createDecipheriv, createPublicKey, generateKeyPairSync, hkdfSync, randomBytes, verify } from 'node:crypto';

const b64 = (b: Buffer) => b.toString('base64url');

/** 一支假手機：有自己的訂閱，也能解開收到的通知 */
export function fakePhone(name = randomBytes(8).toString('hex')) {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return {
    subscription: { endpoint: `https://web.push.apple.com/${name}`, p256dh: b64(ecdh.getPublicKey()), auth: b64(auth) },
    open(body: Buffer): { web_push: number; notification: { title: string; body: string; navigate: string; tag: string } } {
      const salt = body.subarray(0, 16), theirs = body.subarray(21, 86), sealed = body.subarray(86);
      const derive = (salt: Buffer, secret: Buffer, info: Buffer, n: number) => Buffer.from(hkdfSync('sha256', secret, salt, info, n));
      const ikm = derive(auth, ecdh.computeSecret(theirs), Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), theirs]), 32);
      const aes = createDecipheriv('aes-128-gcm', derive(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), derive(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12));
      aes.setAuthTag(sealed.subarray(-16));
      const text = Buffer.concat([aes.update(sealed.subarray(0, -16)), aes.final()]);
      return JSON.parse(text.subarray(0, -1).toString());
    },
  };
}

export function makeKeys() {
  const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  return { d: jwk.d!, pub: b64(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')])) };
}

/** 檢查寄件人簽章，回傳裡面的聲明 */
export function checkVapid(header: string, pub: string) {
  const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(header)!;
  if (k !== pub) throw new Error('公鑰不符');
  const raw = Buffer.from(pub, 'base64url');
  const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64(raw.subarray(1, 33)), y: b64(raw.subarray(33)) } });
  const [head, claims, sign] = token!.split('.') as [string, string, string];
  if (!verify('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sign, 'base64url'))) throw new Error('簽章不符');
  return JSON.parse(Buffer.from(claims, 'base64url').toString()) as { aud: string; exp: number; sub: string };
}

/** 真的後端程式，在本機執行；寄給 Apple 的通知會被攔下來 */
export async function startBackend() {
  const { outputFiles } = await build({ entryPoints: ['worker/index.ts'], bundle: true, format: 'esm', write: false, external: ['cloudflare:workers'] });
  const keys = makeKeys();
  const pushes: { url: string; headers: Record<string, string>; body: Buffer }[] = [];
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    script: outputFiles[0]!.text,
    compatibilityDate: '2026-12-31',
    bindings: { SITE: 'https://site.example', VAPID_PUBLIC_KEY: keys.pub, VAPID_PRIVATE_KEY: keys.d },
    durableObjects: { REMINDERS: { className: 'Reminders', useSQLite: true } },
    outboundService: async (request) => {
      pushes.push({ url: request.url, headers: Object.fromEntries(request.headers), body: Buffer.from(await request.arrayBuffer()) });
      return new Response(null, { status: 201 });
    },
  }));
  await mf.ready;
  const call = (method: string, path: string, body?: string, headers: Record<string, string> = {}) =>
    mf.dispatchFetch('https://site.example' + path, { method, body, headers });
  return { mf, keys, pushes, call };
}
