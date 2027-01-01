import { describe, expect, it } from 'vitest';
import { decodeBackup, encodeBackup } from '../src/data/backup';
import { emptyDoc, upgradeDoc, type Doc } from '../src/data/doc';
import { addCategory, countByCategory, defaultCategories, moveCategory, renameCategory } from '../src/domain/categories';
import { adoptCategory, fromParsed } from '../src/domain/drafts';
import { addOne, createState, editGoal, markDone, replaceGoal } from '../src/domain/goals';
import { LINES } from '../src/domain/lines';
import { parseLine } from '../src/domain/parse';
import { dealRewards } from '../src/domain/rewards';
import { sampleDoc as sample, sampleToday } from '../src/example/sample';
import { board, inputs, newId, seeded, TODAY, withRewards } from './helpers';

const SAMPLE_TODAY = sampleToday(2027);
const sampleDoc = () => sample(2027);
const list = defaultCategories();
const names = (l: { name: string }[]) => l.map((c) => c.name);

describe('分類清單', () => {
  it('預設六個，順序正確', () => expect(names(list)).toEqual(['健康', '學習', '工作', '生活', '人際', '興趣']));
  it('新增、改名、調整順序，編號和顏色都不變', () => {
    const added = addCategory(list, ' 理財 ', () => 'money');
    expect(added.at(-1)).toEqual({ id: 'money', name: '理財', color: 6 });
    const renamed = renameCategory(added, 'home', '考試');
    expect(renamed[3]).toEqual({ ...list[3], name: '考試' });
    const moved = moveCategory(renamed, 'home', -1);
    expect(names(moved)).toEqual(['健康', '學習', '考試', '工作', '人際', '興趣', '理財']);
    expect(moved[2]).toEqual(renamed[3]);
  });
  it('第一個不能再往上，最後一個不能再往下', () => {
    expect(moveCategory(list, 'health', -1)).toEqual(list);
    expect(moveCategory(list, 'fun', 1)).toEqual(list);
  });
  it.each([['空白', ' ', '請填'], ['重複', '工作', '已經有'], ['太長', '一二三四五六七', '最多 6'], ['和未分類同名', '未分類', '已經有'], ['有分隔符號', 'a｜b', '不能有']])(
    '不接受%s的名稱', (_, name, message) => {
      expect(() => addCategory(list, name)).toThrow(message);
      if (name !== '工作') expect(() => renameCategory(list, 'health', name)).toThrow(message);
    });
  it('改名成原本的名稱不算重複', () => expect(renameCategory(list, 'health', '健康')).toEqual(list));
});

describe('目標的分類', () => {
  it('完成數照分類計算，未分類排最後，沒有目標的分類不列', () => {
    let s = createState(inputs().map((g, i) => ({ ...g, category: i < 5 ? 'home' : i < 7 ? 'health' : null })), TODAY, newId);
    s = markDone(s, 0, TODAY, true);
    expect(countByCategory(list, s.goals).map((c) => [c.category?.name ?? '未分類', c.done, c.total])).toEqual([['健康', 0, 2], ['生活', 1, 5], ['未分類', 0, 9]]);
  });
  it('未完成時可以改分類，不影響進度、次數紀錄和期限', () => {
    const s = addOne(board({ target: 5 }), 0, TODAY);
    const g = s.goals[0]!;
    const next = editGoal(s, 0, { name: g.name, target: 5, category: 'home' }, TODAY).goals[0]!;
    expect(next).toEqual({ ...g, category: 'home' });
    expect(editGoal({ ...s, goals: [next, ...s.goals.slice(1)] }, 0, { name: '改名', target: 5 }, TODAY).goals[0]!.category).toBe('home');
  });
  it('完成後分類也鎖定，不能改', () => {
    const s = markDone(createState(inputs({ category: 'home' }), TODAY, newId), 0, TODAY, true);
    const { name, target } = s.goals[0]!;
    for (const category of ['health', null]) expect(() => editGoal(s, 0, { name, target, category }, TODAY, true)).toThrow('鎖定');
    expect(s.goals[0]!.category).toBe('home');
  });
  it('換目標時，舊目標的分類留在紀錄裡', () => {
    const s = replaceGoal(createState(inputs({ category: 'home' }), TODAY, newId), 0, { name: '新', target: 1, due: '2027-08-01', category: 'fun' }, TODAY, newId);
    expect([s.goals[0]!.category, s.goals[0]!.replaced[0]!.category]).toEqual(['fun', 'home']);
  });
  it('有沒有分類，連線和獎勵的結果完全一樣', () => {
    const play = (category: string | null) => {
      let s = dealRewards(withRewards(createState(inputs({ category }), TODAY, newId)), TODAY, seeded(7));
      for (const c of [...LINES[0]!, ...LINES[4]!]) if (!s.goals[c]!.completedOn) s = addOne(s, c, TODAY, true);
      return [s.wins, s.assignment, s.rewards];
    };
    expect(play('home')).toEqual(play(null));
  });
});

