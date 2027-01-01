import { describe, expect, it } from 'vitest';
import { addDays, addOneMonth, isRealDate, localToday } from '../src/domain/dates';
import {
  addOne, canClose, closeGoal, createState, dueTone, extendGoal, isOverdue, markDone, mostUrgentCell,
  overdueCells, quickExtensions, removeOne, replaceGoal, swapPositions,
} from '../src/domain/goals';
import { completedLines, isDone, LINES } from '../src/domain/lines';
import { board, inputs, newId, ready, TODAY } from './helpers';

const NEXT = { name: '新目標', target: 3, due: '2027-08-01' };

describe('完成標準 4：台灣時間與逾期', () => {
  it('台灣午夜的前一秒和午夜，分屬兩天', () => {
    expect(localToday(new Date('2027-05-20T23:59:59+08:00'))).toBe('2027-05-20');
    expect(localToday(new Date('2027-05-21T00:00:00+08:00'))).toBe('2027-05-21');
  });
  it('跨年也正確', () => {
    expect(localToday(new Date('2027-12-31T15:59:59Z'))).toBe('2027-12-31');
    expect(localToday(new Date('2027-12-31T16:00:00Z'))).toBe('2028-01-01');
  });
  it('期限當天不算逾期，隔天才算', () => {
    const g = board({ due: '2027-06-30' }).goals[0]!;
    expect([isOverdue(g, '2027-06-30'), isOverdue(g, '2027-07-01')]).toEqual([false, true]);
  });
  it('期限當天仍可完成，完成後不會變逾期', () => {
    const s = addOne(board({ due: '2027-06-30' }), 0, '2027-06-30', true);
    expect(isDone(s.goals[0]!)).toBe(true);
    expect(isOverdue(s.goals[0]!, '2027-07-01')).toBe(false);
  });
  it('多個逾期目標從最早到期的開始', () => {
    const list = inputs();
    list[3]!.due = '2027-06-02'; list[9]!.due = '2027-06-01'; list[5]!.due = '2027-06-02';
    const s = createState(list, TODAY, newId);
    expect(overdueCells(s, '2027-06-03')).toEqual([9, 3, 5]);
    expect(mostUrgentCell(s)).toBe(9);
  });
  it('剩 14 天內用亮色，15 天不用', () => {
    const g = board({ due: '2027-06-30' }).goals[0]!;
    expect([dueTone(g, '2027-06-15'), dueTone(g, '2027-06-16'), dueTone(g, '2027-07-01')]).toEqual(['normal', 'soon', 'overdue']);
  });
  it('加一個月遇到月底不會跳過頭；不存在的日期會被擋下', () => {
    expect([addOneMonth('2027-01-31'), addOneMonth('2027-05-15'), addOneMonth('2027-12-31'), addDays('2027-02-28', 1)])
      .toEqual(['2027-02-28', '2027-06-15', '2028-01-31', '2027-03-01']);
    expect(isRealDate('2027-02-29')).toBe(false);
  });
});

describe('完成標準 4：延期', () => {
  it('每延一次就多一筆紀錄，並解除逾期', () => {
    let s = board({ due: '2027-05-21' });
    s = extendGoal(s, 0, '2027-06-01', '2027-05-25');
    s = extendGoal(s, 0, '2027-07-01', '2027-05-26');
    expect(s.goals[0]!.extensions).toEqual([
      { from: '2027-05-21', to: '2027-06-01', on: '2027-05-25' },
      { from: '2027-06-01', to: '2027-07-01', on: '2027-05-26' },
    ]);
    expect(isOverdue(s.goals[0]!, '2027-05-26')).toBe(false);
  });
  it.each([
    ['和今天同一天', '2027-06-10'], ['早於今天', '2027-06-05'], ['2028 年', '2028-01-01'], ['不存在的日期', '2027-06-31'], ['空白', ''],
  ])('新期限是%s時不接受', (_, due) => {
    expect(() => extendGoal(board({ due: '2027-06-01' }), 0, due, '2027-06-10')).toThrow('新期限');
  });
  it('主動延期時，新期限必須晚於原期限', () => {
    const s = board({ due: '2027-08-01' });
    expect(() => extendGoal(s, 0, '2027-08-01', TODAY)).toThrow('新期限');
    expect(extendGoal(s, 0, '2027-08-02', TODAY).goals[0]!.due).toBe('2027-08-02');
  });
  it('快速選項從今天和原期限較晚的那天起算', () => {
    const q = (due: string, today: string) => quickExtensions(board({ due }).goals[0]!, today).map((o) => o.due);
    expect(q('2027-06-01', '2027-06-10')).toEqual(['2027-06-17', '2027-07-10', '2027-12-31']);
    expect(q('2027-08-01', TODAY)).toEqual(['2027-08-08', '2027-09-01', '2027-12-31']);
  });
  it('超過 12/31 的快速選項不能按', () => {
    expect(quickExtensions(board({ due: '2027-12-20' }).goals[0]!, TODAY).map((o) => o.allowed)).toEqual([true, false, true]);
  });
  it('延期後完成仍然算連線', () => {
    let s = extendGoal(ready({ due: '2027-06-01' }), 0, '2027-07-01', '2027-06-05');
    for (const c of LINES[0]!) s = addOne(s, c, '2027-06-05', true);
    expect([completedLines(s.goals), s.wins.length]).toEqual([[0], 1]);
  });
});

