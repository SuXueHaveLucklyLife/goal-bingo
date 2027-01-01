import { t } from '../i18n';
import { addDays, addOneMonth, daysBetween, isInYear, later, yearEnd, yearOf } from './dates';
import { CELLS, isDone } from './lines';
import { emptyRewards, settleLines } from './rewards';
import { NeedsConfirmation, RuleError, type AppState, type Goal, type GoalInput } from './types';

export type NewId = () => string;
const uuid: NewId = () => crypto.randomUUID();

export const MAX_TARGET = 99999;

/** 檢查輸入，回傳第一個問題；沒問題回傳 null。 */
export function goalProblem(input: GoalInput, earliest: string, year: number): string | null {
  if (!input.name.trim()) return t.rule.needName;
  if (!Number.isInteger(input.target) || input.target < 1 || input.target > MAX_TARGET)
    return t.rule.badTarget(MAX_TARGET);
  if (!isInYear(input.due, year)) return t.rule.badYear(year);
  if (input.due < earliest) return t.rule.tooEarly(earliest);
  return null;
}

const makeGoal = (input: GoalInput, id: string): Goal => ({
  id,
  name: input.name.trim(),
  target: input.target,
  due: input.due,
  category: input.category ?? null,
  count: 0,
  extensions: [],
  targetChanges: [],
  replaced: [],
  completedOn: null,
  closedOn: null,
});

export function createState(
  inputs: readonly GoalInput[],
  today: string,
  newId: NewId = uuid,
  year: number = yearOf(today),
): AppState {
  if (inputs.length !== CELLS) throw new RuleError(t.rule.exactly(CELLS));
  inputs.forEach((g, i) => {
    const problem = goalProblem(g, today, year);
    if (problem) throw new RuleError(t.rule.goalNo(i + 1, problem));
  });
  return {
    version: 1,
    goals: inputs.map((g) => makeGoal(g, newId())),
    positionsLocked: false,
    rewards: emptyRewards(),
    assignment: null,
    wins: [],
  };
}

export function swapPositions(state: AppState, a: number, b: number): AppState {
  if (state.positionsLocked) throw new RuleError(t.rule.fixed);
  goalAt(state, a);
  goalAt(state, b);
  const goals = state.goals.slice();
  [goals[a], goals[b]] = [goals[b]!, goals[a]!];
  return { ...state, goals };
}

function goalAt(state: AppState, cell: number): Goal {
  const goal = state.goals[cell];
  if (!goal) throw new RuleError(t.rule.noGoal);
  return goal;
}

/** 所有對單一目標的修改都經過這裡，已完成的一律擋下。 */
function withGoal(state: AppState, cell: number, goal: Goal): AppState {
  if (isDone(goalAt(state, cell))) throw new RuleError(t.rule.locked);
  return { ...state, goals: state.goals.map((g, i) => (i === cell ? goal : g)) };
}

/** 次數做滿就完成並鎖定；沒有確認過就不會執行。 */
function complete(state: AppState, cell: number, goal: Goal, today: string, confirmed: boolean): AppState {
  const done = { ...goal, count: goal.target, completedOn: today, closedOn: null };
  const next = withGoal(state, cell, done);
  if (!confirmed) throw new NeedsConfirmation();
  return settleLines({ ...next, positionsLocked: true }, today);
}

export function addOne(state: AppState, cell: number, today: string, confirmed = false): AppState {
  const goal = goalAt(state, cell);
  const count = goal.count + 1;
  if (count >= goal.target) return complete(state, cell, goal, today, confirmed);
  // 真的有進度，就不再算「就到這裡」
  return { ...withGoal(state, cell, { ...goal, count, closedOn: null }), positionsLocked: true };
}

/** 修正誤按，只能用在還沒完成的目標。 */
export function removeOne(state: AppState, cell: number): AppState {
  const goal = goalAt(state, cell);
  return withGoal(state, cell, { ...goal, count: Math.max(0, goal.count - 1) });
}

/** 「其實已經完成，忘了記錄」 */
export const markDone = (state: AppState, cell: number, today: string, confirmed = false): AppState =>
  complete(state, cell, goalAt(state, cell), today, confirmed);

/** 整個賓果板都還沒記錄過進度。第一次記錄後就永遠結束，減回 0 次也不會恢復。 */
export const isFree = (state: AppState) => !state.positionsLocked;

/**
 * 修改名稱、分類和次數，次數有變就留下紀錄。期限要用延期，才會留下紀錄。次數改到不大於目前次數就等於完成。
 * 第一次記錄前（isFree）連期限也能直接改，都不留紀錄。
 */
