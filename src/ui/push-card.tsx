import { useState } from 'preact/hooks';
import { changePush, testPush, turnOff, turnOn, timeZone, type PushView } from '../push';
import { t } from '../i18n';
import { errorText } from './common';

export function PushCard({ push, onToast }: { push: PushView; onToast: (text: string) => void }) {
  const { status, record } = push;
  const names = [[-7, t.push.week], [-1, t.push.day], [1, t.push.late]] as const;
  const [testing, setTesting] = useState(false);
  const run = (work: () => Promise<unknown>) => () => void work().catch((e) => onToast(errorText(e)));
  const test = async () => {
    setTesting(true);
    try {
      await testPush();
      onToast(t.push.testSent);
    } finally { setTesting(false); }
  };
  return (
    <section class="lens card" aria-label={t.push.title}>
      <h2>{t.push.title}</h2>
      {status === 'unsupported' && <p class="small">{t.push.unsupported}</p>}
      {status === 'blocked' && <p class="small warn" role="status">{t.push.blocked}</p>}
      {(status === 'off' || status === 'blocked') && (
        <>
          <p class="small">{t.push.help}</p>
          <button type="button" class="cta" onClick={run(turnOn)}>{t.push.on}</button>
        </>
      )}
      {(status === 'ok' || status === 'waiting' || status === 'busy') && (
        <>
          <p class="small" role="status">
            {status === 'busy' ? t.push.busy : status === 'waiting' ? t.push.waiting
              : record.next ? t.push.next(record.next, record.hour) : t.push.nothing}
          </p>
          {names.map(([k, name]) => {
            const on = record.kinds.includes(k);
            return (
              <button key={k} type="button" class="ghost swatch" aria-pressed={on} onClick={run(() => changePush({ kinds: on ? record.kinds.filter((x) => x !== k) : [...record.kinds, k].sort((a, b) => a - b) }))}>
                <span class="grow">{name}</span><span class="small">{on ? t.push.yes : t.push.no}</span>
              </button>
            );
          })}
          <label class="stack">
            {t.push.timeZone(timeZone())}
            <div class="field pick plain">
              <select aria-label={t.push.time} value={String(record.hour)} onChange={(e) => { const hour = Number(e.currentTarget.value); run(() => changePush({ hour }))(); }}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={String(h)}>{t.hour(h)}</option>)}
              </select>
              <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5" /></svg>
            </div>
          </label>
          <button type="button" class="ghost" disabled={testing || status !== 'ok'} onClick={run(test)}>{t.push.test}</button>
          <button type="button" class="ghost" onClick={run(turnOff)}>{t.push.off}</button>
        </>
      )}
    </section>
  );
}
