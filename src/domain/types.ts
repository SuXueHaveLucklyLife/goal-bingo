import { t } from '../i18n';

export interface Extension {
  from: string;
  to: string;
  /** 哪一天按下延期 */
  on: string;
}

/** 修改「要做幾次」的紀錄 */
export interface TargetChange {
  from: number;
  to: number;
  on: string;
}

export interface GoalInput {
  name: string;
  target: number;
  due: string;
  /** 分類編號；null 是未分類。省略時：新目標算未分類，修改時維持原本的 */
  category?: string | null;
}

/** 被換掉的目標，完整保留當時的狀態。 */
export interface ReplacedGoal extends GoalInput {
  category: string | null;
  count: number;
  extensions: Extension[];
  targetChanges: TargetChange[];
  replacedOn: string;
}

export interface Goal extends GoalInput {
  category: string | null;
  /** 不含內容的編號。換目標時會換新編號，推播後端只認得它。 */
  id: string;
  count: number;
  /** 延期次數就是這個清單的長度 */
  extensions: Extension[];
  targetChanges: TargetChange[];
  replaced: ReplacedGoal[];
  /** 完成日期。有值就代表已完成，而且永久鎖定。 */
  completedOn: string | null;
  /** 年底選了「沒完成，就到這裡」的日期 */
  closedOn: string | null;
}

export interface Reward {
  text: string;
  imageId: string | null;
}

/** new：已連線，揭曉畫面還沒選；kept：收下之後兌換；used：已兌換 */
export type WinStatus = 'new' | 'kept' | 'used';

export interface Win {
  line: number;
  reward: number;
  on: string;
  status: WinStatus;
}

export interface AppState {
  version: 1;
  /** 順序就是格子位置：左到右、上到下 */
  goals: Goal[];
  positionsLocked: boolean;
  rewards: Reward[];
  /** 秘密：第 i 條線對應的獎勵編號。畫面只能透過 rewards.ts 取得已揭曉的部分。 */
  assignment: number[] | null;
  wins: Win[];
}

/** 不符合規則的操作。message 可直接顯示給使用者。 */
export class RuleError extends Error {}

/** 這一步會讓目標完成並永久鎖定，但使用者還沒確認。 */
export class NeedsConfirmation extends RuleError {
  constructor() {
    super(t.rule.confirmDone);
  }
}
