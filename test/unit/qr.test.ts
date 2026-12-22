import { describe, expect, it } from 'vitest';
import { QR_MAX_BYTES, qrMatrix } from '../../src/qr/encode';
import { scanPixels } from '../../src/qr/decode';

/** 把格子画成 RGBA 像素（每格 4 像素，四周 4 格白边），交给识别 */
function render(m: boolean[][]): { data: Uint8ClampedArray; size: number } {
  const cell = 4;
  const size = (m.length + 8) * cell;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  m.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (!dark) return;
      for (let y = 0; y < cell; y++)
        for (let x = 0; x < cell; x++) {
          const i = (((r + 4) * cell + y) * size + (c + 4) * cell + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
    }),
  );
  return { data, size };
}

describe('二维码', () => {
  it('生成的码能原样认回来（含中文）', () => {
    for (const text of ['https://example.com/a?b=1', '扫一扫：二维码测试 ✓', 'x'.repeat(500)]) {
      const m = qrMatrix(text)!;
      const { data, size } = render(m);
      expect(scanPixels(data, size, size)).toBe(text);
    }
  });
  it('空内容、太长的内容不生成', () => {
    expect(qrMatrix('')).toBeNull();
    expect(qrMatrix('a'.repeat(QR_MAX_BYTES + 1))).toBeNull();
    expect(qrMatrix('a'.repeat(QR_MAX_BYTES))).not.toBeNull();
  });
});
