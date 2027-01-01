import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { addCategory, type Category } from '../domain/categories';
import { later, yearOf, yearStart } from '../domain/dates';
import { adoptCategory, blankDraft, draftProblem, fillBlanks, fromParsed, isBlank, toInput, type Draft } from '../domain/drafts';
import { CELLS } from '../domain/lines';
import { parseGoals } from '../domain/parse';
import type { GoalInput } from '../domain/types';
import { t } from '../i18n';
import { Arrange } from './board';
import { Title } from './common';
import { GoalFields } from './goal-fields';
import { LangToggle } from './lang';

export const blankDrafts = () => Array.from({ length: CELLS }, blankDraft);

export const MAX_MOTTO = 80;
export const MottoField = ({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) => (
  <label class="stack">
    {label}
    <textarea class="field" rows={3} maxLength={MAX_MOTTO} value={value} placeholder={t.setup.mottoPlaceholder} onInput={(e) => onChange(e.currentTarget.value)} />
  </label>
);

interface Props {
  drafts: Draft[];
  today: string;
  year: number;
  motto: string;
  categories: Category[];
  onBoard: (change: { year?: number; motto?: string }) => void;
  /** 貼上時寫了還沒有的分類，使用者決定新增時才一起存 */
  onDrafts: (d: Draft[], categories?: Category[]) => void;
  onFinish: (goals: GoalInput[]) => void;
  /** 匯入備份等其他入口 */
  children: ComponentChildren;
}

export function Setup({ drafts, today, year, motto, categories, onBoard, onDrafts, onFinish, children }: Props) {
  const [step, setStep] = useState<'start' | 'paste' | 'check' | 'arrange'>(drafts.every(isBlank) ? 'start' : 'check');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const earliest = later(today, yearStart(year));
  const problems = drafts.map((d) => draftProblem(d, today, earliest, year));
  const left = problems.filter(Boolean).length;

  if (step === 'start') {
    const now = yearOf(today);
    return (
      <>
        <Title text={t.setup.startTitle} />
        <section class="lens card">
          <label class="stack">
            {t.setup.year}
            <div class="field pick plain">
              <select aria-label={t.setup.year} value={String(year)} onChange={(e) => onBoard({ year: Number(e.currentTarget.value) })}>
                {[now, now + 1].map((y) => <option key={y} value={String(y)}>{y}</option>)}
              </select>
              <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5" /></svg>
            </div>
          </label>
          <p class="small">{t.setup.yearHelp}</p>
          <MottoField label={t.setup.motto} value={motto} onChange={(m) => onBoard({ motto: m })} />
          <p class="small">{t.setup.mottoHelp}</p>
          <button type="button" class="cta" onClick={() => setStep(drafts.every(isBlank) ? 'paste' : 'check')}>{t.setup.next}</button>
        </section>
        {children}
        <LangToggle />
      </>
    );
  }

  if (step === 'paste') {
    const parse = () => {
      const added = parseGoals(text, year).map((p) => fromParsed(p, categories));
      const next = fillBlanks(drafts, added);
      if (!next) return setError(t.setup.tooMany(added.length, drafts.filter(isBlank).length));
      setError('');
      setText('');
      onDrafts(next);
      setStep('check');
    };
    return (
      <>
        <Title text={t.setup.title} />
        <section class="lens card">
          <label class="stack">
            {t.setup.paste}
            <textarea class="field" rows={10} value={text} placeholder={t.setup.example} onInput={(e) => setText(e.currentTarget.value)} />
          </label>
          <p class="small">{t.setup.help}</p>
          {error && <p class="warn" role="alert">{error}</p>}
          <button type="button" class="cta" disabled={!text.trim()} onClick={parse}>{t.setup.parse}</button>
          <button type="button" class="ghost" onClick={() => setStep('check')}>{drafts.every(isBlank) ? t.setup.oneByOne : t.setup.toList}</button>
          <button type="button" class="link" onClick={() => setStep('start')}>{t.setup.toStart}</button>
        </section>
        {children}
      </>
    );
  }

  if (step === 'arrange') {
    return (
      <>
        <Title text={t.board.arrange} />
        <p class="pad">{t.board.arrangeHelp}</p>
        <Arrange names={drafts.map((d) => d.name)} onSwap={(a, b) => onDrafts(drafts.map((d, i) => (i === a ? drafts[b]! : i === b ? drafts[a]! : d)))} />
        <button type="button" class="cta" onClick={() => onFinish(drafts.map(toInput))}>{t.setup.finish}</button>
        <button type="button" class="ghost" onClick={() => setStep('check')}>{t.setup.backToCheck}</button>
      </>
    );
  }

  return (
    <>
      <Title text={t.setup.check} />
      <p class="pad" role="status">{t.setup.left(left)}</p>
      {drafts.some((d) => d.dateText) && <p class="pad small">{t.setup.checkDates}</p>}
      {drafts.map((d, i) => (
        <section key={i} class="lens card" aria-label={t.setup.goal(i + 1)}>
          <h2 class="num">{i + 1}</h2>
          <GoalFields draft={d} today={today} year={year} earliest={earliest} onChange={(next) => onDrafts(drafts.map((x, k) => (k === i ? next : x)))} />
          {d.unknownCategory && (
            <div class="hint">
              <div>{t.setup.unknown(d.unknownCategory)}</div>
              <button type="button" class="ghost" onClick={() => { const more = addCategory(categories, d.unknownCategory!); onDrafts(adoptCategory(drafts, more), more); }}>{t.setup.addCategory(d.unknownCategory)}</button>
            </div>
          )}
          {problems[i] && !isBlank(d) && <div class="small warn">{problems[i]}</div>}
        </section>
      ))}
      <button type="button" class="cta" disabled={left > 0} onClick={() => setStep('arrange')}>{t.setup.toArrange}</button>
      <button type="button" class="ghost" onClick={() => setStep('paste')}>{t.setup.more}</button>
      <button type="button" class="link" onClick={() => setStep('start')}>{t.setup.toStart}</button>
    </>
  );
}
