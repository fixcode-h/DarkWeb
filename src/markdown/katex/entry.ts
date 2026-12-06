/**
 * KaTeX 的单独入口（dist/markdown-katex.js）：markdown.js 发现文件里有公式时请后台注入，通过全局变量交接（同 mermaid）。
 * 样式表里的 @font-face 去掉，字体（woff2，构建时按二进制打包进来）用 FontFace 直接从内存加上：
 * 不走网址，页面的 CSP（font-src）拦不住，也不用把字体文件开放给网页。
 */
import katex from 'katex';
import css from 'katex/dist/katex.min.css';
import fonts from 'katex-fonts';

export interface DrakKatex {
  render: typeof katex.render;
  /** 去掉 @font-face 的样式表；第一次画公式前放进页面 */
  css: string;
  /** 把字体加进 document.fonts；只做一次 */
  loadFonts(): void;
}

let loaded = false;
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

const api: DrakKatex = {
  render: katex.render,
  css: css.replace(/@font-face\{[^}]*\}/g, ''),
  loadFonts() {
    if (loaded) return;
    loaded = true;
    for (const [, body] of css.matchAll(/@font-face\{([^}]*)\}/g)) {
      const prop = (k: string) => new RegExp(`${k}:([^;]+)`).exec(body)?.[1]?.trim() ?? '';
      const file = /url\(fonts\/([\w-]+)\.woff2\)/.exec(body)?.[1];
      const data = file ? fonts[file] : undefined;
      if (!data) continue;
      const face = new FontFace(prop('font-family'), bytes(data), { style: prop('font-style') || 'normal', weight: prop('font-weight') || '400' });
      document.fonts.add(face);
      void face.load().catch(() => {});
    }
  },
};
(globalThis as { __drakKatex?: DrakKatex }).__drakKatex = api;
