/**
 * 截取当前可见区域（后台用）。浏览器限制每秒最多截两次（MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND），
 * 所有调用都排在这一个队列里，两次之间至少隔 550ms，超了会直接报错。
 */
const GAP = 550;
let last = 0;
let chain: Promise<unknown> = Promise.resolve();

export function captureVisible(windowId: number): Promise<string> {
  const run = chain.then(async () => {
    const wait = last + GAP - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try {
      return await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
    } finally {
      last = Date.now();
    }
  });
  chain = run.catch(() => undefined);
  return run;
}

export async function dataUrlToBitmap(url: string): Promise<ImageBitmap> {
  const blob = await (await fetch(url)).blob();
  return createImageBitmap(blob);
}
