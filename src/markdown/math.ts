/**
 * 数学公式（照 fixcode-h/agent-panel 的 web/src/lib/md-math.ts）：解析时只认出公式、输出带原文的占位（.md-math，显示的是原文），
 * 页面再按需加载 KaTeX 换成公式（blocks.ts，和 mermaid 一个做法）。
 *
 * 认的写法：独占一块的 $$…$$、\[…\]；行内的 $…$、\(…\)。行内 $…$ 要避开「$5 和 $10」这类金额：
 * 开头的 $ 后面、结尾的 $ 前面都不能是空格，结尾的 $ 后面不能紧跟数字，里面不跨行。
 */
import type MarkdownIt from 'markdown-it';
import type StateBlock from 'markdown-it/lib/rules_block/state_block.mjs';
import type StateInline from 'markdown-it/lib/rules_inline/state_inline.mjs';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const mathHtml = (tex: string, display: boolean, line?: number) => {
  const tag = display ? 'div' : 'span';
  const at = line === undefined ? '' : ` data-line="${line}"`;
  return `<${tag} class="md-math${display ? ' md-math-block' : ''}"${at} data-tex="${esc(tex)}">${esc(display ? `$$${tex}$$` : `$${tex}$`)}</${tag}>`;
};

/** 块级：$$ 或 \[ 开头的一行起，到 $$ / \] 结尾的一行止（也可以写在同一行） */
function mathBlock(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  const lineText = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]);
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  const first = lineText(startLine);
  const open = first.startsWith('$$') ? '$$' : first.startsWith('\\[') ? '\\[' : '';
  if (!open) return false;
  const close = open === '$$' ? '$$' : '\\]';
  let body = first.slice(2);
  let last = startLine;
  let found = false;
  const one = body.trimEnd();
  if (one.endsWith(close)) {
    body = one.slice(0, -2);
    found = true;
  } else {
    const parts = [body];
    for (let n = startLine + 1; n < endLine; n++) {
      const l = lineText(n);
      if (state.sCount[n] < state.blkIndent) break;
      const t = l.trimEnd();
      if (t.endsWith(close)) {
        parts.push(t.slice(0, -2));
        last = n;
        found = true;
        break;
      }
      parts.push(l);
    }
    body = parts.join('\n');
  }
  // 结尾后面还有字（$$a$$ 后跟说明）不算公式块，交给段落里的行内规则
  if (!found || !body.trim()) return false;
  if (silent) return true;
  const tok = state.push('math_block', 'div', 0);
  tok.block = true;
  tok.content = body.trim();
  tok.map = [startLine, last + 1];
  state.line = last + 1;
  return true;
}

function mathInline(state: StateInline, silent: boolean): boolean {
  const src = state.src.slice(state.pos);
  let m = /^\\\((.+?)\\\)/.exec(src);
  let tex = m?.[1].trim();
  if (!m) {
    if (src[0] !== '$') return false;
    m = /^\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/.exec(src);
    if (!m) return false;
    tex = m[1];
  }
  if (!silent) {
    const tok = state.push('math_inline', 'span', 0);
    tok.content = tex ?? '';
  }
  state.pos += m[0].length;
  return true;
}

export function mathPlugin(md: MarkdownIt): void {
  md.block.ruler.before('fence', 'drak_math', mathBlock, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
  md.inline.ruler.before('escape', 'drak_math', mathInline);
  md.renderer.rules.math_block = (tokens, idx) => mathHtml(tokens[idx].content, true, tokens[idx].map?.[0]) + '\n';
  md.renderer.rules.math_inline = (tokens, idx) => mathHtml(tokens[idx].content, false);
}
