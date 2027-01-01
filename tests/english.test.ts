import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultCategories, localizeCategories, renameCategory } from '../src/domain/categories';
import { frequencyHint, fromParsed } from '../src/domain/drafts';
import { localToday } from '../src/domain/dates';
import { addOne, createState, extendGoal, quickExtensions } from '../src/domain/goals';
import { lineName } from '../src/domain/lines';
import { parseGoals, parseLine } from '../src/domain/parse';
import { sampleDoc, translateSample } from '../src/example/sample';
import { ALL, phoneLang, setLang } from '../src/i18n';
import { dateIn, messageFor, nextSlot, slotTime, type Plan } from '../worker/schedule';
import { inputs } from './helpers';

beforeAll(() => setLang('en'));
afterAll(() => setLang('zh'));
const JAN1 = '2027-01-01';

describe('英文的一次貼上', () => {
  it.each([
    ['Run 100 times, 12/31', 'Run 100 times', 100, '2027-12-31'],
    ['Read 12 books by Nov 30', 'Read 12 books', 12, '2027-11-30'],
    ['Learn to swim, due August 31st', 'Learn to swim', 1, '2027-08-31'],
    ['1. Get a checkup - 4/30/2027', 'Get a checkup -', 1, '2027-04-30'],
    ['Visit 5 places, 31 December 2027', 'Visit 5 places', 5, '2027-12-31'],
    ['Dec 31: Exercise 50x', 'Exercise 50x', 50, '2027-12-31'],
    ['Finish a 1/2 marathon, Oct 3', 'Finish a 1/2 marathon', 1, '2027-10-03'],
    ['Run 10 km by the end of the year', 'Run 10 km', 1, '2027-12-31'],
    ['Save $500, 2027-06-05', 'Save $500', 1, '2027-06-05'],
    ['Take a photo on May 6', 'Take a photo on', 1, '2027-05-06'],
  ])('%s', (source, name, target, due) => expect(parseLine(source, 2027)).toMatchObject({ name, target, due, problems: [] }));

  it('5/6 讀成 5 月 6 日，並記下原文和提醒；31/12 只可能是日/月', () => {
    expect(parseLine('Call mom, 5/6', 2027)).toMatchObject({ due: '2027-05-06', dateText: '5/6', monthFirst: true });
    expect(parseLine('Call mom, 31/12', 2027)).toMatchObject({ due: '2027-12-31', dateText: '31/12' });
    expect(parseLine('Call mom, 5/5', 2027).monthFirst).toBeFalsy();
    expect(fromParsed(parseLine('Call mom, 5/6', 2027))).toMatchObject({ dateText: '5/6', monthFirst: true });
    expect([ALL.en.clear('2027-05-06'), ALL.zh.clear('2027-05-06')]).toEqual(['May 6', '5月6日']);
  });
  it('分類、另一年、缺少的內容', () => {
    expect(parseLine('Health | Run 100 times, 12/31', 2027)).toMatchObject({ category: 'Health', name: 'Run 100 times' });
    expect(parseLine('no category | Run, 12/31', 2027).category).toBeUndefined();
    expect(parseLine('Swim, 12/31', 2030).due).toBe('2030-12-31');
    expect(parseLine('Swim, Jan 5, 2028', 2027).problems).toEqual(['The due date must be in 2027']);
    expect(parseLine('Swim, 2/30', 2027).problems).toEqual(['This date doesn’t exist']);
    expect(parseLine('Swim', 2027).problems).toEqual(['Add a due date']);
  });
  it('中英文可以混著貼，和介面語言無關', () => {
    expect(parseGoals('運動 100 次，12/31\nRun 100 times, 12/31', 2027).map((g) => g.target)).toEqual([100, 100]);
  });
});

describe('英文的頻率不直接當總次數', () => {
  it.each([
    ['Run 3 times a week, 12/31', 156, '3 times a week'], ['Meditate every day, 12/31', 365, '1 time a day'], ['Read 2 books a month, 12/31', 24, '2 times a month'],
    ['Weekly review, 12/31', 52, '1 time a week'], ['Call home twice a week, 12/31', 104, '2 times a week'], ['Date night every 2 weeks, 12/31', 26, '1 time every 2 weeks'],
    ['Water plants every other day, 12/31', 183, '1 time every 2 days'], ['Sleep early every day 200 days, 12/31', 200, '1 time a day'], ['Swim once a week, 40 times in total, 12/31', 40, '1 time a week'],
    ['Yoga 3x per week, 12/31', 156, '3 times a week'], ['Checkup every quarter, 12/31', 4, '1 time every 3 months'],
  ])('%s → %i', (line, total, label) => {
    const p = parseLine(line, 2027);
    expect(p.target).toBeNull();
    expect(frequencyHint(fromParsed(p), JAN1)).toMatchObject({ label, suggestion: { total }, confirmed: false });
  });
  it.each(['Take a week off, 12/31', 'Run 100 times, 12/31', 'Spend a day at the beach, 12/31'])('%s 不是頻率', (line) => expect(parseLine(line, 2027).target).not.toBeNull());
  it('明年的賓果板，從明年 1/1 開始算', () => expect(frequencyHint(fromParsed(parseLine('Run every day, 12/31', 2028)), '2027-12-01')!.suggestion!.total).toBe(366));
});

