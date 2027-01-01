import { useEffect, useRef, useState } from 'preact/hooks';
import { decodeBackup, encodeBackup, type Backup } from '../data/backup';
import { loadDoc, loadImage, saveDoc } from '../data/db';
import { emptyDoc, type Doc, type StoredImage } from '../data/doc';
import { readImage } from '../data/images';
import { addCategory, localizeCategories, moveCategory, renameCategory, type Category } from '../domain/categories';
import { addDays, daysBetween, localToday, yearOf } from '../domain/dates';
import { addOne, closeGoal, createState, editGoal, extendGoal, isFree, isOverdue, markDone, overdueCells, removeOne, replaceGoal, swapPositions } from '../domain/goals';
import { isDone } from '../domain/lines';
import { dealRewards, editReward, nextReveal, setWinStatus } from '../domain/rewards';
import { NeedsConfirmation, type AppState } from '../domain/types';
import { lang, t } from '../i18n';
import { Backdrop } from './backdrop';
import { Arrange, Board } from './board';
import { Categories } from './category';
import { errorText, Title } from './common';
import { applyUpdate, startOffline, type OfflineStatus } from '../pwa';
import { changePush, goalsChanged, langChanged, newRecord, onLink, startPush, takeLink, turnOn, type PushView } from '../push';
import { watchKeyboard } from './keyboard';
import { setCalm } from './liquid';
import { ConfirmDoneSheet, ExtendSheet, GoalFormSheet, GoalSheet, OverdueSheet } from './goal-sheets';
import { RevealSheet } from './reveal';
import { RewardsPage } from './rewards-page';
import { ConfirmSheet, ImportButton, NewYearSheet, SettingsPage, UpdateSheet } from './settings-page';
import { blankDrafts, Setup } from './setup';

type Page = 'board' | 'rewards' | 'settings';
type Change = (state: AppState, confirmed: boolean) => AppState;
type GoalPanel = { kind: 'goal' | 'overdue' | 'extend' | 'replace' | 'edit'; cell: number; back: GoalPanel | null };
type Panel =
  | GoalPanel
  | { kind: 'confirmDone'; cell: number; change: Change; back: GoalPanel }
  | { kind: 'arrange' }
  | { kind: 'newYear' }
  | { kind: 'update' }
  | { kind: 'import'; backup: Backup };

const REMIND_EVERY = 30;

