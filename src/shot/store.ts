/**
 * 截图结果暂存在扩展自己的 IndexedDB 里：后台截好写进去，结果页按 id 读出来。
 * 不走消息传图（整页截图能有十几 MB），也不进 chrome.storage。只留最近几张。
 */
const DB = 'drak-shot';
const STORE = 'shots';
const KEEP = 5;

export interface Shot {
  id: string;
  blob: Blob;
  title: string;
  url: string;
  width: number;
  height: number;
  /** 整页截图超出上限被截断、或被缩小时的说明 */
  note: string;
  t: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putShot(shot: Shot): Promise<void> {
  const db = await open();
  try {
    const all = (await done(db.transaction(STORE).objectStore(STORE).getAll())) as Shot[];
    const st = db.transaction(STORE, 'readwrite').objectStore(STORE);
    for (const old of all.sort((a, b) => b.t - a.t).slice(KEEP - 1)) st.delete(old.id);
    await done(st.put(shot));
  } finally {
    db.close();
  }
}

export async function getShot(id: string): Promise<Shot | undefined> {
  const db = await open();
  try {
    return (await done(db.transaction(STORE).objectStore(STORE).get(id))) as Shot | undefined;
  } finally {
    db.close();
  }
}
