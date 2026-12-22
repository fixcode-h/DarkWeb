/** 跨设备同步的后台部分：监听本机和云端的变化，响应设置页的开关。由 sw.ts 以 import 引入 */
import { disableSync, enableSync, startSyncWatcher, upload } from './sync';

startSyncWatcher();

chrome.runtime.onMessage.addListener((msg: { type?: string }, _s, sendResponse) => {
  if (msg?.type === 'sync:enable') {
    enableSync().then((dir) => sendResponse({ ok: true, dir }));
    return true;
  }
  if (msg?.type === 'sync:disable') {
    disableSync().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === 'sync:upload') {
    upload().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
