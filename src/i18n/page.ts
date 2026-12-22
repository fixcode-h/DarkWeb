/**
 * 扩展自己的页面（弹窗、设置页）：词表直接打包进来。
 * 界面语言偏好存在扩展存储里（异步），读到之前先把页面藏一帧，免得中文闪一下再变英文。
 */
import { englishUi, fill, localizeWith, translateWith } from './core';
import { EN } from './en';

let en = false;

/** 代码里直接用的界面文字（不经过页面上的文字节点，比如 confirm、剪贴板提示） */
export function t(zh: string, ...args: unknown[]): string {
  const s = fill(zh, args);
  return en ? translateWith(EN, s) : s;
}

export function localizePage(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.visibility = 'hidden';
  void englishUi()
    .then((yes) => {
      en = yes;
      if (!yes) return;
      root.lang = 'en';
      localizeWith(EN, document);
    })
    .finally(() => (root.style.visibility = ''));
}
