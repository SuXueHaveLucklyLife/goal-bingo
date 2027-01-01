import { t } from '../i18n';

/** iPhone 的畫面尺寸，只顯示在設定頁給使用者截圖回報，不會傳出去。 */
export function screenInfo(): string[] {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;width:0;padding-top:var(--sat);padding-bottom:var(--sab)';
  document.body.append(probe);
  const { paddingTop, paddingBottom } = getComputedStyle(probe);
  const size = (height: string) => { probe.style.height = height; probe.style.padding = '0'; return Math.round(probe.getBoundingClientRect().height); };
  const [d, l, v] = ['100dvh', '100lvh', '100vh'].map(size);
  probe.remove();
  const view = visualViewport, s = t.screen;
  return [
    `${s.screen} ${screen.width}×${screen.height}`,
    `${s.view} ${innerWidth}×${innerHeight}${screen.height - innerHeight > 2 ? s.short(screen.height - innerHeight) : s.full}`,
    `${s.visible} ${Math.round(view?.height ?? 0)}, ${s.offset} ${Math.round(view?.offsetTop ?? 0)}, ${s.scroll} ${Math.round(scrollY)}`,
    `dvh ${d}, lvh ${l}, vh ${v}`,
    `${s.safe}: ${s.top} ${parseFloat(paddingTop)}, ${s.bottom} ${parseFloat(paddingBottom)}`,
  ];
}
