/**
 * ```diff 代码块的画法（照 fixcode-h/agent-panel 的 web/src/lib/diff-html.ts）：一列行号（加的行和上下文写改后的行号，
 * 删的行写改前的），一列 +/− 记号，然后是去掉开头记号的代码；加的行绿底、删的行红底；不画 `@@ … @@` 段头，
 * 段与段之间是一条「⋯ 第 n 行」的浅底窄行；信息串里给了 file= 就按它的语言着色。行号和记号选不中，复制只带原文。
 */
import type { HLJSApi } from 'highlight.js';

export interface DiffRow {
  kind: 'add' | 'del' | 'ctx' | 'hunk' | 'note';
  text: string;
  /** 这一行显示的行号：加的行、上下文是改后的，删的行是改前的 */
  n?: number;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** 文件头：不显示 */
const HEAD = /^(diff --git |index |--- |\+\+\+ |new file mode|deleted file mode|similarity |rename (from|to) |old mode|new mode|Binary files )/;

/** unified diff 拆成行。碰到不认识的行（不是 +/−/空格开头）返回 null：夹着别的文字，照普通代码块画 */
export function parseDiff(text: string): DiffRow[] | null {
  const out: DiffRow[] = [];
  let a = 0;
  let b = 0;
  let numbered = false;
  for (const l of text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')) {
    if (HEAD.test(l)) continue;
    if (l.startsWith('\\')) {
      out.push({ kind: 'note', text: l.replace(/^\\\s*/, '') });
      continue;
    }
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(l);
    if (h) {
      a = Number(h[1]);
      b = Number(h[2]);
      numbered = true;
      out.push({ kind: 'hunk', text: h[3].trim(), n: b || a });
      continue;
    }
    if (l.startsWith('@@')) {
      numbered = false;
      out.push({ kind: 'hunk', text: '' });
      continue;
    }
    const c = l[0];
    if (c === '+') out.push({ kind: 'add', text: l.slice(1), n: numbered ? b++ : undefined });
    else if (c === '-') out.push({ kind: 'del', text: l.slice(1), n: numbered ? a++ : undefined });
    else if (c === ' ' || l === '') {
      out.push({ kind: 'ctx', text: l.slice(1), n: numbered ? b : undefined });
      if (numbered) {
        a++;
        b++;
      }
    } else return null;
  }
  return out.some((r) => r.kind === 'add' || r.kind === 'del' || r.kind === 'ctx') ? out : null;
}

/** 高亮后的 HTML 按行切开：跨行的 span 在行尾关上、下一行开头重新打开 */
function splitHtml(html: string): string[] {
  const lines: string[] = [];
  const open: string[] = [];
  let cur = '';
  for (const [s] of html.matchAll(/<span[^>]*>|<\/span>|\n|[^<\n]+|</g)) {
    if (s === '\n') {
      lines.push(cur + '</span>'.repeat(open.length));
      cur = open.join('');
      continue;
    }
    if (s === '</span>') open.pop();
    else if (s.startsWith('<span')) open.push(s);
    cur += s;
  }
  lines.push(cur);
  return lines;
}

/** 着色最多这么多字：再长的整段按纯文本画 */
const HL_MAX = 200_000;

/** 画出行（不含外框）；lang 是能着色的语言名（没有就是纯文本） */
export function diffRowsHtml(rows: DiffRow[], hl: HLJSApi | null, lang: string): string {
  const code = rows.filter((r) => r.kind === 'add' || r.kind === 'del' || r.kind === 'ctx');
  let html = code.map((r) => escape(r.text));
  const joined = code.map((r) => r.text).join('\n');
  if (hl && lang && joined.length < HL_MAX)
    try {
      const lines = splitHtml(hl.highlight(joined, { language: lang, ignoreIllegals: true }).value);
      if (lines.length === code.length) html = lines;
    } catch {
      // 高亮失败就显示原文
    }
  const numbered = rows.some((r) => r.n !== undefined && r.kind !== 'hunk');
  let k = 0;
  return rows
    .map((r, i) => {
      if (r.kind === 'hunk') {
        // 从第 1 行开始的第一段前面没省略什么，不画分隔
        if (i === 0 && (r.n ?? 1) <= 1) return '';
        const at = r.n ? ` 第 ${r.n} 行` : '';
        const ctx = r.text ? `<span class="cdiff-ctx">${escape(r.text)}</span>` : '';
        return `<div class="cdiff-row cdiff-hunk" aria-hidden="true">⋯${at}${ctx}</div>`;
      }
      if (r.kind === 'note') return `<div class="cdiff-row cdiff-note">${escape(r.text)}</div>`;
      const sign = r.kind === 'add' ? '+' : r.kind === 'del' ? '−' : '';
      const num = numbered ? `<span class="cdiff-n" aria-hidden="true">${r.n ?? ''}</span>` : '';
      return `<div class="cdiff-row cdiff-${r.kind}">${num}<span class="cdiff-s" aria-hidden="true">${sign}</span><span class="cdiff-c">${html[k++] || ' '}</span></div>`;
    })
    .filter(Boolean)
    .join('');
}

/**
 * Markdown 里的 ```diff 代码块：认不出是 unified diff 返回 null，调用方照普通代码块画。
 * 顶栏（文件名、增删数、折行、复制）由页面按 data-* 补上（blocks.ts）
 */
export function markdownDiff(text: string, info: string, hl: HLJSApi, line: string): string | null {
  const rows = parseDiff(text);
  if (!rows) return null;
  let file = '';
  try {
    file = decodeURIComponent(/(?:^|\s)file=(\S+)/.exec(info)?.[1] ?? '');
  } catch {
    /* 写坏了就当没有 */
  }
  const ext = /\.([\w+-]+)$/.exec(file)?.[1]?.toLowerCase() ?? '';
  const lang = ext && hl.getLanguage(ext) ? ext : '';
  const add = rows.filter((r) => r.kind === 'add').length;
  const del = rows.filter((r) => r.kind === 'del').length;
  const name = file ? (file.split('/').at(-1) ?? file) : 'diff';
  const title = file ? ` title="${escape(file)}"` : '';
  return `<div class="md-code md-diff"${line} data-lang="${escape(name)}" data-lines="0" data-add="${add}" data-del="${del}" data-src="${escape(text)}"${title}><div class="cdiff"><div class="cdiff-in">${diffRowsHtml(rows, hl, lang)}</div></div></div>\n`;
}
