/**
 * “存为 Markdown”打开的编辑页（扩展自己的页面 md-page.html?id=…）：从 chrome.storage.session 取出转好的 Markdown，
 * 用和 .md 文件同一套阅读 / 编辑界面打开；保存时选位置写成本地文件，或直接下载。
 */
import { MarkdownPage } from './app';
import { MD_ATTR } from './match';
import { localizePage } from '../i18n/page';
import { englishUi } from '../i18n/core';

export interface MdPageData {
  title: string;
  url: string;
  markdown: string;
}

/** 文件名里不能用的字符换掉 */
function fileName(title: string): string {
  return `${title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'page'}.md`;
}

async function main(): Promise<void> {
  const id = new URLSearchParams(location.search).get('id') ?? '';
  const key = `mdpage:${id}`;
  const data = (await chrome.storage.session.get(key))[key] as MdPageData | undefined;
  if (!data) {
    document.body.textContent = '内容已过期。请回到原网页重新点“存为 Markdown”。';
    localizePage();
    return;
  }
  let host = '';
  try {
    host = new URL(data.url).host;
  } catch {
    host = data.url;
  }
  document.documentElement.setAttribute(MD_ATTR, 'pending');
  const page = new MarkdownPage(data.markdown, { name: fileName(data.title), key: `page:${data.url}`, meta: (await englishUi()) ? `From ${host}` : `来自 ${host}` });
  await page.start();
}

void main().catch((e) => {
  console.warn('[drak] markdown page failed', e);
});
