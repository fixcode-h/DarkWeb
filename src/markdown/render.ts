/**
 * Markdown → HTML（GFM：表格、任务列表、删除线、脚注、自动链接、代码高亮）。
 * 这里只产出 HTML 字符串，不碰 DOM；放进页面前还要经过 sanitize.ts 清洗。
 * 块级元素都带 data-line（源码起始行，从 0 起），分栏时用来对齐滚动位置。
 */
import MarkdownIt, { type PluginSimple } from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import footnote from 'markdown-it-footnote';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import lua from 'highlight.js/lib/languages/lua';
import markdown from 'highlight.js/lib/languages/markdown';
import php from 'highlight.js/lib/languages/php';
import plaintext from 'highlight.js/lib/languages/plaintext';
import powershell from 'highlight.js/lib/languages/powershell';
import python from 'highlight.js/lib/languages/python';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import scss from 'highlight.js/lib/languages/scss';
import shell from 'highlight.js/lib/languages/shell';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { mathPlugin } from './math';
import { markdownDiff } from './diff';
import { narrowColumns } from './table';

const LANGS = { bash, c, cpp, csharp, css, diff, dockerfile, go, ini, java, javascript, json, kotlin, lua, markdown, php, plaintext, powershell, python, ruby, rust, scss, shell, sql, swift, typescript, xml, yaml };
for (const [name, lang] of Object.entries(LANGS)) hljs.registerLanguage(name, lang);
hljs.registerAliases(['sh', 'zsh', 'console'], { languageName: 'bash' });
hljs.registerAliases(['html', 'vue', 'svg'], { languageName: 'xml' });
hljs.registerAliases(['toml'], { languageName: 'ini' });
hljs.registerAliases(['text', 'txt'], { languageName: 'plaintext' });

export interface Heading {
  level: number;
  text: string;
  id: string;
  /** 源码行号，从 0 起 */
  line: number;
}

