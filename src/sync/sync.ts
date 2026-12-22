/**
 * 跨设备同步设置：把几类设置打包成一份，存进浏览器账号的同步存储（chrome.storage.sync），
 * 登录同一个浏览器账号的其他电脑会收到并合并到本机。
 *
 * - 每台电脑各自决定开不开（开关存在本机，SYNC_ON_KEY），默认关。
 * - 同步存储单项最多 8 KB、总共 100 KB，所以整份 JSON 切成小块存（drak-sync:0..n），再写一条 drak-sync:meta 记块数和时间；
 *   超过总量时不上传，设置页显示原因。
 * - 密钥（DeepL、AI 接口的 key）不同步：只留在本机，下载时保留本机的值。
 * - 缓存、草稿、嗅探任务这类本机数据不同步。
 */
import { SETTINGS_KEY } from '../shared/settings';

export const SYNC_ON_KEY = 'syncEnabled';
export const SYNC_STATE_KEY = 'syncState';
/** 要同步的本机存储键 */
export const SYNCED_KEYS = [SETTINGS_KEY, 'translate', 'enhance', 'markdown', 'ghaccel', 'drak-sniff'] as const;

const PREFIX = 'drak-sync:';
const META = PREFIX + 'meta';
const CHUNK = 7000;
const MAX_TOTAL = 90 * 1024;

export interface SyncMeta {
  n: number;
  /** 上传时间 */
  t: number;
  /** 哪台电脑上传的（本机随机生成），自己上传的变化不再下载回来 */
  from: string;
}

export interface SyncState {
  /** 最近一次成功上传 / 下载的时间 */
  at: number;
  dir: 'up' | 'down' | '';
  error: string;
}

type Bundle = Record<string, unknown>;

/** 去掉密钥，返回副本 */
export function stripSecrets(key: string, value: unknown): unknown {
  if (key !== 'translate' || !value || typeof value !== 'object') return value;
  const v = { ...(value as Record<string, unknown>) };
  delete v.deeplKey;
  if (v.llm && typeof v.llm === 'object') {
    const llm = { ...(v.llm as Record<string, unknown>) };
    delete llm.apiKey;
    v.llm = llm;
  }
  return v;
}

/** 云端来的值合并进本机：密钥用本机的 */
export function keepSecrets(key: string, remote: unknown, local: unknown): unknown {
  if (key !== 'translate' || !remote || typeof remote !== 'object') return remote;
  const l = (local && typeof local === 'object' ? local : {}) as Record<string, unknown>;
  const r = { ...(remote as Record<string, unknown>) };
  if (typeof l.deeplKey === 'string') r.deeplKey = l.deeplKey;
  const lLlm = (l.llm && typeof l.llm === 'object' ? l.llm : {}) as Record<string, unknown>;
  if (r.llm && typeof r.llm === 'object') r.llm = { ...(r.llm as Record<string, unknown>), apiKey: typeof lLlm.apiKey === 'string' ? lLlm.apiKey : '' };
  return r;
}

export function splitChunks(text: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += CHUNK) out.push(text.slice(i, i + CHUNK));
  return out.length ? out : [''];
}

async function deviceId(): Promise<string> {
  const k = 'syncDevice';
  const got = (await chrome.storage.local.get(k))[k];
  if (typeof got === 'string' && got) return got;
  const id = Math.random().toString(36).slice(2, 10);
  await chrome.storage.local.set({ [k]: id });
  return id;
}

async function setState(dir: SyncState['dir'], error = ''): Promise<void> {
  await chrome.storage.local.set({ [SYNC_STATE_KEY]: { at: error ? 0 : Date.now(), dir, error } satisfies SyncState });
}

export async function syncOn(): Promise<boolean> {
  return (await chrome.storage.local.get(SYNC_ON_KEY))[SYNC_ON_KEY] === true;
}

