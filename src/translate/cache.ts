/**
 * 翻译缓存：内存里一份（最近用过的），IndexedDB 里一份（后台休眠、浏览器重启后还在）。
 * 后台 Service Worker 空闲约 30 秒就会被浏览器停掉，只放内存的话回到翻过的页面又要重新请求一遍。
 * 只存译文和识别出的源语言，不存网址；超过 30 天或超过条数上限的最旧条目定期清掉。
 */
import type { TranslatedItem } from './settings';

const MEM_MAX = 5000;
const DB_MAX = 30000;
const MAX_AGE = 30 * 24 * 3600 * 1000;
const DB_NAME = 'drak-translate';
const STORE = 'cache';

const mem = new Map<string, TranslatedItem>();

function memGet(key: string): TranslatedItem | undefined {
  const v = mem.get(key);
  if (v) {
    // 最近使用的挪到末尾
    mem.delete(key);
    mem.set(key, v);
  }
  return v;
}
function memSet(key: string, v: TranslatedItem): void {
  mem.set(key, v);
  if (mem.size > MEM_MAX) mem.delete(mem.keys().next().value!);
}

let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  dbp ??= new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE).createIndex('t', 't');
    req.onsuccess = () => resolve(req.result);
    // 打不开（隐私模式、磁盘满）就只用内存，不影响翻译
    req.onerror = () => resolve(null);
  });
  return dbp;
}

interface Row {
  text: string;
  src?: string;
  t: number;
}

/** 按顺序取出缓存，没有的位置是 undefined */
export async function cacheGetMany(keys: string[]): Promise<Array<TranslatedItem | undefined>> {
  const out = keys.map(memGet);
  const miss = keys.map((k, i) => (out[i] ? -1 : i)).filter((i) => i >= 0);
  if (!miss.length) return out;
  const d = await db();
  if (!d) return out;
  await new Promise<void>((resolve) => {
    const tx = d.transaction(STORE, 'readonly');
    const st = tx.objectStore(STORE);
    for (const i of miss) {
      const r = st.get(keys[i]);
      r.onsuccess = () => {
        const row = r.result as Row | undefined;
        if (!row || Date.now() - row.t > MAX_AGE) return;
        const item: TranslatedItem = row.src ? { text: row.text, src: row.src } : { text: row.text };
        out[i] = item;
        memSet(keys[i], item);
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
  return out;
}

let writes = 0;
export async function cacheSetMany(entries: Array<[string, TranslatedItem]>): Promise<void> {
  for (const [k, v] of entries) memSet(k, v);
  const d = await db();
  if (!d) return;
  const t = Date.now();
  await new Promise<void>((resolve) => {
    const tx = d.transaction(STORE, 'readwrite');
    const st = tx.objectStore(STORE);
    for (const [k, v] of entries) st.put({ text: v.text, src: v.src, t } satisfies Row, k);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
  writes += entries.length;
  if (writes > 2000) {
    writes = 0;
    void prune();
  }
}

/** 删掉过期的、以及超出上限的最旧条目 */
export async function prune(): Promise<void> {
  const d = await db();
  if (!d) return;
  const count = await new Promise<number>((resolve) => {
    const r = d.transaction(STORE).objectStore(STORE).count();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => resolve(0);
  });
  let extra = Math.max(0, count - DB_MAX);
  const cutoff = Date.now() - MAX_AGE;
  await new Promise<void>((resolve) => {
    const tx = d.transaction(STORE, 'readwrite');
    const cur = tx.objectStore(STORE).index('t').openCursor();
    cur.onsuccess = () => {
      const c = cur.result;
      if (!c) return;
      const row = c.value as Row;
      if (row.t >= cutoff && extra <= 0) return;
      if (extra > 0) extra--;
      c.delete();
      c.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
}

/** 清空（设置页“清除翻译缓存”） */
export async function cacheClear(): Promise<void> {
  mem.clear();
  const d = await db();
  if (!d) return;
  await new Promise<void>((resolve) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
