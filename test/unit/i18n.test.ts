import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { translateWith } from '../../src/i18n/core';
import { EN } from '../../src/i18n/en';

describe('英文界面', () => {
  it('整句、模板和模板里嵌套的界面文字都能换', () => {
    expect(translateWith(EN, '  清空缓存 ')).toBe('  Clear cache ');
    expect(translateWith(EN, '12 个网站，共 3 MB')).toBe('12 sites, 3 MB');
    expect(translateWith(EN, '下载失败：请求超时')).toBe('Download failed: Request timed out');
    expect(translateWith(EN, '不在词表里的中文')).toBe('不在词表里的中文');
    expect(translateWith(EN, 'already English')).toBe('already English');
  });
  it('设置页、弹窗等 HTML 里的中文都有英文', () => {
    const missing: string[] = [];
    for (const f of ['popup/popup.html', 'options/options.html', 'enhance/enhance.html', 'translate/translate.html']) {
      let html = readFileSync(join(__dirname, '../../src', f), 'utf8');
      html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
      const texts = [...html.matchAll(/>([^<>]+)</g)].map((m) => m[1]);
      texts.push(...[...html.matchAll(/(?:title|placeholder|aria-label|alt)="([^"]*)"/g)].map((m) => m[1]));
      // 词表里特意保留原样的（语言名“中文”）不算漏
      for (const t of texts) if (/[\u4e00-\u9fff]/.test(t) && !(t.trim() in EN) && /[\u4e00-\u9fff]/.test(translateWith(EN, t))) missing.push(`${f}: ${t.trim()}`);
    }
    expect(missing).toEqual([]);
  });
});
