import { langReady, menuTitle, onMenusRebuild } from '../i18n/background';
/**
 * 网页翻译的后台部分：翻译请求（缓存、切批、并发、失败自动换引擎）、
 * 按需注入翻译脚本、右键菜单、快捷键、自动翻译站点。
 * 由 sw.ts 以 import 引入，自成一体。
 */
import { LIMITS, chunk, translateBatch } from './engines';
import {
  ENGINE_NAMES,
  TRANSLATE_KEY,
  loadTranslate,
  normalizeTranslate,
  type EngineId,
  type TranslateRequest,
  type TranslateResponse,
  type TranslateSettings,
  type TranslatedItem,
} from './settings';
import { isAutoSite, rememberSite } from './site-memory';
import { cacheGetMany, cacheSetMany } from './cache';

const CONCURRENCY = 4;

let running = 0;
const waiting: Array<() => void> = [];
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= CONCURRENCY) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

async function runEngine(engine: EngineId, texts: string[], to: string, s: TranslateSettings): Promise<TranslatedItem[]> {
  const parts = await Promise.all(
    chunk(texts, LIMITS[engine]).map((batch) =>
      limited(async () => {
        try {
          return await translateBatch(engine, batch, to, s);
        } catch {
          // 网络抖动：重试一次
          return translateBatch(engine, batch, to, s);
        }
      }),
    ),
  );
  return parts.flat();
}

/** 失败后可以自动改用的免费引擎 */
function fallbackOf(engine: EngineId): EngineId {
  return engine === 'microsoft' ? 'google' : 'microsoft';
}

/** 记住哪个引擎刚失败过，一段时间内直接用备用引擎，不让每一批都先超时一次 */
const brokenUntil = new Map<EngineId, number>();

async function translate(req: TranslateRequest): Promise<TranslateResponse> {
  const s = await loadTranslate();
  const preferred = req.engine;
  const backup = fallbackOf(preferred);
  const order: EngineId[] = !s.fallback
    ? [preferred]
    : (brokenUntil.get(preferred) ?? 0) > Date.now()
      ? [backup, preferred]
      : [preferred, backup];
  let firstError = '';
  for (const engine of order) {
    // AI 大模型换了接口或模型，译文风格就不同，不能复用之前的缓存
    const sig = engine === 'llm' ? `${s.llm.baseUrl}#${s.llm.model}` : engine;
    const keyOf = (t: string) => `${sig}|${req.to}|${t}`;
    const items = await cacheGetMany(req.texts.map(keyOf));
    const missing = [...new Set(req.texts.filter((_, i) => !items[i]))];
    try {
      const fresh = new Map<string, TranslatedItem>();
      if (missing.length) {
        const got = await runEngine(engine, missing, req.to, s);
        missing.forEach((t, i) => fresh.set(t, got[i]));
        void cacheSetMany(missing.map((t, i) => [keyOf(t), got[i]]));
      }
      return { ok: true, engine, note: firstError || undefined, items: req.texts.map((t, i) => items[i] ?? fresh.get(t)!) };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      firstError ||= `${ENGINE_NAMES[engine]}：${msg}`;
      brokenUntil.set(engine, Date.now() + 5 * 60 * 1000);
    }
  }
  return { ok: false, error: firstError || '翻译失败' };
}

// ---- 注入与控制 ----

/** 用户手动切换（侧边按钮、弹窗、快捷键、右键菜单）：切换后按设置记住或忘掉本站 */
async function userToggle(tabId: number): Promise<void> {
  await sendToTab(tabId, 'tr:toggle');
  await rememberSite(tabId, (id) => sendToTab(id, 'tr:start')).catch(() => {});
}

async function sendToTab(tabId: number, type: 'tr:start' | 'tr:toggle'): Promise<void> {
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['translate.js'] });
    await chrome.tabs.sendMessage(tabId, { type });
  } catch {
    /* 浏览器受限页面 */
  }
}

chrome.runtime.onMessage.addListener((msg: { type?: string; tabId?: number; texts?: string[]; to?: string; engine?: EngineId }, sender, sendResponse) => {
  if (msg?.type === 'tr:translate' && Array.isArray(msg.texts) && msg.to && msg.engine) {
    translate(msg as TranslateRequest).then(sendResponse);
    return true;
  }
  // 页面侧边按钮：作用于发消息的标签页
  if (msg?.type === 'tr:toggle-self' && sender.tab?.id !== undefined) {
    userToggle(sender.tab.id).then(() => sendResponse({ ok: true }));
    return true;
  }
  if ((msg?.type === 'tr:start' || msg?.type === 'tr:toggle') && typeof msg.tabId === 'number') {
    (msg.type === 'tr:toggle' ? userToggle(msg.tabId) : sendToTab(msg.tabId, msg.type)).then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});

// 快捷键
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-translate') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined) await userToggle(tab.id);
});

// 右键菜单
const MENU_ID = 'drak-translate';
async function createMenu(): Promise<void> {
  // 菜单标题跟随界面语言，先读到偏好
  await langReady;
  chrome.contextMenus?.create(
    { id: MENU_ID, title: menuTitle(MENU_ID, '翻译此页面 / 显示原文'), contexts: ['page', 'selection', 'link'] },
    () => void chrome.runtime.lastError,
  );
}
chrome.runtime.onInstalled.addListener(createMenu);
chrome.runtime.onStartup.addListener(createMenu);
onMenusRebuild(createMenu);
chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID && tab?.id !== undefined) void userToggle(tab.id);
});

// 自动翻译站点：页面加载完成后注入并开始（按主域名匹配，子域名共用）
let autoSites: string[] | null = null;
async function getAutoSites(): Promise<string[]> {
  autoSites ??= (await loadTranslate()).autoSites;
  return autoSites;
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[TRANSLATE_KEY]) autoSites = normalizeTranslate(changes[TRANSLATE_KEY].newValue).autoSites;
});
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== 'complete' || !tab.url || !/^https?:/.test(tab.url)) return;
  if (isAutoSite(await getAutoSites(), tab.url)) await sendToTab(tabId, 'tr:start');
});
