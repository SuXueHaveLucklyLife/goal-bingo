import { Fragment } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

const words = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null;

/** 大約幾個中文字寬；英數和空白算半個 */
const wide = (s: string) => [...s.trim()].reduce((n, c) => n + (c.charCodeAt(0) < 0x2e80 ? 0.5 : 1), 0);

/** 只有英數的小段。「100 times」這種長度留在同一行，更長的就讓它在空白處換行 */
const LATIN = /^[\x00-\u2e7f]+$/, SHORT = 10;

/** 切成不該拆開的小段：詞、數字加單位、標點跟著前面的字，落單的一個字跟著鄰近的詞。 */
export function phrases(text: string): string[] {
  if (!words) return [text];
  const out: string[] = [];
  let glue = false; // 前一段是數字或開頭的括號，下一個詞要接在一起
  for (const { segment, isWordLike } of words.segment(text)) {
    const last = out.length - 1;
    if (last >= 0 && (glue || (!isWordLike && !/^[「『（(《【]/.test(segment)))) out[last] += segment;
    else out.push(segment);
    if (segment.trim()) glue = /^[\d.,]+$/.test(segment) || /[「『（(《【]$/.test(segment);
  }
  return out.reduce<string[]>((all, piece) => {
    const last = all[all.length - 1];
    const alone = last !== undefined && /^\p{Script=Han}\s*$/u.test(last);
    if (last !== undefined && (/^[的了過著得們]$/.test(piece.trim()) || alone) && wide(last + piece) <= 5.5) all[all.length - 1] += piece;
    else all.push(piece);
    return all;
  }, []).flatMap((p) => (LATIN.test(p) && p.trim().length > SHORT ? p.split(/(?<=\s)(?=\S)/) : p));
}

/** 中文的詞不拆開。英文單字瀏覽器本來就不拆，太長時才允許用連字號斷開。 */
const keep = (p: string) => (LATIN.test(p) ? p.trim().length <= (/\s/.test(p.trim()) ? SHORT : 8) : wide(p) <= 6);

export function Phrase({ text }: { text: string }) {
  return <>{phrases(text).map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}<span class={keep(p) ? 'w' : 'w long'}>{p}</span></Fragment>)}</>;
}

const SIZES = [14, 13, 12];

/** 格子上的名稱：先試大字，放不下或會拆開詞才縮小；12px 仍放不下才省略。 */
export function CellName({ text, beside }: { text: string; beside: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current!, cell = el.parentElement!;
      const measure = () => cell.clientHeight - 8 - [...cell.children].filter((c) => c !== el).reduce((h, c) => h + (c as HTMLElement).offsetHeight + 2, 0);
      el.style.webkitLineClamp = 'none';
      cell.classList.remove('tight', 'no-dot');
      let room = measure();
      // 放不下時，先縮小字，再把分類和進度併成一行
      for (const size of [...SIZES, 0, 13, 12]) {
        if (!size) {
          cell.classList.add('tight');
          // 分類和進度放不進同一行，先收起色點；還是放不下，就維持兩行
          const meta = [...cell.querySelectorAll<HTMLElement>('.cell-meta>*')];
          const tooWide = () => meta.reduce((w, c) => w + c.offsetWidth + 5, -5) > cell.clientWidth - 6;
          if (tooWide()) cell.classList.add('no-dot');
          if (tooWide()) cell.classList.remove('tight', 'no-dot');
          room = measure();
          continue;
        }
        el.style.fontSize = `${size}px`;
        const split = [...el.querySelectorAll('.long')].some((w) => [...w.getClientRects()].filter((r) => r.width > 5).length > 1);
        if (el.scrollHeight <= room && el.scrollWidth <= el.clientWidth && !split) return;
      }
      if (el.scrollHeight <= room && el.scrollWidth <= el.clientWidth) return;
      el.style.webkitLineClamp = String(Math.max(1, Math.floor(room / (12 * 1.22))));
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [text, beside]);
  return <span class="cell-name" ref={ref}><Phrase text={text} /></span>;
}