export interface Rendered {
  html: string;
  headings: Heading[];
  /** 正文字数：中日韩按字计、其他按词计 */
  words: number;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** 标题锚点，规则接近 GitHub：小写、去标点、空白换成连字符，中文原样保留 */
export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

export function countWords(text: string): number {
  const cjk = text.match(/[぀-ヿ㐀-鿿豈-﫿가-힯]/g)?.length ?? 0;
  const rest = text.replace(/[぀-ヿ㐀-鿿豈-﫿가-힯]/g, ' ').match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  return cjk + rest;
}

const TASK_RE = /^\[([ xX])\]\s/;

/**
 * 高亮后的 HTML 按行切开，每行包一个 .md-ln（行号是它的 ::before，复制时不带）。高亮的 span 可能跨行，
 * 切开时在行尾把开着的 span 关掉、下一行开头再原样打开。照搬 agent-panel 的 workflow-doc.ts。
 */
export function lineSpans(html: string, diff = false): { html: string; count: number } {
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
  if (lines.length > 1 && !lines[lines.length - 1].replace(/<[^>]*>/g, '')) lines.pop();
  const out = lines.map((l) => {
    let cls = 'md-ln';
    if (diff) {
      const text = l.replace(/<[^>]*>/g, '');
      if (/^\+(?!\+\+ )/.test(text)) cls += ' md-add';
      else if (/^-(?!-- )/.test(text)) cls += ' md-del';
    }
    return `<span class="${cls}">${l}</span>`;
  });
  return { html: out.join('\n'), count: out.length };
}

/** > [!NOTE] 这类提示块（GitHub 写法）的标题 */
export const ALERTS: Record<string, string> = { note: '说明', tip: '提示', important: '重要', warning: '注意', caution: '警告' };
const ALERT_RE = /^\[!(note|tip|important|warning|caution)\]\s*/i;

function createMd(): MarkdownIt {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: false });
  md.use(footnote as unknown as PluginSimple);
  md.use(mathPlugin);
  md.enable(['strikethrough', 'table']);

  // 块级开标签带上源码行号（文档块里嵌套渲染的不带：行号对不上外面的源码）
  md.core.ruler.push('drak_line', (state) => {
    if ((state.env as Env).nested) return;
    for (const t of state.tokens) {
      if (t.map && t.nesting >= 0 && t.block && t.type !== 'inline') t.attrSet('data-line', String(t.map[0]));
    }
  });

  // 任务列表：- [ ] / - [x]
  md.core.ruler.after('inline', 'drak_tasks', (state) => {
    const toks = state.tokens;
    for (let i = 2; i < toks.length; i++) {
      const inline = toks[i];
      if (inline.type !== 'inline' || toks[i - 1].type !== 'paragraph_open' || toks[i - 2].type !== 'list_item_open') continue;
      const first = inline.children?.[0];
      const m = first?.type === 'text' ? TASK_RE.exec(first.content) : null;
      if (!m || !first) continue;
      const checked = m[1] !== ' ';
      first.content = first.content.slice(m[0].length);
      const box = new state.Token('html_inline', '', 0);
      const line = toks[i - 2].map?.[0] ?? 0;
      box.content = `<span class="task-box${checked ? ' checked' : ''}" data-task="${line}" role="checkbox" aria-checked="${checked}"></span>`;
      inline.children!.unshift(box);
      toks[i - 2].attrJoin('class', 'task-item');
    }
  });

  // 提示块：> [!NOTE] 开头的引用换成带标题的彩色块
  md.core.ruler.after('inline', 'drak_alerts', (state) => {
    const toks = state.tokens;
    for (let i = 0; i < toks.length; i++) {
      if (toks[i].type !== 'blockquote_open' || toks[i + 1]?.type !== 'paragraph_open') continue;
      const inline = toks[i + 2];
      const first = inline?.children?.[0];
      const m = first?.type === 'text' ? ALERT_RE.exec(first.content) : null;
      if (!m || !first || !inline.children) continue;
      const kind = m[1].toLowerCase();
      first.content = first.content.slice(m[0].length);
      // [!NOTE] 单独占一行时，后面紧跟的换行也去掉
      if (!first.content && inline.children[1]?.type === 'softbreak') inline.children.splice(0, 2);
      else if (!first.content) inline.children.shift();
      const open = toks[i];
      open.tag = 'div';
      open.attrJoin('class', 'md-alert');
      open.attrSet('data-kind', kind);
      let depth = 0;
      for (let j = i; j < toks.length; j++) {
        if (toks[j].type === 'blockquote_open') depth++;
        else if (toks[j].type === 'blockquote_close' && --depth === 0) {
          toks[j].tag = 'div';
          break;
        }
      }
      const title = new state.Token('html_block', '', 0);
      title.content = `<p class="md-alert-title">${ALERTS[kind]}</p>\n`;
      toks.splice(i + 1, 0, title);
    }
  });

  // 表格列对齐：markdown-it 写成 style，清洗时 style 会被去掉，改写成 align
  md.core.ruler.push('drak_align', (state) => {
    for (const t of state.tokens) {
      const m = /text-align:(left|center|right)/.exec(t.attrGet('style') ?? '');
      if (!m || (t.type !== 'th_open' && t.type !== 'td_open')) continue;
      t.attrs = (t.attrs ?? []).filter(([k]) => k !== 'style');
      t.attrSet('align', m[1]);
    }
  });

  // 表格：记下原文（复制成 Markdown 用）和数据行数；短列的格子标 data-nw 不折行（照 agent-panel 的 narrowColumns）
  md.core.ruler.push('drak_table', (state) => {
    const toks = state.tokens;
    const lines = state.src.split('\n');
    for (let i = 0; i < toks.length; i++) {
      if (toks[i].type !== 'table_open') continue;
      const open = toks[i];
      const rows: string[][] = [];
      const cells: Token[][] = [];
      let body = 0;
      let inBody = false;
      for (let j = i + 1; j < toks.length && toks[j].type !== 'table_close'; j++) {
        const t = toks[j];
        if (t.type === 'tbody_open') inBody = true;
        else if (t.type === 'tr_open') {
          rows.push([]);
          cells.push([]);
          if (inBody) body++;
        } else if ((t.type === 'th_open' || t.type === 'td_open') && rows.length) {
          rows[rows.length - 1].push(toks[j + 1]?.type === 'inline' ? toks[j + 1].content : '');
          cells[cells.length - 1].push(t);
        }
      }
      const narrow = narrowColumns(rows);
      for (const row of cells) row.forEach((c, k) => c.type === 'td_open' && narrow[k] && c.attrSet('data-nw', ''));
      const raw = open.map ? lines.slice(open.map[0], open.map[1]).join('\n') : '';
      open.meta = { raw, rows: body };
    }
  });

  // 表格外面包一层：圆角外框、太宽时横向滚动；工具条（复制、全屏）由页面补上（table-ui.ts）
  md.renderer.rules.table_open = (tokens, idx, opts, _env, self) => {
    const meta = (tokens[idx].meta ?? {}) as { raw?: string; rows?: number };
    return `<div class="md-table" data-rows="${meta.rows ?? 0}" data-src="${escapeHtml(meta.raw ?? '')}">${self.renderToken(tokens, idx, opts)}`;
  };
  md.renderer.rules.table_close = (tokens, idx, opts, _env, self) => `${self.renderToken(tokens, idx, opts)}</div>\n`;

  // 段落里只有一张带替代文字的图：文字放到图下面当图注（README 里一排徽章不加）
  const image = md.renderer.rules.image!;
  md.renderer.rules.image = (tokens, idx, opts, env, self) => {
    const html = image(tokens, idx, opts, env, self);
    const alt = tokens[idx].content.trim();
    const alone = tokens.length === 1 || tokens.every((t, i) => i === idx || (t.type === 'text' && !t.content.trim()) || t.type === 'softbreak');
    return alt && alone ? `<span class="md-fig">${html}<span class="md-cap">${escapeHtml(alt)}</span></span>` : html;
  };

  // 代码块：一张卡片，按行切开带行号；顶栏（语言、行数、折行、复制）由页面补上。mermaid 先放源码，页面再画成图
  md.renderer.rules.fence = (tokens, idx, _opts, env: Env) => {
    const t = tokens[idx];
    const info = t.info.trim();
    const lang = info.split(/\s+/)[0]?.toLowerCase() ?? '';
    const line = t.map && !env.nested ? ` data-line="${t.map[0]}"` : '';
    if (lang === 'mermaid') {
      const src = lineSpans(escapeHtml(t.content));
      return `<div class="md-mermaid"${line}><pre><code>${src.html}</code></pre></div>\n`;
    }
    // diff 画成行号、记号、代码三栏（diff.ts）；夹着别的文字认不出时照普通代码块画
    if (lang === 'diff' || lang === 'patch') {
      const d = markdownDiff(t.content, info, hljs, line);
      if (d) return d;
    }
    let body: string;
    try {
      body = lang && hljs.getLanguage(lang) ? hljs.highlight(t.content, { language: lang, ignoreIllegals: true }).value : escapeHtml(t.content);
    } catch {
      body = escapeHtml(t.content);
    }
    const lines = lineSpans(body, lang === 'diff' || lang === 'patch');
    const label = lang ? ` data-lang="${escapeHtml(lang)}"` : '';
    // 信息串里的 start=48：行号从文件里的真实行开始（页面按 data-start 设计数器）
    const start = Number(/(?:^|\s)start=(\d+)/.exec(info)?.[1] ?? 1);
    const from = start > 1 ? ` data-start="${start}"` : '';
    const pre = `<pre><code class="hljs">${lines.html}</code></pre>`;
    // markdown 代码块默认按文档画（里面的表格、图照常画），顶栏「源码」切回带行号的原文；复制始终复制原文
    if (DOC_LANGS.has(lang)) {
      const inner = md.render(widenDocFences(t.content), { nested: true } satisfies Env);
      return `<div class="md-code md-docblock"${line}${label}${from} data-lines="${lines.count}" data-view="doc" data-src="${escapeHtml(t.content)}"><div class="md-docblock-body">${inner}</div>${pre}</div>\n`;
    }
    return `<div class="md-code"${line}${label}${from} data-lines="${lines.count}">${pre}</div>\n`;
  };
  return md;
}

