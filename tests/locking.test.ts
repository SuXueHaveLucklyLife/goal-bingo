import { describe, expect, it } from 'vitest';
import { addOne, closeGoal, editGoal, extendGoal, markDone, removeOne, replaceGoal, swapPositions } from '../src/domain/goals';
import { NeedsConfirmation } from '../src/domain/types';
import { board, board as fresh, ready, TODAY } from './helpers';

/** 別格記錄過一次，賓果板就算開始了 */
const started = (s: ReturnType<typeof fresh>) => addOne(s, 15, TODAY, true);

const ASK = '完成後就不能再更改，確定完成了嗎？';

describe('完成前要先確認', () => {
  it('最後一次 +1：沒確認就不執行，次數不變', () => {
    const s = addOne(board({ target: 2 }), 0, TODAY);
    expect(() => addOne(s, 0, TODAY)).toThrow(NeedsConfirmation);
    expect(() => addOne(s, 0, TODAY)).toThrow(ASK);
    expect(s.goals[0]).toMatchObject({ count: 1, completedOn: null });
    expect(addOne(s, 0, TODAY, true).goals[0]).toMatchObject({ count: 2, completedOn: TODAY });
  });
  it('還不會完成的 +1 不需要確認', () => expect(addOne(board({ target: 3 }), 0, TODAY).goals[0]!.count).toBe(1));
  it('「忘了記錄」也要確認', () => {
    const s = board({ target: 9, due: '2027-06-01' });
    expect(() => markDone(s, 0, '2027-06-02')).toThrow(NeedsConfirmation);
    expect(markDone(s, 0, '2027-06-02', true).goals[0]).toMatchObject({ count: 9, completedOn: '2027-06-02' });
  });
  it.each([3, 2])('目前 3 次，把次數改成 %i 會完成，要先確認', (target) => {
    let s = ready({ target: 5 });
    for (let i = 0; i < 3; i++) s = addOne(s, 0, TODAY);
    for (const c of [1, 2, 3]) s = markDone(s, c, TODAY, true);
    expect(() => editGoal(s, 0, { name: '改', target }, TODAY)).toThrow(NeedsConfirmation);
    const done = editGoal(s, 0, { name: '改', target }, TODAY, true);
    expect(done.goals[0]).toMatchObject({ name: '改', target, count: target, completedOn: TODAY });
    expect(done.wins.map((w) => w.line)).toEqual([0]);
  });
  it('改成大於目前次數，不需要確認，進度保留', () => {
    const s = addOne(board({ target: 5 }), 0, TODAY);
    expect(editGoal(s, 0, { name: ' 新名 ', target: 2 }, TODAY).goals[0]).toMatchObject({ name: '新名', target: 2, count: 1, completedOn: null });
  });
  it('修改時不接受空白名稱或 0 次；逾期目標仍可修改名稱', () => {
    const s = board({ target: 5, due: '2027-06-01' });
    expect(() => editGoal(s, 0, { name: '', target: 5 }, TODAY)).toThrow('名稱');
    expect(() => editGoal(s, 0, { name: '甲', target: 0 }, TODAY, true)).toThrow('次數');
    expect(editGoal(s, 0, { name: '甲', target: 5 }, '2027-07-01').goals[0]!.name).toBe('甲');
  });
});

describe('開始記錄後，修改次數會留下紀錄', () => {
  const board = (over: object) => started(fresh(over));
  const edit = (s: ReturnType<typeof board>, target: number, on = TODAY, ok = false) => editGoal(s, 0, { name: '甲', target }, on, ok);
  it('每次修改都依序記下原本和新的次數、日期', () => {
    const s = edit(edit(board({ target: 50 }), 30), 40, '2027-06-01');
    expect(s.goals[0]!.targetChanges).toEqual([{ from: 50, to: 30, on: TODAY }, { from: 30, to: 40, on: '2027-06-01' }]);
  });
  it('只改名稱不算修改次數', () => expect(edit(board({ target: 50 }), 50).goals[0]!.targetChanges).toEqual([]));
  it('改小而直接完成時也有紀錄；還沒確認就不留', () => {
    const s = addOne(addOne(board({ target: 5 }), 0, TODAY), 0, TODAY);
    expect(() => edit(s, 1)).toThrow(NeedsConfirmation);
    expect(s.goals[0]!.targetChanges).toEqual([]);
    expect(edit(s, 1, TODAY, true).goals[0]).toMatchObject({ target: 1, count: 1, targetChanges: [{ from: 5, to: 1, on: TODAY }] });
  });
  it('換目標後，紀錄跟著舊目標保留，新目標重新開始', () => {
    const s = replaceGoal(edit(board({ target: 50 }), 30), 0, { name: '新', target: 1, due: '2027-12-31' }, TODAY);
    expect(s.goals[0]!.targetChanges).toEqual([]);
    expect(s.goals[0]!.replaced[0]!.targetChanges).toEqual([{ from: 50, to: 30, on: TODAY }]);
  });
});

describe('完成後永久鎖定：直接呼叫核心規則也會被擋下', () => {
  const s = markDone(ready({ target: 5, due: '2027-06-01' }), 0, TODAY, true);
  it.each([
    ['−1', () => removeOne(s, 0)],
    ['+1', () => addOne(s, 0, TODAY, true)],
    ['再次標記完成', () => markDone(s, 0, TODAY, true)],
    ['改名稱', () => editGoal(s, 0, { name: '改', target: 5 }, TODAY, true)],
    ['把次數改大', () => editGoal(s, 0, { name: '目標1', target: 9 }, TODAY, true)],
    ['延期', () => extendGoal(s, 0, '2027-12-31', TODAY)],
    ['換目標', () => replaceGoal(s, 0, { name: '新', target: 1, due: '2027-12-31' }, TODAY)],
  ])('不能%s', (_, act) => expect(act).toThrow('鎖定'));
  it('也不能換位置或選「就到這裡」', () => {
    expect(() => swapPositions(s, 0, 1)).toThrow();
    expect(() => closeGoal(s, 0, '2028-01-01')).toThrow();
  });
  it('其他還沒完成的目標不受影響', () => {
    expect(removeOne(addOne(s, 1, TODAY), 1).goals[1]!.count).toBe(0);
  });
});
