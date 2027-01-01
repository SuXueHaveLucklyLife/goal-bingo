import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { loadImage } from '../data/db';
import { t } from '../i18n';

export const errorText = (e: unknown) => (e instanceof Error ? e.message : t.error);

/** 頁面標題，固定在最上方。內容捲到後面時才墊上霧面，標題本身永遠完整。 */
export function useTop(text: string) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const main = ref.current!.closest('main')!;
    main.scrollTop = 0; // 換了內容就從頭看，不沿用上一頁捲到的位置
    const check = () => ref.current?.classList.toggle('over', main.scrollTop > 2);
    check();
    main.addEventListener('scroll', check, { passive: true });
    return () => main.removeEventListener('scroll', check);
  }, [text]);
  return ref;
}

export const Title = ({ text }: { text: string }) => <h1 class="title" ref={useTop(text)}>{text}</h1>;

export function Sheet(props: { label: string; onClose?: () => void; center?: boolean; calm?: boolean; children: ComponentChildren }) {
  const ref = useRef<HTMLElement>(null);
  // 要在畫面出現的同時設定焦點；晚一步會搶走使用者剛點的輸入框
  useLayoutEffect(() => ref.current?.focus(), [props.label]);
  return (
    <div class="veil" onKeyDown={(e) => e.key === 'Escape' && props.onClose?.()}>
      <section ref={ref} class={'sheet' + (props.center ? ' center' : '') + (props.calm ? ' calm' : '')} role="dialog" aria-modal="true" aria-label={props.label} tabIndex={-1}>
        {props.children}
      </section>
    </div>
  );
}

export function StoredPicture({ id, alt, class: cls }: { id: string; alt: string; class: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    setUrl(null);
    loadImage(id)
      .then((image) => {
        if (!live || !image) return;
        made = URL.createObjectURL(new Blob([image.bytes], { type: image.type }));
        setUrl(made);
      })
      .catch(() => {});
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return url ? <img class={cls} src={url} alt={alt} /> : null;
}
