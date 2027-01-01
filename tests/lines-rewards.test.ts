import { describe, expect, it } from 'vitest';
import { addOne, removeOne } from '../src/domain/goals';
import { completedLines, LINES, lineName } from '../src/domain/lines';
import {
  dealRewards, editReward, nextReveal, rewardSlots, secureRandomInt, settleLines, setWinStatus, waitingLines, wonRewards,
} from '../src/domain/rewards';
import type { AppState } from '../src/domain/types';
import { board, ready, seeded, TODAY, withRewards } from './helpers';

const finish = (s: AppState, cells: readonly number[]) => cells.reduce((acc, c) => addOne(acc, c, TODAY, true), s);

describe('完成標準 1：連線', () => {
  const expected: [string, number[]][] = [
    ['第 1 橫排', [0, 1, 2, 3]], ['第 2 橫排', [4, 5, 6, 7]], ['第 3 橫排', [8, 9, 10, 11]], ['第 4 橫排', [12, 13, 14, 15]],
    ['第 1 直排', [0, 4, 8, 12]], ['第 2 直排', [1, 5, 9, 13]], ['第 3 直排', [2, 6, 10, 14]], ['第 4 直排', [3, 7, 11, 15]],
    ['左上到右下斜線', [0, 5, 10, 15]], ['右上到左下斜線', [3, 6, 9, 12]],
  ];
  it('剛好 10 條線', () => expect(LINES).toHaveLength(10));
  it.each(expected)('%s：四格完成才連線', (name, cells) => {
    const three = finish(board(), cells.slice(0, 3));
    expect(completedLines(three.goals)).toEqual([]);
    const lines = completedLines(finish(three, cells.slice(3)).goals);
    expect(lines.map(lineName)).toEqual([name]);
  });
  it('一格同時完成橫、直、斜三條線時，逐一揭曉', () => {
    let s = finish(ready(), [1, 2, 3, 4, 8, 12, 5, 10, 15]);
    expect(nextReveal(s)).toBeNull();
    s = addOne(s, 0, TODAY, true);
    const seen: string[] = [];
    for (let w = nextReveal(s); w; w = nextReveal(s)) {
      seen.push(w.lineName);
      s = setWinStatus(s, w.line, 'kept');
    }
    expect(seen).toEqual(['第 1 橫排', '第 1 直排', '左上到右下斜線']);
    expect(wonRewards(s)).toHaveLength(3);
  });
  it('16 格全部完成會得到 10 個不同的獎勵', () => {
    const s = finish(ready(), Array.from({ length: 16 }, (_, i) => i));
    expect(new Set(s.wins.map((w) => w.reward)).size).toBe(10);
    expect(new Set(s.wins.map((w) => w.line)).size).toBe(10);
  });
});

describe('完成標準 2：獎勵分配', () => {
  it('試 500 次隨機分配，10 個獎勵每次都剛好用一次', () => {
    for (let i = 0; i < 500; i++) {
      const s = dealRewards(withRewards(board()), TODAY, secureRandomInt);
      expect(s.assignment!.slice().sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    }
  });
  it('每個獎勵出現在每條線的機會大致相同', () => {
    const base = withRewards(board());
    const hits = Array.from({ length: 10 }, () => Array<number>(10).fill(0));
    for (let i = 0; i < 10_000; i++)
      dealRewards(base, TODAY, secureRandomInt).assignment!.forEach((r, l) => hits[l]![r]!++);
    // 平均 1000 次，標準差約 30；容許正負 7 個標準差
    for (const n of hits.flat()) expect(Math.abs(n - 1000)).toBeLessThan(210);
  });
  it('重新分配 200 次，已揭曉的線都不變，其餘仍不重複', () => {
    let s = finish(ready(), LINES[0]!);
    const fixed = s.assignment![0];
    let moved = false;
    for (let i = 0; i < 200; i++) {
      const next = dealRewards(s, TODAY, seeded(i));
      moved ||= next.assignment!.join() !== s.assignment!.join();
      expect(next.assignment![0]).toBe(fixed);
      expect(new Set(next.assignment).size).toBe(10);
      s = next;
    }
    expect(moved).toBe(true);
  });
  it('沒填滿 10 個不能分配，只有空白也不算', () => {
    const s = withRewards(board());
    s.rewards[4] = { text: '   ', imageId: null };
    expect(() => dealRewards(s, TODAY)).toThrow('10 個獎勵都要填好');
  });
  it('獎勵內容可以重複', () => {
    const s = board();
    s.rewards = s.rewards.map(() => ({ text: '抽一個盲盒', imageId: null }));
    expect(dealRewards(s, TODAY).assignment).toHaveLength(10);
  });
  it('已揭曉的不能修改，還沒揭曉的可以', () => {
    const s = finish(ready(), LINES[0]!);
    const won = s.wins[0]!.reward;
    expect(() => editReward(s, won, { text: '改掉', imageId: null })).toThrow('已揭曉');
    expect(editReward(s, (won + 1) % 10, { text: '改掉', imageId: null }).rewards[(won + 1) % 10]!.text).toBe('改掉');
  });
  it('獎勵設定頁的資料不透露哪條線', () => {
    for (const slot of rewardSlots(ready())) expect(Object.keys(slot).sort()).toEqual(['imageId', 'locked', 'text']);
    expect(wonRewards(ready())).toEqual([]);
  });
  it('先連線、後設定獎勵：分配完才揭曉', () => {
    let s = finish(board(), LINES[0]!);
    expect([waitingLines(s), nextReveal(s)]).toEqual([1, null]);
    s = dealRewards(withRewards(s), TODAY, seeded(3));
    expect([waitingLines(s), nextReveal(s)?.lineName]).toEqual([0, '第 1 橫排']);
  });
});

describe('完成標準 3：完成後鎖定，獎勵只發一次', () => {
  it('完成後無法 −1，連線和獎勵都不變', () => {
    const s = setWinStatus(finish(ready(), LINES[0]!), 0, 'kept');
    for (const c of LINES[0]!) expect(() => removeOne(s, c)).toThrow('鎖定');
    expect(completedLines(s.goals)).toEqual([0]);
    expect(s.wins).toHaveLength(1);
  });
  it('重複結算、重新分配都不會再發一次', () => {
    let s = finish(ready(), LINES[0]!);
    const before = s.wins;
    s = settleLines(settleLines(s, TODAY), '2027-06-01');
    s = dealRewards(s, TODAY, seeded(9));
    expect(s.wins).toEqual(before);
    expect(s.assignment![0]).toBe(before[0]!.reward);
  });
  it('就算資料異常、同一條線再次連成，也不會再發', () => {
    const s = finish(ready(), LINES[0]!);
    const broken = { ...s, goals: s.goals.map((g, i) => (i === 0 ? { ...g, count: 0, completedOn: null } : g)) };
    expect(addOne(broken, 0, TODAY, true).wins).toEqual(s.wins);
  });
  it('收下後可以改成已兌換，已兌換不能改回', () => {
    const s = setWinStatus(setWinStatus(finish(ready(), LINES[0]!), 0, 'kept'), 0, 'used');
    expect(s.wins[0]!.status).toBe('used');
    expect(() => setWinStatus(s, 0, 'kept')).toThrow('已經兌換');
  });
});