describe('文字', () => {
  it('單複數', () => {
    const { en } = ALL;
    expect([en.board.left(1), en.board.left(2), en.setup.left(1), en.setup.left(3), en.goal.extended(1)]).toEqual(['1 day left', '2 days left', '1 goal still needs your input', '3 goals still need your input', 'Extended 1 time']);
  });
  it('規則的訊息、快速延期和線的名稱', () => {
    const s = createState(inputs({ target: 2 }), JAN1);
    expect(() => addOne(addOne(s, 0, JAN1), 0, JAN1)).toThrow('Is it really done?');
    expect(() => extendGoal(s, 0, JAN1, JAN1)).toThrow('Dec 31, 2027');
    expect(quickExtensions(s.goals[0]!, JAN1).map((q) => q.label)).toEqual(['+1 week', '+1 month', 'Year end']);
    expect([0, 5, 8].map(lineName)).toEqual(['Row 1', 'Column 2', 'Diagonal from top left']);
  });
  it('兩種語言都沒有漏掉的文字', () => {
    const empty = (o: object, path = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? empty(v, `${path}${k}.`) : v === '' ? [path + k] : []));
    expect([empty(ALL.zh), empty(ALL.en)]).toEqual([[], []]);
    expect(JSON.stringify(ALL.en).replace('Language 語言', '')).not.toMatch(/[\u4e00-\u9fff]/);
  });
  it('手機語言：中文用繁體中文，其他用英文', () => expect([['zh-TW'], ['zh-Hans-CN'], ['en-US', 'zh-TW'], ['ja'], []].map(phoneLang)).toEqual(['zh', 'zh', 'en', 'en', 'en']));
  it('內建分類跟著語言換，自己改過的不動', () => {
    setLang('zh');
    const mine = renameCategory(defaultCategories(), 'work', '升職');
    setLang('en');
    expect(localizeCategories(mine).map((c) => c.name)).toEqual(['Health', 'Learning', '升職', 'Home', 'People', 'Fun']);
  });
  it('範例文字跟著語言換，進度、期限和自己改過的名稱不動', () => {
    setLang('zh');
    const doc = sampleDoc(2027);
    doc.state!.goals[1]!.name = '我改的';
    setLang('en');
    const next = translateSample(doc);
    expect(next.state!.goals.slice(0, 2).map((g) => g.name)).toEqual(['Read 3 books', '我改的']);
    expect(next.state!.assignment).toEqual(doc.state!.assignment);
    expect(next.state!.goals.map((g) => [g.id, g.count, g.due])).toEqual(doc.state!.goals.map((g) => [g.id, g.count, g.due]));
  });
});

describe('時區和推播', () => {
  const plan = (tz: string, dues = ['2027-03-15']): Plan => ({ hour: 9, tz, lang: 'en', kinds: [-7, -1, 1], goals: dues.map((due, i) => ({ id: 'g' + i, due })) });
  it.each([['Asia/Taipei', '2027-07-01T01:00'], ['America/New_York', '2027-07-01T13:00'], ['Europe/London', '2027-07-01T08:00'], ['Asia/Kolkata', '2027-07-01T03:30']])('%s 早上 9 點', (tz, utc) =>
    expect(new Date(slotTime('2027-07-01', plan(tz))).toISOString().slice(0, 16)).toBe(utc));
  it('換夏令時間的前後都是當地 9 點', () => {
    const at = (d: string) => new Date(slotTime(d, plan('America/New_York'))).toISOString().slice(11, 16);
    expect([at('2027-03-13'), at('2027-03-14'), at('2027-11-06'), at('2027-11-07')]).toEqual(['14:00', '13:00', '13:00', '14:00']);
  });
  it('同一個時間，不同時區的今天不一樣', () => {
    const now = Date.parse('2027-03-08T18:00:00Z');
    expect([dateIn('Asia/Taipei', now), dateIn('America/Los_Angeles', now)]).toEqual(['2027-03-09', '2027-03-08']);
    expect(nextSlot(plan('America/Los_Angeles'), Date.parse('2027-03-08T16:00:00Z'), null)).toBe('2027-03-08');
    expect(nextSlot(plan('Asia/Taipei'), Date.parse('2027-03-08T16:00:00Z'), null)).toBe('2027-03-14');
  });
  it('英文通知的單複數和跨年說法', () => {
    const p = plan('UTC', ['2027-05-10', '2027-05-12', '2027-05-12', '2027-05-18']);
    expect(messageFor(p, '2027-05-11')!.body).toBe('1 goal overdue. Extend or replace it?\n2 goals due tomorrow.\n1 goal due in 7 days.');
    expect(messageFor(plan('UTC', ['2027-12-31']), '2028-01-01')!.body).toBe('1 goal reached the due date. See how you did.');
  });
  it('App 的今天用手機時間', () => expect(localToday(new Date(2027, 4, 6, 23, 59))).toBe('2027-05-06'));
});
