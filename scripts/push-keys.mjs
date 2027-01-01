// 產生推播用的一組金鑰：npm run push:keys。只顯示在畫面上，不會存檔。
// Creates a key pair for push reminders. It is only printed, never saved.
const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const { x, y, d } = await crypto.subtle.exportKey('jwk', privateKey);
const pub = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]).toString('base64url');
console.log(`Public key  公開金鑰 → wrangler.jsonc, VAPID_PUBLIC_KEY\n${pub}\n`);
console.log(`Private key 私密金鑰 → npx wrangler secret put VAPID_PRIVATE_KEY\n${d}\n`);
console.log('Keep the private key out of files, screenshots and Git. 私密金鑰不要存進檔案、截圖或 Git。');
