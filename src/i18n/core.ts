/**
 * 界面语言：浏览器界面语言是中文时照原样显示，其他语言显示英文。
 * 做法是在渲染后换文字：界面代码照旧写中文，这里按词表（en.ts）把我们自己界面里的文字节点和
 * title / placeholder / aria-label / alt 换成英文，新加进来的节点由 MutationObserver 跟着换。
 * 只处理我们自己的界面（扩展页面、我们挂的 Shadow DOM），不碰网页内容；
 * Markdown 正文、编辑器、阅读模式正文、译文这类用户内容用 NO_I18N 选择器排除。
 */
export type Dict = Record<string, string>;

/** 界面语言偏好：auto 跟随浏览器，zh / en 固定（存在本机，设置页可改） */
export const LANG_KEY = 'uiLang';
export type UiLang = 'auto' | 'zh' | 'en';

/** 按偏好决定是不是英文界面；读不到偏好时跟随浏览器 */
export async function englishUi(): Promise<boolean> {
  let pref: unknown = 'auto';
  try {
    pref = (await chrome.storage.local.get(LANG_KEY))[LANG_KEY];
  } catch {
    /* 非扩展环境 */
  }
  return pref === 'en' ? true : pref === 'zh' ? false : isEnglishUi();
}

/** 浏览器界面语言是不是非中文 */
export function isEnglishUi(): boolean {
  let lang = '';
  try {
    lang = chrome.i18n?.getUILanguage?.() || '';
  } catch {
    /* 非扩展环境（单元测试） */
  }
  // 拿不到（单元测试等非扩展环境）就按中文
  return !!lang && !/^zh\b/i.test(lang);
}

/** 用户内容：不翻译 */
export const NO_I18N = '[data-no-i18n], .cm-editor, .md-body, .md-toc, .md-file b, [contenteditable="true"], textarea, .out, pre, code';

/** 用户内容里夹着的我们自己的控件（Markdown 代码块的复制按钮、表格工具条等）：照常翻译 */
const UI_IN_CONTENT = 'button, [data-i18n], .md-code-bar, .md-table-tools, .md-menu';

/** 是否属于用户内容（不翻译） */
function isUserContent(el: Element | null): boolean {
  const zone = el?.closest(NO_I18N);
  if (!zone) return false;
  const ui = el!.closest(UI_IN_CONTENT);
  return !(ui && zone.contains(ui) && ui !== zone);
}

const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'] as const;
const HAN = /[\u4e00-\u9fff]/;

interface Compiled {
  exact: Map<string, string>;
  patterns: Array<[RegExp, string]>;
}
const compiled = new WeakMap<Dict, Compiled>();

function compile(dict: Dict): Compiled {
  let c = compiled.get(dict);
  if (c) return c;
  c = { exact: new Map(), patterns: [] };
  for (const [k, v] of Object.entries(dict)) {
    if (k.includes('{}')) {
      const re = new RegExp('^' + k.split('{}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)') + '$');
      c.patterns.push([re, v]);
    } else c.exact.set(k, v);
  }
  // 固定文字多的模板先试，避免“{}”一类太宽的模板抢先
  c.patterns.sort((a, b) => b[0].source.length - a[0].source.length);
  compiled.set(dict, c);
  return c;
}

/** 换一段文字；前后空白保留，查不到原样返回 */
export function translateWith(dict: Dict, text: string): string {
  if (!text || !HAN.test(text)) return text;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  const core = m[2];
  const c = compile(dict);
  const hit = c.exact.get(core);
  if (hit !== undefined) return m[1] + hit + m[3];
  for (const [re, en] of c.patterns) {
    const g = re.exec(core);
    if (!g) continue;
    // 填进模板的值本身也可能是界面文字（比如“下载失败：{}”里的出错原因）
    const out = en.replace(/\$(\d)/g, (_, i: string) => translateWith(dict, g[Number(i)] ?? ''));
    return m[1] + out + m[3];
  }
  return text;
}

/** 按 {} 顺序填值（中文界面也用，和词表里的模板写法一致） */
export function fill(template: string, args: unknown[]): string {
  let i = 0;
  return template.replace(/\{\}/g, () => String(args[i++] ?? ''));
}

function skip(node: Node): boolean {
  return isUserContent(node.nodeType === 1 ? (node as Element) : node.parentElement);
}

function translateNode(dict: Dict, node: Node): void {
  if (node.nodeType === 3) {
    const v = node.nodeValue ?? '';
    if (!HAN.test(v) || skip(node)) return;
    const next = translateWith(dict, v);
    if (next !== v) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== 1 && node.nodeType !== 11) return;
  if (node.nodeType === 1) {
    const el = node as Element;
    if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT') return;
    if (isUserContent(el)) {
      // 用户内容整块跳过，只换里面的控件
      if (el.tagName === 'TEXTAREA') translateAttrs(dict, el);
      el.querySelectorAll(UI_IN_CONTENT).forEach((u) => !isUserContent(u) && translateNode(dict, u));
      return;
    }
    translateAttrs(dict, el);
  }
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      if (n.nodeType === 1) {
        const e = n as Element;
        if (e.tagName === 'STYLE' || e.tagName === 'SCRIPT') return NodeFilter.FILTER_REJECT;
        if (e.matches(NO_I18N) && isUserContent(e)) {
          // textarea 的占位文字是界面文字，内容是用户的；用户内容里的控件单独换
          if (e.tagName === 'TEXTAREA') translateAttrs(dict, e);
          e.querySelectorAll(UI_IN_CONTENT).forEach((u) => !isUserContent(u) && translateNode(dict, u));
          return NodeFilter.FILTER_REJECT;
        }
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 1) translateAttrs(dict, n as Element);
    else {
      const v = n.nodeValue ?? '';
      if (HAN.test(v)) {
        const next = translateWith(dict, v);
        if (next !== v) n.nodeValue = next;
      }
    }
  }
}

function translateAttrs(dict: Dict, el: Element): void {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && HAN.test(v)) {
      const next = translateWith(dict, v);
      if (next !== v) el.setAttribute(a, next);
    }
  }
}

/** 换掉 root 下现有的文字，并跟着换以后加进来的 */
export function localizeWith(dict: Dict, root: Document | ShadowRoot | Element): void {
  const target = root instanceof Document ? root.documentElement : root;
  translateNode(dict, target);
  if (root instanceof Document && HAN.test(root.title)) root.title = translateWith(dict, root.title);
  new MutationObserver((recs) => {
    for (const r of recs) {
      if (r.type === 'childList') r.addedNodes.forEach((n) => translateNode(dict, n));
      else if (r.type === 'characterData') {
        if (!skip(r.target)) translateNode(dict, r.target);
      } else if (r.type === 'attributes' && r.target.nodeType === 1 && !skip(r.target)) translateAttrs(dict, r.target as Element);
    }
  }).observe(target, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
}
