/**
 * 内容脚本里的界面（Shadow DOM 里的按钮、面板）：词表不打包进每个内容脚本（会让每个网页多解析几十 KB），
 * 英文界面时向后台要一次，拿到后再换。中文界面什么都不做。
 */
import { englishUi, localizeWith, translateWith, type Dict } from './core';

let dict: Promise<Dict | null> | null = null;

/** 英文界面时向后台要词表（只要一次），中文界面返回 null */
function load(): Promise<Dict | null> {
  dict ??= englishUi().then((yes) =>
    !yes
      ? null
      : chrome.runtime
          .sendMessage({ type: 'i18n:en' })
          .then((d: unknown) => (d && typeof d === 'object' ? (d as Dict) : null))
          .catch(() => null),
  );
  return dict;
}

/** 换掉 root 下我们自己界面的文字，并跟着换以后加进来的 */
export function localizeRoot(root: ShadowRoot | Element): void {
  void load().then((d) => d && localizeWith(d, root));
}

/** 不在页面上的文字（剪贴板、提示框）：英文界面时异步换 */
export async function tr(zh: string): Promise<string> {
  const d = await load();
  return d ? translateWith(d, zh) : zh;
}
