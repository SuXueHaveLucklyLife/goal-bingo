/**
 * iPhone 的鍵盤會蓋住網頁，而不是把網頁變矮。這裡把 App 縮到鍵盤上方的範圍，
 * 輸入框捲到看得見的地方。
 */
export function watchKeyboard(onTyping: (typing: boolean) => void): () => void {
  const on = new AbortController();
  const root = document.documentElement;
  const view = window.visualViewport;
  const typingIn = () => {
    const el = document.activeElement;
    return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['file', 'date'].includes(el.type)) ? el : null;
  };
  let open = false;
  const fit = () => {
    const el = typingIn();
    const now = Boolean(el && view && view.scale < 1.05 && innerHeight - view.height > 120);
    root.classList.toggle('kb', now);
    if (now) {
      root.style.setProperty('--vh', `${view!.height}px`);
      root.style.setProperty('--vt', `${view!.offsetTop}px`);
      if (!open) requestAnimationFrame(() => el!.scrollIntoView({ block: 'center' }));
    } else {
      root.style.removeProperty('--vh');
      root.style.removeProperty('--vt');
      if (open) scrollTo(0, 0); // iOS 收起鍵盤後，畫面有時會停在被推上去的位置
    }
    open = now;
  };
  // iOS 收鍵盤的動畫結束後，位置有時才回報錯誤，所以過一會再校正一次
  document.addEventListener('focusout', () => setTimeout(() => { if (!typingIn()) { fit(); scrollTo(0, 0); } }, 400), { signal: on.signal });
  const focus = () => setTimeout(() => {
    const el = typingIn();
    onTyping(el !== null);
    fit();
    if (open) el?.scrollIntoView({ block: 'center' });
  });
  document.addEventListener('focusin', focus, { signal: on.signal });
  document.addEventListener('focusout', focus, { signal: on.signal });
  view?.addEventListener('resize', fit, { signal: on.signal });
  view?.addEventListener('scroll', fit, { signal: on.signal });
  return () => on.abort();
}
