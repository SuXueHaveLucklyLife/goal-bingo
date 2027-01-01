import { useState } from 'preact/hooks';
import { t } from '../i18n';
import { addDays, daysBetween, later, yearEnd, yearOf } from '../domain/dates';
import { blankDraft, draftProblem, fromGoal, toInput } from '../domain/drafts';
import { canClose, editableFrom, isOverdue, isValidExtension, quickExtensions } from '../domain/goals';
import { isDone } from '../domain/lines';
import type { Goal, GoalInput } from '../domain/types';
import { CategoryTag } from './category';
import { DateField } from './date-field';
import { Sheet } from './common';
import { GoalFields } from './goal-fields';
import { Phrase } from './phrase';

function History({ goal }: { goal: Goal }) {
  return (
    <div class="history small">
      <div>{t.goal.extended(goal.extensions.length)}</div>
      {goal.extensions.map((e, i) => <div key={i}>・{t.goal.extension(e.on, e.from, e.to)}</div>)}
      {goal.targetChanges.map((c, i) => <div key={'t' + i}>・{t.goal.changed(c.on, c.from, c.to)}</div>)}
      {goal.replaced.map((r, i) => (
        <div key={'r' + i}>・{t.goal.replaced(r.replacedOn, r.name, r.count, r.target, r.due, r.extensions.length, r.targetChanges)}</div>
      ))}
    </div>
  );
}

