/** 截图结果页：从 IndexedDB 取出截图显示，复制到剪贴板或下载 */
import { localizePage, t } from '../i18n/page';
import { getShot } from './store';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** 文件名：网页标题 + 时间，去掉文件名里不能用的字符 */
function fileName(title: string, time: number): string {
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${base || 'screenshot'}-${stamp(new Date(time))}.png`;
}

function flash(text: string): void {
  $('msg').textContent = text;
  setTimeout(() => ($('msg').textContent = ''), 2500);
}

async function main(): Promise<void> {
  const id = new URLSearchParams(location.search).get('id') ?? '';
  const shot = id ? await getShot(id).catch(() => undefined) : undefined;
  if (!shot) {
    $('img').hidden = true;
    $('empty').hidden = false;
    for (const b of ['fit', 'copy', 'save']) $<HTMLButtonElement>(b).disabled = true;
    return;
  }
  const url = URL.createObjectURL(shot.blob);
  const img = $<HTMLImageElement>('img');
  img.src = url;
  $('title').textContent = shot.title || shot.url;
  $('title').title = shot.url;
  document.title = `${t('截图')} · ${shot.title || shot.url}`;
  const size = `${shot.width} × ${shot.height} · ${(shot.blob.size / 1024 / 1024).toFixed(1)} MB`;
  $('meta').textContent = size;
  // 说明单独一段：界面文字由 localizePage 跟着换语言
  $('note').textContent = shot.note;

  const toggle = () => {
    const actual = $('view').classList.toggle('actual');
    $('fit').textContent = actual ? '适合窗口' : '原始大小';
  };
  $('fit').addEventListener('click', toggle);
  img.addEventListener('click', toggle);
  $('save').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName(shot.title, shot.t);
    a.click();
  });
  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': shot.blob })]);
      flash('已复制到剪贴板');
    } catch (e) {
      flash(`复制失败：${e instanceof Error ? e.message : String(e)}`);
    }
  });
}

localizePage();
void main();
