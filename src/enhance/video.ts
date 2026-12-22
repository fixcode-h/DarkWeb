/**
 * 视频倍速和画中画（静态内容脚本，document_idle，所有框架都运行：很多视频嵌在 iframe 里）。
 *
 * 鼠标停在视频上时，左上角出现一个小条：当前倍速（点开选 0.5–3 倍）和画中画按钮。
 * 快捷键：Alt+. 加速、Alt+, 减速、Alt+0 恢复 1 倍、Alt+P 画中画；作用于鼠标下的视频，没有就作用于正在播放的最大那个。
 * 同一页面里换下一个视频（自动连播、换集）时沿用刚才选的倍速。按钮放在封闭的 Shadow DOM 里。
 */
import { localizeRoot } from '../i18n/content';
import { ENHANCE_KEY, loadEnhance, normalizeEnhance, type EnhanceSettings } from './settings';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const STEP = 0.25;
const MIN = 0.25;
const MAX = 4;
/** 太小的视频（头像动图、广告小窗）不显示按钮 */
const MIN_W = 200;
const MIN_H = 112;

const CSS = `
:host { all: initial; }
.bar {
  position: fixed; z-index: 2147483647; display: flex; gap: 2px; padding: 3px; border-radius: 8px;
  background: rgb(20 20 20 / .72); backdrop-filter: blur(8px); color: #fff; opacity: 0; transition: opacity 120ms;
  font: 600 12px/1 system-ui, -apple-system, "PingFang SC", "Microsoft YaHei UI", sans-serif; pointer-events: auto;
}
.bar.show { opacity: 1; }
.bar:not(.show) { pointer-events: none; }
button { all: unset; box-sizing: border-box; cursor: pointer; height: 24px; min-width: 24px; padding: 0 6px; border-radius: 6px;
  display: grid; place-items: center; color: #fff; }
button:hover, button:focus-visible { background: rgb(255 255 255 / .16); }
button svg { width: 14px; height: 14px; }
.menu { position: absolute; top: 30px; left: 0; display: none; flex-direction: column; padding: 4px; border-radius: 8px;
  background: rgb(28 28 28 / .94); box-shadow: 0 8px 24px rgb(0 0 0 / .4); min-width: 64px; }
.menu.open { display: flex; }
.menu button { justify-content: start; font-weight: 500; }
.menu button.on { color: #6aabf1; }
.toast { position: fixed; z-index: 2147483647; padding: 6px 12px; border-radius: 8px; background: rgb(20 20 20 / .78); color: #fff;
  font: 600 16px/1.2 system-ui, sans-serif; pointer-events: none; transition: opacity 200ms; }
`;
const ICON_PIP =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><rect x="8" y="8" width="5" height="4" rx=".5" fill="currentColor"/></svg>';

const fmt = (r: number) => `${Number(r.toFixed(2))}×`;

class VideoTools {
  private s!: EnhanceSettings;
  private host: HTMLElement | null = null;
  private root!: ShadowRoot;
  private bar!: HTMLElement;
  private menu!: HTMLElement;
  private toastEl!: HTMLElement;
  private current: HTMLVideoElement | null = null;
  private pointer = { x: -1, y: -1 };
  private moveTimer = 0;
  private hideTimer = 0;
  private toastTimer = 0;
  /** 本页选过的倍速：换下一个视频时沿用 */
  private pageRate = 1;
  private known = new WeakSet<HTMLVideoElement>();

