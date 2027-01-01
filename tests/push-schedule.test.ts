import { describe, expect, it } from 'vitest';
import { messageFor, nextSlot, readSync, slotTime, type Plan } from '../worker/schedule';
import { addOne, closeGoal, editGoal, extendGoal, markDone, replaceGoal } from '../src/domain/goals';
import { openGoals } from '../src/push';
import { fakePhone, makeKeys } from './fake-apple';
import { board, TODAY } from './helpers';

const plan = (dues: string[], over: Partial<Plan> = {}): Plan => ({ hour: 9, tz: 'Asia/Taipei', lang: 'zh', kinds: [-7, -1, 1], goals: dues.map((due, i) => ({ id: 'g' + i, due })), ...over });
const at = (t: string) => Date.parse(t + '+08:00');

describe('通知的日子', () => {
  it('到期前 7 天、前 1 天、逾期第一天，都在台灣時間早上 9 點', () => {
    const p = plan(['2027-03-31']);
    const days = [];
    for (let now = at('2027-01-01T12:00'), sent: string | null = null; ;) {
      const d = nextSlot(p, now, sent);
      if (!d) break;
      days.push(d); sent = d; now = slotTime(d, p);
    }
    expect(days).toEqual(['2027-03-24', '2027-03-30', '2027-04-01']);
    expect(new Date(slotTime('2027-03-24', p)).toISOString()).toBe('2027-03-24T01:00:00.000Z');
  });
  it('過了時間就不補，當天已通知過也不再通知；跨年的逾期仍會通知', () => {
    expect(nextSlot(plan(['2027-03-31']), at('2027-03-24T09:01'), null)).toBe('2027-03-30');
    expect(nextSlot(plan(['2027-03-31'], { hour: 20 }), at('2027-03-24T10:00'), '2027-03-24')).toBe('2027-03-30');
    expect(nextSlot(plan(['2027-12-31']), at('2027-12-31T00:00'), null)).toBe('2028-01-01');
  });
  it('正在等重寄的那天會留著', () => expect(nextSlot(plan(['2027-03-31']), at('2027-03-24T09:10'), null, '2027-03-24')).toBe('2027-03-24'));
  it('可以只選部分；全關就沒有', () => {
    expect(nextSlot(plan(['2027-03-31'], { kinds: [1] }), at('2027-01-01T00:00'), null)).toBe('2027-04-01');
    expect(nextSlot(plan(['2027-03-31'], { kinds: [] }), at('2027-01-01T00:00'), null)).toBeNull();
  });
});

describe('通知文字', () => {
  it('同一天合併成一則，逾期的排最前面', () => {
    const p = plan(['2027-05-16', '2027-05-10', '2027-05-10', '2027-05-18']);
    expect(messageFor(p, '2027-05-11')).toEqual({ goal: 'g1', body: '有 2 個目標逾期了，要延期還是換一個？\n有 1 個目標 7 天後到期。' });
    expect(messageFor(p, '2027-05-17')).toEqual({ goal: 'g0', body: '有 1 個目標逾期了，要延期還是換一個？\n有 1 個目標明天到期。' });
    expect(messageFor(p, '2027-05-12')).toBeNull();
  });
  it('2028 年已經不能延期，文字不同', () => expect(messageFor(plan(['2027-12-31']), '2028-01-01')!.body).toBe('有 1 個目標到期了，打開看看結果。'));
});

describe('送到後端的內容', () => {
  it('只有編號和期限；完成、結束的不送；延期、換目標會跟著變', () => {
    let s = board({ target: 5, due: '2027-06-01' });
    const ids = s.goals.map((g) => g.id);
    expect(openGoals(s)).toEqual(ids.map((id) => ({ id, due: '2027-06-01' })));
    s = editGoal(s, 5, { name: '改', target: 3, due: '2027-06-05' }, TODAY);
    s = addOne(s, 0, TODAY);
    s = markDone(s, 1, TODAY, true);
    s = extendGoal(s, 2, '2027-07-01', TODAY);
    s = replaceGoal(s, 3, { name: '新', target: 1, due: '2027-08-01' }, TODAY, () => 'new-id');
    s = { ...s, goals: s.goals.map((g, i) => (i === 4 ? closeGoal({ ...s, goals: s.goals }, 4, '2027-12-31').goals[4]! : g)) };
    const sent = openGoals(s);
    expect(sent).toHaveLength(14);
    expect(sent.slice(0, 4)).toEqual([{ id: ids[0], due: '2027-06-01' }, { id: ids[2], due: '2027-07-01' }, { id: 'new-id', due: '2027-08-01' }, { id: ids[5], due: '2027-06-05' }]);
    expect(openGoals(null)).toEqual([]);
  });

  const good = () => ({ rev: 1, key: makeKeys().pub, subscription: fakePhone().subscription, hour: 9, tz: 'Asia/Taipei', lang: 'zh', kinds: [-7, 1], goals: [{ id: crypto.randomUUID(), due: '2027-06-01' }] });
  const bad: [string, (x: ReturnType<typeof good>) => object][] = [
    ['夾帶目標名稱', (x) => ({ ...x, goals: [{ ...x.goals[0], name: '秘密' }] })],
    ['多出其他欄位', (x) => ({ ...x, rewards: [] })],
    ['編號裡藏文字', (x) => ({ ...x, goals: [{ id: '讀書', due: '2027-06-01' }] })],
    ['不存在的日期', (x) => ({ ...x, goals: [{ ...x.goals[0], due: '2027-02-30' }] })],
    ['不存在的時區', (x) => ({ ...x, tz: 'Mars/Base' })],
    ['時區裡藏文字', (x) => ({ ...x, tz: '讀書' })],
    ['不支援的語言', (x) => ({ ...x, lang: 'xx' })],
    ['超過 16 個', (x) => ({ ...x, goals: Array(17).fill(x.goals[0]) })],
    ['不存在的時間', (x) => ({ ...x, hour: 24 })],
    ['不存在的通知種類', (x) => ({ ...x, kinds: [3] })],
    ...['https://evil.example/a', 'http://web.push.apple.com/a', 'https://web.push.apple.com.evil.example/a', 'https://evilpush.apple.com/a', 'https://a@web.push.apple.com/a', '亂寫'].map((endpoint): [string, (x: ReturnType<typeof good>) => object] =>
      [`寄到 ${endpoint}`, (x) => ({ ...x, subscription: { ...x.subscription, endpoint } })]),
  ];
  it('正確的收下', () => expect(readSync(good())).not.toBeNull());
  it.each(bad)('%s：不收', (_, change) => expect(readSync(change(good()))).toBeNull());
  it.each([null, 1, 'x', [], {}])('%j：不收', (x) => expect(readSync(x)).toBeNull());
});
