/**
 * 弹窗里的“工具”卡片：截图（选区 / 整页 / 可见区域）、阅读模式、存为 Markdown、当前网址二维码。
 * 都是点一下就用、一次一用的功能；点了截图、阅读模式这类要操作页面的，先关掉弹窗。
 */
import { drawQr } from '../qr/encode';

const slot = document.getElementById('toolsSlot');

const ICONS = {
  region: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 5V3a1 1 0 0 1 1-1h2M11 2h2a1 1 0 0 1 1 1v2M14 11v2a1 1 0 0 1-1 1h-2M5 14H3a1 1 0 0 1-1-1v-2"/><rect x="5.5" y="5.5" width="5" height="5" rx=".5"/></svg>',
  full: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="3.5" y="1.5" width="9" height="13" rx="1.5"/><path d="M6 5h4M6 8h4M6 11h2"/></svg>',
  visible: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="3" width="13" height="10" rx="1.5"/><path d="M1.5 6h13"/></svg>',
  reader: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 4c-1.5-1.3-3.5-1.5-6-1.2v9.7c2.5-.3 4.5-.1 6 1.2 1.5-1.3 3.5-1.5 6-1.2V2.8c-2.5-.3-4.5-.1-6 1.2zM8 4v9.7"/></svg>',
  md: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="3.5" width="13" height="9" rx="1.5"/><path d="M4 10.5v-5l2 2.2 2-2.2v5M11 5.5v5M9.5 9l1.5 1.5L12.5 9"/></svg>',
  qr: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="2" width="4.5" height="4.5" rx=".5"/><rect x="9.5" y="2" width="4.5" height="4.5" rx=".5"/><rect x="2" y="9.5" width="4.5" height="4.5" rx=".5"/><path d="M9.5 9.5h2v2M14 9.5v.01M9.5 14h.01M12 14h2v-2"/></svg>',
};

const TOOLS: Array<[keyof typeof ICONS, string, string]> = [
  ['region', '选区截图', '拖动鼠标选一块区域截图（快捷键可在浏览器的扩展快捷键里设置）'],
  ['full', '整页截图', '自动滚动整页，拼成一张长图'],
  ['visible', '可见区域', '截当前看到的部分'],
  ['reader', '阅读模式', '只留正文重新排版'],
  ['md', '存为 Markdown', '抽出正文转成 Markdown，在编辑器里打开，可修改后保存'],
  ['qr', '二维码', '当前网址的二维码，手机扫一扫打开'],
];

async function mount(): Promise<void> {
  if (!slot) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabId = tab?.id;
  const ok = tabId !== undefined && !!tab.url && /^https?:/.test(tab.url);
  const card = document.createElement('section');
  card.className = 'card tools';
  card.innerHTML = `<h2>工具</h2><div class="tool-grid"></div><div class="qr-box" hidden><canvas></canvas><div class="qr-url hint" data-no-i18n></div><button type="button" class="qr-dl">下载图片</button></div><div class="hint err" hidden></div>`;
  const grid = card.querySelector('.tool-grid')!;
  for (const [act, label, title] of TOOLS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.act = act;
    b.title = title;
    b.disabled = !ok;
    b.innerHTML = `${ICONS[act]}<span></span>`;
    b.querySelector('span')!.textContent = label;
    grid.append(b);
  }
  const err = card.querySelector('.err') as HTMLElement;
  const qrBox = card.querySelector('.qr-box') as HTMLElement;
  card.querySelector('.qr-dl')!.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = card.querySelector('canvas')!.toDataURL('image/png');
    a.download = 'qrcode.png';
    a.click();
  });
  grid.addEventListener('click', async (e) => {
    const act = (e.target as Element).closest<HTMLElement>('button[data-act]')?.dataset.act;
    if (!act || tabId === undefined || !tab.url) return;
    if (act === 'qr') {
      const show = qrBox.hidden;
      qrBox.hidden = !show;
      grid.querySelector('[data-act="qr"]')!.classList.toggle('on', show);
      if (show) {
        card.querySelector('.qr-url')!.textContent = tab.url;
        drawQr(card.querySelector('canvas')!, tab.url, 180);
      }
      return;
    }
    if (act === 'reader') {
      void chrome.runtime.sendMessage({ type: 'enh:run', tool: 'reader', tabId });
      window.close();
      return;
    }
    if (act === 'md') {
      void chrome.runtime.sendMessage({ type: 'md:save-page', tabId });
      window.close();
      return;
    }
    // 截图：可见区域直接截（弹窗不会被截进去）；选区要在页面上拖，先关弹窗
    const mode = act;
    if (mode !== 'visible') {
      void chrome.runtime.sendMessage({ type: 'shot:take', tabId, mode });
      window.close();
      return;
    }
    const res = (await chrome.runtime.sendMessage({ type: 'shot:take', tabId, mode })) as { ok: boolean; error?: string } | undefined;
    if (res?.ok) window.close();
    else {
      err.hidden = false;
      err.textContent = `截图失败：${res?.error ?? ''}`;
    }
  });
  slot.replaceWith(card);
}

void mount();
