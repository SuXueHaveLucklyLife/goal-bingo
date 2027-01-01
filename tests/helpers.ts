import { createState } from '../src/domain/goals';
import { dealRewards, type RandomInt } from '../src/domain/rewards';
import type { AppState, GoalInput } from '../src/domain/types';

export const TODAY = '2027-05-20';

export const inputs = (over: Partial<GoalInput> = {}): GoalInput[] =>
  Array.from({ length: 16 }, (_, i) => ({ name: `目標${i + 1}`, target: 1, due: '2027-12-31', ...over }));

let n = 0;
export const newId = () => `id-${++n}`;

export const board = (over: Partial<GoalInput> = {}, today = TODAY): AppState =>
  createState(inputs(over), today, newId);

export const withRewards = (s: AppState): AppState => ({
  ...s,
  rewards: s.rewards.map((_, i) => ({ text: `獎勵${i}`, imageId: null })),
});

/** 固定種子的亂數，讓測試每次結果相同 */
export const seeded = (seed: number): RandomInt => (max) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * max);
};

export const ready = (over: Partial<GoalInput> = {}, seed = 1): AppState =>
  dealRewards(withRewards(board(over)), TODAY, seeded(seed));
