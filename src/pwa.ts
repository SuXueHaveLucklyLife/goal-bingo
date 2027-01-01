/** 是不是從主畫面圖示打開的 */
export const isInstalled = () =>
  (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;

export interface OfflineStatus { ready: boolean; update: boolean }

let registration: ServiceWorkerRegistration | null = null;

/** 下載離線用的檔案，並留意有沒有新版本。開發時不啟用。 */
export function startOffline(onChange: (change: Partial<OfflineStatus>) => void) {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  void sw.ready.then(() => onChange({ ready: true }));
  void sw.register('./sw.js', { scope: './', updateViaCache: 'none' }).then((reg) => {
    registration = reg;
    // 原本就有一版在運作，再下載好另一版，才是更新。第一次安裝時兩個狀態會短暫重疊，不能算
    const found = (next: ServiceWorker | null) => { if (next?.state === 'installed') onChange({ update: true }); };
    if (reg.active && reg.active !== reg.waiting) found(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      if (reg.active) next?.addEventListener('statechange', () => found(next));
    });
  }).catch(() => {}); // 沒有網路時照常使用已經下載的版本
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration?.update().catch(() => {});
  });
}

/** 換成已經下載好的新版本。手機裡的資料不受影響。 */
export function applyUpdate() {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  registration?.waiting?.postMessage('update');
}
