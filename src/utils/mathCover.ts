/**
 * Bìa của lớp, chương và đề: một màu cùng một đường đồ thị, suy ra từ mã nên không đổi giữa các trang.
 * Tọa độ chuẩn hóa: x từ 0 tới 1 (trái sang phải), y từ 0 (đỉnh khung) tới 1 (đáy khung).
 */
export const CURVES = ["parabola", "cubic", "sine", "exponential", "logarithm", "bell"] as const;
export type Curve = (typeof CURVES)[number];

/** Nền đậm, chữ trắng đều đạt tương phản trên 5:1. */
export const COVER_TONES = [
  { bg: "#4338CA", soft: "#EEF2FF", ink: "#3730A3" },
  { bg: "#0F766E", soft: "#E6F6F4", ink: "#115E59" },
  { bg: "#1D4ED8", soft: "#EAF1FF", ink: "#1E40AF" },
  { bg: "#9D174D", soft: "#FDF0F6", ink: "#9D174D" },
  { bg: "#6D28D9", soft: "#F4EFFF", ink: "#5B21B6" },
  { bg: "#A63C0C", soft: "#FFF3EB", ink: "#8F330A" },
] as const;

const hash = (text: string) => {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  value = Math.imul(value ^ (value >>> 15), 2246822507);
  return (value ^ (value >>> 13)) >>> 0;
};

export function coverOf(seed: string): { tone: number; curve: Curve } {
  const value = hash(seed);
  return { tone: value % COVER_TONES.length, curve: CURVES[Math.floor(value / COVER_TONES.length) % CURVES.length] };
}

const HEIGHT: Record<Curve, (t: number) => number> = {
  parabola: (t) => (2 * t - 1) ** 2,
  cubic: (t) => { const u = 3.6 * t - 1.8; return (u ** 3 - 2.2 * u + 2.1) / 4.2; },
  sine: (t) => 0.5 + 0.5 * Math.sin(t * Math.PI * 3),
  exponential: (t) => (Math.exp(3.2 * t) - 1) / (Math.exp(3.2) - 1),
  logarithm: (t) => Math.log(1 + 14 * t) / Math.log(15),
  bell: (t) => Math.exp(-(((t - 0.5) * 4.4) ** 2)),
};

export function curvePoint(curve: Curve, t: number): { x: number; y: number } {
  const x = Math.min(1, Math.max(0, t));
  // Chừa lề trên và dưới để nét vẽ, chấm tiến độ không bị cắt.
  return { x, y: 0.88 - 0.72 * Math.min(1, Math.max(0, HEIGHT[curve](x))) };
}

export function curvePath(curve: Curve, width: number, height: number, until = 1): string {
  if (until <= 0) return "";
  const steps = 48;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const { x, y } = curvePoint(curve, (i / steps) * Math.min(1, until));
    return `${i === 0 ? "M" : "L"}${(x * width).toFixed(2)} ${(y * height).toFixed(2)}`;
  }).join("");
}
