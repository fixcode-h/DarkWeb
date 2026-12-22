/**
 * 正文里代码块和 Mermaid 图的交互部分（渲染出的 HTML 经过清洗，按钮只能在这里补）：
 * - 代码块顶栏：语言、行数、折行、复制；
 * - mermaid 代码块画成图：画图库约 5MB，文件里真有图时才请后台注入；画好的 SVG 按“主题 + 源码”缓存，
 *   分栏编辑时每次重新渲染不用重画，也不重放出场动画。
 * 外观、动效、缩放、全屏照搬 agent-panel（./mermaid/fx.ts）。
 */
import type { Mermaid } from 'mermaid';
import { enhanceMermaid, mermaidAction, mermaidErrorHtml, mermaidHtml, mermaidLayout, mermaidThemeVars } from './mermaid/fx';
import type { DrakKatex } from './katex/entry';
import { decorateTables, onTableClick, type Toast } from './table-ui';
import { placeTools } from './table';

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** 代码块顶栏：语言名 + 行数，右边（diff 的增删数、文档块的「源码」）折行和复制 */
function codeBar(name: string, count: number, extra = ''): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'md-code-bar';
  const n = count > 1 ? ` <small>· ${count} 行</small>` : '';
  bar.innerHTML =
    `<span class="md-code-lang">${escape(name)}${n}</span><span class="md-code-acts">${extra}` +
    '<button type="button" class="md-copy" data-wrap>折行</button>' +
    '<button type="button" class="md-copy" data-copy><span class="swap"><span>复制</span><span>已复制</span></span></button></span>';
  return bar;
}

/** diff 顶栏的增删数：+n 绿、−n 红 */
const diffStat = (add: string, del: string) =>
  `<span class="cdiff-stat"><span class="cdiff-stat-add">+${escape(add)}</span> <span class="cdiff-stat-del">−${escape(del)}</span></span>`;
/** 文档块的「源码 / 文档」切换 */
const DOC_TOGGLE = '<button type="button" class="md-copy" data-mdview><span class="md-docblock-to-src">源码</span><span class="md-docblock-to-doc">文档</span></button>';

/**
 * 请后台把画图库 / 公式库注入到当前页面；“存为 Markdown”的编辑页是扩展自己的页面，后台注入不了，直接用 <script> 加载
 */
function inject(type: 'md:mermaid' | 'md:katex'): Promise<{ ok?: boolean } | undefined> {
  if (location.protocol !== 'chrome-extension:') return chrome.runtime.sendMessage({ type });
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = type === 'md:mermaid' ? 'markdown-mermaid.js' : 'markdown-katex.js';
    s.onload = () => resolve({ ok: true });
    s.onerror = () => resolve({ ok: false });
    document.head.appendChild(s);
  });
}

let katexLoading: Promise<DrakKatex | null> | null = null;
/** 请后台注入公式库（同 mermaid），第一次用时把样式表放进页面、字体加上 */
function loadKatex(): Promise<DrakKatex | null> {
  const g = globalThis as { __drakKatex?: DrakKatex };
  katexLoading ??= (g.__drakKatex ? Promise.resolve({ ok: true }) : inject('md:katex'))
    .then((r: { ok?: boolean } | undefined) => (r?.ok ? (g.__drakKatex ?? null) : null))
    .catch(() => null)
    .then((k) => {
      if (!k) katexLoading = null;
      else {
        k.loadFonts();
        const style = document.createElement('style');
        style.textContent = k.css;
        (document.head ?? document.documentElement).appendChild(style);
      }
      return k;
    });
  return katexLoading;
}

let loading: Promise<Mermaid | null> | null = null;
let inited = '';
let seq = 0;

/** 请后台注入画图库，等它挂到全局上 */
function loadMermaid(): Promise<Mermaid | null> {
  const g = globalThis as { __drakMermaid?: Mermaid };
  if (g.__drakMermaid) return Promise.resolve(g.__drakMermaid);
  loading ??= inject('md:mermaid')
    .then((r: { ok?: boolean } | undefined) => (r?.ok ? (g.__drakMermaid ?? null) : null))
    .catch(() => null)
    .then((m) => {
      if (!m) loading = null;
      return m;
    });
  return loading;
}

