/**
 * 截图时页面里的配合脚本（按需注入）：量页面大小、一屏一屏滚动、藏起固定在屏幕上的顶栏，选区截图时画拖选框。
 * 截图本身在后台做（captureVisibleTab），这里不碰图片。
 */
import { localizeRoot } from '../i18n/content';

export type ShotCmd =
  | { type: 'shot:measure' }
  | { type: 'shot:scroll'; y: number }
  | { type: 'shot:fixed' }
  | { type: 'shot:done' }
  | { type: 'shot:region' }
  | { type: 'shot:ui'; hide: boolean }
  | { type: 'shot:error'; text: string };

export interface Measure {
  /** 要截的滚动区域在可见区域里的位置（CSS 像素） */
  rect: { x: number; y: number; w: number; h: number };
  scrollHeight: number;
  innerWidth: number;
  title: string;
}

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
  innerWidth: number;
}

/** 扩展自己的侧边按钮、浮层不进截图 */
const HIDE_UI = `[data-drak-ui], [data-drak-selection], drak-qr-panel, drak-video-tools, drak-translate-toast { visibility: hidden !important; }`;
let uiStyle: HTMLStyleElement | null = null;

/** 只藏扩展自己的界面，不动滚动条（选区截图时页面布局不能变） */
function hideUi(hide: boolean): void {
  if (!hide) {
    uiStyle?.remove();
    uiStyle = null;
    return;
  }
  uiStyle ??= document.createElement('style');
  uiStyle.textContent = HIDE_UI;
  document.documentElement.appendChild(uiStyle);
}

let scroller: Element | null = null;
let startTop = 0;
let startLeft = 0;
let style: HTMLStyleElement | null = null;
const hidden: Array<[HTMLElement, string]> = [];

/** 页面本身不滚、内容在某个容器里滚（很多后台系统、文档站）时，截那个容器 */
function findScroller(): Element {
  const doc = document.scrollingElement ?? document.documentElement;
  if (doc.scrollHeight > innerHeight + 8) return doc;
  let best: Element = doc;
  let most = 0;
  for (const el of Array.from(document.querySelectorAll('body *'))) {
    const extra = el.scrollHeight - el.clientHeight;
    if (extra <= 8 || el.clientHeight < innerHeight * 0.5) continue;
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && extra > most) {
      most = extra;
      best = el;
    }
  }
  return best;
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function measure(): Measure {
  scroller = findScroller();
  startTop = scroller.scrollTop;
  startLeft = scrollX;
  const doc = scroller === (document.scrollingElement ?? document.documentElement);
  style = document.createElement('style');
  // 截图时去掉滚动条和平滑滚动，藏起扩展自己的侧边按钮、浮层；页面的滚动容器只临时去掉它自己的
  style.textContent = `html, body { scroll-behavior: auto !important; scrollbar-width: none !important; } html::-webkit-scrollbar, body::-webkit-scrollbar { display: none !important; }${HIDE_UI}`;
  document.documentElement.appendChild(style);
  if (!doc) {
    (scroller as HTMLElement).style.setProperty('scroll-behavior', 'auto', 'important');
    (scroller as HTMLElement).style.setProperty('scrollbar-width', 'none', 'important');
  }
  const b = scroller.getBoundingClientRect();
  const r = doc ? { x: 0, y: 0, w: document.documentElement.clientWidth || innerWidth, h: innerHeight } : { x: b.x, y: b.y, w: scroller.clientWidth, h: scroller.clientHeight };
  return {
    rect: { x: Math.max(0, r.x), y: Math.max(0, r.y), w: Math.min(r.w, innerWidth), h: Math.min(r.h, innerHeight) },
    scrollHeight: scroller.scrollHeight,
    innerWidth,
    title: document.title,
  };
}

async function scrollTo(y: number): Promise<number> {
  if (!scroller) return 0;
  scroller.scrollTop = y;
  // 等懒加载图片、滚动触发的动画跟上
  await frame();
  await frame();
  await sleep(120);
  return scroller.scrollTop;
}

/**
 * 第一屏以后把固定在屏幕上的元素（顶栏、悬浮按钮）藏起来，不然每一屏都会拍到一遍。
 * 每滚一屏都再查一次：“回到顶部”这类按钮滚动以后才出现
 */
function hideFixed(): void {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
    if (el.style.getPropertyPriority('visibility') === 'important' && el.style.visibility === 'hidden') continue;
    const pos = getComputedStyle(el).position;
    if ((pos === 'fixed' || pos === 'sticky') && el.offsetWidth && el.offsetHeight) {
      hidden.push([el, el.style.getPropertyValue('visibility')]);
      el.style.setProperty('visibility', 'hidden', 'important');
    }
  }
}

