/**
 * 阅读增强：字体与排版、护眼滤镜（静态内容脚本，document_start，只在顶层页面运行）。
 * 另外套用按站点保存的屏蔽规则、自定义 CSS 和解除复制限制（不受“不启用阅读增强的网站”影响，它们本来就是按站点设的）。
 * 都只往 <html> 下挂节点，不碰页面自己的内容树；设置一改立即生效，不用刷新。
 */
import { siteKeyOf } from '../shared/settings';
import { applyUnlock, keepUnlockStyle } from './unlock';
import { ENHANCE_KEY, enhanceActiveOn, filterStyle, fontCss, loadEnhance, normalizeEnhance, siteRulesCss, type EnhanceSettings } from './settings';

const STYLE_ID = 'drak-enhance-font';
const site = siteKeyOf(location.host);
let style: HTMLStyleElement | null = null;
let rules: HTMLStyleElement | null = null;

/** 把样式挂到 <html> 最后，和页面里同为 !important 的规则比时靠后者胜 */
function putStyle(el: HTMLStyleElement | null, css: string, id: string): HTMLStyleElement | null {
  if (!css) {
    el?.remove();
    return el;
  }
  if (!el) {
    el = document.createElement('style');
    el.id = id;
  }
  if (el.textContent !== css) el.textContent = css;
  if (el.parentNode !== document.documentElement || (el.nextSibling && el.nextSibling.nodeName === 'BODY')) document.documentElement.appendChild(el);
  return el;
}
let overlay: HTMLElement | null = null;

function apply(s: EnhanceSettings): void {
  const on = enhanceActiveOn(s, site);
  style = putStyle(style, on ? fontCss(s.font) : '', STYLE_ID);
  rules = putStyle(rules, site ? siteRulesCss(s, site) : '', 'drak-enhance-rules');
  // 解除复制限制是按网站点名开的，不受“不启用阅读增强的网站”影响
  applyUnlock(s.unlock, site);

  const fs = on ? filterStyle(s.filter) : '';
  if (fs) {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.setAttribute('translate', 'no');
      overlay.dataset.drakFilter = '';
      // 打印时不带滤镜
      const printCss = document.createElement('style');
      printCss.textContent = '@media print { [data-drak-filter] { display: none !important; } }';
      document.documentElement.appendChild(printCss);
    }
    overlay.style.cssText = fs;
    if (!overlay.isConnected) document.documentElement.appendChild(overlay);
  } else overlay?.remove();
}

let current: EnhanceSettings | null = null;
void loadEnhance().then((s) => {
  current = s;
  apply(s);
  // 有的网站会整体替换 <body> 之后再 append 到 <html>，把我们的样式挤到前面；页面加载完再排一次
  document.addEventListener('DOMContentLoaded', () => current && apply(current), { once: true });
});
// 有的页面会整块替换 <html> 下的节点，把挂上去的样式一起删掉；被删了就补回去，屏蔽规则才不会失效
new MutationObserver(() => {
  if (!current) return;
  keepUnlockStyle();
  if ((rules && !rules.isConnected && site && siteRulesCss(current, site)) || (style && !style.isConnected && enhanceActiveOn(current, site) && fontCss(current.font))) apply(current);
}).observe(document.documentElement, { childList: true });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[ENHANCE_KEY]) return;
  current = normalizeEnhance(changes[ENHANCE_KEY].newValue);
  apply(current);
});

