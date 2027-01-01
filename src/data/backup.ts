import { COLORS } from '../domain/categories';
import { isInYear, isRealDate, yearOf } from '../domain/dates';
import { t } from '../i18n';
import { MAX_TARGET } from '../domain/goals';
import { CELLS, completedLines, LINES } from '../domain/lines';
import type { AppState, Extension, TargetChange } from '../domain/types';
import { upgradeDoc, usedImages, type Doc, type StoredImage } from './doc';

/**
 * 備份檔外層是 JSON，內容壓縮後轉成 base64，打開檔案看不到獎勵藏在哪條線。
 * 這是避免不小心看到，不是防破解的加密。
 */
interface BackupFile {
  app: 'goal-bingo';
  format: 1;
  exportedOn: string;
  note: string;
  data: string;
}

export interface Backup {
  doc: Doc;
  images: Map<string, StoredImage>;
  exportedOn: string;
}

export class BackupError extends Error {}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const pipe = (data: BlobPart, via: CompressionStream | DecompressionStream) =>
  new Response(new Blob([data]).stream().pipeThrough(via)).arrayBuffer();

export async function encodeBackup(
  doc: Doc,
  getImage: (id: string) => Promise<StoredImage | null>,
  today: string,
): Promise<string> {
  const images: Record<string, { type: string; data: string }> = {};
  for (const id of usedImages(doc)) {
    const image = await getImage(id);
    if (!image) throw new BackupError(t.backup.missingPicture);
    images[id] = { type: image.type, data: toBase64(new Uint8Array(image.bytes)) };
  }
  const packed = await pipe(JSON.stringify({ doc, images }), new CompressionStream('gzip'));
  const file: BackupFile = {
    app: 'goal-bingo',
    format: 1,
    exportedOn: today,
    note: 'Goal Bingo backup. Import it from Settings in the app. 賓果板的備份，請從 App 的設定頁匯入。',
    data: toBase64(new Uint8Array(packed)),
  };
  return JSON.stringify(file);
}

export async function decodeBackup(text: string): Promise<Backup> {
  let file: Partial<Omit<BackupFile, 'format'>> & { format?: number };
  try {
    file = JSON.parse(text);
  } catch {
    throw new BackupError(t.backup.notBackup);
  }
  if (file?.app !== 'goal-bingo' || typeof file.data !== 'string') throw new BackupError(t.backup.notBackup);
  if (file.format !== 1) throw new BackupError(t.backup.newer);
  try {
    // gzip 內建檢查碼，內容損壞時會在這裡失敗
    const json = new TextDecoder().decode(await pipe(fromBase64(file.data), new DecompressionStream('gzip')));
    const raw = JSON.parse(json) as { doc: Doc; images: Record<string, { type: string; data: string }> };
    const doc: Doc = upgradeDoc(raw.doc);
    check(doc.state !== null && isValidState(doc.state) && validCategories(doc) && typeof doc.motto === 'string');
    const images = new Map<string, StoredImage>();
    for (const id of usedImages(doc)) {
      const image = raw.images[id];
      check(image !== undefined && image.type.startsWith('image/'));
      images.set(id, { type: image!.type, bytes: fromBase64(image!.data).buffer });
    }
    return { doc: { ...doc, drafts: null }, images, exportedOn: String(file.exportedOn) };
  } catch {
    throw new BackupError(t.backup.broken);
  }
}

function check(ok: boolean): asserts ok {
  if (!ok) throw new Error('invalid backup');
}

const int = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
const text = (s: unknown) => typeof s === 'string' && s.trim() !== '';

const validCategories = ({ categories, state }: Doc) => {
  const ids = new Set(categories.map((c) => c.id));
  return ids.size === categories.length && categories.every((c) => text(c.id) && text(c.name) && int(c.color, 0, COLORS - 1)) &&
    state!.goals.every((g) => g.category === null || ids.has(g.category));
};

const goalLike = (g: { name: string; target: number; count: number; due: string; extensions: Extension[]; targetChanges: TargetChange[] }, year: number) =>
  text(g.name) && int(g.target, 1, MAX_TARGET) && int(g.count, 0, g.target) && isInYear(g.due, year) &&
  g.extensions.every((e) => isInYear(e.from, year) && isInYear(e.to, year) && isRealDate(e.on)) &&
  g.targetChanges.every((c) => int(c.from, 1, MAX_TARGET) && int(c.to, 1, MAX_TARGET) && isRealDate(c.on));

export function isValidState(s: AppState): boolean {
  const { goals, rewards, assignment, wins } = s;
  const n = LINES.length;
  const year = yearOf(goals[0]?.due ?? ''); // 整張板都要是同一年
  return (
    s.version === 1 &&
    typeof s.positionsLocked === 'boolean' &&
    goals.length === CELLS &&
    new Set(goals.map((g) => g.id)).size === CELLS &&
    goals.every(
      (g) => text(g.id) && goalLike(g, year) &&
        // 完成日期和次數必須一致，匯入後才會維持鎖定
        (g.completedOn === null ? g.count < g.target : isRealDate(g.completedOn) && g.count === g.target && g.closedOn === null) &&
        (g.closedOn === null || isRealDate(g.closedOn)) &&
        g.replaced.every((r) => goalLike(r, year) && isRealDate(r.replacedOn)),
    ) &&
    rewards.length === n &&
    rewards.every((r) => typeof r.text === 'string' && (r.imageId === null || text(r.imageId))) &&
    (assignment === null
      ? wins.length === 0
      : assignment.length === n && new Set(assignment).size === n && assignment.every((r) => int(r, 0, n - 1)) &&
        rewards.every((r) => text(r.text))) &&
    new Set(wins.map((w) => w.line)).size === wins.length &&
    wins.every((w) => completedLines(goals).includes(w.line) && assignment?.[w.line] === w.reward && isRealDate(w.on) && ['new', 'kept', 'used'].includes(w.status))
  );
}