  async init(): Promise<void> {
    this.s = await loadEnhance();
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === 'local' && c[ENHANCE_KEY]) {
        this.s = normalizeEnhance(c[ENHANCE_KEY].newValue);
        if (!this.s.video.enabled || !this.s.video.overlay) this.hide(true);
      }
    });
    document.addEventListener('pointermove', (e) => this.onMove(e), { passive: true, capture: true });
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    // 新视频开始播放时沿用本页倍速（自动连播、换集会把倍速重置成 1）
    document.addEventListener('loadedmetadata', (e) => this.onNewMedia(e), true);
    document.addEventListener('play', (e) => this.onNewMedia(e), true);
  }

  private get on(): boolean {
    return this.s.video.enabled;
  }

  private videos(): HTMLVideoElement[] {
    return Array.from(document.querySelectorAll('video'));
  }

  private videoAt(x: number, y: number): HTMLVideoElement | null {
    for (const v of this.videos()) {
      const r = v.getBoundingClientRect();
      if (r.width >= MIN_W && r.height >= MIN_H && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return v;
    }
    return null;
  }

  /** 快捷键的目标：鼠标下的视频，没有就选正在播放的最大那个 */
  private target(): HTMLVideoElement | null {
    const under = this.videoAt(this.pointer.x, this.pointer.y);
    if (under) return under;
    let best: HTMLVideoElement | null = null;
    let area = 0;
    for (const v of this.videos()) {
      const r = v.getBoundingClientRect();
      const a = r.width * r.height * (v.paused ? 0.5 : 1);
      if (a > area) {
        area = a;
        best = v;
      }
    }
    return best;
  }

  private onNewMedia(e: Event): void {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement) || !this.on || this.pageRate === 1) return;
    if (e.type === 'play' && this.known.has(v)) return;
    this.known.add(v);
    if (v.playbackRate !== this.pageRate) v.playbackRate = this.pageRate;
  }

  private onMove(e: PointerEvent): void {
    this.pointer = { x: e.clientX, y: e.clientY };
    if (!this.on || !this.s.video.overlay || this.moveTimer) return;
    this.moveTimer = window.setTimeout(() => {
      this.moveTimer = 0;
      const v = this.videoAt(this.pointer.x, this.pointer.y);
      if (v) this.show(v);
      else if (!this.overBar()) this.hide(false);
    }, 80);
  }

  private overBar(): boolean {
    if (!this.host?.isConnected) return false;
    const r = this.bar.getBoundingClientRect();
    const m = this.menu.classList.contains('open') ? this.menu.getBoundingClientRect() : r;
    const { x, y } = this.pointer;
    const inside = (b: DOMRect) => x >= b.left - 4 && x <= b.right + 4 && y >= b.top - 4 && y <= b.bottom + 4;
    return inside(r) || inside(m);
  }

  private build(): void {
    const host = document.createElement('drak-video-tools');
    host.setAttribute('translate', 'no');
    this.root = host.attachShadow({ mode: 'closed' });
    localizeRoot(this.root);
    this.root.innerHTML = `<style>${CSS}</style><div class="bar"><button class="rate" type="button" title="播放速度（Alt+. 加速，Alt+, 减速）"></button><button class="pip" type="button" title="画中画（Alt+P）">${ICON_PIP}</button><div class="menu" role="menu"></div></div><div class="toast" hidden></div>`;
    this.bar = this.root.querySelector('.bar')!;
    this.menu = this.root.querySelector('.menu')!;
    this.toastEl = this.root.querySelector('.toast')!;
    for (const r of SPEEDS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.rate = String(r);
      b.textContent = fmt(r);
      this.menu.append(b);
    }
    // 不让点击传到视频上（很多播放器点一下就暂停）
    for (const t of ['pointerdown', 'mousedown', 'click', 'dblclick']) this.bar.addEventListener(t, (e) => e.stopPropagation());
    this.bar.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button');
      if (!b || !this.current) return;
      if (b.classList.contains('rate')) this.menu.classList.toggle('open');
      else if (b.classList.contains('pip')) void this.pip(this.current);
      else if (b.dataset.rate) {
        this.setRate(this.current, Number(b.dataset.rate));
        this.menu.classList.remove('open');
      }
    });
    this.host = host;
  }

  /** 全屏时只有全屏元素里的东西看得见：按钮挂到全屏元素里 */
  private mountPoint(): Element {
    const fs = document.fullscreenElement;
    return fs && !(fs instanceof HTMLVideoElement) ? fs : document.documentElement;
  }

  private show(v: HTMLVideoElement): void {
    if (!this.host) this.build();
    clearTimeout(this.hideTimer);
    const parent = this.mountPoint();
    if (this.host!.parentNode !== parent) parent.appendChild(this.host!);
    if (this.current !== v) this.menu.classList.remove('open');
    this.current = v;
    const r = v.getBoundingClientRect();
    this.bar.style.left = `${Math.max(4, r.left + 8)}px`;
    this.bar.style.top = `${Math.max(4, r.top + 8)}px`;
    this.root.querySelector('.rate')!.textContent = fmt(v.playbackRate);
    for (const b of this.menu.querySelectorAll<HTMLElement>('button')) b.classList.toggle('on', Number(b.dataset.rate) === v.playbackRate);
    this.bar.classList.add('show');
  }

  private hide(now: boolean): void {
    if (!this.host) return;
    clearTimeout(this.hideTimer);
    const go = () => {
      this.bar.classList.remove('show');
      this.menu.classList.remove('open');
    };
    if (now) go();
    else this.hideTimer = window.setTimeout(go, 600);
  }

  private setRate(v: HTMLVideoElement, rate: number): void {
    const r = Math.min(MAX, Math.max(MIN, Math.round(rate * 100) / 100));
    v.playbackRate = r;
    this.pageRate = r;
    this.known.add(v);
    if (this.current === v && this.host?.isConnected) this.show(v);
    this.toast(v, fmt(r));
  }

  private async pip(v: HTMLVideoElement): Promise<void> {
    try {
      if (document.pictureInPictureElement === v) await document.exitPictureInPicture();
      else {
        // 有的网站禁止画中画（disablePictureInPicture），用户主动点了就放开
        v.disablePictureInPicture = false;
        v.removeAttribute('disablepictureinpicture');
        await v.requestPictureInPicture();
      }
    } catch (e) {
      this.toast(v, `画中画打不开：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private toast(v: HTMLVideoElement, text: string): void {
    if (!this.host) this.build();
    const parent = this.mountPoint();
    if (this.host!.parentNode !== parent) parent.appendChild(this.host!);
    const r = v.getBoundingClientRect();
    const t = this.toastEl;
    t.hidden = false;
    t.textContent = text;
    t.style.opacity = '1';
    t.style.left = `${r.left + r.width / 2 - t.offsetWidth / 2}px`;
    t.style.top = `${r.top + Math.min(r.height / 2, 80)}px`;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (t.style.opacity = '0'), 900);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.on || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const code = e.code;
    if (code !== 'Period' && code !== 'Comma' && code !== 'Digit0' && code !== 'KeyP') return;
    const el = e.target as HTMLElement | null;
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
    const v = this.target();
    if (!v) return;
    e.preventDefault();
    e.stopPropagation();
    if (code === 'KeyP') void this.pip(v);
    else if (code === 'Digit0') this.setRate(v, 1);
    else this.setRate(v, v.playbackRate + (code === 'Period' ? STEP : -STEP));
  }
}

if (/^https?:$/.test(location.protocol)) void new VideoTools().init();
