import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { decodeBackup, encodeBackup } from '../src/data/backup';
import { loadDoc, loadImage, saveDoc } from '../src/data/db';
import { emptyDoc, type Doc, type StoredImage } from '../src/data/doc';
import { addOne, editGoal, extendGoal, isOverdue, removeOne, replaceGoal } from '../src/domain/goals';
import { isDone } from '../src/domain/lines';
import { setWinStatus } from '../src/domain/rewards';
import { sampleDoc as sample, sampleToday } from '../src/example/sample';

const SAMPLE_TODAY = sampleToday(2027);
const sampleDoc = () => sample(2027);

const image: StoredImage = { type: 'image/jpeg', bytes: new Uint8Array([0, 255, 1, 2, 128, 7]).buffer };
const images = new Map([['pic', image]]);

function busyDoc(): Doc {
  const doc = sampleDoc();
  let s = addOne(doc.state!, 3, SAMPLE_TODAY, true);
  s = setWinStatus(s, 0, 'used');
  s = addOne(s, 15, SAMPLE_TODAY, true);
  s = extendGoal(s, 6, '2027-07-01', SAMPLE_TODAY);
  s = replaceGoal(s, 9, { name: '新目標', target: 4, due: '2027-08-01' }, SAMPLE_TODAY);
  s = editGoal(s, 8, { name: '早睡 150 天', target: 150 }, SAMPLE_TODAY);
  return { ...doc, state: { ...s, rewards: s.rewards.map((r, i) => (i === 2 ? { ...r, imageId: 'pic' } : r)) } };
}
const repack = async (change: (raw: Doc) => void) => {
  const doc = structuredClone(busyDoc());
  change(doc);
  return encodeBackup(doc, async () => image, SAMPLE_TODAY);
};

/** 還沒有「修改次數」紀錄的舊版資料 */
const oldDoc = () => {
  const old = structuredClone(busyDoc());
  for (const g of old.state!.goals) for (const x of [g, ...g.replaced]) delete (x as { targetChanges?: unknown }).targetChanges;
  return old;
};

beforeEach(() => saveDoc(emptyDoc()));

it('範例資料的安排正確：一條線差一格、再一格連成三條、兩個逾期', () => {
  let s = sampleDoc().state!;
  expect(s.wins).toEqual([]);
  expect(s.goals.flatMap((g, i) => (isOverdue(g, SAMPLE_TODAY) ? [i] : []))).toEqual([6, 9]);
  s = addOne(s, 3, SAMPLE_TODAY, true);
  expect(s.wins.map((w) => w.line)).toEqual([0]);
  s = addOne(s, 15, SAMPLE_TODAY, true);
  expect(s.wins.map((w) => w.line)).toEqual([0, 3, 7, 8]);
});

describe('完成標準 5：儲存', () => {
  it('存檔後讀回來完全相同，圖片也在', async () => {
    const doc = busyDoc();
    await saveDoc(doc, images);
    expect(await loadDoc()).toEqual(doc);
    expect(await loadImage('pic')).toEqual(image);
  });
  it('之前存的舊資料可以直接使用，也能繼續修改次數', async () => {
    await saveDoc(oldDoc());
    const s = (await loadDoc())!.state!;
    expect(s.goals.every((g) => g.targetChanges.length === 0)).toBe(true);
    expect(editGoal(s, 8, { name: '早睡', target: 120 }, SAMPLE_TODAY).goals[8]!.targetChanges).toHaveLength(1);
  });
  it('連續快速存檔，最後一次為準', async () => {
    await Promise.all([1, 2, 3].map((n) => saveDoc({ ...emptyDoc(), createdOn: `2027-01-0${n}` })));
    expect((await loadDoc())!.createdOn).toBe('2027-01-03');
  });
  it('清除後，目標、獎勵和圖片都不留', async () => {
    await saveDoc(busyDoc(), images);
    await saveDoc(emptyDoc());
    expect(await loadDoc()).toEqual(emptyDoc());
    expect(await loadImage('pic')).toBeNull();
  });
});

describe('完成標準 5：備份', () => {
  it('匯出再匯入完全相同，包含圖片、獎勵對應和各種紀錄', async () => {
    const doc = busyDoc();
    const back = await decodeBackup(await encodeBackup(doc, async (id) => images.get(id) ?? null, SAMPLE_TODAY));
    expect(back).toEqual({ doc, images, exportedOn: SAMPLE_TODAY });
  });
  it('舊版匯出的備份仍可匯入', async () => {
    const { doc } = await decodeBackup(await encodeBackup(oldDoc(), async () => image, SAMPLE_TODAY));
    expect(doc.state!.goals[9]!.replaced[0]!.targetChanges).toEqual([]);
  });
  it('匯入後，已完成的目標仍然鎖定，未完成的仍可 −1', async () => {
    const { doc } = await decodeBackup(await repack(() => {}));
    doc.state!.goals.forEach((g, i) => {
      if (isDone(g)) expect(() => removeOne(doc.state!, i)).toThrow('鎖定');
      else expect(() => removeOne(doc.state!, i)).not.toThrow();
    });
  });
  it('直接打開備份檔，看不到獎勵、目標或對應', async () => {
    const text = await repack(() => {});
    for (const secret of ['買一束花', '健康檢查', 'assignment', 'rewards']) {
      expect(text).not.toContain(secret);
      expect(atob(JSON.parse(text).data)).not.toContain(secret);
    }
  });
  it.each<[string, (d: Doc) => void]>([
    ['次數已滿卻沒有完成日期（想解鎖）', (d) => { d.state!.goals[0]!.completedOn = null; }],
    ['有完成日期但次數不足', (d) => { d.state!.goals[0]!.count = 0; }],
    ['獎勵對應重複', (d) => { d.state!.assignment![1] = d.state!.assignment![2]!; }],
    ['同一條線得獎兩次', (d) => { d.state!.wins.push(d.state!.wins[0]!); }],
    ['修改次數的紀錄不合理', (d) => { d.state!.goals[8]!.targetChanges[0]!.to = 0; }],
    ['目標不在同一年', (d) => { d.state!.goals[1]!.due = '2028-01-01'; }],
    ['少一個目標', (d) => { d.state!.goals.pop(); }],
    ['沒有資料', (d) => { d.state = null; }],
  ])('拒絕不合理的備份：%s', async (_, change) => {
    await expect(repack(change).then(decodeBackup)).rejects.toThrow('沒有更動你現在的資料');
  });
  it('拒絕損壞、不相干或較新版本的檔案', async () => {
    const file = JSON.parse(await repack(() => {}));
    const d: string = file.data;
    await expect(decodeBackup(JSON.stringify({ ...file, data: d.slice(0, d.length / 2) }))).rejects.toThrow('損壞');
    await expect(decodeBackup('你好')).rejects.toThrow('不是賓果板');
    await expect(decodeBackup('null')).rejects.toThrow('不是賓果板');
    await expect(decodeBackup(JSON.stringify({ ...file, format: 2 }))).rejects.toThrow('較新的版本');
  });
});
