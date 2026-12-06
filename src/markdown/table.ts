/**
 * Markdown 表格（照 fixcode-h/agent-panel 的 web/src/lib/markdown/table.ts）：外面包一层 .md-table，放悬停工具条
 * （复制成 TSV / Markdown、全屏看），点表头按这一列排序（只改显示，不动原文）；短列不折行。
 * 前面是纯函数（单测在 test/unit/markdown-table.test.ts），后面几个直接动页面上的表格。
 */

/** 一格文字的显示宽度：中日韩和全角字符算 2 */
const textWidth = (s: string) => {
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1;
  return w;
};
/** 每格（含表头）显示宽度都不超过这么多的列算「短列」：编号、状态、版本号这类 */
export const NARROW_WIDTH = 10;

/** 哪几列是短列：表格挤窄时浏览器会把每列都压到能折的最窄，编号列的 Q10 被折成 Q1 / 0。短列标 data-nw 不折行 */
export function narrowColumns(rows: string[][]): boolean[] {
  const cols = Math.max(0, ...rows.map((r) => r.length));
  return Array.from({ length: cols }, (_, i) => rows.every((r) => textWidth((r[i] ?? '').trim()) <= NARROW_WIDTH));
}

/** 一行行的格子写成 TSV：粘进 Excel / WPS 正好一格一格；格子里有制表符、换行、引号的加引号（和 Excel 复制出来的一样） */
export const toTsv = (rows: string[][]) =>
  rows.map((r) => r.map((c) => (/[\t\n\r"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join('\t')).join('\n');

/**
 * 按显示顺序重排 Markdown 原文的各行：GFM 表格一行就是一行字，第 1 行表头、第 2 行对齐行，后面是数据行。
 * order 是数据行原来的序号；原文行数对不上时原样返回。行首的缩进（列表里的表格）去掉
 */
export function reorderMarkdown(raw: string, order: number[]): string {
  const lines = raw
    .replace(/\s+$/, '')
    .split(/\r?\n/)
    .map((l) => l.trimStart());
  if (lines.length !== order.length + 2) return lines.join('\n');
  return [lines[0], lines[1], ...order.map((i) => lines[i + 2])].join('\n');
}

/** 排序用的值：数字常带千分位、百分号、货币符号、单位（1,234、45%、¥12、300ms），去掉这些再比 */
export function sortKey(text: string): string {
  const s = text.trim();
  const m = /^[~≈±+]?[$¥€£]?\s*(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*(%|[a-zA-Z]{1,3}|[一-鿿]{1,2})?$/.exec(s);
  return m ? m[1].replace(/,/g, '') : s;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** 两格比大小：都是数字按大小，否则按自然顺序；空格子总在最后 */
export function compareCells(a: string, b: string, desc: boolean): number {
  const ka = sortKey(a);
  const kb = sortKey(b);
  if (!ka || !kb) return !ka && !kb ? 0 : !ka ? 1 : -1;
  const na = Number(ka);
  const nb = Number(kb);
  const r = !isNaN(na) && !isNaN(nb) ? na - nb : collator.compare(ka, kb);
  return desc ? -r : r;
}

/** 按某一列排序后的数据行顺序（原来的序号）；desc 为 undefined 时是原顺序。排序稳定 */
export function sortedOrder(cells: string[], desc: boolean | undefined): number[] {
  const idx = cells.map((_, i) => i);
  if (desc === undefined) return idx;
  return idx.sort((a, b) => compareCells(cells[a], cells[b], desc) || a - b);
}

// ---- 下面直接动页面上的表格 ----

/** 格子里的字：<br> 换成换行（innerText 按排版取），没排版时退回 textContent */
export const cellText = (el: HTMLTableCellElement | undefined) => ((el?.isConnected && el.innerText) || el?.textContent || '').trim();

/** 数据行按原来的顺序：第一次排序时给每行记下原来的序号 */
function bodyRows(table: HTMLTableElement): HTMLTableRowElement[] {
  const trs = [...(table.tBodies[0]?.rows ?? [])];
  trs.forEach((tr, i) => (tr.dataset.i ??= String(i)));
  return trs;
}
const indexOf = (tr: HTMLTableRowElement) => Number(tr.dataset.i ?? 0);

/** 表格现在显示的样子：表头一行 + 数据行（按当前排序）。original：按原文的顺序 */
export function tableRows(table: HTMLTableElement, original = false): string[][] {
  const head = [...(table.tHead?.rows[0]?.cells ?? [])].map(cellText);
  let rows = bodyRows(table);
  if (original) rows = rows.sort((a, b) => indexOf(a) - indexOf(b));
  return [head, ...rows.map((tr) => [...tr.cells].map(cellText))];
}

/** 复制成 Markdown：原文按当前显示顺序重排（保留格子里的行内代码、加粗这些写法） */
export function tableMarkdown(box: HTMLElement, table: HTMLTableElement): string {
  return reorderMarkdown(box.dataset.src ?? '', bodyRows(table).map(indexOf));
}

/** 点表头：没排 → 升序 → 降序 → 回到原顺序。只重排页面上的行，原文不动 */
export function sortByHeader(th: HTMLTableCellElement): void {
  const table = th.closest('table');
  const body = table?.tBodies[0];
  if (!table || !body) return;
  const now = th.dataset.sort;
  const next = now === undefined ? 'asc' : now === 'asc' ? 'desc' : undefined;
  for (const h of table.tHead?.rows[0]?.cells ?? []) {
    delete h.dataset.sort;
    h.removeAttribute('aria-sort');
  }
  const rows = bodyRows(table).sort((a, b) => indexOf(a) - indexOf(b));
  const order = sortedOrder(
    rows.map((tr) => cellText(tr.cells[th.cellIndex])),
    next === undefined ? undefined : next === 'desc',
  );
  if (next) {
    th.dataset.sort = next;
    th.setAttribute('aria-sort', next === 'asc' ? 'ascending' : 'descending');
  }
  body.append(...order.map((i) => rows[i]));
}

/** 工具条放到表格右边外面要的宽度（两个图标 + 间距） */
const TOOLS_ROOM = 72;

/** 窄表格（右边还有空）：工具条挪到表格右边外面，不压最后一列的表头；宽到占满一行的才浮在右上角 */
export function placeTools(root: HTMLElement): void {
  for (const box of root.querySelectorAll<HTMLElement>('.md-table')) {
    const room = (box.parentElement?.clientWidth ?? 0) - box.offsetWidth;
    box.toggleAttribute('data-roomy', room >= TOOLS_ROOM);
  }
}
