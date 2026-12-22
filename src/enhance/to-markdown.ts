/**
 * 把阅读模式抽出的正文（已清理过的 HTML）转成 Markdown：标题、段落、列表、引用、代码块、表格、图片、链接。
 * 只处理正文里常见的结构；认不出的标签当普通容器，只取里面的内容。链接和图片地址都换成绝对地址。
 */

const BLOCK = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'UL',
  'VIDEO', 'IFRAME', 'AUDIO',
]);
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SVG', 'CANVAS']);

interface Ctx {
  base: string;
}

function abs(url: string | null, ctx: Ctx): string {
  if (!url) return '';
  try {
    return new URL(url, ctx.base).href;
  } catch {
    return url;
  }
}

/** 地址里的括号、空格会让 Markdown 链接提前结束（encodeURIComponent 不管括号，自己换） */
function linkUrl(url: string): string {
  return url.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20');
}

/** 正文文字里会被当成 Markdown 语法的字符加反斜杠 */
function esc(text: string): string {
  return text.replace(/([\\`*_[\]<])/g, '\\$1');
}

/** 段落开头会被当成标题、引用、列表的写法 */
function escLead(line: string): string {
  return line.replace(/^(\s*)(#{1,6}\s|>|[-+]\s|\d+[.)]\s)/, '$1\\$2');
}

/** 行内代码：内容里有反引号时用更长的反引号包 */
function code(text: string): string {
  const runs = text.match(/`+/g) ?? [];
  const fence = '`'.repeat(Math.max(0, ...runs.map((r) => r.length)) + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

function isBlock(n: Node): boolean {
  return n.nodeType === 1 && BLOCK.has((n as Element).tagName);
}

function wrap(mark: string, inner: string): string {
  const t = inner.trim();
  if (!t) return inner;
  // 标记要紧贴文字，前后空格放到标记外面；中文标点也放出去：“**重点：**内容”按 CommonMark 认不出加粗
  const [, lead, text, tail] = inner.match(/^([\s：，。！？；、“”‘’（）《》【】…—]*)([\s\S]*?)([\s：，。！？；、“”‘’（）《》【】…—]*)$/)!;
  return text ? `${lead}${mark}${text}${mark}${tail}` : inner;
}

function inline(n: Node, ctx: Ctx): string {
  if (n.nodeType === 3) return esc((n.textContent ?? '').replace(/\s+/g, ' '));
  if (n.nodeType !== 1) return '';
  const el = n as Element;
  const tag = el.tagName;
  if (SKIP.has(tag)) return '';
  const kids = () => Array.from(el.childNodes, (c) => inline(c, ctx)).join('');
  switch (tag) {
    case 'BR':
      return '  \n';
    case 'STRONG':
    case 'B':
      return wrap('**', kids());
    case 'EM':
    case 'I':
    case 'CITE':
      return wrap('*', kids());
    case 'DEL':
    case 'S':
    case 'STRIKE':
      return wrap('~~', kids());
    case 'CODE':
    case 'KBD':
    case 'SAMP':
      return code((el.textContent ?? '').replace(/\s+/g, ' '));
    case 'A': {
      const text = kids().trim();
      const href = abs(el.getAttribute('href'), ctx);
      if (!href || href.startsWith('javascript:')) return text;
      if (!text) return '';
      return `[${text}](${linkUrl(href)})`;
    }
    case 'IMG': {
      const src = abs(el.getAttribute('src') || el.getAttribute('data-src'), ctx);
      if (!src || src.startsWith('data:')) return '';
      const alt = (el.getAttribute('alt') ?? '').replace(/[[\]\n]/g, ' ').trim();
      return `![${alt}](${linkUrl(src)})`;
    }
    case 'SUP':
    case 'SUB':
    case 'SPAN':
    default:
      return kids();
  }
}

/** 一串行内节点拼成一段：去掉每行首尾空白，空段不要 */
function paragraph(nodes: Node[], ctx: Ctx): string {
  const text = nodes
    .map((n) => inline(n, ctx))
    .join('')
    .split('\n')
    .map((l) => (l.endsWith('  ') ? `${l.trim()}  ` : l.trim()))
    .join('\n')
    .trim();
  return text ? escLead(text) : '';
}

/** 子节点：连续的行内节点并成一段，块级节点各自转换；块之间空一行 */
function children(el: Element, ctx: Ctx): string {
  const out: string[] = [];
  let run: Node[] = [];
  const flush = () => {
    const p = paragraph(run, ctx);
    if (p) out.push(p);
    run = [];
  };
  for (const c of Array.from(el.childNodes)) {
    if (isBlock(c)) {
      flush();
      const b = block(c as Element, ctx);
      if (b) out.push(b);
    } else run.push(c);
  }
  flush();
  return out.join('\n\n');
}

function indent(text: string, pad: string): string {
  return text
    .split('\n')
    .map((l, i) => (i === 0 || !l ? l : pad + l))
    .join('\n');
}

function list(el: Element, ctx: Ctx): string {
  const ordered = el.tagName === 'OL';
  let n = Number(el.getAttribute('start')) || 1;
  const items: string[] = [];
  for (const li of Array.from(el.children)) {
    if (li.tagName !== 'LI') continue;
    const mark = ordered ? `${n++}. ` : '- ';
    const body = children(li, ctx).replace(/\n{3,}/g, '\n\n');
    items.push(mark + indent(body, ' '.repeat(mark.length)));
  }
  // 列表项里有多段时项之间空一行，否则紧凑排
  const loose = items.some((i) => i.includes('\n\n'));
  return items.join(loose ? '\n\n' : '\n');
}

function pre(el: Element): string {
  const codeEl = el.querySelector('code');
  const cls = `${el.className} ${codeEl?.className ?? ''}`;
  const lang = cls.match(/(?:language|lang)-([\w+#.-]+)/)?.[1] ?? '';
  const text = (el.textContent ?? '').replace(/\n$/, '');
  const runs = text.match(/^`{3,}/gm) ?? [];
  const fence = '`'.repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
  return `${fence}${lang}\n${text}\n${fence}`;
}

function cell(el: Element, ctx: Ctx): string {
  return children(el, ctx).replace(/\n+/g, '<br>').replace(/\|/g, '\\|').trim() || ' ';
}

function table(el: Element, ctx: Ctx): string {
  const rows = Array.from(el.querySelectorAll('tr')).filter((tr) => tr.closest('table') === el);
  if (!rows.length) return '';
  const grid = rows.map((tr) => Array.from(tr.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH').map((c) => cell(c, ctx)));
  const width = Math.max(...grid.map((r) => r.length));
  if (!width) return '';
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? ' ').join(' | ')} |`;
  const [head, ...body] = grid;
  return [line(head), `| ${Array(width).fill('---').join(' | ')} |`, ...body.map(line)].join('\n');
}

function block(el: Element, ctx: Ctx): string {
  const tag = el.tagName;
  if (SKIP.has(tag)) return '';
  switch (tag) {
    case 'H1':
    case 'H2':
    case 'H3':
    case 'H4':
    case 'H5':
    case 'H6': {
      const text = paragraph(Array.from(el.childNodes), ctx).replace(/\s*\n\s*/g, ' ');
      return text ? `${'#'.repeat(Number(tag[1]))} ${text.replace(/^\\/, '')}` : '';
    }
    case 'P':
    case 'SUMMARY':
    case 'DT':
      return children(el, ctx);
    case 'HR':
      return '---';
    case 'PRE':
      return pre(el);
    case 'UL':
    case 'OL':
      return list(el, ctx);
    case 'BLOCKQUOTE': {
      const inner = children(el, ctx);
      return inner
        .split('\n')
        .map((l) => (l ? `> ${l}` : '>'))
        .join('\n');
    }
    case 'TABLE':
      return table(el, ctx);
    case 'FIGCAPTION': {
      const t = children(el, ctx);
      return t ? `*${t.replace(/\n+/g, ' ')}*` : '';
    }
    case 'VIDEO':
    case 'AUDIO':
    case 'IFRAME': {
      const src = abs(el.getAttribute('src') || el.querySelector('source')?.getAttribute('src') || null, ctx);
      return src ? `[${tag === 'AUDIO' ? 'Audio' : 'Video'}](${src})` : '';
    }
    default:
      return children(el, ctx);
  }
}

export function htmlToMarkdown(root: Element, base: string): string {
  return (
    children(root, { base })
      .replace(/\n{3,}/g, '\n\n')
      .trim() + '\n'
  );
}

/** 整篇：标题、来源，再接正文 */
export function articleMarkdown(a: { title: string; url: string; byline?: string; body: Element }): string {
  const head = [`# ${esc(a.title.trim()) || 'Untitled'}`, `> ${[a.byline?.trim(), `<${a.url}>`].filter(Boolean).join(' · ')}`];
  return `${head.join('\n\n')}\n\n${htmlToMarkdown(a.body, a.url)}`;
}