export function editGoal(
  state: AppState,
  cell: number,
  change: Omit<GoalInput, 'due'> & { due?: string },
  today: string,
  confirmed = false,
): AppState {
  const goal = openGoal(state, cell, 'edit');
  const free = isFree(state);
  const due = change.due ?? goal.due;
  if (!free && due !== goal.due) throw new RuleError(t.rule.useExtend);
  const problem = goalProblem({ ...change, due }, editableFrom(goal, due, today), yearOf(goal.due));
  if (problem) throw new RuleError(problem);
  const next = { ...goal, name: change.name.trim(), target: change.target, due, category: change.category === undefined ? goal.category : change.category };
  if (!free && goal.target !== next.target) next.targetChanges = [...goal.targetChanges, { from: goal.target, to: next.target, on: today }];
  return goal.count >= next.target
    ? complete(state, cell, next, today, confirmed)
    : withGoal(state, cell, next);
}

/** 直接改期限時最早可選今天；沒有動到期限就不檢查，逾期的目標才能只改名稱。 */
export const editableFrom = (goal: Goal, due: string, today: string) => (due === goal.due ? goal.due : today);

/** 期限當天仍可完成，隔天起才算逾期。 */
export const isOverdue = (goal: Goal, today: string) =>
  !isDone(goal) && !goal.closedOn && today > goal.due;

const byDue = (goals: readonly Goal[], keep: (g: Goal) => boolean): number[] =>
  goals
    .map((_, i) => i)
    .filter((i) => keep(goals[i]!))
    .sort((a, b) => (goals[a]!.due < goals[b]!.due ? -1 : goals[a]!.due > goals[b]!.due ? 1 : a - b));

/** 需要處理的逾期格子，最早到期的排前面。 */
export const overdueCells = (state: AppState, today: string) =>
  byDue(state.goals, (g) => isOverdue(g, today));

/** 最急的一格；全部完成或結束時回傳 null。 */
export const mostUrgentCell = (state: AppState): number | null =>
  byDue(state.goals, (g) => !isDone(g) && !g.closedOn)[0] ?? null;

export type DueTone = 'done' | 'closed' | 'overdue' | 'soon' | 'normal';

export function dueTone(goal: Goal, today: string): DueTone {
  if (isDone(goal)) return 'done';
  if (goal.closedOn) return 'closed';
  if (today > goal.due) return 'overdue';
  return daysBetween(today, goal.due) <= 14 ? 'soon' : 'normal';
}

/** 新期限必須晚於今天和原期限，且不超過那一年的 12/31。一個目標不會跨年，所以年份看原期限就知道。 */
export const isValidExtension = (goal: Goal, due: string, today: string) =>
  isInYear(due, yearOf(goal.due)) && due > later(goal.due, today);

export interface QuickExtension {
  label: string;
  due: string;
  allowed: boolean;
}

/** 從「今天」和「原期限」較晚的那天起算。 */
export function quickExtensions(goal: Goal, today: string): QuickExtension[] {
  const base = later(goal.due, today);
  const options: [string, string][] = [
    [t.quick.week, addDays(base, 7)],
    [t.quick.month, addOneMonth(base)],
    [t.quick.end, yearEnd(yearOf(goal.due))],
  ];
  return options.map(([label, due]) => ({ label, due, allowed: isValidExtension(goal, due, today) }));
}

function openGoal(state: AppState, cell: number, action: 'edit' | 'extend' | 'replace'): Goal {
  const goal = goalAt(state, cell);
  if (isDone(goal)) throw new RuleError(t.rule.cannot[action]);
  if (goal.closedOn) throw new RuleError(t.rule.closed[action]);
  return goal;
}

export function extendGoal(state: AppState, cell: number, due: string, today: string): AppState {
  const goal = openGoal(state, cell, 'extend');
  if (!isValidExtension(goal, due, today))
    throw new RuleError(t.rule.badExtension(yearOf(goal.due)));
  return withGoal(state, cell, {
    ...goal,
    due,
    extensions: [...goal.extensions, { from: goal.due, to: due, on: today }],
  });
}

export function replaceGoal(
  state: AppState,
  cell: number,
  input: GoalInput,
  today: string,
  newId: NewId = uuid,
): AppState {
  const goal = openGoal(state, cell, 'replace');
  const problem = goalProblem(input, addDays(today, 1), yearOf(goal.due));
  if (problem) throw new RuleError(problem);
  const { name, target, due, category, count, extensions, targetChanges } = goal;
  return withGoal(state, cell, {
    ...makeGoal(input, newId()),
    replaced: [...goal.replaced, { name, target, due, category, count, extensions, targetChanges, replacedOn: today }],
  });
}

/** 這一年已經沒有更晚的日期可選時，逾期目標才能選「沒完成，就到這裡」。 */
export const canClose = (goal: Goal, today: string) =>
  isOverdue(goal, today) && today >= yearEnd(yearOf(goal.due));

export function closeGoal(state: AppState, cell: number, today: string): AppState {
  const goal = goalAt(state, cell);
  if (!canClose(goal, today)) throw new RuleError(t.rule.canStill);
  return withGoal(state, cell, { ...goal, closedOn: today });
}
