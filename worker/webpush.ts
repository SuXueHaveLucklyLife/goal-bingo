import type { Subscription } from './schedule';

/** Web Push：內容加密（RFC 8291）和寄件人簽章（RFC 8292）。全部用內建的 Web Crypto。 */
const utf8 = (s: string) => new TextEncoder().encode(s);
export const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const fromB64 = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const ES = { name: 'ECDSA', namedCurve: 'P-256' };

/** 用公開和私密兩段金鑰組成可用的金鑰 */
export const privateJwk = (pub: string, d: string) => {
  const raw = fromB64(pub);
  return { kty: 'EC', crv: 'P-256', x: toB64(raw.slice(1, 33)), y: toB64(raw.slice(33, 65)), d };
};

async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, length: number) {
  const k = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, k, length * 8));
}

/** fixed 只給測試用，拿來對照規格書的範例 */
export async function encrypt(text: string, to: Pick<Subscription, 'p256dh' | 'auth'>, fixed?: { salt: Uint8Array; pub: string; d: string }) {
  let mine: CryptoKey, pub: Uint8Array;
  if (fixed) {
    mine = await crypto.subtle.importKey('jwk', privateJwk(fixed.pub, fixed.d), EC, false, ['deriveBits']);
    pub = fromB64(fixed.pub);
  } else {
    const pair = (await crypto.subtle.generateKey(EC, true, ['deriveBits'])) as CryptoKeyPair;
    mine = pair.privateKey;
    pub = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  }
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const theirs = fromB64(to.p256dh);
  const theirKey = await crypto.subtle.importKey('raw', theirs, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey } as unknown as SubtleCryptoDeriveKeyAlgorithm, mine, 256));
  const ikm = await hkdf(fromB64(to.auth), shared, concat(utf8('WebPush: info\0'), theirs, pub), 32);
  const [key, nonce] = await Promise.all([hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16), hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12)]);
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(utf8(text), new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 16, 0, pub.length]), pub, sealed);
}

export interface Keys { pub: string; d: string; site: string }

export async function vapid(endpoint: string, keys: Keys, now: number) {
  const part = (o: object) => toB64(utf8(JSON.stringify(o)));
  const head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: keys.site });
  const key = await crypto.subtle.importKey('jwk', privateJwk(keys.pub, keys.d), ES, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(head)));
  return `vapid t=${head}.${toB64(signature)}, k=${keys.pub}`;
}

/** ok：Apple 收下了；gone：這支手機的訂閱已失效；later：稍後再試 */
export type Sent = { result: 'ok' | 'gone' | 'later'; status: number; reason: string };

export async function send(to: Subscription, payload: object, keys: Keys, now: number): Promise<Sent> {
  try {
    const res = await fetch(to.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapid(to.endpoint, keys, now),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '43200', // 手機關機時，Apple 最多保留 12 小時
        Urgency: 'high',
      },
      body: await encrypt(JSON.stringify(payload), to),
      signal: AbortSignal.timeout(20_000),
    });
    const reason = (await res.text()).slice(0, 200);
    return { result: res.ok ? 'ok' : res.status === 404 || res.status === 410 ? 'gone' : 'later', status: res.status, reason };
  } catch (e) {
    return { result: 'later', status: 0, reason: e instanceof Error ? e.name : 'error' };
  }
}