export function GoalSheet(p: { goal: Goal; today: string; free: boolean; onArrange: () => void; onClose: () => void; onPlus: () => void; onMinus: () => void; onEdit: () => void; onExtend: () => void; onReplace: () => void }) {
  const { goal } = p;
  const done = isDone(goal);
  const late = isOverdue(goal, p.today);
  const end = yearEnd(yearOf(goal.due));
  const canMove = addDays(p.today, 1) <= end;
  return (
    <Sheet label={t.goal.label} onClose={p.onClose}>
      <div class="row top"><h2><Phrase text={goal.name} /></h2><button type="button" class="ghost" onClick={p.onClose}>{t.close}</button></div>
      <CategoryTag id={goal.category} />
      <div class="num big">{goal.count}<small> / {goal.target}</small></div>
      {done ? (
        <div class="locked">{t.goal.doneOn(goal.completedOn!)}</div>
      ) : (
        <div>{t.goal.due(goal.due)}{late && <b class="warn">{t.goal.late}</b>}{goal.closedOn && t.goal.endedOn(goal.closedOn)}</div>
      )}
      {done && <div class="small">{t.goal.wasDue(goal.due)}</div>}
      <History goal={goal} />
      {!done && (
        <>
          <div class="row">
            <button type="button" class="ghost" aria-label={t.goal.minus} disabled={goal.count === 0} onClick={p.onMinus}>−1</button>
            <button type="button" class="cta grow" onClick={p.onPlus}>{goal.target > 1 ? t.goal.plus : t.goal.mark}</button>
          </div>
          {!goal.closedOn && p.free && (
            <>
              <div class="two">
                <button type="button" class="ghost" onClick={p.onEdit}>{t.goal.edit}</button>
                <button type="button" class="ghost" onClick={p.onArrange}>{t.board.arrange}</button>
              </div>
              <div class="small">{t.goal.free}</div>
            </>
          )}
          {!goal.closedOn && !p.free && (
            <div class="three">
              <button type="button" class="ghost" onClick={p.onEdit}>{t.goal.edit}</button>
              <button type="button" class="ghost" disabled={!canMove || goal.due === end} onClick={p.onExtend}>{t.goal.extend}</button>
              <button type="button" class="ghost" disabled={!canMove} onClick={p.onReplace}>{t.goal.replace}</button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

export function OverdueSheet(p: { goal: Goal; today: string; free: boolean; onEdit: () => void; total: number; onLater: () => void; onExtend: () => void; onReplace: () => void; onDone: () => void; onEnd: () => void }) {
  const { goal } = p;
  const ending = canClose(goal, p.today);
  return (
    <Sheet label={t.overdue.label} onClose={p.onLater} calm>
      <div class="row"><span class="badge">{t.overdue.days(daysBetween(goal.due, p.today))}</span>{p.total > 1 && <span class="small">{t.overdue.more(p.total)}</span>}</div>
      <h2><Phrase text={t.overdue.title(goal.name)} /></h2>
      <p>{t.overdue.body(goal.due, goal.count, goal.target, goal.extensions.length)}</p>
      {p.free && p.today <= yearEnd(yearOf(goal.due)) && <button type="button" class="cta" onClick={p.onEdit}>{t.overdue.edit}</button>}
      {ending ? (
        <button type="button" class="ghost" onClick={p.onEnd}>{t.overdue.end}</button>
      ) : !p.free && (
        <>
          <button type="button" class="cta" onClick={p.onExtend}>{t.overdue.extend}</button>
          <button type="button" class="ghost" onClick={p.onReplace}>{t.overdue.replace}</button>
        </>
      )}
      <button type="button" class="ghost" onClick={p.onDone}>{t.overdue.forgot}</button>
      <button type="button" class="link" onClick={p.onLater}>{t.overdue.later}</button>
    </Sheet>
  );
}

export function ConfirmDoneSheet(p: { goal: Goal; onYes: () => void; onNo: () => void }) {
  return (
    <Sheet label={t.confirm.label} onClose={p.onNo} center calm>
      <div class="small">{p.goal.name}</div>
      <div class="small"><CategoryTag id={p.goal.category} />　{t.confirm.category}</div>
      <h2><Phrase text={t.rule.confirmDone} /></h2>
      <button type="button" class="cta" onClick={p.onYes}>{t.confirm.yes}</button>
      <button type="button" class="ghost" onClick={p.onNo}>{t.confirm.no}</button>
    </Sheet>
  );
}

export function ExtendSheet(p: { goal: Goal; today: string; onSave: (due: string) => void; onBack: () => void }) {
  const [due, setDue] = useState('');
  return (
    <Sheet label={t.extend.label} onClose={p.onBack} calm>
      <h2>{t.extend.title}</h2>
      <div class="small">{t.extend.was(p.goal.name, p.goal.due)}</div>
      <div class="three">
        {quickExtensions(p.goal, p.today).map((q) => (
          <button key={q.label} type="button" class={'ghost' + (q.allowed && q.due === due ? ' on' : '')} disabled={!q.allowed} onClick={() => setDue(q.due)}>{q.label}</button>
        ))}
      </div>
      <DateField label={t.extend.due} min={addDays(later(p.goal.due, p.today), 1)} max={yearEnd(yearOf(p.goal.due))} value={due} onChange={setDue} />
      <div class="small">{t.extend.record(p.goal.extensions.length + 1)}</div>
      <div class="actions">
        <button type="button" class="ghost" onClick={p.onBack}>{t.back}</button>
        <button type="button" class="cta grow" disabled={!isValidExtension(p.goal, due, p.today)} onClick={() => p.onSave(due)}>{t.extend.save}</button>
      </div>
    </Sheet>
  );
}

/** 換目標和修改目標共用。修改目標只有在開始記錄前（free）才能直接改期限。 */
export function GoalFormSheet(p: { mode: 'replace' | 'edit'; goal: Goal; today: string; free: boolean; onSave: (g: GoalInput) => void; onBack: () => void }) {
  const replacing = p.mode === 'replace';
  const [draft, setDraft] = useState(() => (replacing ? blankDraft() : fromGoal(p.goal)));
  const first = replacing ? addDays(p.today, 1) : p.today;
  const year = yearOf(p.goal.due);
  const problem = draftProblem(draft, p.today, replacing ? first : editableFrom(p.goal, draft.due, p.today), year);
  return (
    <Sheet label={replacing ? t.edit.replaceLabel : t.edit.editLabel} onClose={p.onBack}>
      <h2>{replacing ? t.edit.replaceTitle : t.edit.editLabel}</h2>
      <div class="small">
        {replacing ? t.edit.keep(p.goal.name) : p.free ? t.edit.free : t.edit.started(p.goal.count)}
      </div>
      <GoalFields draft={draft} today={p.today} year={year} onChange={setDraft} earliest={replacing || p.free ? first : undefined} />
      {problem && draft.name.trim() !== '' && <div class="small warn" role="status">{problem}</div>}
      <div class="actions">
        <button type="button" class="ghost" onClick={p.onBack}>{t.back}</button>
        <button type="button" class="cta grow" disabled={problem !== null} onClick={() => p.onSave(toInput(draft))}>{replacing ? t.edit.replaceSave : t.edit.save}</button>
      </div>
    </Sheet>
  );
}
