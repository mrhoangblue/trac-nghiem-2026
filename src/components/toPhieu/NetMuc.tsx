"use client";

import getStroke from "perfect-freehand";
import type { Pt } from "@/lib/toPhieu/logic";

/** Nét bút bi: chuyển các điểm thành một mảng kín, đầu và cuối thon. */
export function duongMuc(pts: Pt[], size = 2.6): string {
  const vien = getStroke(pts, { size, thinning: 0.35, smoothing: 0.6, streamline: 0.35, simulatePressure: true });
  if (!vien.length) return "";
  return `M${vien.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
}

/** Vòng khoanh mặc định khi em chỉ chạm, hoặc đáp án đến từ phiếu. Mỗi hạt giống ra một vòng hơi khác. */
export function vongKhoanh(hat: number): Pt[] {
  const lech = ((hat * 37) % 11) / 11;
  return Array.from({ length: 34 }, (_, i) => {
    const t = -2.2 + lech + (i / 33) * (2 * Math.PI + 0.45);
    const r = 15.5 + 1.3 * Math.sin(t * 2 + hat) + (i / 33) * 1.6;
    return [r * 1.06 * Math.cos(t), r * 0.95 * Math.sin(t)] as Pt;
  });
}
