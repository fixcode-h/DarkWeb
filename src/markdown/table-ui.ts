/**
 * 表格的交互层（照 fixcode-h/agent-panel 的 md-table-layer.tsx、MdTableDialog.tsx，去掉 React）：
 * 悬停工具条（复制、全屏）、复制菜单（TSV / Markdown）、全屏弹窗（查找筛选、点表头排序、复制看到的样子）。
 * 渲染出的 HTML 经过清洗不能带按钮，工具条在这里补上。
 */
import { compareCells, placeTools, reorderMarkdown, sortByHeader, tableMarkdown, tableRows, toTsv } from './table';

// lucide 的图标（copy、maximize-2、clipboard-copy、file-code-2、table-2、search、x）
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ICON = {
  copy: svg('<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'),
  full: svg('<path d="M15 3h6v6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/><path d="M9 21H3v-6"/>'),
  tsv: svg('<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><path d="M16 4h2a2 2 0 0 1 2 2v4"/><path d="M21 14H11"/><path d="m15 10-4 4 4 4"/>'),
  md: svg('<path d="M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m5 12-3 3 3 3"/><path d="m9 18 3-3-3-3"/>'),
  table: svg('<path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18"/>'),
  search: svg('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>'),
  x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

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
      `<button type="button" class="md-copy" data-table="copy" aria-haspopup="menu" title="复制表格" aria-label="复制表格">${ICON.copy}</button>` +
      `<button type="button" class="md-copy" data-table="full" title="全屏查看，能查找、排序" aria-label="全屏查看，能查找、排序">${ICON.full}</button>`;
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
  if (btn?.dataset.table === 'full') {
    openFull(box, table, toast);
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

/**
 * 全屏看表格：表头钉住、能查找（只留含关键字的行，命中的字标出来）、点表头排序；复制按筛选、排序后的样子。只是看，不改原文
 */
function openFull(box: HTMLElement, src: HTMLTableElement, toast: Toast): void {
  const rows = tableRows(src, true);
  const head = rows[0];
  const data = rows.slice(1);
  const aligns = [...(src.tHead?.rows[0]?.cells ?? [])].map((c) => c.getAttribute('align') ?? '');
  const raw = box.dataset.src ?? '';
  let query = '';
  let sort: { col: number; desc: boolean } | null = null;
  let order = data.map((_, i) => i);

  const app = box.closest('.md-app') ?? document.body;
  const wrap = document.createElement('div');
  wrap.className = 'md-tfull';
  wrap.innerHTML = `
    <div class="md-tfull-box md-body" role="dialog" aria-modal="true" aria-label="表格">
      <header class="md-tfull-head">
        <span class="md-tfull-icon">${ICON.table}</span><b>表格</b><span class="md-tfull-meta"></span>
        <span class="md-tfull-acts">
          <button type="button" class="md-copy" data-k="find" title="在表格中查找（Ctrl+F）" aria-label="在表格中查找">${ICON.search}</button>
          <button type="button" class="md-copy" data-k="tsv" title="复制成 TSV（能直接粘进 Excel）" aria-label="复制成 TSV">${ICON.tsv}</button>
          <button type="button" class="md-copy" data-k="md" title="复制成 Markdown" aria-label="复制成 Markdown">${ICON.md}</button>
          <span class="md-tfull-sep"></span>
          <button type="button" class="md-copy" data-k="close" title="关闭（Esc）" aria-label="关闭">${ICON.x}</button>
        </span>
      </header>
      <div class="md-tfull-find" hidden>${ICON.search}<input type="search" placeholder="查找…" spellcheck="false"><span></span></div>
      <div class="md-tfull-scroll"><div class="md-table"><table><thead><tr></tr></thead><tbody></tbody></table></div></div>
    </div>`;
  const panel = wrap.firstElementChild as HTMLElement;
  // 正文字号（--md-base）写在正文元素上，弹窗里照搬一份
  panel.style.cssText = box.closest<HTMLElement>('.md-body')?.style.cssText ?? '';
  const meta = wrap.querySelector<HTMLElement>('.md-tfull-meta')!;
  const find = wrap.querySelector<HTMLElement>('.md-tfull-find')!;
  const input = find.querySelector('input')!;
  const count = find.querySelector('span')!;
  const tr = wrap.querySelector('thead tr')!;
  const tbody = wrap.querySelector('tbody')!;
  tr.innerHTML = head.map((h, i) => `<th${aligns[i] ? ` align="${aligns[i]}"` : ''} data-col="${i}">${escape(h)}</th>`).join('');

  const mark = (text: string) => {
    const s = escape(text);
    if (!query) return s;
    const q = escape(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return s.replace(new RegExp(q, 'gi'), (m) => `<mark>${m}</mark>`);
  };
  const draw = () => {
    const q = query.toLowerCase();
    order = data.map((_, i) => i).filter((i) => !q || data[i].some((c) => c.toLowerCase().includes(q)));
    if (sort) {
      const { col, desc } = sort;
      order.sort((a, b) => compareCells(data[a][col] ?? '', data[b][col] ?? '', desc) || a - b);
    }
    tbody.innerHTML = order
      .map((i) => `<tr>${head.map((_, c) => `<td${aligns[c] ? ` align="${aligns[c]}"` : ''}>${mark(data[i][c] ?? '')}</td>`).join('')}</tr>`)
      .join('');
    for (const th of tr.children as HTMLCollectionOf<HTMLElement>) {
      const on = sort && Number(th.dataset.col) === sort.col;
      if (on) th.dataset.sort = sort!.desc ? 'desc' : 'asc';
      else delete th.dataset.sort;
    }
    const n = data.length;
    meta.textContent = order.length !== n ? `${order.length} / ${n} 行 · ${head.length} 列` : `${n} 行 · ${head.length} 列`;
    count.textContent = query ? (order.length ? `${order.length} 行` : '没有匹配') : '';
  };
  draw();

  const close = () => {
    wrap.remove();
    removeEventListener('keydown', onKey, true);
  };
  const showFind = () => {
    find.hidden = false;
    input.focus();
    input.select();
  };
  const onKey = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      e.stopPropagation();
      showFind();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      // 查找框开着时 Esc 先关查找框
      if (!find.hidden) {
        find.hidden = true;
        query = input.value = '';
        draw();
      } else close();
    }
  };
  addEventListener('keydown', onKey, true);
  input.addEventListener('input', () => {
    query = input.value.trim();
    draw();
  });
  wrap.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t === wrap) return close();
    const th = t.closest<HTMLElement>('th[data-col]');
    if (th) {
      const col = Number(th.dataset.col);
      // 和正文一样：没排 → 升序 → 降序 → 原顺序
      sort = sort?.col !== col ? { col, desc: false } : !sort.desc ? { col, desc: true } : null;
      return draw();
    }
    const k = t.closest<HTMLElement>('[data-k]')?.dataset.k;
    if (k === 'close') close();
    else if (k === 'find') showFind();
    else if (k === 'tsv') void copy(toTsv([head, ...order.map((i) => data[i])]), toast);
    else if (k === 'md') void copy(reorderMarkdown(raw, order), toast);
  });
  app.appendChild(wrap);
  panel.querySelector<HTMLButtonElement>('[data-k="close"]')?.focus();
}

