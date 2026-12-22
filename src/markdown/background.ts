/** Markdown 渲染的后台部分：检测脚本发现 .md 源文件后，把渲染器注入到那一页；“存为 Markdown”。由 sw.ts 以 import 引入 */
import { langReady, menuTitle, onMenusRebuild } from '../i18n/background';

// md:render 注入渲染器；md:mermaid、md:katex 是渲染页发现有 mermaid 代码块、数学公式时，再注入画图库、公式库
const FILES: Record<string, string> = { 'md:render': 'markdown.js', 'md:mermaid': 'markdown-mermaid.js', 'md:katex': 'markdown-katex.js' };

chrome.runtime.onMessage.addListener((msg: { type?: string }, sender, sendResponse) => {
  const file = FILES[msg?.type ?? ''];
  if (!file) return false;
  const tabId = sender.tab?.id;
  if (tabId === undefined) return false;
  chrome.scripting
    .executeScript({ target: { tabId, frameIds: [sender.frameId ?? 0] }, files: [file] })
    .then(() => sendResponse({ ok: true }))
    .catch(() => sendResponse({ ok: false }));
  return true;
});

/** “存为 Markdown”：转好的内容放进 session 存储（关浏览器即清），在新标签页的编辑页里打开；只留最近几份 */
const KEEP_PAGES = 5;
async function openPage(data: { title: string; url: string; markdown: string }, opener?: chrome.tabs.Tab): Promise<void> {
  const all = await chrome.storage.session.get(null);
  const old = Object.keys(all)
    .filter((k) => k.startsWith('mdpage:'))
    .sort()
    .slice(0, -(KEEP_PAGES - 1) || undefined);
  if (old.length) await chrome.storage.session.remove(old);
  const id = Date.now().toString(36);
  await chrome.storage.session.set({ [`mdpage:${id}`]: data });
  await chrome.tabs.create({ url: chrome.runtime.getURL(`md-page.html?id=${id}`), ...(opener ? { index: opener.index + 1, openerTabId: opener.id } : {}) });
}

/** 在页面里抽正文、转 Markdown（脚本转好后发 md:open-page 回来） */
export async function savePage(tabId: number): Promise<boolean> {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['md-extract.js'] });
    return true;
  } catch {
    return false;
  }
}

chrome.runtime.onMessage.addListener((msg: { type?: string; tabId?: number; title?: string; url?: string; markdown?: string }, sender, sendResponse) => {
  if (msg?.type === 'md:open-page' && typeof msg.markdown === 'string') {
    openPage({ title: String(msg.title ?? ''), url: String(msg.url ?? sender.tab?.url ?? ''), markdown: msg.markdown }, sender.tab)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg?.type === 'md:save-page' && typeof msg.tabId === 'number') {
    void savePage(msg.tabId).then((ok) => sendResponse({ ok }));
    return true;
  }
  return false;
});


const MENU_SAVE = 'drak-md-save';
async function createMenus(): Promise<void> {
  await langReady;
  chrome.contextMenus?.create(
    { id: MENU_SAVE, title: menuTitle(MENU_SAVE, '网页存为 Markdown'), contexts: ['page'], documentUrlPatterns: ['http://*/*', 'https://*/*'] },
    () => void chrome.runtime.lastError,
  );
}
chrome.runtime.onInstalled.addListener(createMenus);
chrome.runtime.onStartup.addListener(createMenus);
onMenusRebuild(createMenus);
chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_SAVE && tab?.id !== undefined) void savePage(tab.id);
});
