import { t } from '../i18n';
import { setLiquidColors, type LiquidColors } from './liquid';

type Id = keyof typeof t.palettes;
interface Palette { id: Id; a: string; b: string; c: string; hot: string; light?: true }

export const PALETTES: Palette[] = [
  { id: 'rose', a: '#C27588', b: '#C9A3AF', c: '#C7A08F', hot: '255,105,130' },
  { id: 'deepsea', a: '#3F7FB0', b: '#7FA9C9', c: '#5F8F9B', hot: '80,165,245' },
  { id: 'aurora', a: '#3F9C84', b: '#8C86C9', c: '#7FBFA6', hot: '60,190,150' },
  { id: 'duskgold', a: '#B9853F', b: '#B98593', c: '#D0A878', hot: '235,155,60' },
  { id: 'pinkcream', a: '#FFC2D6', b: '#FFE9A8', c: '#FFD0DF', hot: '244,140,178', light: true },
];

const KEY = 'goal-bingo:palette';
export const paletteName = (id: Id) => t.palettes[id];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export function savedPalette(): string {
  try {
    const id = localStorage.getItem(KEY);
    if (PALETTES.some((p) => p.id === id)) return id!;
  } catch { /* 讀不到就用預設 */ }
  return PALETTES[0]!.id;
}

export function applyPalette(id: string) {
  const p = PALETTES.find((x) => x.id === id) ?? PALETTES[0]!;
  const bg = p.light ? '#FFFBE6' : '#07050A';
  const root = document.documentElement;
  root.classList.toggle('light', !!p.light);
  root.style.setProperty('--hot', p.hot);
  for (const k of ['a', 'b', 'c'] as const) root.style.setProperty('--orb-' + k, p[k]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  const colors: LiquidColors = {
    light: !!p.light, bg: rgb(bg), a: rgb(p.a), b: rgb(p.b), c: rgb(p.c),
    hot: p.hot.split(',').map(Number) as [number, number, number],
    base: rgb(p.light ? '#FFF3F0' : '#1C0F17'), line: rgb(p.light ? '#D9578A' : '#FFFFFF'),
  };
  setLiquidColors(colors);
}

export function choosePalette(id: string) {
  applyPalette(id);
  try {
    localStorage.setItem(KEY, id);
  } catch { /* 存不了時，這次仍然套用 */ }
}
