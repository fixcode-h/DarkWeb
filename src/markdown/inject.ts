/** 浏览器直接打开的 .md 源文件页面：后台注入本脚本（markdown.js），把纯文本换成 Markdown 阅读 / 编辑界面 */
import { MD_ATTR } from './match';
import { MarkdownPage } from './app';

(() => {
  const w = window as unknown as { __drakMarkdown?: boolean };
  if (w.__drakMarkdown) return;
  w.__drakMarkdown = true;
  const pre = document.body?.firstElementChild;
  const source = pre?.tagName === 'PRE' ? (pre.textContent ?? '') : (document.body?.textContent ?? '');
  const page = new MarkdownPage(source.replace(/\r\n?/g, '\n'));
  page.start().catch((e) => {
    console.warn('[drak] markdown render failed', e);
    document.documentElement.setAttribute(MD_ATTR, 'off');
  });
})();
