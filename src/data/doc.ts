import { localToday, yearOf } from '../domain/dates';
import { defaultCategories, type Category } from '../domain/categories';
import type { Draft } from '../domain/drafts';
import type { AppState } from '../domain/types';

/** 手機裡存的全部內容（圖片另外存）。整份一起寫入，不會只存到一半。 */
export interface Doc {
  state: AppState | null;
  /** 第一次設定填到一半的內容 */
  drafts: Draft[] | null;
  categories: Category[];
  /** 這張賓果板是哪一年的 */
  year: number;
  /** 最上方的一句話。空白就不顯示 */
  motto: string;
  createdOn: string | null;
  lastBackupOn: string | null;
  /** 在這天之前不再提醒備份 */
  remindAfter: string | null;
  /** 只在範例使用：假裝今天是這一天 */
  simToday: string | null;
}

export const emptyDoc = (): Doc => ({
  state: null, drafts: null, categories: defaultCategories(), year: yearOf(localToday()), motto: '', createdOn: null, lastBackupOn: null, remindAfter: null, simToday: null,
});

/** 補上舊資料沒有的欄位，讓之前存的內容和備份都能繼續使用。 */
export function upgradeDoc(old: Doc): Doc {
  const doc = { ...emptyDoc(), ...old };
  doc.drafts = doc.drafts?.map((d) => ({ ...d, category: d.category ?? null })) ?? null;
  if (!doc.state) return doc;
  const goals = doc.state.goals.map((g) => ({
    ...g,
    category: g.category ?? null,
    targetChanges: g.targetChanges ?? [],
    replaced: g.replaced.map((r) => ({ ...r, category: r.category ?? null, targetChanges: r.targetChanges ?? [] })),
  }));
  return { ...doc, year: yearOf(goals[0]!.due), state: { ...doc.state, goals } };
}

export interface StoredImage {
  type: string;
  bytes: ArrayBuffer;
}

export const usedImages = (doc: Doc): Set<string> =>
  new Set(doc.state?.rewards.flatMap((r) => (r.imageId ? [r.imageId] : [])) ?? []);
