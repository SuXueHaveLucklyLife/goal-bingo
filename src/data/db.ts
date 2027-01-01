import type { PushRecord } from '../push';
import { upgradeDoc, usedImages, type Doc, type StoredImage } from './doc';

/** 名稱只屬於這個作品。同一個 github.io 網域的其他網站共用儲存空間，所以不能用太普通的名字。 */
const NAMES = { mine: 'goal-bingo', example: 'goal-bingo-example' };
let name = NAMES.mine;
let opening: Promise<IDBDatabase> | null = null;

/** 範例和自己的資料是兩個資料庫。只在打開頁面時決定一次，中途不會切換。 */
export const pickDatabase = (which: keyof typeof NAMES) => { name = NAMES[which]; };

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('doc');
      req.result.createObjectStore('images');
    };
    req.onsuccess = () => {
      // 連線被系統關掉時，下次操作重新開啟
      req.result.onclose = () => (opening = null);
      resolve(req.result);
    };
    req.onerror = () => {
      opening = null;
      reject(req.error);
    };
  });
  return opening;
}

const result = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export async function loadDoc(): Promise<Doc | null> {
  const db = await open();
  const doc: Doc | undefined = await result(db.transaction('doc').objectStore('doc').get('main'));
  return doc ? upgradeDoc(doc) : null;
}

/** 通知設定另外放一筆：不進備份，匯入和清除目標也不會動到 */
export async function loadPush(): Promise<PushRecord | null> {
  const db = await open();
  return (await result(db.transaction('doc').objectStore('doc').get('push'))) ?? null;
}

export async function savePush(record: PushRecord): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('doc', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
    tx.objectStore('doc').put(record, 'push');
  });
}

export async function loadImage(id: string): Promise<StoredImage | null> {
  const db = await open();
  return (await result(db.transaction('images').objectStore('images').get(id))) ?? null;
}

/** 內容和圖片在同一筆交易裡寫入，並順便刪掉沒有獎勵在用的圖片。 */
export async function saveDoc(doc: Doc, newImages: ReadonlyMap<string, StoredImage> = new Map()): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['doc', 'images'], 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
    const images = tx.objectStore('images');
    tx.objectStore('doc').put(doc, 'main');
    newImages.forEach((image, id) => images.put(image, id));
    const used = usedImages(doc);
    const keys = images.getAllKeys();
    keys.onsuccess = () => {
      for (const key of keys.result) if (!used.has(String(key))) images.delete(key);
    };
  });
}
