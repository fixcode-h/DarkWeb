/** 设置页的“界面语言”下拉框：改了以后本页重新载入，已打开的弹窗、页面上的按钮下次打开时生效 */
import { LANG_KEY, type UiLang } from './core';

export function mountLangSelect(): void {
  const sel = document.getElementById('uiLang') as HTMLSelectElement | null;
  if (!sel) return;
  void chrome.storage.local.get(LANG_KEY).then((d) => {
    const v = d[LANG_KEY];
    sel.value = v === 'zh' || v === 'en' ? v : 'auto';
  });
  sel.addEventListener('change', async () => {
    await chrome.storage.local.set({ [LANG_KEY]: sel.value as UiLang });
    location.reload();
  });
}
