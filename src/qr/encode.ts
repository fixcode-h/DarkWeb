/**
 * 生成二维码：qrcode-generator 只负责算出黑白格子，画到 canvas 上由调用方决定大小和颜色。
 * 它默认把每个字符截成一个字节（中文会乱），先自己转成 UTF-8 字节再交给它。
 */
import qrcode from 'qrcode-generator';

/** 文字过长时二维码会密到扫不出来：上限按 40 版 M 级纠错的字节容量 */
export const QR_MAX_BYTES = 2331;

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** 返回二维码的格子（true 是黑格），太长时返回 null */
export function qrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  if (!bytes.length || bytes.length > QR_MAX_BYTES) return null;
  const qr = qrcode(0, 'M');
  // 每个字节当成一个 0–255 的字符交给它，它按 Byte 模式原样编码
  qr.addData(String.fromCharCode(...bytes), 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const rows: boolean[][] = [];
  for (let r = 0; r < n; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < n; c++) row.push(qr.isDark(r, c));
    rows.push(row);
  }
  return rows;
}

/** 画到 canvas：size 是 CSS 像素边长，四周留 4 格白边（扫码要求的静区） */
export function drawQr(canvas: HTMLCanvasElement, text: string, size: number): boolean {
  const m = qrMatrix(text);
  const ctx = canvas.getContext('2d');
  if (!m || !ctx) return false;
  const quiet = 4;
  const cells = m.length + quiet * 2;
  const scale = Math.max(1, Math.round(window.devicePixelRatio || 1));
  // 每格整数像素，边缘才清楚
  const cell = Math.max(1, Math.floor((size * scale) / cells));
  const px = cell * cells;
  canvas.width = canvas.height = px;
  canvas.style.width = canvas.style.height = `${px / scale}px`;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = '#000';
  m.forEach((row, r) => row.forEach((dark, c) => dark && ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell)));
  return true;
}
