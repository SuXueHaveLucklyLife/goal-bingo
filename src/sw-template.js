/* 離線功能。只管理 App 的程式檔，完全不碰手機裡的目標、進度和獎勵（那些在 IndexedDB）。
   同一個網域可能還有別的作品，所以只處理自己資料夾裡的檔案，也只刪自己的快取。 */
const HOME = self.registration.scope;
const PREFIX = 'goal-bingo:app:' + new URL(HOME).pathname + ':';
const CACHE = PREFIX + '__BUILD__';
const FILES = __FILES__;

// 全部下載成功才算安裝好；缺一個就保留舊版
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(new URL(f, HOME), { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// 新版本等使用者按「更新」或下次完全關閉後才接手，不會在使用中突然換掉
self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(request.mode === 'navigate' ? HOME : request, { ignoreSearch: true })) ?? fetch(request);
  })());
});

// iOS 18.4 以後會直接顯示通知並打開網址，不會執行到這裡。這段給較舊的系統用
self.addEventListener('push', (event) => {
  let note = {};
  try { note = event.data.json().notification; } catch { /* 內容讀不到也要顯示，否則 iPhone 會取消權限 */ }
  event.waitUntil(self.registration.showNotification(note.title ?? 'Goal Bingo', { body: note.body ?? 'A goal needs your attention. 有目標要處理。', tag: note.tag, lang: note.lang, icon: new URL('icons/192.png', HOME).href, data: note.navigate ?? HOME }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data ?? HOME;
  event.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => c.url.startsWith(HOME));
    if (!open) return self.clients.openWindow(url);
    open.postMessage({ open: url });
    await open.focus();
  })());
});
