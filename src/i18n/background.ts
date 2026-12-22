/** 后台：把英文词表发给内容脚本（见 content.ts）；右键菜单标题用 t() 换，界面语言改了就更新菜单标题 */
import { LANG_KEY, englishUi, fill, translateWith } from './core';
import { EN } from './en';

let en = false;
/** 读到界面语言偏好后才算数；建菜单前先 await 它 */
export const langReady: Promise<void> = englishUi().then((yes) => void (en = yes));

export function t(zh: string, ...args: unknown[]): string {
  const s = fill(zh, args);
  return en ? translateWith(EN, s) : s;
}

/** 右键菜单标题（id 留着以后按菜单区分用） */
export function menuTitle(_id: string, zh: string): string {
  return t(zh);
}

/** 各模块建右键菜单的函数：换界面语言时全部删掉重建 */
const builders: Array<() => Promise<void>> = [];
export function onMenusRebuild(fn: () => Promise<void>): void {
  builders.push(fn);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[LANG_KEY]) return;
  void englishUi().then((yes) => {
    en = yes;
    chrome.contextMenus?.removeAll(() => {
      for (const b of builders) void b();
    });
  });
});

chrome.runtime.onMessage.addListener((msg: { type?: string }, _s, sendResponse) => {
  if (msg?.type !== 'i18n:en') return false;
  sendResponse(EN);
  return false;
});
