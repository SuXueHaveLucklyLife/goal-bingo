import { t } from '../i18n';
import type { Goal } from './types';

export const SIZE = 4;
export const CELLS = SIZE * SIZE;

const idx = [0, 1, 2, 3];

/** 0–3 橫排、4–7 直排、8 左上到右下、9 右上到左下 */
export const LINES: readonly (readonly number[])[] = [
  ...idx.map((r) => idx.map((c) => r * SIZE + c)),
  ...idx.map((c) => idx.map((r) => r * SIZE + c)),
  idx.map((i) => i * (SIZE + 1)),
  idx.map((i) => (i + 1) * (SIZE - 1)),
];

export function lineName(line: number): string {
  return t.line(line === 8 ? 'down' : line === 9 ? 'up' : line < SIZE ? 'row' : 'column', (line % SIZE) + 1);
}

export const isDone = (goal: Goal) => goal.completedOn !== null;

export const completedLines = (goals: readonly Goal[]): number[] =>
  LINES.flatMap((cells, line) =>
    cells.every((c) => goals[c] !== undefined && isDone(goals[c])) ? [line] : [],
  );
