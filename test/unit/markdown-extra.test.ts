import { describe, expect, it } from 'vitest';
import { renderMarkdown, widenDocFences } from '../../src/markdown/render';
import { parseDiff } from '../../src/markdown/diff';
import { narrowColumns, reorderMarkdown, sortedOrder, sortKey, toTsv } from '../../src/markdown/table';

const html = (src: string) => renderMarkdown(src).html;

describe('Markdown：数学公式', () => {
  it('行内 $…$ 和 \\(…\\) 出占位，原文放在 data-tex', () => {
    const h = html('圆面积 $\\pi r^2$，周长 \\(2\\pi r\\)');
    expect(h).toMatch(/<span class="md-math" data-tex="\\pi r\^2">\$\\pi r\^2\$<\/span>/);
    expect(h).toMatch(/<span class="md-math" data-tex="2\\pi r">/);
  });
  it('块级 $$…$$ 和 \\[…\\]，带源码行号', () => {
    expect(html('一段说明\n\n$$\nE = mc^2\n$$')).toMatch(/<div class="md-math md-math-block" data-line="2" data-tex="E = mc\^2">/);
    expect(html('\\[\n\\sum_i x_i\n\\]')).toMatch(/<div class="md-math md-math-block" data-line="0" data-tex="\\sum_i x_i">/);
    expect(html('$$a+b$$')).toMatch(/md-math-block" data-line="0" data-tex="a\+b"/);
  });
  it('金额、代码里的 $ 不算公式', () => {
    expect(html('苹果 $5，香蕉 $10')).not.toMatch(/md-math/);
    expect(html('价格从 $ 5 涨到 $ 8')).not.toMatch(/md-math/);
    expect(html('`echo $HOME $PATH`')).not.toMatch(/md-math/);
    expect(html('```sh\necho $a$b\n```')).not.toMatch(/md-math/);
  });
});

describe('Markdown：代码块', () => {
  it('markdown 代码块画成文档，原文放在 data-src', () => {
    const h = html('```markdown\n# 标题\n\n| a | b |\n|---|---|\n| 1 | 2 |\n```');
    expect(h).toMatch(/class="md-code md-docblock" data-line="0" data-lang="markdown"/);
    expect(h).toMatch(/<div class="md-docblock-body"><h1>标题<\/h1>/);
    expect(h).toMatch(/data-src="# 标题/);
    // 嵌套渲染的内容不带外层的行号
    expect(h.split('md-docblock-body')[1]).not.toMatch(/<h1 data-line/);
  });
  it('包着 mermaid 的 markdown 块：外层围栏加长，不被里面的 ``` 提前关掉', () => {
    const src = '```markdown\n# 设计\n```mermaid\nflowchart LR\n  A --> B\n```\n结尾\n```\n后面';
    expect(widenDocFences(src).split('\n')[0]).toBe('````markdown');
    const h = html(src);
    expect(h).toMatch(/md-docblock-body[\s\S]*class="md-mermaid"[\s\S]*结尾/);
    expect(h).toMatch(/<p data-line="\d+">后面<\/p>/);
  });
  it('diff 画成行号、记号、代码三栏，夹着别的文字的照普通代码块', () => {
    const h = html('```diff file=src%2Fa.ts\n@@ -3,2 +3,2 @@ fn()\n-const a = 1;\n+const a = 2;\n ok();\n```');
    expect(h).toMatch(/class="md-code md-diff" data-line="0" data-lang="a.ts" data-lines="0" data-add="1" data-del="1"/);
    expect(h).toMatch(/cdiff-row cdiff-del"><span class="cdiff-n" aria-hidden="true">3<\/span>/);
    expect(h).toMatch(/⋯ 第 3 行<span class="cdiff-ctx">fn\(\)<\/span>/);
    expect(html('```diff\n说明文字\n+加一行\n```')).not.toMatch(/md-diff/);
    expect(parseDiff('+a\n-b')?.map((r) => r.kind)).toEqual(['add', 'del']);
  });
  it('信息串 start= 给行号起点', () => {
    expect(html('```js start=48\nconst a = 1;\n```')).toMatch(/data-lang="js" data-start="48"/);
  });
});

describe('Markdown：表格', () => {
  it('包一层带原文和行数，短列标 data-nw', () => {
    const src = '| 编号 | 说明 |\n|---|---|\n| Q10 | 这是一段很长很长的说明文字，会折行 |\n| Q2 | 短 |';
    const h = html(src);
    expect(h).toMatch(/<div class="md-table" data-rows="2" data-src="\| 编号 \| 说明 \|\n/);
    expect(h).toContain(`<td data-nw="">Q10</td>`);
    expect(h).not.toMatch(/data-nw[^>]*>这是一段/);
  });
  it('短列、TSV、按显示顺序重排原文', () => {
    expect(narrowColumns([['编号', '说明'], ['Q10', '这是一段很长很长的说明']])).toEqual([true, false]);
    expect(toTsv([['a', 'b\tc'], ['"x"', 'y']])).toBe('a\t"b\tc"\n"""x"""\ty');
    expect(reorderMarkdown('| a |\n|---|\n| 1 |\n| 2 |', [1, 0])).toBe('| a |\n|---|\n| 2 |\n| 1 |');
  });
  it('排序：数字带单位、千分位按大小，空格子在最后', () => {
    expect(sortKey('1,234 ms')).toBe('1234');
    expect(sortedOrder(['300ms', '45ms', '', '1,200ms'], false)).toEqual([1, 0, 3, 2]);
    expect(sortedOrder(['300ms', '45ms', '', '1,200ms'], true)).toEqual([3, 0, 1, 2]);
    expect(sortedOrder(['b', 'a'], undefined)).toEqual([0, 1]);
  });
});
