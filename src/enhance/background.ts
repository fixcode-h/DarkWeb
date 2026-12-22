import { langReady, menuTitle, onMenusRebuild } from '../i18n/background';
import { siteKeyOf } from '../shared/settings';
import { loadEnhance, saveEnhance } from './settings';
import { isCsdn } from './unlock';
/** 阅读增强的后台部分：右键菜单（翻译选中的文字、阅读模式、屏蔽页面元素）与快捷键。由 sw.ts 以 import 引入 */
const MENU_SELECTION = 'drak-translate-selection';
const MENU_READER = 'drak-reader';
const MENU_PICKER = 'drak-picker';
const MENU_UNLOCK = 'drak-unlock';
const PAGES = ['http://*/*', 'https://*/*'];

async function createMenus(): Promise<void> {
  // 菜单标题跟随界面语言，先读到偏好
  await langReady;
  const done = () => void chrome.runtime.lastError;
  chrome.contextMenus?.create({ id: MENU_SELECTION, title: menuTitle(MENU_SELECTION, '翻译选中的文字'), contexts: ['selection'], documentUrlPatterns: PAGES }, done);
  chrome.contextMenus?.create({ id: MENU_READER, title: menuTitle(MENU_READER, '阅读模式'), contexts: ['page'], documentUrlPatterns: PAGES }, done);
  chrome.contextMenus?.create({ id: MENU_PICKER, title: menuTitle(MENU_PICKER, '屏蔽页面元素…'), contexts: ['page', 'image', 'link'], documentUrlPatterns: PAGES }, done);
  chrome.contextMenus?.create({ id: MENU_UNLOCK, title: menuTitle(MENU_UNLOCK, '解除 / 恢复本站复制限制'), contexts: ['page', 'selection'], documentUrlPatterns: PAGES }, done);
}

/** 本站在“解除复制限制的网站”里就去掉（连同覆盖它的上级域名），不在就加上 */
async function toggleUnlock(url: string): Promise<void> {
  const site = siteKeyOf(url);
  if (!site) return;
  const s = await loadEnhance();
  const covering = s.unlock.sites.filter((d) => site === d || site.endsWith(`.${d}`));
  if (covering.length) s.unlock.sites = s.unlock.sites.filter((d) => !covering.includes(d));
  // CSDN 默认就是解除的：在 CSDN 上点“恢复”等于关掉 CSDN 那个开关
  else if (s.unlock.csdn && isCsdn(site)) s.unlock.csdn = false;
  else s.unlock.sites = [...s.unlock.sites, site];
  await saveEnhance(s);
}
chrome.runtime.onInstalled.addListener(createMenus);
chrome.runtime.onStartup.addListener(createMenus);
onMenusRebuild(createMenus);

/** 注入阅读模式 / 元素屏蔽脚本：脚本自己判断是打开还是关闭 */
export async function runTool(tabId: number, tool: 'reader' | 'picker'): Promise<boolean> {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: [tool === 'reader' ? 'enhance-reader.js' : 'enhance-picker.js'] });
    return true;
  } catch {
    // 浏览器受限页面（chrome://、商店页）
    return false;
  }
}

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (tab?.id === undefined) return;
  if (info.menuItemId === MENU_SELECTION) {
    chrome.tabs.sendMessage(tab.id, { type: 'enh:translate-selection', text: info.selectionText ?? '' }, { frameId: 0 }).catch(() => {
      /* 页面还没加载完或是受限页面 */
    });
  } else if (info.menuItemId === MENU_READER) void runTool(tab.id, 'reader');
  else if (info.menuItemId === MENU_PICKER) void runTool(tab.id, 'picker');
  else if (info.menuItemId === MENU_UNLOCK && tab.url) void toggleUnlock(tab.url);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-reader' && command !== 'pick-element') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined) await runTool(tab.id, command === 'toggle-reader' ? 'reader' : 'picker');
});

// 设置页 / 弹窗按钮带 tabId；页面上的悬浮按钮不知道自己的 tabId，用发消息的标签页
chrome.runtime.onMessage.addListener((msg: { type?: string; tool?: string; tabId?: number }, sender, sendResponse) => {
  if (msg?.type !== 'enh:run' || (msg.tool !== 'reader' && msg.tool !== 'picker')) return false;
  const tabId = typeof msg.tabId === 'number' ? msg.tabId : sender.tab?.id;
  if (tabId === undefined) return false;
  runTool(tabId, msg.tool).then((ok) => sendResponse({ ok }));
  return true;
});
