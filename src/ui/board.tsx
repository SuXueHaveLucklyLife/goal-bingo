import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { daysBetween } from '../domain/dates';
import { dueTone, mostUrgentCell } from '../domain/goals';
import { completedLines, isDone, LINES } from '../domain/lines';
import { waitingLines } from '../domain/rewards';
import type { AppState, Goal } from '../domain/types';
import { countByCategory, UNSORTED, type Category } from '../domain/categories';
import { CategoryTag, Dot } from './category';
import { Title, useTop } from './common';
import { startBoard, type BoardGlass } from './liquid';
import { CellName, Phrase } from './phrase';

const center = (cell: number) => `${(cell % 4) * 25 + 12.5} ${Math.floor(cell / 4) * 25 + 12.5}`;

type By = 'month' | 'category';
interface Choice { id: string; label: string; category?: Category | null }
const ALL = '';

/** 依月份或分類查看，同一列切換。選取的那顆水滴會滑到新的位置。 */
function Filter({ by, onBy, choices, shown, onPick }: { by: By; onBy: () => void; choices: Choice[]; shown: string; onPick: (id: string) => void }) {
  const months = choices.map((c) => c.id + c.label);
  const track = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const on = track.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!on || !track.current) return;
    track.current.style.setProperty('--x', `${on.offsetLeft}px`);
    track.current.style.setProperty('--w', `${on.offsetWidth}px`);
    const t = track.current;
    t.scrollTo({ left: on.offsetLeft - (t.clientWidth - on.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [shown, months.join()]);
  // 還有月份沒露出來的那一側淡出
  const fade = () => {
    const t = track.current!;
    t.classList.toggle('more-left', t.scrollLeft > 4);
    t.classList.toggle('more-right', t.scrollLeft + t.clientWidth < t.scrollWidth - 4);
  };
  useLayoutEffect(() => {
    fade();
    addEventListener('resize', fade);
    return () => removeEventListener('resize', fade);
  }, [months.join()]);
  return (
    <nav class="lens months" aria-label={by === 'month' ? t.board.byMonth : t.board.byCategory}>
      <button type="button" class="switch" aria-label={by === 'month' ? t.board.toCategory : t.board.toMonth} onClick={onBy}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 11h-10M6 8.5L3.5 11 6 13.5" /></svg>
        {by === 'month' ? t.board.monthTab : t.board.categoryTab}
      </button>
      <div class="track" ref={track} onScroll={fade}>
        <i class="drop" />
        {choices.map((c) => (
          <button key={by + c.id} type="button" class={'pill num' + (shown === c.id ? ' on' : '')} aria-pressed={shown === c.id} onClick={() => onPick(c.id)}>
            {c.category !== undefined && <Dot category={c.category} />}{c.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

function dueText(goal: Goal, tone: string): string {
  if (tone === 'done') return '';
  if (tone === 'closed') return t.board.ended;
  const ext = goal.extensions.length;
  return tone === 'overdue' ? t.board.overdue(ext) : t.board.due(goal.due, ext);
}

/** 使用者自己寫的那句話，固定在最上方 */
function Motto({ text }: { text: string }) {
  return <h1 class="motto" ref={useTop(text)}>{text.split('\n').map((line, i) => <span key={i}>{line}</span>)}</h1>;
}

interface Props {
  state: AppState;
  categories: Category[];
  today: string;
  year: number;
  motto: string;
  onOpen: (cell: number) => void;
  onArrange: () => void;
  onRewards: () => void;
  /** 放在那句話下面的提醒 */
  notice?: ComponentChildren;
}

export function Board({ state, categories, today, year, motto, onOpen, onArrange, onRewards, notice }: Props) {
  const [by, setBy] = useState<By>('month');
  const [picked, setPicked] = useState(ALL);
  const { goals } = state;
  const lines = completedLines(goals);
  const lined = new Set(lines.flatMap((l) => LINES[l]!));
  const keyOf = (g: Goal) => (by === 'month' ? g.due.slice(5, 7) : g.category ?? UNSORTED);
  const choices: Choice[] = [{ id: ALL, label: t.board.all }, ...(by === 'month'
    ? [...new Set(goals.map(keyOf))].sort().map((id) => ({ id, label: t.month(Number(id)) }))
    : countByCategory(categories, goals).map(({ category, done, total }) => ({ id: category?.id ?? UNSORTED, label: `${category?.name ?? t.unsorted} ${done}/${total}`, category })))];
  const shown = choices.some((c) => c.id === picked) ? picked : ALL;
  const faded = (g: Goal) => shown !== ALL && keyOf(g) !== shown;
  const waiting = waitingLines(state);
  const urgent = mostUrgentCell(state);
  const urgentDays = urgent === null ? 0 : daysBetween(today, goals[urgent]!.due);

  const canvas = useRef<HTMLCanvasElement>(null);
  const glass = useRef<BoardGlass | null>(null);
  useLayoutEffect(() => {
    const g = startBoard(canvas.current!);
    glass.current = g;
    return g.stop;
  }, []);
  useLayoutEffect(() => {
    glass.current!.update(goals.map((g, i) => ({
      done: isDone(g), lined: lined.has(i), soon: dueTone(g, today) === 'soon', dim: faded(g),
    })), lines);
  }, [goals, today, shown, by]);
  const release = () => glass.current?.press(null);

  return (
    <>
      {motto.trim() ? <Motto text={motto.trim()} /> : <Title text={t.board.title(year)} />}
      {notice}
      <div class="stats">
        {motto.trim() && <b>{t.board.title(year)}</b>}
        <span class="num">{t.board.lines(lines.length)}</span>
        <span class="num">{t.board.goals(goals.filter(isDone).length)}</span>
        {!state.positionsLocked && <button type="button" class="ghost small-btn" onClick={onArrange}>{t.board.arrange}</button>}
      </div>
      <Filter by={by} onBy={() => { setBy(by === 'month' ? 'category' : 'month'); setPicked(ALL); }} choices={choices} shown={shown} onPick={setPicked} />
      {waiting > 0 && (
        <button type="button" class="lens urgent" onClick={onRewards}><span><Phrase text={t.board.waiting(waiting)} /></span></button>
      )}
      <div class="board" onPointerUp={release} onPointerCancel={release} onPointerLeave={release}>
        <canvas ref={canvas} aria-hidden="true" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {lines.map((l) => <path key={l} d={`M${center(LINES[l]![0]!)} L${center(LINES[l]![3]!)}`} />)}
        </svg>
        <div class="grid">
          {goals.map((g, i) => {
            const tone = dueTone(g, today);
            const progress = tone === 'done' ? t.done : g.target > 1 ? `${g.count}/${g.target}` : '';
            const due = dueText(g, tone);
            return (
              <button key={g.id} type="button" data-cell={i} class={`cell ${tone}${lined.has(i) ? ' lined' : ''}${faded(g) ? ' dim' : ''}`}
                aria-label={[g.name, categories.find((c) => c.id === g.category)?.name ?? t.unsorted, progress || t.board.notDone, due].filter(Boolean).join(t.join)} onPointerDown={() => glass.current?.press(i)} onClick={() => onOpen(i)}>
                <CellName text={g.name} beside={progress + due + (categories.find((c) => c.id === g.category)?.name ?? '')} />
                {(g.category || progress) && (
                  <span class="cell-meta">
                    {g.category && <CategoryTag id={g.category} />}
                    {progress && <span class="num cell-count">{progress}</span>}
                  </span>
                )}
                {due && <span class="num cell-due">{due}</span>}
              </button>
            );
          })}
        </div>
      </div>
      {urgent === null ? (
        <div class="lens urgent">{goals.every(isDone) ? t.board.allDone : t.board.nothing}</div>
      ) : (
        <button type="button" class="lens urgent" onClick={() => onOpen(urgent)}>
          <span>{urgentDays < 0 ? t.board.toHandle : t.board.next}<Phrase text={goals[urgent]!.name} /></span>
          <b class={'num' + (urgentDays < 0 ? ' warn' : '')}>{urgentDays < 0 ? t.board.late(-urgentDays) : urgentDays === 0 ? t.board.today : t.board.left(urgentDays)}</b>
        </button>
      )}
    </>
  );
}

/** 點一格、再點另一格，兩格交換。第一次設定和開始記錄前都用這個。 */
export function Arrange({ names, onSwap }: { names: string[]; onSwap: (a: number, b: number) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const tap = (i: number) => {
    if (picked === null) return setPicked(i);
    if (picked !== i) onSwap(picked, i);
    setPicked(null);
  };
  return (
    <div class="board">
      <div class="grid">
        {names.map((name, i) => (
          <button key={i} type="button" data-cell={i} class={'cell' + (picked === i ? ' picked' : '')} aria-pressed={picked === i} onClick={() => tap(i)}>
            <CellName text={name} beside="" />
          </button>
        ))}
      </div>
    </div>
  );
}
