/**
 * 截图的后台部分：可见区域 / 整页（一屏一屏滚动后拼起来）/ 选区。
 * 入口：弹窗“工具”卡片、右键菜单“截图”、快捷键。截好的图存进 IndexedDB，在新标签页打开结果页（复制、下载）。
 * 由 sw.ts 以 import 引入。
 */
import { langReady, menuTitle, onMenusRebuild } from '../i18n/background';
import { captureVisible, dataUrlToBitmap } from './capture';
import type { Measure, Region, ShotCmd } from './page';
import { putShot } from './store';

export type ShotMode = 'visible' | 'full' | 'region';

const MENU = 'drak-shot';
const MODES: Array<[ShotMode, string]> = [
  ['region', '截图：选区'],
  ['full', '截图：整页'],
  ['visible', '截图：可见区域'],
];
const PAGES = ['http://*/*', 'https://*/*'];
/** 整页截图最长截多少（CSS 像素）：再长一屏一屏截太慢，图也大到打不开 */
const MAX_CSS_HEIGHT = 30000;
/** 画布的边长、面积上限（Chrome 的限制） */
const MAX_SIDE = 32000;
const MAX_AREA = 200_000_000;

async function createMenus(): Promise<void> {
  await langReady;
  const done = () => void chrome.runtime.lastError;
  chrome.contextMenus?.create({ id: MENU, title: menuTitle(MENU, '截图'), contexts: ['page', 'image', 'link', 'selection', 'video'], documentUrlPatterns: PAGES }, done);
  for (const [mode, zh] of MODES) {
    const id = `${MENU}-${mode}`;
    chrome.contextMenus?.create({ id, parentId: MENU, title: menuTitle(id, zh.replace('截图：', '')), contexts: ['page', 'image', 'link', 'selection', 'video'], documentUrlPatterns: PAGES }, done);
  }
}
chrome.runtime.onInstalled.addListener(createMenus);
chrome.runtime.onStartup.addListener(createMenus);
onMenusRebuild(createMenus);

const send = <T>(tabId: number, msg: ShotCmd) => chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }) as Promise<T>;

function badge(tabId: number, text: string): void {
  void chrome.action.setBadgeText({ tabId, text }).catch(() => {});
}

async function toBlob(canvas: OffscreenCanvas): Promise<Blob> {
  return canvas.convertToBlob({ type: 'image/png' });
}

async function visible(tab: chrome.tabs.Tab): Promise<{ canvas: OffscreenCanvas; note: string }> {
  // 能注入的页面先藏起扩展自己的按钮、浮层；注入不了（浏览器自己的页面）就直接截
  const hid = await chrome.scripting
    .executeScript({ target: { tabId: tab.id! }, files: ['shot-page.js'] })
    .then(() => send(tab.id!, { type: 'shot:measure' }))
    .then(() => true)
    .catch(() => false);
  let url: string;
  try {
    url = await captureVisible(tab.windowId);
  } finally {
    if (hid) await send(tab.id!, { type: 'shot:done' }).catch(() => {});
  }
  const bmp = await dataUrlToBitmap(url);
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0);
  return { canvas, note: '' };
}

async function region(tab: chrome.tabs.Tab): Promise<{ canvas: OffscreenCanvas; note: string } | null> {
  const r = await send<Region | null>(tab.id!, { type: 'shot:region' });
  if (!r) return null;
  await send(tab.id!, { type: 'shot:ui', hide: true });
  let url: string;
  try {
    url = await captureVisible(tab.windowId);
  } finally {
    await send(tab.id!, { type: 'shot:ui', hide: false }).catch(() => {});
  }
  const bmp = await dataUrlToBitmap(url);
  // 截出来的图和 CSS 像素之间的比例（缩放、高分屏）
  const k = bmp.width / r.innerWidth;
  const w = Math.max(1, Math.round(r.w * k));
  const h = Math.max(1, Math.round(r.h * k));
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext('2d')!.drawImage(bmp, Math.round(r.x * k), Math.round(r.y * k), w, h, 0, 0, w, h);
  return { canvas, note: '' };
}

