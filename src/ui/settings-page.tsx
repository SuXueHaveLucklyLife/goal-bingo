import { useState } from 'preact/hooks';
import type { ComponentProps } from 'preact';
import type { Doc } from '../data/doc';
import { t } from '../i18n';
import type { OfflineStatus } from '../pwa';
import type { PushView } from '../push';
import { CategoryEditor } from './category';
import { Sheet, Title } from './common';
import { DateField } from './date-field';
import { LangPicker } from './lang';
import { PushCard } from './push-card';
import { screenInfo } from './screen';
import { MottoField } from './setup';
import { choosePalette, PALETTES, paletteName, savedPalette } from './theme';

export function ImportButton({ onFile }: { onFile: (f: File) => void }) {
  return (
    <label class="ghost file">
      {t.settings.import}
      <input type="file" aria-label={t.settings.pickFile} accept=".json,application/json" onChange={(e) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (file) onFile(file);
      }} />
    </label>
  );
}

interface Props {
  doc: Doc;
  today: string;
  example: boolean;
  offline: OfflineStatus;
  push: PushView;
  onToast: (text: string) => void;
  onMotto: (text: string) => void;
  onUpdate: () => void;
  onExport: () => void;
  onImport: (f: File) => void;
  onNewYear: () => void;
  categories: ComponentProps<typeof CategoryEditor>;
  onSimulate: (date: string | null) => void;
  onReset: () => void;
}

export function SettingsPage(p: Props) {
  const { doc, offline } = p;
  const [palette, setPalette] = useState<string>(savedPalette);
  const [motto, setMotto] = useState(doc.motto);
  return (
    <>
      <Title text={t.settings.title} />
      {p.example && <ExampleTools today={p.today} doc={doc} onSimulate={p.onSimulate} onReset={p.onReset} />}
      <section class="lens card" aria-label={t.settings.board}>
        <h2>{t.settings.board}</h2>
        <MottoField label={t.settings.motto} value={motto} onChange={(text) => { setMotto(text); p.onMotto(text); }} />
        <p class="small">{t.settings.mottoHelp}</p>
      </section>
      <LangPicker />
      <section class="lens card" aria-label={t.settings.palette}>
        <h2>{t.settings.palette}</h2>
        {PALETTES.map((x) => (
          <button key={x.id} type="button" class="ghost swatch" aria-pressed={x.id === palette} onClick={() => { choosePalette(x.id); setPalette(x.id); }}>
            <i style={{ background: `linear-gradient(140deg,${x.b},rgb(${x.hot}) 55%,${x.a})` }} />
            <span class="grow">{paletteName(x.id)}</span>
            {x.id === palette && <span class="small">{t.settings.inUse}</span>}
          </button>
        ))}
      </section>
      {__PUSH__ && !p.example && <PushCard push={p.push} onToast={p.onToast} />}
      <CategoryEditor {...p.categories} />
      <section class="lens card" aria-label={t.settings.backup}>
        <h2>{t.settings.backup}</h2>
        <p class="small">{t.settings.backupHelp}</p>
        <p class="small">{t.settings.lastBackup(doc.lastBackupOn)}</p>
        <button type="button" class="cta" onClick={p.onExport}>{t.settings.export}</button>
        <ImportButton onFile={p.onImport} />
      </section>
      <section class="lens card" aria-label={t.newYear.title}>
        <h2>{t.newYear.title}</h2>
        <p class="small">{t.newYear.help}</p>
        <button type="button" class="ghost" onClick={p.onNewYear}>{t.newYear.title}</button>
      </section>
      <section class="lens card" aria-label={t.settings.about}>
        <h2>{t.settings.about}</h2>
        <p class="small">{t.settings.version(__VERSION__)}</p>
        <p class="small">{offline.ready ? t.settings.offline : t.settings.downloading}</p>
        {offline.update && <button type="button" class="cta" onClick={p.onUpdate}>{t.settings.update}</button>}
        {__DEMO__ && !p.example && <a class="ghost" href="#start">{t.demo.home}</a>}
        <details class="small"><summary>{t.settings.screen}</summary>{screenInfo().map((l) => <div key={l} class="num">{l}</div>)}</details>
      </section>
    </>
  );
}