export class Blocks {
  /** 主题 + 源码 → 画好的 SVG；画不出来时存错误原因 */
  private cache = new Map<string, { svg?: string; why?: string }>();
  private gen = 0;

  constructor(
    private root: HTMLElement,
    private theme: () => string,
    private toast: Toast = () => {},
  ) {
    // 窗口宽度变了，窄表格的工具条重新量放哪
    new ResizeObserver(() => placeTools(root)).observe(root);
  }

  /** 正文换过一遍内容后调用 */
  decorate(): void {
    for (const box of this.root.querySelectorAll<HTMLElement>('.md-code')) {
      const diff = box.classList.contains('md-diff');
      const extra = diff ? diffStat(box.dataset.add ?? '0', box.dataset.del ?? '0') : box.classList.contains('md-docblock') ? DOC_TOGGLE : '';
      box.prepend(codeBar(box.dataset.lang || 'text', diff ? 0 : Number(box.dataset.lines) || 1, extra));
      // start=48：行号从 48 开始；行号上了千位时行号列按位数放宽
      const start = Number(box.dataset.start) || 1;
      const code = box.querySelector<HTMLElement>(':scope > pre > code');
      if (code && start > 1) code.style.counterReset = `md-ln ${start - 1}`;
      const digits = String(start + (Number(box.dataset.lines) || 1) - 1).length;
      if (code && digits > 3) code.style.setProperty('--ln-digits', `${digits}ch`);
    }
    decorateTables(this.root);
    void this.drawMath();
    const boxes = [...this.root.querySelectorAll<HTMLElement>('.md-mermaid')];
    for (const box of boxes) {
      box.dataset.src = box.querySelector('code')?.textContent ?? '';
      box.insertAdjacentHTML('afterbegin', '<div class="md-code-bar"><span class="md-code-lang">mermaid <small>· 正在绘制</small></span></div>');
    }
    if (boxes.length) void this.drawAll(boxes);
  }

  /** 数学公式：占位里是原文，公式库加载好后换成公式；写错的公式标红显示原文，不让一个错公式把整页弄空 */
  private async drawMath(): Promise<void> {
    const boxes = [...this.root.querySelectorAll<HTMLElement>('.md-math:not([data-done])')];
    if (!boxes.length) return;
    const katex = await loadKatex();
    if (!katex) return;
    for (const el of boxes) {
      if (!el.isConnected) continue;
      el.dataset.done = '1';
      try {
        katex.render(el.dataset.tex ?? '', el, { displayMode: el.classList.contains('md-math-block'), throwOnError: false });
      } catch {
        el.dataset.done = 'error';
      }
    }
  }

  /** 换主题后图的配色要重算：清掉缓存，重画还在页面上的图 */
  redraw(): void {
    this.cache.clear();
    const boxes = [...this.root.querySelectorAll<HTMLElement>('.md-mermaid[data-src]')];
    for (const box of boxes) {
      delete box.dataset.done;
      box.classList.remove('mx-in');
    }
    if (boxes.length) void this.drawAll(boxes);
  }

  private async drawAll(boxes: HTMLElement[]): Promise<void> {
    const gen = ++this.gen;
    const theme = this.theme();
    // 先把缓存里有的直接换上，不等画图库
    const todo = boxes.filter((box) => !this.fromCache(box, theme));
    if (!todo.length) return;
    const mermaid = await loadMermaid();
    if (gen !== this.gen) return;
    if (!mermaid) {
      for (const box of todo) this.show(box, { why: '画图组件加载失败' }, false);
      return;
    }
    this.init(mermaid, theme);
    for (const box of todo) {
      if (gen !== this.gen || !box.isConnected) return;
      const src = box.dataset.src ?? '';
      const key = `${theme}\n${src}`;
      const id = `drak-mmd-${++seq}`;
      let res: { svg?: string; why?: string };
      try {
        res = { svg: (await mermaid.render(id, src)).svg };
      } catch (e) {
        res = { why: String((e as Error)?.message ?? '').split('\n')[0] };
      } finally {
        // 出错时 mermaid 会把临时节点留在 body 末尾
        for (const tmp of [`d${id}`, `i${id}`, id]) {
          const n = document.getElementById(tmp);
          if (n && !this.root.contains(n)) n.remove();
        }
      }
      this.cache.set(key, res);
      if (box.isConnected) this.show(box, res, false);
    }
  }

