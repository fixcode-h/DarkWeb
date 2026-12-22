/**
 * 识别图片里的二维码（后台用）：先直接取图片，取不到（blob: 地址、防盗链、SVG）就截当前可见区域、按图片位置裁出来再认。
 */
import jsQR from 'jsqr';

/** 太大的图先缩到这个边长以内：jsQR 的耗时和像素数成正比，二维码缩一点不影响识别 */
const MAX_SIDE = 1600;

export function scanPixels(data: Uint8ClampedArray, width: number, height: number): string | null {
  const hit = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  return hit ? hit.data : null;
}

/** 在后台把一张位图画到 OffscreenCanvas 上再识别；crop 是设备像素 */
export function scanBitmap(bmp: ImageBitmap, crop?: { x: number; y: number; w: number; h: number }): string | null {
  const sx = crop ? Math.max(0, Math.round(crop.x)) : 0;
  const sy = crop ? Math.max(0, Math.round(crop.y)) : 0;
  const sw = crop ? Math.min(bmp.width - sx, Math.round(crop.w)) : bmp.width;
  const sh = crop ? Math.min(bmp.height - sy, Math.round(crop.h)) : bmp.height;
  if (sw < 8 || sh < 8) return null;
  // 原尺寸先试一次；没认出来且图很大时再缩小试（大图里的小码缩了反而认不出，所以不先缩）
  const tries = [1];
  const big = Math.max(sw, sh);
  if (big > MAX_SIDE) tries.push(MAX_SIDE / big);
  // 很小的图放大一倍再试（缩略图里的码）
  if (big < 300) tries.push(2);
  for (const k of tries) {
    const w = Math.max(1, Math.round(sw * k));
    const h = Math.max(1, Math.round(sh * k));
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    // 透明背景的 PNG 码：先铺白底，不然透明处按黑色算
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = k < 1;
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
    const text = scanPixels(ctx.getImageData(0, 0, w, h).data, w, h);
    if (text !== null) return text;
  }
  return null;
}
