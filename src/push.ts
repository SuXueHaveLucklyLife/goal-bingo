import { loadPush, savePush } from './data/db';
import { lang, t } from './i18n';
import { isDone } from './domain/lines';
import type { AppState } from './domain/types';

/** 從期限算起第幾天通知 */
export type Kind = -7 | -1 | 1;

/** 手機裡存的通知設定。和目標分開存，不會放進備份。 */
export interface PushRecord {
  /** 這支手機的鑰匙，後端靠它確認是本人 */
  token: string;
  on: boolean;
  hour: number;
  kinds: Kind[];
  rev: number;
  /** 後端最後收到的內容。和現在不同就表示還要補送 */
  sent: string | null;
  /** 下一次通知的日子 */
  next: string | null;
  /** 已經問過要不要開啟 */
  asked: boolean;
}

/** waiting：還沒送到後端；blocked：iPhone 不允許通知 */
export type PushStatus = 'unsupported' | 'off' | 'busy' | 'ok' | 'waiting' | 'blocked';
export interface PushView { status: PushStatus; record: PushRecord }

export const newRecord = (): PushRecord => ({
  token: [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join(''),
  on: false, hour: 9, kinds: [-7, -1, 1], rev: 0, sent: null, next: null, asked: false,
});

/** 送到後端的目標只有編號和期限。完成或結束的不送，後端就不會再提醒。 */
export const openGoals = (state: AppState | null) =>
  (state?.goals ?? []).filter((g) => !isDone(g) && !g.closedOn).map(({ id, due }) => ({ id, due }));

export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const toB64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromB64 = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

async function call(method: string, path: string, token?: string, body?: object) {
  const res = await fetch('./api/' + path, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(t.push.server);
  return res.json();
}

/** 建置時沒有開啟推播（沒有後端），就完全不提供 */
export const pushSupported = () => __PUSH__ && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let record = newRecord();
let status: PushStatus = 'unsupported';
let goals: ReturnType<typeof openGoals> | null = null;
let notify: (v: PushView) => void = () => {};
let running = false;
let again = false;
/** 每次打開都確認一次後端的狀況，就算內容沒變 */
let recheck = true;

const show = (s: PushStatus = status) => { status = s; notify({ status, record }); };
const update = async (change: Partial<PushRecord>) => {
  record = { ...record, ...change };
  await savePush(record);
};

async function subscription(): Promise<PushSubscription | null> {
  if (Notification.permission !== 'granted') return null;
  const { pushManager } = await navigator.serviceWorker.ready;
  return (await pushManager.getSubscription()) ??
    pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64((await call('GET', 'push-key')).key) });
}

async function once(retry = true): Promise<PushStatus> {
  if (!record.on) {
    if (record.sent !== null) {
      await call('DELETE', 'reminders', record.token);
      await update({ sent: null, next: null });
    }
    return 'off';
  }
  if (!goals) return status;
  const sub = await subscription();
  if (!sub) return 'blocked';
  const json = sub.toJSON();
  const content = {
    key: toB64(sub.options.applicationServerKey!),
    subscription: { endpoint: sub.endpoint, p256dh: json.keys!.p256dh!, auth: json.keys!.auth! },
    hour: record.hour, tz: timeZone(), lang, kinds: record.kinds, goals,
  };
  const sent = JSON.stringify(content);
  if (sent === record.sent && !recheck) return 'ok';
  await update({ rev: record.rev + 1 });
  // 先假設沒送到；途中斷線時，下次會再送
  if (sent !== record.sent) await update({ sent: '' });
  const answer = (await call('PUT', 'reminders', record.token, { rev: record.rev, ...content })) as { next: string | null; gone: boolean };
  if (answer.gone) {
    if (!retry) throw new Error(t.push.failed);
    await sub.unsubscribe();
    return once(false);
  }
  recheck = false;
  await update({ sent, next: answer.next });
  return 'ok';
}

/** 把最新的期限送到後端。一次只送一份，送的途中又有變動就再送一次。沒有網路時留著，連上再補。 */
async function flush(): Promise<void> {
  if (running) { again = true; return; }
  running = true;
  try {
    do {
      again = false;
      try { show(await once()); } catch { show(record.on ? 'waiting' : 'off'); }
    } while (again);
  } finally { running = false; }
}

export async function startPush(onChange: (v: PushView) => void) {
  notify = onChange;
  if (!pushSupported()) return show('unsupported');
  const found = await loadPush();
  record = found ?? record;
  if (!found) await savePush(record);
  show(record.on ? 'busy' : 'off');
  const check = () => { recheck = true; void flush(); };
  addEventListener('online', check);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  void flush();
}

/** 目標有變動時呼叫；內容一樣就不會送出 */
export function goalsChanged(state: AppState | null) {
  const next = openGoals(state);
  if (JSON.stringify(next) === JSON.stringify(goals)) return;
  goals = next;
  if (pushSupported() && status !== 'unsupported') void flush();
}

/** 換了語言，通知也要跟著換 */
export const langChanged = () => { if (record.on && pushSupported()) void flush(); };

/** 一定要由使用者點按鈕觸發，iPhone 才會跳出詢問 */
export async function turnOn() {
  const answer = await Notification.requestPermission();
  await update({ asked: true, on: answer === 'granted' });
  if (answer !== 'granted') return show('blocked');
  show('busy');
  await flush();
}

export async function turnOff() {
  await update({ on: false });
  show('off');
  try { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); } catch { /* 後端刪掉後一樣不會再寄 */ }
  await flush();
}

export async function changePush(change: Partial<Pick<PushRecord, 'hour' | 'kinds' | 'asked'>>) {
  await update(change);
  show();
  await flush();
}

export const testPush = () => call('POST', 'reminders/test', record.token);

/** 點通知打開時，要直接看哪個目標。讀過就清掉，重新整理不會再跳一次。 */
export function takeLink(): string | null {
  const id = new URLSearchParams(location.search).get('goal');
  if (id) history.replaceState(null, '', location.pathname + location.hash);
  return id;
}

/** App 已經開著時，舊系統的通知會用訊息告訴我們要看哪個目標 */
export function onLink(open: (id: string) => void) {
  const heard = (e: MessageEvent) => {
    const url = typeof e.data?.open === 'string' ? e.data.open : null;
    const id = url && new URL(url, location.origin).searchParams.get('goal');
    if (id) open(id);
  };
  navigator.serviceWorker?.addEventListener('message', heard);
  return () => navigator.serviceWorker?.removeEventListener('message', heard);
}
