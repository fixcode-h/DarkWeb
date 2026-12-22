/**
 * 解除复制限制：放开选中文字、复制、右键菜单，拦掉网页在复制时往剪贴板里追加的“著作权归作者所有”之类的尾巴。
 * 做法是在 window 的捕获阶段最先拦下这几类事件、不让网页自己的处理函数收到（默认行为照常，浏览器自己的复制和右键菜单不受影响），
 * 再用样式把 user-select: none 改回来。只在用户点名的网站（和默认的 CSDN）上做，因为它也会让网页自己的右键菜单、拖拽失效。
 *
 * CSDN 另外：代码块的“登录后复制”改成直接复制，“阅读全文”“关注博主即可阅读全文”“展开代码”的折叠直接展开。
 */
import type { EnhanceSettings } from './settings';

const BLOCKED = ['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart'] as const;

/** 站点是否在列表里（站点本身或它的上级域名） */
export function siteListed(list: string[], site: string): boolean {
  return !!site && list.some((d) => site === d || site.endsWith(`.${d}`));
}

export function isCsdn(site: string): boolean {
  return site === 'csdn.net' || site.endsWith('.csdn.net');
}

export function unlockActive(s: EnhanceSettings['unlock'], site: string): boolean {
  return siteListed(s.sites, site) || (s.csdn && isCsdn(site));
}

const UNLOCK_CSS = `*, *::before, *::after { -webkit-user-select: text !important; user-select: text !important; }`;

/** CSDN：展开折叠的正文和代码，藏掉“阅读全文”“登录后复制”这类遮挡 */
export const CSDN_CSS = `
#article_content, .article_content { height: auto !important; max-height: none !important; overflow: visible !important; }
.hide-article-box, .hide-preCode-box, .readall_box, .btn-readmore { display: none !important; }
#content_views pre, #content_views pre.set-code-hide, .set-code-hide { height: auto !important; max-height: none !important; overflow: auto !important; }
#content_views pre code, #content_views { -webkit-user-select: text !important; user-select: text !important; }
.passport-login-container, .passport-login-tip-container { display: none !important; }
`;

let style: HTMLStyleElement | null = null;
let on = false;
let csdnClick: ((e: MouseEvent) => void) | null = null;

function stop(e: Event): void {
  // 复制快捷键由 keydown 触发：只拦网页的 copy 处理，不拦按键本身
  e.stopImmediatePropagation();
}

function blockKeys(e: KeyboardEvent): void {
  // 有的网站在 keydown 里拦 Ctrl+C / Ctrl+A；只放过这两个组合，别的按键照常交给网页
  if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[ac]$/i.test(e.key)) e.stopImmediatePropagation();
}

/** CSDN 代码块右上角的“登录后复制”：点了直接把代码复制到剪贴板 */
function csdnCopy(e: MouseEvent): void {
  const btn = (e.target as Element | null)?.closest?.('.hljs-button, .code-copy-btn, [data-title="登录后复制"]');
  if (!btn) return;
  const pre = btn.closest('pre');
  const code = pre?.querySelector('code') ?? pre;
  if (!code) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  // 行号是单独的列表元素，不复制进去
  const clone = code.cloneNode(true) as Element;
  clone.querySelectorAll('.pre-numbering, .hljs-ln-numbers').forEach((n) => n.remove());
  const text = (clone.textContent ?? '').replace(/\n$/, '');
  void navigator.clipboard.writeText(text).then(
    () => {
      btn.setAttribute('data-title', '已复制');
      setTimeout(() => btn.setAttribute('data-title', '复制'), 1500);
    },
    () => undefined,
  );
}

/** 按设置打开 / 关闭 */
export function applyUnlock(s: EnhanceSettings['unlock'], site: string): void {
  const want = unlockActive(s, site);
  if (want !== on) {
    on = want;
    for (const t of BLOCKED) {
      if (want) window.addEventListener(t, stop, true);
      else window.removeEventListener(t, stop, true);
    }
    if (want) window.addEventListener('keydown', blockKeys, true);
    else window.removeEventListener('keydown', blockKeys, true);
  }
  const csdn = want && s.csdn && isCsdn(site);
  if (csdn && !csdnClick) {
    csdnClick = csdnCopy;
    window.addEventListener('click', csdnClick, true);
  } else if (!csdn && csdnClick) {
    window.removeEventListener('click', csdnClick, true);
    csdnClick = null;
  }
  const css = want ? UNLOCK_CSS + (csdn ? CSDN_CSS : '') : '';
  if (!css) {
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = 'drak-unlock';
  }
  if (style.textContent !== css) style.textContent = css;
  if (!style.isConnected) document.documentElement.appendChild(style);
}

/** 页面整块替换 <html> 下节点时样式会被删掉，由 page.ts 的观察器调用补回 */
export function keepUnlockStyle(): void {
  if (style && on && !style.isConnected) document.documentElement.appendChild(style);
}
