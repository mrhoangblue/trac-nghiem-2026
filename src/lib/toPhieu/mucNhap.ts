import { BAI_TRONG, type BaiLam, type Pt } from "./logic";

/** Mực của một câu: vòng khoanh (px tính từ tâm chữ) và nét nháp (tỉ lệ theo bề rộng câu hỏi). */
export interface MucCau {
  vong: Record<number, Pt[]>;
  nhap: Pt[][];
  /** Bề rộng câu hỏi và cỡ chữ (px) lúc viết: xem lại dựng đúng cỡ này để nét nằm đúng chỗ. */
  co?: [number, number];
}
export type MucBai = Record<string, MucCau>;
/** `de`: đáp án khoanh trên đề khi em tự tô phiếu; null khi phiếu tự chép theo đề. */
export interface GoiNhap { muc: MucBai; de: BaiLam | null }

/** Bỏ điểm quá sát nhau rồi ghi số nguyên dạng chênh lệch: nét ngắn gọn, nén tốt. */
function gon(pts: Pt[], nhan: number, sat: number): number[] {
  const ra: number[] = [];
  let [x, y] = [0, 0], truoc: Pt | null = null;
  pts.forEach((p, i) => {
    if (truoc && i < pts.length - 1 && Math.hypot(p[0] - truoc[0], p[1] - truoc[1]) < sat) return;
    truoc = p;
    const [nx, ny] = [Math.round(p[0] * nhan), Math.round(p[1] * nhan)];
    ra.push(nx - x, ny - y);
    [x, y] = [nx, ny];
  });
  return ra;
}
function mo(so: number[], nhan: number): Pt[] {
  const ra: Pt[] = [];
  let x = 0, y = 0;
  for (let i = 0; i + 1 < so.length; i += 2) { x += so[i]; y += so[i + 1]; ra.push([x / nhan, y / nhan]); }
  return ra;
}

const NHAN_VONG = 4, NHAN_NHAP = 3000;

/** Chuỗi JSON của cả bài: lưu trên máy và đẩy lên R2 (một file cho một lượt làm bài). */
export function dongGoi({ muc, de }: GoiNhap): string {
  return JSON.stringify({ v: 1, ...(de ? { de } : {}), cau: Object.fromEntries(Object.entries(muc)
    .filter(([, m]) => m.nhap.length || Object.keys(m.vong).length)
    .map(([k, m]) => [k, {
      ...(m.co ? { w: m.co } : {}),
      o: Object.fromEntries(Object.entries(m.vong).map(([i, p]) => [i, gon(p, NHAN_VONG, 1.5)])),
      n: m.nhap.map((p) => gon(p, NHAN_NHAP, 0.0025)),
    }])) });
}

const laSo = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === "number" && Number.isFinite(x));

/** null khi không có gì hoặc dữ liệu hỏng: bài vẫn mở được, chỉ mất nét nháp. */
export function moGoi(text: string | null | undefined): GoiNhap | null {
  try {
    const goi = JSON.parse(text ?? "") as { v: number; de?: Partial<BaiLam>; cau?: Record<string, { w?: unknown; o?: Record<string, unknown>; n?: unknown[] }> };
    if (goi?.v !== 1) return null;
    const muc: MucBai = {};
    for (const [k, m] of Object.entries(goi.cau ?? {})) {
      muc[k] = {
        vong: Object.fromEntries(Object.entries(m.o ?? {}).flatMap(([i, s]) => (laSo(s) ? [[Number(i), mo(s, NHAN_VONG)]] : []))),
        nhap: (Array.isArray(m.n) ? m.n : []).filter(laSo).map((s) => mo(s, NHAN_NHAP)),
        ...(laSo(m.w) && m.w.length === 2 && m.w.every((x) => x > 0) ? { co: m.w as [number, number] } : {}),
      };
    }
    return { muc, de: goi.de ? { ...BAI_TRONG, ...goi.de } : null };
  } catch { return null; }
}

/** Gộp bản đã lưu với phần vừa làm; trùng câu thì lấy phần vừa làm. */
export function gopNhap(cu: GoiNhap, moi: GoiNhap): GoiNhap {
  const de = cu.de && moi.de
    ? { p1: { ...cu.de.p1, ...moi.de.p1 }, p2: { ...cu.de.p2, ...moi.de.p2 }, p3: { ...cu.de.p3, ...moi.de.p3 } }
    : moi.de ?? cu.de;
  return { muc: { ...cu.muc, ...moi.muc }, de };
}