async function full(tab: chrome.tabs.Tab): Promise<{ canvas: OffscreenCanvas; note: string }> {
  const tabId = tab.id!;
  const m = await send<Measure>(tabId, { type: 'shot:measure' });
  try {
    const total = Math.min(m.scrollHeight, MAX_CSS_HEIGHT);
    const step = Math.max(1, Math.floor(m.rect.h));
    const n = Math.max(1, Math.ceil(total / step));
    let canvas: OffscreenCanvas | null = null;
    let ctx: OffscreenCanvasRenderingContext2D | null = null;
    let k = 1;
    let scale = 1;
    for (let i = 0; i < n; i++) {
      badge(tabId, `${i + 1}/${n}`);
      const y = await send<number>(tabId, { type: 'shot:scroll', y: i * step });
      // 从第二屏起藏起固定顶栏、悬浮按钮
      if (i > 0) await send(tabId, { type: 'shot:fixed' });
      // 截的是窗口里当前的标签页：中途切走就停，不能把别的页面拼进来
      if (!(await chrome.tabs.get(tabId)).active) throw new Error('截图过程中切换了标签页');
      const bmp = await dataUrlToBitmap(await captureVisible(tab.windowId));
      if (!canvas) {
        k = bmp.width / m.innerWidth;
        const w = m.rect.w * k;
        const h = total * k;
        scale = Math.min(1, MAX_SIDE / h, MAX_SIDE / w, Math.sqrt(MAX_AREA / (w * h)));
        canvas = new OffscreenCanvas(Math.round(w * scale), Math.round(h * scale));
        ctx = canvas.getContext('2d')!;
        ctx.imageSmoothingQuality = 'high';
      }
      const sx = m.rect.x * k;
      const sy = m.rect.y * k;
      const sw = m.rect.w * k;
      // 最后一屏可能滚不满：只画还没画过的部分也行，整屏按实际位置盖上去更简单
      const sh = Math.min(m.rect.h, total - y) * k;
      if (sh <= 0) continue;
      ctx!.drawImage(bmp, sx, sy, sw, sh, 0, y * k * scale, sw * scale, sh * scale);
    }
    const note = m.scrollHeight > MAX_CSS_HEIGHT ? `页面太长，只截了前 ${MAX_CSS_HEIGHT} 像素` : scale < 1 ? '图片太大，已按比例缩小' : '';
    return { canvas: canvas!, note };
  } finally {
    badge(tabId, '');
    await send(tabId, { type: 'shot:done' }).catch(() => {});
  }
}

/** 截图并打开结果页；受限页面（浏览器设置页、商店页）截不了，返回错误说明 */
export async function takeShot(tabId: number, mode: ShotMode): Promise<{ ok: boolean; error?: string }> {
  const tab = await chrome.tabs.get(tabId);
  try {
    if (mode !== 'visible') await chrome.scripting.executeScript({ target: { tabId }, files: ['shot-page.js'] });
    const out = mode === 'visible' ? await visible(tab) : mode === 'region' ? await region(tab) : await full(tab);
    if (!out) return { ok: true };
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    await putShot({ id, blob: await toBlob(out.canvas), title: tab.title ?? '', url: tab.url ?? '', width: out.canvas.width, height: out.canvas.height, note: out.note, t: Date.now() });
    await chrome.tabs.create({ url: chrome.runtime.getURL(`shot.html?id=${id}`), index: tab.index + 1, openerTabId: tabId });
    return { ok: true };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await send(tabId, { type: 'shot:error', text: error }).catch(() => {
      // 页面里注入不了脚本（浏览器自己的页面、商店页）：在图标上提示
      badge(tabId, '!');
      setTimeout(() => badge(tabId, ''), 4000);
    });
    return { ok: false, error };
  }
}

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  const id = String(info.menuItemId);
  if (tab?.id === undefined || !id.startsWith(`${MENU}-`)) return;
  void takeShot(tab.id, id.slice(MENU.length + 1) as ShotMode);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'screenshot') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined) await takeShot(tab.id, 'region');
});

chrome.runtime.onMessage.addListener((msg: { type?: string; tabId?: number; mode?: ShotMode }, _sender, reply) => {
  if (msg?.type !== 'shot:take' || typeof msg.tabId !== 'number' || !['visible', 'full', 'region'].includes(msg.mode ?? '')) return false;
  void takeShot(msg.tabId, msg.mode!).then(reply);
  return true;
});
