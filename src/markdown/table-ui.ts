/**
 * 表格的交互层（照 fixcode-h/agent-panel 的 md-table-layer.tsx、MdTableDialog.tsx，去掉 React）：
 * 悬停工具条（复制）、复制菜单（TSV / Markdown）。表格直接整张显示在页面上，不做全屏弹窗（用户 2026-12-06）。
 * 渲染出的 HTML 经过清洗不能带按钮，工具条在这里补上。
 */
import { placeTools, sortByHeader, tableMarkdown, tableRows, toTsv } from './table';

// lucide 的图标（copy、clipboard-copy、file-code-2）
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ICON = {
  copy: svg('<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'),
  tsv: svg('<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><path d="M16 4h2a2 2 0 0 1 2 2v4"/><path d="M21 14H11"/><path d="m15 10-4 4 4 4"/>'),
  md: svg('<path d="M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m5 12-3 3 3 3"/><path d="m9 18 3-3-3-3"/>'),
};

export type Toast = (text: string) => void;

const copy = (text: string, toast: Toast) =>
  navigator.clipboard.writeText(text).then(
    () => toast('已复制'),
    () => toast('复制失败'),
  );

/** 渲染后调用：给每个表格补工具条，量一下窄表格的工具条放哪 */
export function decorateTables(root: HTMLElement): void {
  const boxes = root.querySelectorAll<HTMLElement>('.md-table');
  for (const box of boxes) {
    if (box.querySelector(':scope > .md-table-tools')) continue;
    const tools = document.createElement('span');
    tools.className = 'md-table-tools';
    tools.innerHTML =
      `<button type="button" class="md-copy" data-table="copy" aria-haspopup="menu" title="复制表格" aria-label="复制表格">${ICON.copy}</button>`;
    box.prepend(tools);
  }
  if (boxes.length) placeTools(root);
}

let menu: HTMLElement | null = null;
function closeMenu(): void {
  menu?.remove();
  menu = null;
  document.querySelector('.md-table-tools[data-open]')?.removeAttribute('data-open');
}

/** 正文里表格上的点击：处理了返回 true */
export function onTableClick(e: MouseEvent, toast: Toast): boolean {
  const el = e.target as HTMLElement;
  const box = el.closest<HTMLElement>('.md-table');
  const table = box?.querySelector('table');
  if (!box || !table) return false;
  const btn = el.closest<HTMLElement>('[data-table]');
  if (btn?.dataset.table === 'copy') {
    openMenu(btn, box, table, toast);
    return true;
  }
  // 表头里的链接照常点开
  const th = el.closest('th');
  if (th && !el.closest('a, button')) {
    sortByHeader(th);
    return true;
  }
  return false;
}

/** 复制菜单：两项，图标 + 名称 + 一行说明，出在按钮下面 */
function openMenu(btn: HTMLElement, box: HTMLElement, table: HTMLTableElement, toast: Toast): void {
  closeMenu();
  const app = box.closest('.md-app') ?? document.body;
  const m = document.createElement('div');
  m.className = 'md-menu';
  m.setAttribute('role', 'menu');
  m.innerHTML =
    `<button type="button" role="menuitem" data-k="tsv">${ICON.tsv}<span><b>复制成 TSV</b><small>粘进 Excel、WPS 正好一格一格</small></span></button>` +
    `<button type="button" role="menuitem" data-k="md">${ICON.md}<span><b>复制成 Markdown</b><small>按现在的排序，格子里的写法原样保留</small></span></button>`;
  const r = btn.getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 268))}px`;
  m.style.top = `${r.bottom + 4}px`;
  app.appendChild(m);
  menu = m;
  btn.closest('.md-table-tools')?.setAttribute('data-open', '');
  m.addEventListener('click', (ev) => {
    const k = (ev.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k;
    if (!k) return;
    void copy(k === 'tsv' ? toTsv(tableRows(table)) : tableMarkdown(box, table), toast);
    closeMenu();
  });
  (m.querySelector('button') as HTMLButtonElement).focus();
  const off = (ev: Event) => {
    if (ev instanceof KeyboardEvent && ev.key !== 'Escape') return;
    if (ev.type === 'pointerdown' && m.contains(ev.target as Node)) return;
    closeMenu();
    removeEventListener('pointerdown', off, true);
    removeEventListener('keydown', off, true);
    removeEventListener('scroll', off, true);
  };
  addEventListener('pointerdown', off, true);
  addEventListener('keydown', off, true);
  addEventListener('scroll', off, true);
}
