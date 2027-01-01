import { en } from './en';
import { zh, type Messages } from './zh';

import type { Lang } from './lang';

export type { Lang };
/** auto：跟著手機 */
export type LangChoice = Lang | 'auto';
export type { Messages };

export const ALL: Record<Lang, Messages> = { zh, en };
const KEY = 'goal-bingo:lang';

/** 目前語言的所有文字。切換後，下次讀取就是新的語言，所以不要在模組載入時先存起來。 */
export let t: Messages = zh;
export let lang: Lang = 'zh';
let listeners: (() => void)[] = [];

/** 中文（不分地區）用繁體中文，其他都用英文 */
export const phoneLang = (languages: readonly string[]): Lang => (/^zh\b/i.test(languages[0] ?? '') ? 'zh' : 'en');

export function setLang(next: Lang) {
  lang = next;
  t = ALL[next];
}

export function savedChoice(): LangChoice {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch { /* 讀不到就跟著手機 */ }
  return 'auto';
}

function apply(choice: LangChoice) {
  setLang(choice === 'auto' ? phoneLang(navigator.languages) : choice);
  document.documentElement.lang = t.htmlLang;
}

/** App 打開時呼叫一次 */
export const startLang = () => {
  apply(savedChoice());
  addEventListener('languagechange', () => { apply(savedChoice()); listeners.forEach((f) => f()); });
};

export function chooseLang(choice: LangChoice) {
  try {
    if (choice === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch { /* 存不了時，這次仍然套用 */ }
  apply(choice);
  listeners.forEach((f) => f());
}

export function onLang(f: () => void) {
  listeners.push(f);
  return () => { listeners = listeners.filter((x) => x !== f); };
}
