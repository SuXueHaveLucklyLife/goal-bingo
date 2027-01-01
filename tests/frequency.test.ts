import { describe, expect, it } from 'vitest';
import { blankDraft, draftProblem, fillBlanks, frequencyHint, fromGoal, fromParsed, toInput, withTarget } from '../src/domain/drafts';
import { parseLine } from '../src/domain/parse';
import { board } from './helpers';

const JAN1 = '2027-01-01';
const draft = (line: string) => fromParsed(parseLine(line, 2027));
const suggest = (line: string, today = JAN1) => frequencyHint(draft(line), today)?.suggestion?.total;

describe('每天／每週／每月不能直接當總次數', () => {
  it('「每週運動 3 次」不會變成 3，要確認後才能存', () => {
    const p = parseLine('每週運動 3 次，12/31', 2027);
    expect(p).toMatchObject({ name: '每週運動 3 次', target: null, problems: ['請確認總共要做幾次'] });
    expect(draftProblem(fromParsed(p), JAN1, JAN1, 2027)).toBe('寫的是「每週 3 次」，請確認總共要做幾次');
  });
  it.each([
    ['每週運動 3 次，12/31', 156], ['每天早起，12/31', 365], ['每月讀 2 本書，12/31', 24], ['每日寫日記 1 次，1/31', 31],
    ['每周三次瑜伽，12/31', 156], ['每星期跑步，12/31', 52], ['每個月存錢，12/31', 12], ['每兩週約會一次，12/31', 26],
    ['每 3 天澆花一次，12/31', 122], ['每天早睡 200 天，12/31', 200], ['每週運動 3 次，共 100 次，12/31', 100], ['每季健檢 1 次，12/31', 4],
  ])('%s → 建議 %i', (line, total) => expect(suggest(line)).toBe(total));
  it('建議數字從今天算到期限，不是固定用整年', () => {
    expect(suggest('每週運動 3 次，12/31', '2027-07-01')).toBe(78);
    expect(suggest('每天早起，1/1')).toBe(1);
  });
  it('可以採用建議，也可以自己決定別的數字', () => {
    const d = draft('每週運動 3 次，12/31');
    for (const n of ['156', '100', '3']) {
      expect(draftProblem(withTarget(d, n), JAN1, JAN1, 2027)).toBeNull();
      expect(toInput(withTarget(d, n)).target).toBe(Number(n));
    }
  });
  it('確認後把「每週」改成「每天」，要重新確認', () => {
    const d = { ...withTarget(draft('每週運動 3 次，12/31'), '156'), name: '每天運動 3 次' };
    expect(draftProblem(d, JAN1, JAN1, 2027)).toContain('每天 3 次');
  });
  it('手動輸入時也一樣，不會用預設的 1 次', () => {
    expect(draftProblem({ ...blankDraft(), name: '每月存錢', due: '2027-12-31' }, JAN1, JAN1, 2027)).toContain('請確認');
  });
  it('沒有期限時先不給建議，也不能存', () => {
    const d = draft('每週運動 3 次');
    expect(frequencyHint(d, JAN1)).toMatchObject({ suggestion: null, confirmed: false });
    expect(draftProblem(withTarget(d, '156'), JAN1, JAN1, 2027)).toContain('期限');
  });
  it('修改已存的目標時，不必再確認一次', () => {
    const g = { ...board().goals[0]!, name: '每週運動 3 次', target: 156 };
    expect(draftProblem(fromGoal(g), JAN1, JAN1, 2027)).toBeNull();
  });
  it.each(['運動 100 次，12/31', '每次都準時，12/31', '學會 5 道菜，12/31'])('%s 不受影響', (line) => {
    expect(frequencyHint(draft(line), JAN1)).toBeNull();
    expect(draftProblem(draft(line), JAN1, JAN1, 2027)).toBeNull();
  });
});

it('貼上的目標只填空格，放不下會告知，不會丟掉', () => {
  const [a, b, c] = ['甲，1/5', '乙，1/6', '丙，1/7'].map(draft) as [ReturnType<typeof draft>, ReturnType<typeof draft>, ReturnType<typeof draft>];
  expect(fillBlanks([a, blankDraft(), blankDraft()], [b, c])).toEqual([a, b, c]);
  expect(fillBlanks([a, blankDraft()], [b, c])).toBeNull();
});