function finish(): void {
  for (const [el, v] of hidden.splice(0)) {
    if (v) el.style.setProperty('visibility', v);
    else el.style.removeProperty('visibility');
  }
  style?.remove();
  style = null;
  if (scroller) {
    const el = scroller as HTMLElement;
    el.style.removeProperty('scrollbar-width');
    el.style.removeProperty('scroll-behavior');
    el.scrollTop = startTop;
    if (scroller === document.scrollingElement) window.scrollTo(startLeft, startTop);
  }
  scroller = null;
}

/** 截图没成时在页面上说一声（弹窗这时已经关了） */
function showError(text: string): void {
  const host = document.createElement('drak-shot-toast');
  host.setAttribute('data-drak-ui', '');
  const root = host.attachShadow({ mode: 'open' });
  localizeRoot(root);
  root.innerHTML = `<style>${REGION_CSS}</style><div class="hint" role="alert"></div>`;
  root.querySelector('.hint')!.textContent = `截图失败：${text}`;
  document.documentElement.appendChild(host);
  setTimeout(() => host.remove(), 5000);
}

const REGION_CSS = `
:host { all: initial; }
.mask { position: fixed; inset: 0; z-index: 2147483647; cursor: crosshair; background: rgb(0 0 0 / .35); }
.mask.dragging { background: transparent; }
.sel { position: fixed; box-shadow: 0 0 0 9999px rgb(0 0 0 / .35); outline: 1px solid #fff; display: none; }
.size { position: fixed; padding: 2px 6px; border-radius: 5px; background: rgb(0 0 0 / .7); color: #fff; font: 12px/1.4 system-ui, sans-serif; display: none; }
.hint { position: fixed; z-index: 2147483647; top: 16px; left: 50%; transform: translateX(-50%); padding: 8px 14px; border-radius: 10px;
  background: #262626; color: #ececec; border: 1px solid rgb(255 255 255 / .1); box-shadow: 0 8px 24px rgb(0 0 0 / .32);
  font: 13px/1.5 system-ui, -apple-system, "PingFang SC", "Microsoft YaHei UI", sans-serif; pointer-events: none; }
`;

/** 拖选截图区域：Esc 或右键取消，返回 null */
function pickRegion(): Promise<Region | null> {
  return new Promise((resolve) => {
    const host = document.createElement('drak-shot-region');
    const root = host.attachShadow({ mode: 'closed' });
    localizeRoot(root);
    root.innerHTML = `<style>${REGION_CSS}</style><div class="mask"></div><div class="sel"></div><div class="size"></div><div class="hint">拖动鼠标选择截图区域，按 Esc 取消</div>`;
    const mask = root.querySelector('.mask') as HTMLElement;
    const sel = root.querySelector('.sel') as HTMLElement;
    const size = root.querySelector('.size') as HTMLElement;
    const hint = root.querySelector('.hint') as HTMLElement;
    let start: { x: number; y: number } | null = null;
    let box = { x: 0, y: 0, w: 0, h: 0 };
    const end = async (ok: boolean) => {
      document.removeEventListener('keydown', onKey, true);
      host.remove();
      if (!ok || box.w < 4 || box.h < 4) return resolve(null);
      // 等选框从屏幕上消失再截
      await frame();
      await frame();
      resolve({ ...box, innerWidth });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      void end(false);
    };
    mask.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return void end(false);
      start = { x: e.clientX, y: e.clientY };
      mask.setPointerCapture(e.pointerId);
      mask.classList.add('dragging');
      hint.style.display = 'none';
    });
    mask.addEventListener('pointermove', (e) => {
      if (!start) return;
      box = { x: Math.min(start.x, e.clientX), y: Math.min(start.y, e.clientY), w: Math.abs(e.clientX - start.x), h: Math.abs(e.clientY - start.y) };
      Object.assign(sel.style, { display: 'block', left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
      size.textContent = `${Math.round(box.w)} × ${Math.round(box.h)}`;
      Object.assign(size.style, { display: 'block', left: `${box.x}px`, top: `${Math.max(0, box.y - 24)}px` });
    });
    mask.addEventListener('pointerup', () => start && void end(true));
    mask.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      void end(false);
    });
    document.addEventListener('keydown', onKey, true);
    document.documentElement.appendChild(host);
  });
}

const w = window as unknown as { __drakShot?: boolean };
if (!w.__drakShot) {
  w.__drakShot = true;
  chrome.runtime.onMessage.addListener((msg: ShotCmd, _sender, reply) => {
    switch (msg?.type) {
      case 'shot:measure':
        reply(measure());
        return false;
      case 'shot:scroll':
        void scrollTo(msg.y).then(reply);
        return true;
      case 'shot:fixed':
        hideFixed();
        reply(true);
        return false;
      case 'shot:done':
        finish();
        reply(true);
        return false;
      case 'shot:ui':
        hideUi(msg.hide);
        void frame().then(() => reply(true));
        return true;
      case 'shot:error':
        showError(msg.text);
        reply(true);
        return false;
      case 'shot:region':
        void pickRegion().then(reply);
        return true;
      default:
        return false;
    }
  });
}
