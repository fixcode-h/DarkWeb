/**
 * 二维码的后台部分：右键图片“识别图中二维码”，右键页面 / 链接“生成二维码”。
 * 结果显示在页面右上角的小面板里（按需注入 qr-panel.js）。由 sw.ts 以 import 引入。
 */
import { langReady, menuTitle, onMenusRebuild } from '../i18n/background';
import { captureVisible, dataUrlToBitmap } from '../shot/capture';
import { scanBitmap } from './decode';

const MENU_SCAN = 'drak-qr-scan';
const MENU_MAKE = 'drak-qr-make';
const PAGES = ['http://*/*', 'https://*/*'];

export type QrShow = { type: 'qr:show'; mode: 'scan'; text: string | null } | { type: 'qr:show'; mode: 'make'; text: string };

async function createMenus(): Promise<void> {
  await langReady;
  const done = () => void chrome.runtime.lastError;
  chrome.contextMenus?.create({ id: MENU_SCAN, title: menuTitle(MENU_SCAN, '识别图中二维码'), contexts: ['image'], documentUrlPatterns: PAGES }, done);
  chrome.contextMenus?.create({ id: MENU_MAKE, title: menuTitle(MENU_MAKE, '生成二维码'), contexts: ['page', 'link'], documentUrlPatterns: PAGES }, done);
}
chrome.runtime.onInstalled.addListener(createMenus);
chrome.runtime.onStartup.addListener(createMenus);
onMenusRebuild(createMenus);

/** 直接取图片来认；取不到（blob:、防盗链、SVG 解不了码）返回 undefined，交给截屏再认 */
async function scanSource(src: string): Promise<string | null | undefined> {
  if (!/^(https?|data):/i.test(src)) return undefined;
  try {
    const res = await fetch(src, { credentials: 'include' });
    if (!res.ok) return undefined;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/') || blob.type === 'image/svg+xml') return undefined;
    return scanBitmap(await createImageBitmap(blob));
  } catch {
    return undefined;
  }
}

/** 在页面里找到这张图，返回它在可见区域里的位置（设备像素） */
function imageRect(src: string): { x: number; y: number; w: number; h: number } | null {
  const img = Array.from(document.images).find((i) => i.currentSrc === src || i.src === src);
  if (!img) return null;
  const r = img.getBoundingClientRect();
  const k = devicePixelRatio || 1;
  return { x: r.left * k, y: r.top * k, w: r.width * k, h: r.height * k };
}

/** 截当前可见区域：能定位到图片就只认那一块，定位不到就认整屏 */
async function scanScreen(tab: chrome.tabs.Tab, src: string, frameId: number): Promise<string | null> {
  let rect: ReturnType<typeof imageRect> = null;
  // 子框架里的坐标不是相对整个标签页的，只在顶层页面里定位
  if (frameId === 0) {
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, func: imageRect, args: [src] });
      rect = (r?.result as typeof rect) ?? null;
    } catch {
      rect = null;
    }
  }
  const bmp = await dataUrlToBitmap(await captureVisible(tab.windowId));
  return (rect && scanBitmap(bmp, rect)) ?? scanBitmap(bmp);
}

/** 把结果交给页面上的面板显示 */
export async function showQr(tabId: number, msg: QrShow): Promise<boolean> {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['qr-panel.js'] });
    await chrome.tabs.sendMessage(tabId, msg, { frameId: 0 });
    return true;
  } catch {
    return false;
  }
}

/** 识别并显示结果；返回识别出的文字（没认出来是 null） */
export async function scanAndShow(tab: chrome.tabs.Tab, src: string, frameId: number): Promise<string | null> {
  let text = await scanSource(src);
  if (text === undefined || text === null) text = await scanScreen(tab, src, frameId).catch(() => null);
  await showQr(tab.id!, { type: 'qr:show', mode: 'scan', text });
  return text;
}

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (tab?.id === undefined) return;
  if (info.menuItemId === MENU_MAKE) {
    const text = info.linkUrl || info.pageUrl || tab.url || '';
    if (text) void showQr(tab.id, { type: 'qr:show', mode: 'make', text });
  } else if (info.menuItemId === MENU_SCAN && info.srcUrl) void scanAndShow(tab, info.srcUrl, info.frameId ?? 0);
});

// 右键菜单在自动化测试里点不到：测试经这条消息走同一条路
chrome.runtime.onMessage.addListener((msg: { type?: string; tabId?: number; src?: string; text?: string }, _sender, reply) => {
  if (typeof msg?.tabId !== 'number') return false;
  if (msg.type === 'qr:scan' && msg.src) {
    void chrome.tabs
      .get(msg.tabId)
      .then((tab) => scanAndShow(tab, msg.src!, 0))
      .then((text) => reply({ text }));
    return true;
  }
  if (msg.type === 'qr:make' && msg.text) {
    void showQr(msg.tabId, { type: 'qr:show', mode: 'make', text: msg.text }).then((ok) => reply({ ok }));
    return true;
  }
  return false;
});
