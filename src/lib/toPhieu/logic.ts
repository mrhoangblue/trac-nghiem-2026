/** Logic thuần của "nhìn đề – tô phiếu": nhận nét khoanh, đổi ô tô ↔ đáp án, so đề với phiếu. */

export type Pt = [number, number];
/** Đáp án theo số câu TRONG TỪNG PHẦN (như phiếu giấy). */
export interface BaiLam {
  p1: Record<number, number>;
  p2: Record<number, (boolean | null)[]>;
  /** 4 ô của mỗi câu trả lời ngắn, ô trống là "". */
  p3: Record<number, string[]>;
}
export const BAI_TRONG: BaiLam = { p1: {}, p2: {}, p3: {} };

/** sec, key, nhãn, x, y, r: x và r theo bề rộng phiếu, y theo chiều cao phiếu (0..1). */
export type O = [string, string, string, number, number, number];
export interface MauPhieu { ten: string; counts: number[]; ratio: number; bubbles: O[] }

// ── Nét khoanh trên đề ───────────────────────────────────────────────────────

export type KetQuaNet =
  | { kieu: "khoanh"; dich: number }
  | { kieu: "gach"; dich: number }
  | { kieu: "nhieu" }
  | { kieu: "nhap" };

function trongDaGiac([x, y]: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Nét vừa vẽ là khoanh phương án nào? `dich` là tâm các chữ A/B/C/D (hay Đ/S) cùng hệ toạ độ với nét.
 * - Khép gần kín quanh đúng một chữ: khoanh. Quanh nhiều chữ: báo để em khoanh lại, không đoán.
 * - Nét gần thẳng cắt qua một chữ: gạch bỏ.
 * - Còn lại: chữ nháp, không đổi đáp án.
 */
export function nhanNet(net: Pt[], dich: Pt[], banKinh = 14): KetQuaNet {
  if (net.length < 3) return { kieu: "nhap" };
  const xs = net.map((p) => p[0]), ys = net.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const dau = net[0], cuoi = net[net.length - 1];
  const ho = Math.hypot(dau[0] - cuoi[0], dau[1] - cuoi[1]);
  const cheo = Math.hypot(w, h);
  if (Math.min(w, h) >= 10 && ho <= cheo * 0.6) {
    const trong = dich.flatMap((p, i) => (trongDaGiac(p, net) ? [i] : []));
    if (trong.length === 1) return { kieu: "khoanh", dich: trong[0] };
    if (trong.length > 1) return { kieu: "nhieu" };
    // Khoanh lệch: tâm chữ nằm ngoài nét một chút nhưng nét vẫn ôm sát chữ đó.
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const gan = dich.flatMap((p, i) => (Math.hypot(p[0] - cx, p[1] - cy) <= banKinh ? [i] : []));
    return cheo <= banKinh * 6 && gan.length === 1 ? { kieu: "khoanh", dich: gan[0] } : { kieu: "nhap" };
  }
  if (cheo >= 14 && cheo <= banKinh * 6 && ho > cheo * 0.8) {
    const cat = dich.flatMap((p, i) => (net.some((n) => Math.hypot(n[0] - p[0], n[1] - p[1]) <= banKinh * 0.7) ? [i] : []));
    if (cat.length === 1) return { kieu: "gach", dich: cat[0] };
  }
  return { kieu: "nhap" };
}

/** Nét ngón tay đi gần thẳng theo chiều dọc một đoạn dài: là vuốt để cuộn, không phải khoanh. */
export function laVuotDoc(net: Pt[]): boolean {
  const [x0, y0] = net[0], y1 = net[net.length - 1][1];
  const dy = Math.abs(y1 - y0);
  // Đoạn ngắn phải rất thẳng: nửa vòng bầu dục cao cũng đi dọc nhưng phình ra bên.
  return dy > 34 && Math.max(...net.map((p) => Math.abs(p[0] - x0))) < dy * (dy > 70 ? 0.45 : 0.2);
}

// ── Đáp án ↔ ô trên phiếu ────────────────────────────────────────────────────

const YS = "abcd";

export function oDaTo(bai: BaiLam, [sec, key, lab]: O): boolean {
  if (sec === "P1") return bai.p1[Number(key)] === "ABCD".indexOf(lab);
  if (sec === "P2") return bai.p2[Number(key.slice(0, -1))]?.[YS.indexOf(key.slice(-1))] === (lab === "Đ");
  if (sec === "P3") { const [q, c] = key.split("c"); return bai.p3[Number(q)]?.[Number(c)] === lab; }
  return false;
}

/** Tô một ô; tô lại ô đang tô thì tẩy. Mỗi hàng (hay mỗi cột Phần III) chỉ giữ một ô. */
export function toO(bai: BaiLam, o: O): BaiLam {
  const [sec, key, lab] = o;
  const tay = oDaTo(bai, o);
  if (sec === "P1") {
    const p1 = { ...bai.p1 };
    if (tay) delete p1[Number(key)]; else p1[Number(key)] = "ABCD".indexOf(lab);
    return { ...bai, p1 };
  }
  if (sec === "P2") {
    const q = Number(key.slice(0, -1));
    const y = Array.from({ length: 4 }, (_, i) => bai.p2[q]?.[i] ?? null);
    y[YS.indexOf(key.slice(-1))] = tay ? null : lab === "Đ";
    return { ...bai, p2: { ...bai.p2, [q]: y } };
  }
  if (sec === "P3") {
    const [q, c] = key.split("c").map(Number);
    const cot = Array.from({ length: 4 }, (_, i) => bai.p3[q]?.[i] ?? "");
    cot[c] = tay ? "" : lab;
    return { ...bai, p3: { ...bai.p3, [q]: cot } };
  }
  return bai;
}

/** Chữ viết ở dòng "Trả lời" → 4 ô của phiếu; null khi phiếu không ghi được (quá 4 ký tự, dấu sai chỗ). */
export function chuoiThanhO(text: string): string[] | null {
  const s = text.trim().replace(/\./g, ",").replace(/−/g, "-");
  if (!/^-?\d*(,\d*)?$/.test(s) || s.length > 4) return null;
  // Phiếu Bộ: dấu trừ chỉ ở cột 1, dấu phẩy chỉ ở cột 2–3.
  const phay = s.indexOf(",");
  if (phay === 0 || phay === 3) return null;
  return Array.from({ length: 4 }, (_, i) => s[i] ?? "");
}

export const oThanhChuoi = (cot?: string[]) => (cot ?? []).join("");

/** Tô sai quy cách ở Phần III (ô trống giữa hai ô đã tô, hai dấu phẩy…): máy chấm sẽ đọc khác ý em. */
export function p3SaiCach(cot?: string[]): boolean {
  if (!cot || cot.every((c) => !c)) return false;
  const dau = cot.findIndex(Boolean), cuoi = 3 - [...cot].reverse().findIndex(Boolean);
  if (cot.slice(dau, cuoi + 1).some((c) => !c)) return true;
  return !/^-?\d+(,\d+)?$/.test(oThanhChuoi(cot));
}

// ── Kiểm tra trước khi nộp ───────────────────────────────────────────────────

export interface CauLech { cau: string; de: string; phieu: string }

export function soSanh(de: BaiLam, phieu: BaiLam, counts: number[]) {
  const lech: CauLech[] = [], trong: string[] = [], saiCach: string[] = [];
  const chu = (v: number | undefined) => (v === undefined ? "trống" : "ABCD"[v]);
  const ds = (v: boolean | null | undefined) => (v === true ? "Đúng" : v === false ? "Sai" : "trống");
  for (let q = 1; q <= counts[0]; q++) {
    if (phieu.p1[q] === undefined) trong.push(`I.${q}`);
    if (de.p1[q] !== undefined && de.p1[q] !== phieu.p1[q]) lech.push({ cau: `Phần I, câu ${q}`, de: chu(de.p1[q]), phieu: chu(phieu.p1[q]) });
  }
  for (let q = 1; q <= counts[1]; q++) for (let i = 0; i < 4; i++) {
    const a = de.p2[q]?.[i] ?? null, b = phieu.p2[q]?.[i] ?? null;
    if (b === null) trong.push(`II.${q}${YS[i]}`);
    if (a !== null && a !== b) lech.push({ cau: `Phần II, câu ${q}${YS[i]}`, de: ds(a), phieu: ds(b) });
  }
  for (let q = 1; q <= counts[2]; q++) {
    const a = oThanhChuoi(de.p3[q]), b = oThanhChuoi(phieu.p3[q]);
    if (!b) trong.push(`III.${q}`);
    else if (p3SaiCach(phieu.p3[q])) saiCach.push(`III.${q}`);
    if (a && a !== b) lech.push({ cau: `Phần III, câu ${q}`, de: a, phieu: b || "trống" });
  }
  return { lech, trong, saiCach };
}

/** Số câu đã trả lời trên phiếu (Phần II tính khi đủ 4 ý). */
export function demDaLam(b: BaiLam): number {
  return Object.keys(b.p1).length
    + Object.values(b.p2).filter((y) => y.length === 4 && y.every((v) => v !== null)).length
    + Object.values(b.p3).filter((c) => c.some(Boolean)).length;
}

/** Mẫu A4 dọc vừa nhất (ít tốn bề ngang màn hình), không có mới dùng A5 ngang; null khi đề dài hơn mọi mẫu (khi đó giữ cách làm bài cũ). */
export function chonMau(mau: Record<string, MauPhieu>, need: number[]): string | null {
  const vua = Object.entries(mau).filter(([, m]) => m.counts.every((c, i) => c >= need[i]));
  vua.sort((a, b) => Number(a[1].ratio > 1) - Number(b[1].ratio > 1) || a[1].bubbles.length - b[1].bubbles.length);
  return vua[0]?.[0] ?? null;
}

// ── Đề thật ↔ phiếu ──────────────────────────────────────────────────────────

export type Phan = "P1" | "P2" | "P3";
export const PHAN_CUA: Record<string, Phan> = { multiple_choice: "P1", true_false: "P2", short_answer: "P3" };
const LA_MA: Record<Phan, string> = { P1: "I", P2: "II", P3: "III" };

export interface DapAn { p1Ans: Record<number, number>; p2Ans: Record<number, (boolean | null)[]>; p3Ans: Record<number, string> }
/** Vị trí của một câu trên phiếu; `thu` là thứ tự trong cả đề (từ 0). */
export interface ChoCau { sec: Phan; so: number; thu: number }

/** Phiếu đánh số lại từ 1 ở mỗi phần, còn bài làm lưu theo id câu: bảng đổi qua lại. */
export function lapBang(cau: Array<{ id: number; type: string }>) {
  const ids: Record<Phan, number[]> = { P1: [], P2: [], P3: [] };
  const cho = new Map<number, ChoCau>();
  cau.forEach((c, thu) => {
    const sec = PHAN_CUA[c.type];
    if (!sec) return;
    ids[sec].push(c.id);
    cho.set(c.id, { sec, so: ids[sec].length, thu });
  });
  return { ids, cho, counts: [ids.P1.length, ids.P2.length, ids.P3.length] };
}
export type BangCau = ReturnType<typeof lapBang>;

/** "II.3": cách gọi câu khi mỗi phần đánh số lại từ 1. */
export const tenCau = ({ sec, so }: ChoCau) => `${LA_MA[sec]}.${so}`;

/** 4 ô Phần III lưu thành chuỗi; ô trống ở giữa giữ bằng dấu cách để mở lại vẫn đúng cột. */
export const oThanhLuu = (cot: string[]) => cot.map((c) => c || " ").join("").trimEnd();
export const luuThanhO = (s: string | undefined) => Array.from({ length: 4 }, (_, i) => (s ?? "")[i]?.trim() ?? "");

export function tuDapAn(bang: BangCau, { p1Ans, p2Ans, p3Ans }: DapAn): BaiLam {
  const bai: BaiLam = { p1: {}, p2: {}, p3: {} };
  bang.ids.P1.forEach((id, i) => { if (p1Ans[id] !== undefined) bai.p1[i + 1] = p1Ans[id]; });
  bang.ids.P2.forEach((id, i) => { if (p2Ans[id]) bai.p2[i + 1] = p2Ans[id]; });
  bang.ids.P3.forEach((id, i) => { if (p3Ans[id]?.trim()) bai.p3[i + 1] = luuThanhO(p3Ans[id]); });
  return bai;
}
