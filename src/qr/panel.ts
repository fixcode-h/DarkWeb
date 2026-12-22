/**
 * 页面右上角的二维码面板（按需注入）：显示识别出的内容（复制、打开链接），或显示生成的二维码（下载图片）。
 * 放在 Shadow DOM 里，配色同划词翻译卡片；Esc 或点关闭收起。
 */
import { localizeRoot } from '../i18n/content';
import { drawQr } from './encode';
import type { QrShow } from './background';

const CSS = `
:host { all: initial; }
.card {
  --pop: #262626; --fg: #ececec; --muted: #c6c6c6; --subtle: #9c9c9c; --field: rgb(255 255 255 / .06);
  --edge: rgb(255 255 255 / .1); --hover: rgb(255 255 255 / .07); --active: rgb(255 255 255 / .11);
  --accent: #257de0; --danger: #f07a7a;
  --shadow-pop: 0 8px 24px rgb(0 0 0 / .32), 0 2px 6px rgb(0 0 0 / .2);
  position: fixed; top: 16px; right: 16px; z-index: 2147483647; box-sizing: border-box; width: 300px;
  background: var(--pop); color: var(--fg); border: 1px solid var(--edge); border-radius: 10px; box-shadow: var(--shadow-pop);
  font: 13px/1.5 system-ui, -apple-system, "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif; color-scheme: dark;
  animation: pop 120ms cubic-bezier(.32, .72, 0, 1);
}
@media (prefers-color-scheme: light) {
  .card { --pop: #fff; --fg: #191919; --muted: #404040; --subtle: #666; --field: rgb(0 0 0 / .04);
    --edge: rgb(0 0 0 / .1); --hover: rgb(0 0 0 / .05); --active: rgb(0 0 0 / .09); --danger: #c43c3c;
    --shadow-pop: 0 8px 24px rgb(0 0 0 / .12), 0 2px 6px rgb(0 0 0 / .08); color-scheme: light; }
}
@keyframes pop { from { opacity: 0; transform: scale(.96); } }
.head { display: flex; align-items: center; padding: 8px 8px 0 12px; color: var(--subtle); font-size: 12px; }
.head span { flex: 1; }
.x { all: unset; cursor: pointer; width: 26px; height: 26px; border-radius: 7px; display: grid; place-items: center; color: var(--subtle); }
.x:hover, .x:focus-visible { background: var(--hover); color: var(--fg); }
.x svg { width: 14px; height: 14px; }
.body { padding: 6px 12px 12px; }
.text { max-height: 180px; overflow: auto; padding: 8px 10px; border-radius: 7px; background: var(--field);
  white-space: pre-wrap; word-break: break-all; -webkit-user-select: text; user-select: text; }
.err { color: var(--danger); }
.qr { display: grid; place-items: center; padding: 4px 0 10px; }
.qr canvas { border-radius: 7px; }
.url { color: var(--subtle); font-size: 12px; word-break: break-all; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.row { display: flex; gap: 6px; justify-content: flex-end; margin-top: 10px; }
.row button { all: unset; cursor: pointer; height: 28px; padding: 0 12px; border-radius: 7px; background: var(--hover); color: var(--fg); font-weight: 500; }
.row button:hover, .row button:focus-visible { background: var(--active); }
.row button.primary { background: var(--fg); color: var(--pop); }
@media (prefers-reduced-motion: reduce) { .card { animation: none; } }
@media print { .card { display: none; } }
`;
const ICON_CLOSE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

let host: HTMLElement | null = null;

function close(): void {
  host?.remove();
  host = null;
  document.removeEventListener('keydown', onKey, true);
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') close();
}

function button(text: string, onClick: (b: HTMLButtonElement) => void, primary = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  if (primary) b.className = 'primary';
  b.addEventListener('click', () => onClick(b));
  return b;
}

async function copy(text: string, b: HTMLButtonElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    b.textContent = '已复制';
  } catch {
    b.textContent = '复制失败';
  }
}

function show(msg: QrShow): void {
  close();
  host = document.createElement('drak-qr-panel');
  host.setAttribute('translate', 'no');
  const root = host.attachShadow({ mode: 'open' });
  localizeRoot(root);
  root.innerHTML = `<style>${CSS}</style><div class="card" role="dialog"><div class="head"><span></span><button class="x" type="button" title="关闭（Esc）">${ICON_CLOSE}</button></div><div class="body"></div></div>`;
  const card = root.querySelector('.card') as HTMLElement;
  const head = root.querySelector('.head span') as HTMLElement;
  const body = root.querySelector('.body') as HTMLElement;
  root.querySelector('.x')!.addEventListener('click', close);
  const row = document.createElement('div');
  row.className = 'row';

  if (msg.mode === 'scan') {
    head.textContent = '二维码内容';
    card.setAttribute('aria-label', '二维码内容');
    const box = document.createElement('div');
    if (msg.text === null) {
      box.className = 'err';
      box.textContent = '没有识别到二维码。图片太小或太模糊时，可以把图片放大后再试。';
      body.append(box);
    } else {
      const text = msg.text;
      box.className = 'text';
      box.setAttribute('data-no-i18n', '');
      box.textContent = text;
      row.append(button('复制', (b) => void copy(text, b), !/^https?:\/\//i.test(text)));
      if (/^https?:\/\//i.test(text)) row.append(button('打开链接', () => window.open(text, '_blank', 'noopener'), true));
      body.append(box, row);
    }
  } else {
    head.textContent = '二维码';
    card.setAttribute('aria-label', '二维码');
    const wrap = document.createElement('div');
    wrap.className = 'qr';
    const canvas = document.createElement('canvas');
    wrap.append(canvas);
    const url = document.createElement('div');
    url.className = 'url';
    url.setAttribute('data-no-i18n', '');
    url.textContent = msg.text;
    if (!drawQr(canvas, msg.text, 200)) {
      wrap.className = 'err';
      wrap.textContent = '内容太长，生成不了二维码。';
      body.append(wrap, url);
    } else {
      row.append(
        button('复制网址', (b) => void copy(msg.text, b)),
        button(
          '下载图片',
          () => {
            const a = document.createElement('a');
            a.href = canvas.toDataURL('image/png');
            a.download = 'qrcode.png';
            a.click();
          },
          true,
        ),
      );
      body.append(wrap, url, row);
    }
  }
  document.documentElement.appendChild(host);
  document.addEventListener('keydown', onKey, true);
}

const w = window as unknown as { __drakQr?: boolean };
if (!w.__drakQr) {
  w.__drakQr = true;
  chrome.runtime.onMessage.addListener((msg: QrShow) => {
    if (msg?.type === 'qr:show') show(msg);
    return false;
  });
}