/** 只有試玩版的範例才有 */
function ExampleTools({ today, doc, onSimulate, onReset }: Pick<Props, 'today' | 'doc' | 'onSimulate' | 'onReset'>) {
  const [date, setDate] = useState(today);
  const min = `${doc.year}-01-01`, max = `${doc.year + 1}-01-31`;
  return (
    <section class="lens card" aria-label={t.demo.tools}>
      <h2>{t.demo.tools}</h2>
      <p class="small">{t.demo.toolsHelp}</p>
      <DateField label={t.demo.date} min={min} max={max} value={date} onChange={setDate} />
      <button type="button" class="ghost" disabled={date < min || date > max || date === today} onClick={() => onSimulate(date)}>{t.demo.setDate}</button>
      {doc.simToday && <button type="button" class="ghost" onClick={() => onSimulate(null)}>{t.demo.realDate}</button>}
      <button type="button" class="ghost" onClick={onReset}>{t.demo.reset}</button>
      <a class="cta" href="#start">{t.demo.home}</a>
    </section>
  );
}

/** 更新前先提醒備份 */
export function UpdateSheet(p: { backedUp: string | null; onExport: () => void; onUpdate: () => void; onNo: () => void }) {
  return (
    <Sheet label={t.update.label} onClose={p.onNo} center calm>
      <h2>{t.update.title}</h2>
      <p>{t.update.help}</p>
      <div class="small">{t.settings.lastBackup(p.backedUp)}</div>
      <button type="button" class="cta" onClick={p.onExport}>{t.settings.export}</button>
      <button type="button" class="ghost" onClick={p.onUpdate}>{t.update.yes}</button>
      <button type="button" class="link" onClick={p.onNo}>{t.update.no}</button>
    </Sheet>
  );
}

/** 開始新的一年：這次真的匯出過，才會出現清空的步驟；還要再確認一次。 */
export function NewYearSheet(p: { year: number; done: number; pictures: number; onExport: () => Promise<boolean>; onYes: () => void; onNo: () => void }) {
  const [exported, setExported] = useState(false);
  const [sure, setSure] = useState(false);
  return (
    <Sheet label={t.newYear.title} onClose={p.onNo} center calm>
      <h2>{sure ? t.newYear.step2 : t.newYear.step1}</h2>
      <p>{t.newYear.what(p.year, p.done, p.pictures)}</p>
      {sure ? (
        <>
          <p class="warn">{t.newYear.sure}</p>
          <button type="button" class="ghost" onClick={p.onNo}>{t.cancel}</button>
          <button type="button" class="ghost danger" onClick={p.onYes}>{t.newYear.yes}</button>
        </>
      ) : (
        <>
          <button type="button" class={exported ? 'ghost' : 'cta'} onClick={() => void p.onExport().then((ok) => ok && setExported(true))}>{t.settings.export}</button>
          {exported && <p class="small" role="status">{t.newYear.exported}</p>}
          <button type="button" class={exported ? 'cta' : 'ghost'} disabled={!exported} onClick={() => setSure(true)}>{t.newYear.next}</button>
          <button type="button" class="link" onClick={p.onNo}>{t.cancel}</button>
        </>
      )}
    </Sheet>
  );
}

export function ConfirmSheet(p: { title: string; yes: string; lines: string[]; onYes: () => void; onNo: () => void }) {
  return (
    <Sheet label={p.title} onClose={p.onNo} center>
      <h2>{p.title}</h2>
      {p.lines.map((l) => <p key={l}>{l}</p>)}
      <button type="button" class="ghost" onClick={p.onNo}>{t.cancel}</button>
      <button type="button" class="ghost danger" onClick={p.onYes}>{p.yes}</button>
    </Sheet>
  );
}
