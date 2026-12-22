/**
 * 外链直达（只在 manifest 里列出的中转页上运行，document_start）：
 * 设置里开着就直接跳到目标网址，用 replace 不留中转页的历史记录，后退时不会又回到中转页。
 */
import { resolveJump } from './direct-link-rules';
import { loadEnhance } from './settings';

const target = resolveJump(location.href);
if (target) {
  void loadEnhance().then((s) => {
    if (s.directLink.enabled) location.replace(target);
  });
}
