import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import type { WinView } from '../domain/rewards';
import { StoredPicture } from './common';
import { burst } from './liquid';
import { Phrase } from './phrase';

const OPEN_AT = 1050;

/** 從盒子裡噴出的玻璃碎光。位置固定算好，不用每次亂數。 */
const SPARKS = Array.from({ length: 22 }, (_, i) => {
  const angle = -Math.PI / 2 + (i - 10.5) * 0.235, far = 120 + ((i * 53) % 90);
  return `--x:${Math.round(Math.cos(angle) * far)}px;--y:${Math.round(Math.sin(angle) * far - 30)}px;--s:${6 + ((i * 7) % 11)}px;--r:${(i * 67) % 360}deg;--d:${(i * 29) % 160}ms`;
});

/** 打開後留在空中、慢慢漂浮的光滴 */
const MOTES = Array.from({ length: 14 }, (_, i) => `left:${(i * 37 + 6) % 96}%;top:${(i * 23 + 5) % 74}%;--s:${7 + ((i * 11) % 15)}px;--d:${1200 + i * 90}ms;--t:${5 + (i % 4)}s`);

function GiftBox() {
  return (
    <svg class="gift" viewBox="0 0 220 220" aria-hidden="true">
      <defs>
        <linearGradient id="g-face" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" class="g-pale" stop-opacity=".95" /><stop offset=".4" class="g-hot" stop-opacity=".85" /><stop offset="1" class="g-hot" stop-opacity=".45" />
        </linearGradient>
        <linearGradient id="g-band" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#fff" stop-opacity=".85" /><stop offset=".5" stop-color="#fff" stop-opacity=".4" /><stop offset="1" stop-color="#fff" stop-opacity=".75" />
        </linearGradient>
        <radialGradient id="g-light" cx=".5" cy="1" r="1">
          <stop offset="0" stop-color="#fff" /><stop offset=".45" class="g-pale" stop-opacity=".7" /><stop offset="1" class="g-hot" stop-opacity="0" />
        </radialGradient>
      </defs>
      <path class="beam" d="M52 112 L14 -40 H206 L168 112Z" fill="url(#g-light)" />
      <g class="base">
        <rect x="40" y="106" width="140" height="92" rx="18" fill="url(#g-face)" stroke="#fff" stroke-opacity=".8" stroke-width="1.5" />
        <rect x="97" y="106" width="26" height="92" fill="url(#g-band)" />
        <path d="M52 120c-3 20-3 42 0 62" stroke="#fff" stroke-opacity=".85" stroke-width="4" stroke-linecap="round" fill="none" />
        <path d="M168 176c-4 8-10 12-18 13" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round" fill="none" />
      </g>
      <g class="lid">
        <rect x="30" y="76" width="160" height="36" rx="14" fill="url(#g-face)" stroke="#fff" stroke-opacity=".9" stroke-width="1.5" />
        <rect x="95" y="76" width="30" height="36" fill="url(#g-band)" />
        <path d="M44 86c20-4 34-4 46-3" stroke="#fff" stroke-opacity=".9" stroke-width="4" stroke-linecap="round" fill="none" />
        <path d="M110 76C84 74 62 60 72 42s34 6 38 34c4-28 28-52 38-34s-12 32-38 34z" fill="#fff" fill-opacity=".38" stroke="#fff" stroke-width="2.2" stroke-linejoin="round" />
        <circle cx="110" cy="74" r="8" fill="#fff" fill-opacity=".85" />
      </g>
    </svg>
  );
}

/** 連線揭曉：盒子落下、晃動、打開，獎勵從光裡升起。點盒子可以馬上打開。 */
export function RevealSheet({ win, onPick }: { win: WinView; onPick: (status: 'kept' | 'used') => void }) {
  const ref = useRef<HTMLElement>(null);
  const [now, setNow] = useState(false);
  useLayoutEffect(() => ref.current?.focus(), []);
  useEffect(() => {
    const go = () => burst(innerWidth / 2, innerHeight * 0.42, 2);
    if (now) return go();
    const t = setTimeout(go, OPEN_AT);
    return () => clearTimeout(t);
  }, [now]);
  return (
    <div class={`veil stage${now ? ' now' : ''}${win.imageId ? ' has-picture' : ''}`} onClick={() => setNow(true)}>
      <div class="sky" aria-hidden="true"><i class="rays" /><i class="flash" />{MOTES.map((s, i) => <i key={i} class="mote" style={s} />)}</div>
      <section ref={ref} class="reveal" role="dialog" aria-modal="true" aria-label={t.reveal.label} tabIndex={-1}>
        <p class="reveal-line"><b>{t.reveal.line(win.lineName)}</b>{t.reveal.yours}</p>
        <div class="unbox">
          <GiftBox />
          {SPARKS.map((s, i) => <i key={i} class="spark" style={s} />)}
          {win.imageId && <div class="picture"><StoredPicture id={win.imageId} alt={win.text} class="reveal-pic" /></div>}
        </div>
        <h2 class="prize"><Phrase text={win.text} /></h2>
        <div class="reveal-actions">
          <button type="button" class="cta" onClick={() => onPick('kept')}>{t.reveal.keep}</button>
          <button type="button" class="ghost" onClick={() => onPick('used')}>{t.reveal.used}</button>
        </div>
      </section>
    </div>
  );
}
