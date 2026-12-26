/** Trang nằm ở vạch đọc (1/3 khung nhìn) và vị trí của vạch trong trang đó, 0 đến 1. */
export function pageAtLine(pages: Array<{ top: number; height: number }>, line: number): { page: number; fraction: number } {
  let found = 0;
  pages.forEach((page, index) => { if (page.top <= line) found = index; });
  const page = pages[found];
  if (!page || page.height <= 0) return { page: 1, fraction: 0 };
  return { page: found + 1, fraction: Math.min(1, Math.max(0, (line - page.top) / page.height)) };
}

/**
 * Phóng để phần chữ vừa bề ngang điện thoại, lề giấy trắng nằm ngoài mép.
 * Trang vẫn đủ nguyên vẹn (kéo ngang là thấy lề), nên đo sai cũng không mất chữ.
 */
export function textFit(left: number, right: number): { scale: number; offset: number } {
  const pad = 0.015;
  const from = Math.max(0, left - pad);
  const width = Math.min(1, right + pad) - from;
  if (!(width > 0.3)) return { scale: 1, offset: 0 };
  const scale = Math.min(1.4, 1 / width);
  return { scale, offset: scale > 1.02 ? from : 0 };
}

/** Mép trái và phải của phần có mực trong ảnh trang (RGBA), theo tỉ lệ bề ngang. */
export function inkBounds(data: Uint8ClampedArray, width: number, height: number): { left: number; right: number } | null {
  let left = width;
  let right = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if (data[at + 3] < 32 || Math.min(data[at], data[at + 1], data[at + 2]) > 235) continue;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  }
  return right < 0 ? null : { left: left / width, right: (right + 1) / width };
}
