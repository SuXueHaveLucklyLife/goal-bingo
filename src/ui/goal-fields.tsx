import { CategoryField } from './category';
import { DateField } from './date-field';
import { t } from '../i18n';
import { later, yearEnd, yearStart } from '../domain/dates';
import { frequencyHint, withTarget, type Draft } from '../domain/drafts';

interface Props {
  draft: Draft;
  today: string;
  year: number;
  onChange: (d: Draft) => void;
  /** 省略時不顯示期限欄位 */
  earliest?: string;
}

/** 名稱、分類、次數、期限。第一次設定、換目標和修改都用同一組。 */
export function GoalFields({ draft, today, year, onChange, earliest }: Props) {
  const hint = frequencyHint(draft, today);
  const waiting = hint !== null && !hint.confirmed;
  const tip = hint?.suggestion;
  return (
    <>
      <label class="stack">
        {t.form.name}
        <input class="field" value={draft.name} placeholder={t.form.namePlaceholder} onInput={(e) => onChange({ ...draft, name: e.currentTarget.value })} />
      </label>
      {[...draft.name.trim()].reduce((n, c) => n + (c.charCodeAt(0) < 0x2e80 ? 0.5 : 1), 0) > 12 && <p class="small">{t.form.long}</p>}
      <CategoryField value={draft.category} onChange={(category) => onChange({ ...draft, category, unknownCategory: undefined })} />
      <div class="two">
        <label class="stack">
          {t.form.target}
          <input class="field num" inputMode="numeric" value={waiting ? '' : draft.target} placeholder={waiting ? t.form.fill : ''}
            onInput={(e) => onChange(withTarget(draft, e.currentTarget.value))} />
        </label>
        {earliest !== undefined && (
          <DateField label={t.form.due} min={later(earliest, yearStart(year))} max={yearEnd(year)} value={draft.due} onChange={(due) => onChange({ ...draft, due, dateText: undefined, monthFirst: undefined })} />
        )}
      </div>
      {draft.dateText && draft.due && <p class="small">{t.form.readAs(draft.dateText, t.clear(draft.due))}{draft.monthFirst && <b class="warn">{t.form.monthFirst}</b>}</p>}
      {hint && (
        <div class={'hint' + (waiting ? ' ask' : '')}>
          <div>{t.form.wrote(hint.label)}{waiting ? t.form.decide : t.form.decided(draft.target)}</div>
          {tip ? (
            <>
              <div class="small">{t.form.suggest(tip.total, tip.explain)}</div>
              {draft.target !== String(tip.total) || waiting ? (
                <button type="button" class="ghost" onClick={() => onChange(withTarget(draft, String(tip.total)))}>{t.form.useSuggest(tip.total)}</button>
              ) : null}
            </>
          ) : (
            <div class="small">{t.form.dueFirst}</div>
          )}
        </div>
      )}
    </>
  );
}
