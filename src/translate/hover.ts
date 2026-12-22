/**
 * 悬停翻译段落（静态内容脚本，document_idle，只在顶层页面运行）。
 *
 * 鼠标停在一段文字上，按一下 Ctrl（可在翻译设置里换成 Alt 或 Shift），译文出现在这段下面；再按一次收起。
 * 按住不放、移到别的段落上也会接着翻。和别的键一起按（Ctrl+C、Ctrl+点链接）不算。
 * 翻译走后台的 tr:translate（引擎、目标语言、缓存和整页翻译一致）。
 */
import { escapeHtml, selectionTarget } from '../enhance/text';
import { tr } from '../i18n/content';
import { TRANSLATE_KEY, loadTranslate, normalizeTranslate, type TranslateResponse, type TranslateSettings } from './settings';

const TAG = 'drak-hover-tr';
const MAX_CHARS = 4000;
/** 按住超过这么久才算“按住”（之前按了别的键就取消） */
const HOLD_MS = 250;
/** 段落：这些标签自身就是一段 */
const PARA = new Set(['P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'DD', 'DT', 'FIGCAPTION', 'TD', 'TH', 'SUMMARY', 'CAPTION', 'LABEL']);
const SKIP = 'input, textarea, select, button, [contenteditable=""], [contenteditable="true"], pre, code, script, style, svg, video, canvas, iframe, ' + TAG;

const STYLE = `${TAG} { display: block !important; margin: .35em 0 0 !important; padding: 0 !important; opacity: .82; font-size: .95em; line-height: inherit;
  white-space: pre-wrap; border: 0 !important; background: none !important; text-align: inherit; }
${TAG}[data-state="loading"] { opacity: .5; }
${TAG}[data-state="error"] { opacity: 1; color: #d9534f !important; font-size: .85em; }`;

function htmlToText(html: string): string {
  const t = document.createElement('template');
  t.innerHTML = html.replace(/<br\s*\/?>/gi, '\n');
  return t.content.textContent ?? '';
}

class HoverTranslator {
  private s!: TranslateSettings;
  private pointer = { x: -1, y: -1 };
  private holdTimer = 0;
  private holding = false;
  /** 按下修饰键之后又按了别的键 / 点了鼠标：这次不算 */
  private spoiled = false;
  private last: Element | null = null;
  private styled = false;

  async init(): Promise<void> {
    this.s = await loadTranslate();
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === 'local' && c[TRANSLATE_KEY]) this.s = normalizeTranslate(c[TRANSLATE_KEY].newValue);
    });
    document.addEventListener('pointermove', (e) => this.onMove(e), { passive: true, capture: true });
    document.addEventListener('keydown', (e) => this.onDown(e), true);
    document.addEventListener('keyup', (e) => this.onUp(e), true);
    document.addEventListener('pointerdown', () => (this.spoiled = true), true);
    window.addEventListener('blur', () => this.reset());
  }

  private reset(): void {
    clearTimeout(this.holdTimer);
    this.holding = false;
    this.last = null;
  }

  private onDown(e: KeyboardEvent): void {
    if (!this.s.hover.enabled) return;
    if (e.key !== this.s.hover.key) {
      // 组合键（Ctrl+C 等）：这次按修饰键不翻译
      this.spoiled = true;
      clearTimeout(this.holdTimer);
      return;
    }
    if (e.repeat) return;
    this.spoiled = false;
    this.last = null;
    clearTimeout(this.holdTimer);
    this.holdTimer = window.setTimeout(() => {
      if (this.spoiled) return;
      this.holding = true;
      this.translateAt(true);
    }, HOLD_MS);
  }

  private onUp(e: KeyboardEvent): void {
    if (e.key !== this.s.hover.key) return;
    clearTimeout(this.holdTimer);
    // 快按一下：还没到“按住”的时间就松开了，也翻译（或收起）
    if (!this.holding && !this.spoiled && this.s.hover.enabled) this.translateAt(false);
    this.holding = false;
  }

  private onMove(e: PointerEvent): void {
    this.pointer = { x: e.clientX, y: e.clientY };
    // 按住不放移到下一段：接着翻（只翻不收）
    if (this.holding && !this.spoiled) this.translateAt(true);
  }

  /** 鼠标下的段落：往上找到第一个段落标签，或直接装着文字的块级元素 */
  private paragraphAt(x: number, y: number): Element | null {
    let el = document.elementFromPoint(x, y);
    if (!el || el.closest(SKIP)) return el?.closest(TAG)?.parentElement ?? null;
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      if (PARA.has(n.tagName)) return n;
      const d = getComputedStyle(n).display;
      if (d !== 'inline' && d !== 'contents' && (this.hasOwnText(n) || this.inlineOnly(n))) return n;
    }
    return null;
  }

  /** 里面只有行内元素（文字都包在 span、a 里）也算一段 */
  private inlineOnly(el: Element): boolean {
    if ((el.textContent ?? '').trim().length < 2) return false;
    for (const c of Array.from(el.children)) if (!getComputedStyle(c).display.startsWith('inline')) return false;
    return true;
  }

  /** 自己直接装着文字（不全在子块里）：说明这就是一段 */
  private hasOwnText(el: Element): boolean {
    for (const c of Array.from(el.childNodes)) if (c.nodeType === 3 && (c.textContent ?? '').trim().length > 1) return true;
    return false;
  }

  private translateAt(onlyAdd: boolean): void {
    const p = this.paragraphAt(this.pointer.x, this.pointer.y);
    if (!p || p === this.last) return;
    this.last = p;
    const mine = Array.from(p.children).find((c) => c.tagName === TAG.toUpperCase());
    if (mine) {
      if (!onlyAdd) mine.remove();
      return;
    }
    void this.translate(p);
  }

  private addStyle(): void {
    if (this.styled) return;
    this.styled = true;
    const st = document.createElement('style');
    st.textContent = STYLE;
    (document.head ?? document.documentElement).appendChild(st);
  }

  private async translate(p: Element): Promise<void> {
    const text = ((p as HTMLElement).innerText ?? p.textContent ?? '').trim().slice(0, MAX_CHARS);
    if (text.length < 2) return;
    this.addStyle();
    const out = document.createElement(TAG);
    out.setAttribute('translate', 'no');
    out.dataset.state = 'loading';
    out.textContent = '…';
    p.appendChild(out);
    const to = selectionTarget(text, this.s.target);
    let res: TranslateResponse;
    try {
      res = await chrome.runtime.sendMessage({ type: 'tr:translate', texts: [escapeHtml(text)], to, engine: this.s.engine });
    } catch (e) {
      res = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    if (!out.isConnected) return;
    if (!res?.ok || !res.items?.[0]) {
      out.dataset.state = 'error';
      out.textContent = res?.error || (await tr('翻译失败'));
      return;
    }
    out.dataset.state = 'done';
    out.textContent = htmlToText(res.items[0].text).trim();
  }
}

if (window.top === window && /^https?:$/.test(location.protocol)) void new HoverTranslator().init();
