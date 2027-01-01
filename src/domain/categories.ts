import { ALL, t } from '../i18n';
import { isDone } from './lines';
import { RuleError, type Goal } from './types';

/** 目標只記分類的編號，所以改名和調整順序都不會動到目標。 */
export interface Category {
  id: string;
  name: string;
  /** 圓點顏色的編號，調整順序時不會變 */
  color: number;
}

/** 沒有分類的目標，在篩選時用的編號 */
export const UNSORTED = 'none';
/** 一個中文字算 1，英數算 0.6：中文 6 個字、英文 10 個字母，格子才放得下 */
const MAX_WIDTH = 6;
export const fitsCategory = (name: string) => [...name].reduce((n, ch) => n + (ch.charCodeAt(0) < 0x2e80 ? 0.6 : 1), 0) <= MAX_WIDTH + 1e-9;
export const isUnsortedName = (name: string) => Object.values(ALL).some((m) => same(m.unsorted, name));
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const COLORS = 8;

const IDS = ['health', 'learn', 'work', 'home', 'people', 'fun'];
export const defaultCategories = (): Category[] => t.categories.map((name, color) => ({ id: IDS[color]!, name, color }));

/** 沒有改過名字的內建分類，跟著目前的語言顯示。自己取的名字不動。 */
export function localizeCategories(list: readonly Category[]): Category[] {
  return list.map((c) => {
    const i = IDS.indexOf(c.id);
    const untouched = i >= 0 && Object.values(ALL).some((m) => m.categories[i] === c.name);
    const name = t.categories[i]!;
    return untouched && !list.some((x) => x.id !== c.id && same(x.name, name)) ? { ...c, name } : c;
  });
}

export const findCategory = (list: readonly Category[], name: string) => list.find((c) => same(c.name, name));

function checkName(list: readonly Category[], name: string, except?: string): string {
  const clean = name.trim();
  if (!clean) throw new RuleError(t.rule.categoryBlank);
  if (!fitsCategory(clean)) throw new RuleError(t.rule.categoryLong);
  if (/[|｜]/.test(clean)) throw new RuleError(t.rule.categoryBar);
  const twin = findCategory(list, clean);
  if (isUnsortedName(clean) || (twin && twin.id !== except)) throw new RuleError(t.rule.categorySame(clean));
  return clean;
}

export function addCategory(list: readonly Category[], name: string, newId: () => string = () => crypto.randomUUID()): Category[] {
  const clean = checkName(list, name);
  const used = (color: number) => list.filter((c) => c.color === color).length;
  const color = Array.from({ length: COLORS }, (_, i) => i).sort((a, b) => used(a) - used(b) || a - b)[0]!;
  return [...list, { id: newId(), name: clean, color }];
}

export const renameCategory = (list: readonly Category[], id: string, name: string): Category[] => {
  const clean = checkName(list, name, id);
  return list.map((c) => (c.id === id ? { ...c, name: clean } : c));
};

export function moveCategory(list: readonly Category[], id: string, by: 1 | -1): Category[] {
  const from = list.findIndex((c) => c.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

export interface CategoryCount { category: Category | null; done: number; total: number }

/** 有目標的分類和完成數，照使用者排的順序，未分類放最後。 */
export const countByCategory = (list: readonly Category[], goals: readonly Goal[]): CategoryCount[] =>
  [...list, null]
    .map((category) => {
      const mine = goals.filter((g) => g.category === (category?.id ?? null));
      return { category, done: mine.filter(isDone).length, total: mine.length };
    })
    .filter((c) => c.total > 0);