describe('完成標準 4：換目標', () => {
  it('進度與延期歸零，完整保留原目標紀錄', () => {
    let s = extendGoal(addOne(board({ target: 5, due: '2027-06-01' }), 0, TODAY), 0, '2027-06-10', TODAY);
    const oldId = s.goals[0]!.id;
    s = replaceGoal(s, 0, NEXT, '2027-06-11', newId);
    const g = s.goals[0]!;
    expect(g).toMatchObject({ ...NEXT, count: 0, extensions: [] });
    expect(g.id).not.toBe(oldId);
    expect(g.replaced).toEqual([{
      name: '目標1', target: 5, due: '2027-06-10', category: null, count: 1, replacedOn: '2027-06-11',
      extensions: [{ from: '2027-06-01', to: '2027-06-10', on: TODAY }],
      targetChanges: [],
    }]);
  });
  it('連換兩次，兩筆紀錄都在', () => {
    let s = replaceGoal(board(), 0, NEXT, TODAY, newId);
    s = replaceGoal(s, 0, { ...NEXT, name: '再換' }, TODAY, newId);
    expect(s.goals[0]!.replaced.map((r) => r.name)).toEqual(['目標1', '新目標']);
  });
  it('已完成的目標不能換也不能延期', () => {
    const s = markDone(board(), 0, TODAY, true);
    expect(() => replaceGoal(s, 0, NEXT, TODAY)).toThrow('已完成');
    expect(() => extendGoal(s, 0, '2027-12-31', TODAY)).toThrow('已完成');
  });
  it.each([
    ['名稱空白', { ...NEXT, name: ' ' }], ['次數 0', { ...NEXT, target: 0 }], ['次數有小數', { ...NEXT, target: 1.5 }],
    ['期限是今天', { ...NEXT, due: TODAY }], ['期限在 2028 年', { ...NEXT, due: '2028-01-01' }],
  ])('%s時不接受', (_, input) => expect(() => replaceGoal(board(), 0, input, TODAY)).toThrow());
});

describe('進度、位置與年底', () => {
  it('還沒完成時可以 −1 修正誤按，不低於 0', () => {
    let s = addOne(addOne(board({ target: 3 }), 0, TODAY), 0, TODAY);
    expect(removeOne(s, 0).goals[0]!.count).toBe(1);
    for (let i = 0; i < 5; i++) s = removeOne(s, 0);
    expect(s.goals[0]!.count).toBe(0);
  });
  it('「忘了記錄」直接補滿次數，而且會連線', () => {
    let s = ready({ target: 100 });
    for (const c of LINES[8]!) s = markDone(s, c, TODAY, true);
    expect(s.wins.map((w) => w.line)).toEqual([8]);
  });
  it('記錄前可以換位置，第一次記錄後固定，−1 也不會解開', () => {
    let s = swapPositions(board({ target: 2 }), 0, 15);
    expect([s.goals[0]!.name, s.goals[15]!.name]).toEqual(['目標16', '目標1']);
    s = removeOne(addOne(s, 0, TODAY), 0);
    expect(() => swapPositions(s, 0, 1)).toThrow('位置不能再調整');
  });
  it('必須剛好 16 個目標', () => expect(() => createState(inputs().slice(1), TODAY)).toThrow('16'));
  it('「就到這裡」只在沒有更晚日期可選時出現，選了就不再提醒', () => {
    const s = board();
    expect(canClose(s.goals[0]!, '2027-12-31')).toBe(false); // 期限當天還能完成
    expect(() => closeGoal(board({ due: '2027-06-01' }), 0, '2027-12-30')).toThrow('還可以延期');
    const closed = closeGoal(s, 0, '2028-01-01');
    expect(overdueCells(closed, '2028-01-01')).not.toContain(0);
    expect(isDone(closed.goals[0]!)).toBe(false);
    expect(markDone(closed, 0, '2028-01-02', true).goals[0]).toMatchObject({ closedOn: null, count: 1 });
  });
  it('12/31 當天才發現 12/30 逾期，也可以選「就到這裡」', () => {
    const s = board({ due: '2027-12-30' });
    expect(quickExtensions(s.goals[0]!, '2027-12-31').some((o) => o.allowed)).toBe(false);
    expect(closeGoal(s, 0, '2027-12-31').goals[0]!.closedOn).toBe('2027-12-31');
  });
  it('操作不會改到原本的資料', () => {
    const s = ready();
    const before = JSON.stringify(s);
    addOne(s, 0, TODAY, true); extendGoal(board({ due: '2027-06-01' }), 0, '2027-07-01', TODAY); replaceGoal(s, 1, NEXT, TODAY);
    swapPositions(s, 0, 1);
    expect(JSON.stringify(s)).toBe(before);
  });
});