/** 本机设置打包上传 */
export async function upload(): Promise<void> {
  const local = await chrome.storage.local.get([...SYNCED_KEYS]);
  const bundle: Bundle = {};
  for (const k of SYNCED_KEYS) if (local[k] !== undefined) bundle[k] = stripSecrets(k, local[k]);
  const text = JSON.stringify(bundle);
  if (text.length > MAX_TOTAL) {
    await setState('up', `设置太大（${Math.round(text.length / 1024)} KB），超过浏览器同步存储的 100 KB 上限，没有上传。可以删掉一些用不到的屏蔽规则或自定义 CSS。`);
    return;
  }
  const chunks = splitChunks(text);
  const old = (await chrome.storage.sync.get(META))[META] as SyncMeta | undefined;
  const items: Record<string, unknown> = {};
  chunks.forEach((c, i) => (items[PREFIX + i] = c));
  try {
    await chrome.storage.sync.set(items);
    await chrome.storage.sync.set({ [META]: { n: chunks.length, t: Date.now(), from: await deviceId() } satisfies SyncMeta });
    // 上次多出来的块删掉
    if (old && old.n > chunks.length) await chrome.storage.sync.remove(Array.from({ length: old.n - chunks.length }, (_, i) => PREFIX + (chunks.length + i)));
    await setState('up');
  } catch (e) {
    await setState('up', `上传失败：${e instanceof Error ? e.message : String(e)}`);
  }
}

/** 读云端那份；没有或不完整时返回 null */
export async function readRemote(): Promise<{ meta: SyncMeta; bundle: Bundle } | null> {
  const meta = (await chrome.storage.sync.get(META))[META] as SyncMeta | undefined;
  if (!meta || typeof meta.n !== 'number' || meta.n < 1) return null;
  const keys = Array.from({ length: meta.n }, (_, i) => PREFIX + i);
  const got = await chrome.storage.sync.get(keys);
  if (keys.some((k) => typeof got[k] !== 'string')) return null;
  try {
    const bundle = JSON.parse(keys.map((k) => got[k] as string).join('')) as Bundle;
    return bundle && typeof bundle === 'object' ? { meta, bundle } : null;
  } catch {
    return null;
  }
}

/** 下载进行中时，本机存储的变化是下载写进来的，不要再上传回去 */
let applying = false;
export function isApplying(): boolean {
  return applying;
}

/** 云端设置写进本机 */
export async function download(): Promise<boolean> {
  const remote = await readRemote();
  if (!remote) return false;
  const local = await chrome.storage.local.get([...SYNCED_KEYS]);
  const next: Record<string, unknown> = {};
  for (const k of SYNCED_KEYS) if (remote.bundle[k] !== undefined) next[k] = keepSecrets(k, remote.bundle[k], local[k]);
  applying = true;
  try {
    await chrome.storage.local.set(next);
  } finally {
    // storage.onChanged 是异步派发的，稍等再放开
    setTimeout(() => (applying = false), 500);
  }
  await setState('down');
  return true;
}

/** 打开同步：云端已有就以云端为准（换新电脑的常见情况），没有就上传本机 */
export async function enableSync(): Promise<'down' | 'up'> {
  await chrome.storage.local.set({ [SYNC_ON_KEY]: true });
  if (await download()) return 'down';
  await upload();
  return 'up';
}

export async function disableSync(): Promise<void> {
  await chrome.storage.local.set({ [SYNC_ON_KEY]: false });
}

/** 由后台调用：本机设置变了就（防抖后）上传，云端变了就下载 */
export function startSyncWatcher(): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') {
      if (applying || !SYNCED_KEYS.some((k) => k in changes)) return;
      clearTimeout(timer);
      // 拖滑块这类连续改动合成一次上传；同步存储每分钟最多写 120 次
      timer = setTimeout(() => void syncOn().then((on) => (on ? upload() : undefined)), 3000);
      return;
    }
    if (area !== 'sync' || !changes[META]) return;
    const meta = changes[META].newValue as SyncMeta | undefined;
    if (!meta) return;
    void (async () => {
      if (!(await syncOn()) || meta.from === (await deviceId())) return;
      await download();
    })();
  });
}
