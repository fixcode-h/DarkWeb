/** 设置页“备份与恢复”里的跨设备同步开关。实际的上传下载都在后台做（src/sync/background.ts），这里只发消息、显示状态 */
import { SYNC_ON_KEY, SYNC_STATE_KEY, type SyncState } from './sync';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function fmtTime(t: number): string {
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}-${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function paint(): Promise<void> {
  const data = await chrome.storage.local.get([SYNC_ON_KEY, SYNC_STATE_KEY]);
  const on = data[SYNC_ON_KEY] === true;
  const st = data[SYNC_STATE_KEY] as SyncState | undefined;
  $<HTMLInputElement>('syncOn').checked = on;
  $('syncNow').hidden = !on;
  const msg = $('syncMsg');
  msg.className = st?.error ? 'hint err' : 'hint';
  msg.textContent = !on ? '' : st?.error ? st.error : st?.at ? `${st.dir === 'down' ? '已从云端更新' : '已上传'}：${fmtTime(st.at)}` : '';
}

export function mountSync(): void {
  if (!document.getElementById('syncOn')) return;
  void paint();
  $<HTMLInputElement>('syncOn').addEventListener('change', async (e) => {
    const on = (e.target as HTMLInputElement).checked;
    $('syncMsg').textContent = on ? '正在同步…' : '';
    const res = (await chrome.runtime.sendMessage({ type: on ? 'sync:enable' : 'sync:disable' }).catch(() => null)) as { dir?: string } | null;
    await paint();
    if (on && res?.dir === 'down') $('syncMsg').textContent = '云端已有设置，已用云端设置更新本机';
  });
  $('syncNow').addEventListener('click', async () => {
    $('syncMsg').textContent = '正在同步…';
    await chrome.runtime.sendMessage({ type: 'sync:upload' }).catch(() => null);
    await paint();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes[SYNC_STATE_KEY] || changes[SYNC_ON_KEY])) void paint();
  });
}