  private fromCache(box: HTMLElement, theme: string): boolean {
    const hit = this.cache.get(`${theme}\n${box.dataset.src ?? ''}`);
    if (hit) this.show(box, hit, true);
    return !!hit;
  }

  private show(box: HTMLElement, res: { svg?: string; why?: string }, still: boolean): void {
    const src = box.dataset.src ?? '';
    if (res.svg) {
      box.dataset.done = '1';
      box.innerHTML = mermaidHtml(res.svg, src);
      enhanceMermaid(box, { still });
    } else {
      // 语法不对的图按普通代码块显示源码，标出画不出来的原因
      box.dataset.done = 'error';
      box.innerHTML = mermaidErrorHtml(src, res.why ?? '');
    }
  }

  private init(mermaid: Mermaid, theme: string): void {
    const layout = mermaidLayout();
    const key = `${theme}|${layout.curve}|${layout.padding}`;
    if (key === inited) return;
    // 配置照 agent-panel 的 Markdown.tsx：面板自己的配色、经典外观、时序图和甘特图按自然宽度画
    mermaid.initialize({
      startOnLoad: false,
      suppressErrorRendering: true,
      securityLevel: 'strict',
      theme: 'base',
      look: 'classic',
      fontFamily: getComputedStyle(this.root).fontFamily,
      themeVariables: mermaidThemeVars(theme === 'dark'),
      flowchart: { curve: layout.curve, padding: layout.padding, nodeSpacing: 40, rankSpacing: 48 },
      sequence: { mirrorActors: false, useMaxWidth: false, messageFontSize: 13, actorFontSize: 13, noteFontSize: 13, height: 40, boxMargin: 8, actorMargin: 56 },
      gantt: { fontSize: 12, sectionFontSize: 12, barHeight: 22, barGap: 6, leftPadding: 56, useWidth: 760 },
    });
    inited = key;
  }

  /** 正文里的点击：顶栏按钮、图的缩放和全屏。处理了返回 true */
  onClick(e: MouseEvent): boolean {
    const t = e.target as Element;
    const mmd = t.closest<HTMLElement>('[data-mmd]');
    if (mmd) {
      mermaidAction(mmd);
      return true;
    }
    if (onTableClick(e, this.toast)) return true;
    // markdown 文档块：文档 / 源码切换（只切这一块）
    const view = t.closest<HTMLElement>('[data-mdview]');
    if (view) {
      const box = view.closest<HTMLElement>('.md-docblock');
      if (box) box.dataset.view = box.dataset.view === 'src' ? 'doc' : 'src';
      return true;
    }
    const wrap = t.closest<HTMLElement>('.md-code [data-wrap]');
    if (wrap) {
      const box = wrap.closest<HTMLElement>('.md-code')!;
      if (box.toggleAttribute('data-wrap')) wrap.dataset.on = '';
      else delete wrap.dataset.on;
      return true;
    }
    const btn = t.closest<HTMLElement>('.md-code [data-copy]');
    if (btn) {
      // diff、文档块画出来的样子和原文不一样：复制原文（data-src）
      const box = btn.closest<HTMLElement>('.md-code');
      const code = box?.dataset.src ?? box?.querySelector('pre code')?.textContent ?? '';
      void navigator.clipboard.writeText(code).then(() => {
        const swap = btn.querySelector<HTMLElement>('.swap');
        swap?.setAttribute('data-done', '');
        setTimeout(() => swap?.removeAttribute('data-done'), 1500);
      });
      return true;
    }
    return false;
  }
}
