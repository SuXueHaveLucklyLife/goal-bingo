import { describe, expect, it } from 'vitest';
import { addOne, editGoal, extendGoal, isFree, markDone, removeOne, swapPositions } from '../src/domain/goals';
import { board, ready, TODAY } from './helpers';

const NEW = { name: '新名稱', target: 8, due: '2027-06-01', category: 'cert' };

describe('第一次記錄前自由修改', () => {
  it('名稱、次數、期限、分類、位置都能改，提早或延後都不算延期，也不留紀錄', () => {
    const s = ready({ target: 5, due: '2027-08-01' });
    const once = editGoal(s, 0, NEW, TODAY);
    expect(once.goals[0]).toEqual({ ...s.goals[0], ...NEW });
    const twice = editGoal(once, 0, { ...NEW, target: 3, due: '2027-12-31' }, TODAY);
    expect(twice.goals[0]).toMatchObject({ target: 3, due: '2027-12-31', extensions: [], targetChanges: [], replaced: [], count: 0 });
    expect(swapPositions(twice, 0, 5).goals[5]).toBe(twice.goals[0]);
    expect(isFree(twice)).toBe(true);
    // 其他目標、獎勵和藏好的線都沒動
    expect({ ...twice, goals: twice.goals.slice(1) }).toEqual({ ...s, goals: s.goals.slice(1) });
  });
  it('期限可以是今天，不能是昨天、沒填或 2027 以外', () => {
    expect(editGoal(board(), 0, { ...NEW, due: TODAY }, TODAY).goals[0]!.due).toBe(TODAY);
    for (const due of ['2027-05-19', '', '2028-01-01', '2027-02-30']) expect(() => editGoal(board(), 0, { ...NEW, due }, TODAY)).toThrow('期限');
  });
  it('已逾期也能直接改期限，或只改名稱', () => {
    const s = board({ due: '2027-06-01' });
    expect(editGoal(s, 0, { ...NEW, due: '2027-07-01' }, '2027-06-10').goals[0]).toMatchObject({ due: '2027-07-01', extensions: [] });
    expect(editGoal(s, 0, NEW, '2027-06-10').goals[0]!.name).toBe('新名稱');
  });
  it('更新前已經留下的紀錄會保留', () => {
    const s = extendGoal(board({ due: '2027-06-01' }), 0, '2027-07-01', TODAY);
    expect(editGoal(s, 0, NEW, TODAY).goals[0]!.extensions).toHaveLength(1);
  });
});

describe('第一次記錄後恢復原本規則', () => {
  const counted = addOne(board({ target: 5 }), 0, TODAY);
  it.each([
    ['+1', counted],
    ['+1 再減回 0', removeOne(counted, 0)],
    ['標記完成', markDone(board({ target: 5 }), 0, TODAY, true)],
  ])('%s 之後，所有目標都不能直接改期限，改次數會留紀錄', (_, s) => {
    expect(isFree(s)).toBe(false);
    const { name, due } = s.goals[1]!;
    expect(() => editGoal(s, 1, { name, target: 5, due: '2027-11-30' }, TODAY)).toThrow('延期');
    expect(editGoal(s, 1, { name, target: 9, due }, TODAY).goals[1]!.targetChanges).toEqual([{ from: 5, to: 9, on: TODAY }]);
    expect(extendGoal(editGoal(board({ target: 5 }), 1, NEW, TODAY), 1, '2027-07-01', TODAY).goals[1]!.extensions).toHaveLength(1);
    expect(() => swapPositions(s, 1, 2)).toThrow('位置');
  });
});
