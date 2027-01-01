import { t } from '../i18n';
import { completedLines, LINES, lineName } from './lines';
import { RuleError, type AppState, type Reward, type WinStatus } from './types';

/** 回傳 0 到 n-1 的隨機整數 */
export type RandomInt = (n: number) => number;

/** 用系統亂數，並排除會造成偏差的尾段，讓每種排列機率相同。 */
export const secureRandomInt: RandomInt = (n) => {
  const limit = Math.floor(2 ** 32 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0]! >= limit);
  return buf[0]! % n;
};

export const emptyRewards = (): Reward[] => LINES.map(() => ({ text: '', imageId: null }));

export const filledCount = (rewards: readonly Reward[]) =>
  rewards.filter((r) => r.text.trim()).length;

const isRevealed = (state: AppState, reward: number) =>
  state.wins.some((w) => w.reward === reward);

export function editReward(state: AppState, index: number, reward: Reward): AppState {
  if (!state.rewards[index]) throw new RuleError(t.rule.noReward);
  if (isRevealed(state, index)) throw new RuleError(t.rule.revealed);
  const text = reward.text.trim();
  if (state.assignment && !text) throw new RuleError(t.rule.rewardBlank);
  return {
    ...state,
    rewards: state.rewards.map((r, i) => (i === index ? { ...reward, text } : r)),
  };
}

/** 隨機分配。已揭曉的線不動，其餘的線重新洗牌。 */
export function dealRewards(
  state: AppState,
  today: string,
  random: RandomInt = secureRandomInt,
): AppState {
  if (filledCount(state.rewards) < LINES.length) throw new RuleError(t.rule.rewardsMissing);
  const assignment = state.assignment?.slice() ?? LINES.map((_, i) => i);
  const free = assignment.map((_, line) => line).filter((l) => !state.wins.some((w) => w.line === l));
  const bag = free.map((l) => assignment[l]!);
  for (let i = bag.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [bag[i], bag[j]] = [bag[j]!, bag[i]!];
  }
  free.forEach((line, k) => (assignment[line] = bag[k]!));
  return settleLines({ ...state, assignment }, today);
}

/**
 * 把剛連成的線記成「待揭曉」。每條線一輩子只會記一次，不會重複發獎勵。
 * 還沒分配獎勵時不記，等分配後再補揭曉。
 */
export function settleLines(state: AppState, today: string): AppState {
  const { assignment } = state;
  if (!assignment) return state;
  const fresh = completedLines(state.goals).filter((l) => !state.wins.some((w) => w.line === l));
  if (!fresh.length) return state;
  return {
    ...state,
    wins: [
      ...state.wins,
      ...fresh.map((line) => ({
        line,
        reward: assignment[line]!,
        on: today,
        status: 'new' as const,
      })),
    ],
  };
}

export interface WinView extends Reward {
  line: number;
  lineName: string;
  on: string;
  status: WinStatus;
}

const view = (state: AppState): WinView[] =>
  state.wins.map((w) => ({
    ...state.rewards[w.reward]!,
    line: w.line,
    lineName: lineName(w.line),
    on: w.on,
    status: w.status,
  }));

/** 下一個要揭曉的獎勵。一次連成多條線時，處理完一個才輪到下一個。 */
export const nextReveal = (state: AppState): WinView | null =>
  view(state).find((w) => w.status === 'new') ?? null;

export const wonRewards = (state: AppState): WinView[] =>
  view(state).filter((w) => w.status !== 'new');

/** 獎勵設定頁用的清單，刻意不含任何「哪條線」的資訊。 */
export const rewardSlots = (state: AppState): (Reward & { locked: boolean })[] =>
  state.rewards.map((r, i) => ({ ...r, locked: isRevealed(state, i) }));

/** 已連線、但還沒分配獎勵的線數 */
export const waitingLines = (state: AppState): number =>
  state.assignment ? 0 : completedLines(state.goals).length;

export function setWinStatus(state: AppState, line: number, status: 'kept' | 'used'): AppState {
  const win = state.wins.find((w) => w.line === line);
  if (!win) throw new RuleError(t.rule.notRevealed);
  if (win.status === 'used' && status === 'kept') throw new RuleError(t.rule.used);
  return { ...state, wins: state.wins.map((w) => (w === win ? { ...w, status } : w)) };
}
