/**
 * 抽出网页正文（阅读模式、存为 Markdown 共用）：Mozilla Readability 抽正文，再清理成只含安全标签的 DOM。
 */
import { Readability } from '@mozilla/readability';
import { sanitizeArticle } from './sanitize';
import { articleMarkdown } from './to-markdown';

export interface Article {
  title: string;
  byline: string;
  siteName: string;
  /** 大约多少字（Readability 的 length） */
  length: number;
  dir: string;
  lang: string;
  body: HTMLElement;
}

function clean(html: string): HTMLElement {
  const div = document.createElement('div');
  div.append(sanitizeArticle(html, location.href));
  return div;
}

/** 没找到像样的正文时返回 null */
export function extractArticle(): Article | null {
  // Readability 会改动传入的文档，给它一份副本；类名先留着（代码块的语言），清理时再去掉
  const clone = document.cloneNode(true) as Document;
  // 我们插进页面的东西（双语对照的译文、悬停翻译、阅读模式、各种浮层）不算正文
  for (const el of Array.from(clone.querySelectorAll('font.drak-tr, drak-hover-tr, [data-drak-reader], [data-drak-ui], [data-drak-selection], drak-qr-panel, drak-video-tools'))) el.remove();
  let a: ReturnType<Readability['parse']> = null;
  try {
    a = new Readability(clone, { charThreshold: 300, keepClasses: true }).parse();
  } catch {
    a = null;
  }
  if (!a?.content || (a.textContent?.trim().length ?? 0) <= 80) return null;
  const title = a.title || document.title;
  const body = clean(a.content);
  // 正文开头常常再带一遍标题，标题另外显示
  const norm = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, '').toLowerCase();
  const first = body.querySelector('h1, h2');
  if (first && norm(first.textContent) === norm(title)) first.remove();
  return { title, byline: a.byline ?? '', siteName: a.siteName ?? '', length: a.length ?? 0, dir: a.dir ?? '', lang: a.lang ?? '', body };
}

/** 抽正文转 Markdown，交给后台在编辑器里打开；没找到正文时整页当正文转 */
export function savePageAsMarkdown(article: Article | null = extractArticle()): void {
  const body = article?.body ?? clean(document.body?.innerHTML ?? '');
  const title = article?.title || document.title || location.hostname;
  const markdown = articleMarkdown({ title, url: location.href, byline: article?.byline, body });
  void chrome.runtime.sendMessage({ type: 'md:open-page', title, url: location.href, markdown }).catch(() => {});
}
