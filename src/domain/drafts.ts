import { t } from '../i18n';
import { later, yearOf, yearStart } from './dates';
import { findCategory, type Category } from './categories';
import { frequencyLabel, parseFrequency, suggestTotal, type Suggestion } from './frequency';
import { goalProblem } from './goals';
import type { ParsedLine } from './parse';
import type { Goal, GoalInput } from './types';

/** 表單上還沒存檔的目標。target 保留文字，才能清空重打。 */
export interface Draft {
  name: string;
  target: string;
  due: string;
  /** 使用者已經替哪一種頻率說法決定過總次數 */
  confirmedFor: string | null;
  category: string | null;
  /** 貼上時寫了還沒有的分類，等使用者決定要不要新增 */
  unknownCategory?: string;
  /** 貼上時寫的日期原文，用來提醒讀成了哪一天。改過期限就拿掉 */
  dateText?: string;
  monthFirst?: boolean;
}

export const blankDraft = (): Draft => ({ name: '', target: '1', due: '', confirmedFor: null, category: null });

export const isBlank = (d: Draft) => !d.name.trim() && !d.due;

export const fromParsed = (p: ParsedLine, list: readonly Category[] = []): Draft => ({
  name: p.name,
  target: p.target === null ? '' : String(p.target),
  due: p.due,
  confirmedFor: null,
  ...(p.due && p.dateText ? { dateText: p.dateText, monthFirst: p.monthFirst } : {}),
  ...matchCategory(p.category, list),
});

function matchCategory(name: string | undefined, list: readonly Category[]): Pick<Draft, 'category' | 'unknownCategory'> {
  const found = name === undefined ? undefined : findCategory(list, name);
  return name === undefined || found ? { category: found?.id ?? null } : { category: null, unknownCategory: name };
}

/** 新增分類之後，把寫了同一個名稱的都歸進去。 */
export const adoptCategory = (drafts: readonly Draft[], list: readonly Category[]): Draft[] =>
  drafts.map((d) => (d.unknownCategory && findCategory(list, d.unknownCategory) ? { ...d, ...matchCategory(d.unknownCategory, list), unknownCategory: undefined } : d));

/** 修改既有目標時，原本的總次數已經確認過了。 */
export const fromGoal = (g: Goal): Draft => ({
  name: g.name,
  target: String(g.target),
  due: g.due,
  category: g.category,
  confirmedFor: parseFrequency(g.name)?.key ?? null,
});

export const withTarget = (d: Draft, target: string): Draft => ({
  ...d,
  target: target.replace(/\D/g, '').slice(0, 5),
  confirmedFor: parseFrequency(d.name)?.key ?? null,
});

export interface FrequencyHint {
  label: string;
  suggestion: Suggestion | null;
  confirmed: boolean;
}

export function frequencyHint(d: Draft, today: string): FrequencyHint | null {
  const f = parseFrequency(d.name);
  if (!f) return null;
  return {
    label: frequencyLabel(f),
    suggestion: d.due ? suggestTotal(f, later(today, yearStart(yearOf(d.due))), d.due) : null,
    confirmed: d.confirmedFor === f.key,
  };
}

export const toInput = (d: Draft): GoalInput => ({
  name: d.name.trim(),
  target: Number(d.target),
  due: d.due,
  category: d.category,
});

/** 存檔前的檢查。寫了頻率、但還沒確認總次數時不能存。 */
export function draftProblem(d: Draft, today: string, earliest: string, year: number): string | null {
  const hint = frequencyHint(d, today);
  if (hint && !hint.confirmed) return t.frequency.ask(hint.label);
  return goalProblem(toInput(d), earliest, year);
}

/** 把貼上的目標依序放進空格；放不下時回傳 null，不會偷偷丟掉。 */
export function fillBlanks(drafts: readonly Draft[], added: readonly Draft[]): Draft[] | null {
  const queue = added.slice();
  const next = drafts.map((d) => (isBlank(d) && queue.length ? queue.shift()! : d));
  return queue.length ? null : next;
}