describe('貼上時寫分類', () => {
  it.each([
    ['健康｜學會攝影，6/30', '健康', '學會攝影', '2027-06-30'],
    ['健康|學會攝影，6/30', '健康', '學會攝影', '2027-06-30'],
    ['3. 工作 ｜ 背單字 500 個，12/31', '工作', '背單字 500 個', '2027-12-31'],
    ['學會攝影，6/30', undefined, '學會攝影', '2027-06-30'],
    ['未分類｜學會攝影，6/30', undefined, '學會攝影', '2027-06-30'],
    ['6/30｜學會攝影', undefined, '學會攝影', '2027-06-30'],
    ['學會攝影｜6/30', undefined, '學會攝影', '2027-06-30'],
    ['每天早上先喝一杯水｜再出門，6/30', undefined, '每天早上先喝一杯水｜再出門', '2027-06-30'],
  ])('%s', (source, category, name, due) => {
    const p = parseLine(source, 2027);
    expect([p.category, p.name, p.due]).toEqual([category, name, due]);
  });
  it('已有的分類直接歸類；沒有的先放未分類，新增後才歸進去', () => {
    const drafts = ['生活｜整理房間，6/30', '理財｜存錢，6/30', '散步，6/30'].map((l) => fromParsed(parseLine(l, 2027), list));
    expect(drafts.map((d) => d.category)).toEqual(['home', null, null]);
    expect(drafts[1]!.unknownCategory).toBe('理財');
    const more = addCategory(list, '理財', () => 'money');
    expect(adoptCategory(drafts, more).map((d) => [d.category, d.unknownCategory])).toEqual([['home', undefined], ['money', undefined], [null, undefined]]);
  });
});

describe('舊資料與備份', () => {
  /** 1.0.0 版存的樣子：完全沒有分類 */
  const old = (): Doc => {
    const d = structuredClone(sampleDoc());
    delete (d as Partial<Doc>).categories;
    for (const g of d.state!.goals) delete (g as { category?: unknown }).category;
    return d;
  };
  it('舊資料補上預設分類，目標都是未分類，其他一字不變', () => {
    const before = old(), after = upgradeDoc(structuredClone(before));
    expect(after.categories).toEqual(list);
    expect(after.state!.goals.every((g) => g.category === null)).toBe(true);
    const { categories: _, ...rest } = after;
    expect({ ...rest, state: { ...rest.state!, goals: rest.state!.goals.map(({ category: __, ...g }) => g) } }).toEqual(before);
  });
  it('舊的草稿也能繼續填', () => {
    const d = { ...emptyDoc(), drafts: [{ name: '甲', target: '1', due: '', confirmedFor: null }] } as unknown as Doc;
    expect(upgradeDoc(d).drafts![0]!.category).toBeNull();
  });
  it('舊備份可以匯入；新備份的分類完整回來', async () => {
    const pack = (d: Doc) => encodeBackup(d, async () => null, SAMPLE_TODAY).then(decodeBackup);
    expect((await pack(old())).doc.categories).toEqual(list);
    const mine = { ...sampleDoc(), categories: moveCategory(addCategory(list, '理財', () => 'money'), 'money', -1) };
    expect((await pack(mine)).doc).toEqual(mine);
  });
  it('拒絕分類對不起來的備份', async () => {
    const d = sampleDoc();
    await expect(encodeBackup({ ...d, categories: list.slice(1).filter((c) => c.id !== 'learn') }, async () => null, SAMPLE_TODAY).then(decodeBackup)).rejects.toThrow('沒有更動');
  });
});