let instance: MarkdownIt | null = null;

/** 渲染时带的环境：nested 是文档块里嵌套渲染的一段 */
interface Env {
  nested?: boolean;
}

/** 按文档显示的代码块语言 */
const DOC_LANGS = new Set(['markdown', 'md']);

/**
 * 包着 mermaid 等代码块的 ```markdown：里面第一个 ``` 会把外层提前关掉，后半截掉出代码块乱成一团。
 * 解析前把这种外层围栏加长到比里面最长的围栏多一个反引号；里面一行裸 ``` 在没有打开的内层时才算外层的结尾。
 * 照搬 agent-panel 的 doc-block.ts；只改围栏长度，不增删行，data-line 照样对得上
 */
export function widenDocFences(doc: string): string {
  if (!/^ {0,3}`{3,}\s*(?:markdown|md)\b/im.test(doc)) return doc;
  const lines = doc.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const open = /^( {0,3})(`{3,})(\s*(?:markdown|md)\b.*)$/i.exec(lines[i]);
    if (!open) continue;
    let inner = 0;
    let longest = 0;
    let end = -1;
    for (let j = i + 1; j < lines.length; j++) {
      const f = /^ {0,3}(`{3,})(.*)$/.exec(lines[j]);
      if (!f) continue;
      longest = Math.max(longest, f[1].length);
      if (f[2].trim()) inner++;
      else if (inner) inner--;
      else {
        end = j;
        break;
      }
    }
    if (end < 0 || longest < open[2].length) continue;
    const fence = '`'.repeat(longest + 1);
    lines[i] = `${open[1]}${fence}${open[3]}`;
    lines[end] = lines[end].replace(/`{3,}/, fence);
    i = end;
  }
  return lines.join('\n');
}

export function renderMarkdown(src: string): Rendered {
  const md = (instance ??= createMd());
  const env: Env = {};
  const tokens = md.parse(widenDocFences(src), env);
  const headings: Heading[] = [];
  const used = new Map<string, number>();
  let plain = '';
  for (let i = 0; i < tokens.length; i++) {
    const t: Token = tokens[i];
    if (t.type === 'inline') plain += t.children?.filter((c) => c.type === 'text' || c.type === 'code_inline').map((c) => c.content).join('') + '\n';
    if (t.type !== 'heading_open') continue;
    const inline = tokens[i + 1];
    const text = (inline?.children ?? [])
      .filter((c) => c.type === 'text' || c.type === 'code_inline')
      .map((c) => c.content)
      .join('')
      .trim();
    let id = slugify(text) || 'section';
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    if (n) id = `${id}-${n}`;
    t.attrSet('id', id);
    headings.push({ level: Number(t.tag.slice(1)), text, id, line: t.map?.[0] ?? 0 });
  }
  return { html: md.renderer.render(tokens, md.options, env), headings, words: countWords(plain) };
}

/** 把第 line 行（从 0 起）的任务框勾上 / 取消，返回新源码；那一行不是任务项时原样返回 */
export function toggleTask(src: string, line: number): string {
  const lines = src.split('\n');
  const cur = lines[line];
  if (cur === undefined) return src;
  const next = cur.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/, (_m, pre: string, mark: string) => `${pre}[${mark === ' ' ? 'x' : ' '}]`);
  if (next === cur) return src;
  lines[line] = next;
  return lines.join('\n');
}