async function shareOrDownload(text: string, name: string) {
  const file = new File([text], name, { type: 'application/json' });
  // iPhone 用分享選單，才能存到「檔案」
  if (/iPhone|iPad/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** example：試玩版的範例。資料庫在 main.tsx 已經選好，這裡只決定要不要放範例內容和工具。 */
export function App({ example }: { example: boolean }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const latest = useRef<Doc>(emptyDoc());
  const saved = useRef<Doc>(emptyDoc());
  const [page, setPage] = useState<Page>('board');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [snoozed, setSnoozed] = useState(false);
  const [toast, setToast] = useState('');
  const [failure, setFailure] = useState('');
  const [offline, setOffline] = useState<OfflineStatus>({ ready: false, update: false });
  useEffect(() => startOffline((change) => setOffline((old) => ({ ...old, ...change }))), []);
  const [push, setPush] = useState<PushView>(() => ({ status: 'unsupported', record: newRecord() }));
  useEffect(() => { if (!example) void startPush(setPush).catch(() => {}); }, []);
  useEffect(() => { if (doc && !example) goalsChanged(doc.state); }, [doc?.state, doc === null]);
  /** 點通知要看的目標，等資料讀好才打開 */
  const [link, setLink] = useState(takeLink);
  useEffect(() => onLink(setLink), []);
  const [typing, setTyping] = useState(false);
  useEffect(() => watchKeyboard(setTyping), []);
  const [realToday, setRealToday] = useState(() => localToday());

  const show = (next: Doc) => {
    saved.current = next;
    setDoc(next);
    setFailure('');
  };

  /** 存好才更新畫面，所以看到的一定已經留下。連續快按時，每次都接在最新的內容後面。 */
  const commit = async (next: Doc, images?: ReadonlyMap<string, StoredImage>, after?: () => void) => {
    latest.current = next;
    try {
      await saveDoc(next, images);
    } catch {
      if (latest.current === next) latest.current = saved.current;
      setFailure(t.app.saveFailed);
      return;
    }
    show(next);
    after?.();
  };

  /** 整份替換（新的一年、匯入）：確實存好才換畫面。失敗時保留原本的資料。 */
  const replaceAll = async (next: Doc, message: string, images?: ReadonlyMap<string, StoredImage>) => {
    try {
      await saveDoc(next, images);
    } catch {
      setToast(t.app.replaceFailed);
      return;
    }
    latest.current = next;
    show(next);
    setPanel(null);
    setPage('board');
    setSnoozed(false);
    setToast(message);
  };

  const fresh = async () => (__DEMO__ && example ? (await import('../example/sample')).sampleDoc(yearOf(localToday())) : emptyDoc());
  /** 沒改過的內建分類和範例文字，跟著目前的語言 */
  const inThisLanguage = async (d: Doc): Promise<Doc> => {
    const next = { ...d, categories: localizeCategories(d.categories) };
    return __DEMO__ && example ? (await import('../example/sample')).translateSample(next) : next;
  };
  useEffect(() => {
    if (!doc) return;
    void inThisLanguage(latest.current).then((next) => { if (JSON.stringify(next) !== JSON.stringify(latest.current)) void commit(next); });
    if (!example) langChanged();
  }, [lang]);

  useEffect(() => {
    void (async () => {
      try {
        let found = await loadDoc();
        if (!found) {
          found = await fresh();
          await saveDoc(found);
        }
        found = await inThisLanguage(found);
        latest.current = found;
        show(found);
        void navigator.storage?.persist?.();
      } catch {
        setFailure(t.app.loadFailed);
      }
    })();
  }, []);

  useEffect(() => {
    const refresh = () => setRealToday(localToday());
    const visible = () => {
      if (document.visibilityState !== 'visible') return;
      refresh();
      setSnoozed(false); // 重新回到 App 也算「下次打開」
    };
    const timer = setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const today = (example && doc?.simToday) || realToday;
  useEffect(() => setSnoozed(false), [today]);

  useEffect(() => {
    if (!link || !doc) return;
    setLink(null);
    const cell = doc.state?.goals.findIndex((g) => g.id === link) ?? -1;
    if (cell < 0) return; // 目標已經換掉
    setPage('board');
    setPanel({ kind: isOverdue(doc.state!.goals[cell]!, today) ? 'overdue' : 'goal', cell, back: null });
  }, [link, doc === null]);

  // 有彈出視窗時背景停下來；揭曉例外，要最華麗
  const asking = Boolean(doc?.state && !nextReveal(doc.state) && (panel ? panel.kind !== 'arrange' : !snoozed && overdueCells(doc.state, today).length));
  useEffect(() => setCalm(typing || asking), [typing, asking]);

  // 下面還有內容時，靠近選單的部分淡出；捲到最後就不淡出，最後一項看得清楚
  const [end, setEnd] = useState<HTMLElement | null>(null); // 換頁時整個捲動區會換新的，要重新盯著
  const [more, setMore] = useState(false);
  useEffect(() => {
    const main = end?.parentElement;
    if (!end || !main) return;
    const covered = parseFloat(getComputedStyle(main).paddingBottom) - 4;
    const watch = new IntersectionObserver((seen) => setMore(!seen.at(-1)!.isIntersecting), // 一次可能收到好幾筆，最後一筆才是現在
      { root: main, rootMargin: `0px 0px -${covered}px 0px` });
    watch.observe(end);
    return () => watch.disconnect();
  }, [typing, end]);

  if (!doc) return <div class="app"><main>{failure && <p class="failure" role="alert">{failure}</p>}</main></div>;

  const state = doc.state;
  /** 去年填到一半的，今年打開時改成今年 */
  const year = state ? doc.year : Math.max(doc.year, yearOf(today));
  const patch = (p: Partial<Doc>, images?: ReadonlyMap<string, StoredImage>, after?: () => void) =>
    commit({ ...latest.current, ...p }, images, after);

  /** 執行一條規則並存檔；不符合規則時顯示原因，資料不變。 */
  const apply = (change: (s: AppState) => AppState, after?: () => void, images?: ReadonlyMap<string, StoredImage>): boolean => {
    try {
      void patch({ state: change(latest.current.state!) }, images, after);
      return true;
    } catch (e) {
      if (e instanceof NeedsConfirmation) throw e;
      setToast(errorText(e));
      return false;
    }
  };

  const changeCategories = (change: (list: Category[]) => Category[]): boolean => {
    try {
      void patch({ categories: change(latest.current.categories) });
      return true;
    } catch (e) {
      setToast(errorText(e));
      return false;
    }
  };
  const askUpdate = () => (state ? setPanel({ kind: 'update' }) : applyUpdate());

  /** 可能讓目標完成的操作。核心規則要求確認時，先問再做。 */
  const applyGoal = (change: Change, from: GoalPanel, after: Panel | null) => {
    try {
      // 留在同一個面板時不必切換，才不會蓋掉後來跳出的確認
      apply((s) => change(s, false), after === from ? undefined : () => setPanel(after));
    } catch {
      setPanel({ kind: 'confirmDone', cell: from.cell, change, back: from });
    }
  };

  /** 真的匯出才回傳 true；取消分享或失敗都不算 */
  const exportBackup = async (): Promise<boolean> => {
    try {
      const snapshot = latest.current;
      if (!snapshot.state) return false;
      const text = await encodeBackup({ ...snapshot, lastBackupOn: today, remindAfter: null }, loadImage, today);
      await shareOrDownload(text, `goal-bingo-backup-${today}.json`);
      await patch({ lastBackupOn: today, remindAfter: null });
      setToast(t.backup.exported);
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false; // 使用者取消分享
      setToast(e instanceof DOMException ? t.backup.failed : errorText(e));
      return false;
    }
  };

  const pickImport = async (file: File) => {
    try {
      setPanel({ kind: 'import', backup: await decodeBackup(await file.text()) });
    } catch (e) {
      setToast(errorText(e));
    }
  };

  const setPicture = async (i: number, file: File | null) => {
    try {
      const image = file && (await readImage(file));
      const imageId = image ? crypto.randomUUID() : null;
      apply((s) => editReward(s, i, { ...s.rewards[i]!, imageId }), undefined, image ? new Map([[imageId!, image]]) : undefined);
    } catch (e) {
      setToast(errorText(e));
    }
  };

  const reveal = state && nextReveal(state);
  const overdue = state ? overdueCells(state, today) : [];
  // 打開時自動跳出逾期通知，一次一個
  const shown: Panel | null = reveal ? null : panel ?? (!snoozed && overdue.length ? { kind: 'overdue', cell: overdue[0]!, back: null } : null);
  const onBoard = Boolean(state) && page === 'board' && shown?.kind !== 'arrange';
  const modalOpen = Boolean(reveal || (shown && shown.kind !== 'arrange'));

  const backupBase = doc.lastBackupOn ?? doc.createdOn;
  const remind = state && backupBase && daysBetween(backupBase, today) >= REMIND_EVERY && (!doc.remindAfter || today >= doc.remindAfter);

  const openCell = (cell: number) => setPanel({ kind: isOverdue(state!.goals[cell]!, today) ? 'overdue' : 'goal', cell, back: null });
  const close = () => setPanel(null);

  const renderPanel = () => {
    if (!shown || shown.kind === 'arrange') return null;
    if (shown.kind === 'newYear') {
      if (!state) return null;
      // 分類、色系和那句話留著；年份往後一年，但最多選到明年
      const next = { ...emptyDoc(), categories: doc.categories, motto: doc.motto, simToday: doc.simToday, year: Math.min(doc.year, yearOf(today)) + 1 };
      return (
        <NewYearSheet year={doc.year} done={state.goals.filter(isDone).length} pictures={state.rewards.filter((r) => r.imageId).length}
          onExport={exportBackup} onNo={close} onYes={() => void replaceAll(next, t.newYear.cleared)} />
      );
    }
    if (shown.kind === 'import') {
      const { doc: next, images, exportedOn } = shown.backup;
      const goals = next.state!.goals;
      const doneInBackup = new Set(goals.filter(isDone).map((g) => g.id));
      const reopened = state?.goals.filter((g) => isDone(g) && !doneInBackup.has(g.id)) ?? [];
      const lines = [t.backup.summary(exportedOn, next.year, doneInBackup.size, images.size)];
      if (state) lines.push(t.backup.replaces);
      if (reopened.length) lines.push(t.backup.reopens(reopened.map((g) => g.name)));
      return (
        <ConfirmSheet title={t.backup.title} yes={t.backup.yes} lines={lines} onNo={close}
          onYes={() => void replaceAll({ ...next, simToday: example ? doc.simToday : null }, t.backup.imported, images)} />
      );
    }
    if (shown.kind === 'update') {
      return <UpdateSheet backedUp={doc.lastBackupOn} onExport={() => void exportBackup()} onUpdate={applyUpdate} onNo={close} />;
    }
    const { cell } = shown;
    const goal = state?.goals[cell];
    if (!goal) return null;
    if (shown.kind === 'confirmDone') {
      const { change, back } = shown;
      return <ConfirmDoneSheet goal={goal} onNo={() => setPanel(back)} onYes={() => apply((s) => change(s, true), () => setPanel(null))} />;
    }
    const here = shown;
    const free = isFree(state!);
    const go = (kind: GoalPanel['kind']) => () => setPanel({ kind, cell, back: here });
    const back = () => setPanel(here.back);
    switch (here.kind) {
      case 'goal':
        return (
          <GoalSheet goal={goal} today={today} free={free} onArrange={() => { setPage('board'); setPanel({ kind: 'arrange' }); }} onClose={close} onEdit={go('edit')} onExtend={go('extend')} onReplace={go('replace')}
            onPlus={() => applyGoal((s, ok) => addOne(s, cell, today, ok), here, here)}
            onMinus={() => apply((s) => removeOne(s, cell))} />
        );
      case 'overdue':
        return (
          <OverdueSheet goal={goal} today={today} free={free} onEdit={go('edit')} total={overdue.length} onExtend={go('extend')} onReplace={go('replace')}
            onLater={() => { setSnoozed(true); close(); }}
            onDone={() => applyGoal((s, ok) => markDone(s, cell, today, ok), here, null)}
            onEnd={() => applyGoal((s) => closeGoal(s, cell, today), here, null)} />
        );
      case 'extend':
        return <ExtendSheet goal={goal} today={today} onBack={back} onSave={(due) => applyGoal((s) => extendGoal(s, cell, due, today), here, null)} />;
      case 'replace':
        return <GoalFormSheet key="replace" mode="replace" free={free} goal={goal} today={today} onBack={back} onSave={(g) => applyGoal((s) => replaceGoal(s, cell, g, today), here, null)} />;
      case 'edit':
        return <GoalFormSheet key="edit" mode="edit" free={free} goal={goal} today={today} onBack={back} onSave={(g) => applyGoal((s, ok) => editGoal(s, cell, g, today, ok), here, here.back?.kind === 'overdue' ? null : here.back)} />;
    }
  };

  return (
    <Categories.Provider value={doc.categories}>
    <div class="app">
      <Backdrop />
      <div class="shell" inert={modalOpen}>
        <main key={state ? page : 'setup'} class={onBoard ? 'on-board' : undefined}>
          {failure && <p class="failure" role="alert">{failure}</p>}
          {!state ? (
            <Setup drafts={doc.drafts ?? blankDrafts()} today={today} year={year} motto={doc.motto} categories={doc.categories}
              onBoard={(change) => { setDoc({ ...latest.current, ...change }); void patch(change); }}
              onDrafts={(drafts, categories = latest.current.categories) => { setDoc({ ...latest.current, drafts, categories }); void patch({ drafts, categories }); }}
              onFinish={(goals) => {
                try {
                  void patch({ state: createState(goals, today, undefined, year), year, drafts: null, createdOn: today });
                } catch (e) {
                  setToast(errorText(e));
                }
              }}>
              <ImportButton onFile={(f) => void pickImport(f)} />
            </Setup>
          ) : shown?.kind === 'arrange' ? (
            <>
              <Title text={t.board.arrange} />
              <p class="pad">{t.board.arrangeHelp}</p>
              <Arrange names={state.goals.map((g) => g.name)} onSwap={(a, b) => apply((s) => swapPositions(s, a, b))} />
              <button type="button" class="cta" onClick={close}>{t.done}</button>
            </>
          ) : page === 'board' ? (
            <Board state={state} categories={doc.categories} today={today} year={doc.year} motto={doc.motto} onOpen={openCell} onArrange={() => setPanel({ kind: 'arrange' })} onRewards={() => setPage('rewards')}
              notice={<>
                {offline.update && (
                  <div class="lens urgent">
                    <span>{t.notice.update}</span>
                    <button type="button" class="ghost" onClick={askUpdate}>{t.notice.updateYes}</button>
                  </div>
                )}
                {push.status === 'off' && !push.record.asked && (
                  <div class="lens urgent">
                    <span>{t.notice.push}</span>
                    <button type="button" class="ghost" onClick={() => void turnOn().catch((e) => setToast(errorText(e)))}>{t.notice.pushYes}</button>
                    <button type="button" class="ghost" onClick={() => void changePush({ asked: true })}>{t.notice.pushNo}</button>
                  </div>
                )}
                {remind && (<div class="lens urgent">
                  <span>{t.notice.backup(doc.lastBackupOn)}</span>
                  <button type="button" class="ghost" onClick={() => void exportBackup()}>{t.notice.backupYes}</button>
                  <button type="button" class="ghost" onClick={() => void patch({ remindAfter: addDays(today, 7) })}>{t.notice.later}</button>
                </div>
              )}</>} />
          ) : page === 'rewards' ? (
            <RewardsPage state={state}
              onText={(i, text) => apply((s) => editReward(s, i, { ...s.rewards[i]!, text }))}
              onPicture={(i, file) => void setPicture(i, file)}
              onDeal={() => apply((s) => dealRewards(s, today), () => setToast(t.rewards.dealt))}
              onUse={(line) => apply((s) => setWinStatus(s, line, 'used'))} />
          ) : (
            <SettingsPage doc={doc} example={example} onMotto={(motto) => void patch({ motto })} onNewYear={() => setPanel({ kind: 'newYear' })} offline={offline} push={push} onToast={setToast} onUpdate={askUpdate} today={today} onExport={() => void exportBackup()} onImport={(f) => void pickImport(f)}
              categories={{
                onAdd: (name) => changeCategories((l) => addCategory(l, name)),
                onRename: (id, name) => changeCategories((l) => renameCategory(l, id, name)),
                onMove: (id, by) => changeCategories((l) => moveCategory(l, id, by)),
              }}
              onSimulate={(simToday) => { void patch({ simToday }); setPage('board'); }} onReset={() => void fresh().then((d) => replaceAll(d, t.demo.resetDone))} />
          )}
          <i class="end" ref={setEnd} aria-hidden="true" />
        </main>
        <div class={'dock' + (more ? ' more' : '')}>
        {example && (
          <div class="example-banner">{t.demo.banner}{doc.simToday && t.demo.simulated(doc.simToday)}</div>
        )}
        {state && (
          <nav class={'lens tabs at-' + page} aria-label={t.nav.label}>
            <i class="drop" />
            {([['board', t.nav.board], ['rewards', t.nav.rewards], ['settings', t.nav.settings]] as const).map(([id, name]) => (
              <button key={id} type="button" class={'pill' + (page === id ? ' on' : '')} aria-pressed={page === id}
                onClick={() => { if (panel?.kind === 'arrange') close(); setPage(id); }}>{name}</button>
            ))}
          </nav>
        )}
        </div>
      </div>
      {reveal ? <RevealSheet key={reveal.line} win={reveal} onPick={(status) => apply((s) => setWinStatus(s, reveal.line, status))} /> : renderPanel()}
      <div class="toast" role="status">{toast && <span>{toast}</span>}</div>
    </div>
    </Categories.Provider>
  );
}
