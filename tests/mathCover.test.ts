import { describe, expect, it } from "vitest";
import { CURVES, coverOf, curvePath, curvePoint } from "@/utils/mathCover";

describe("bìa đồ thị", () => {
  it("cùng một lớp luôn ra cùng màu và cùng đường; nhiều lớp thì không trùng hết nhau", () => {
    expect(coverOf("lop11")).toEqual(coverOf("lop11"));
    const kinds = new Set(Array.from({ length: 40 }, (_, i) => { const c = coverOf(`lop-${i}`); return `${c.tone}-${c.curve}`; }));
    expect(kinds.size).toBeGreaterThan(8);
  });
  it("mọi đường nằm gọn trong khung, đi từ trái sang phải", () => {
    for (const curve of CURVES) for (const t of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const { x, y } = curvePoint(curve, t);
      expect(x).toBeCloseTo(t);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
    }
  });
  it("đường tới 0% rỗng, tới giữa thì dừng đúng tại điểm tiến độ", () => {
    expect(curvePath(CURVES[0], 100, 50, 0)).toBe("");
    const last = curvePath(CURVES[0], 100, 50, 0.5).split("L").pop()!.split(" ").map(Number);
    const point = curvePoint(CURVES[0], 0.5);
    expect(last[0]).toBeCloseTo(point.x * 100, 1);
    expect(last[1]).toBeCloseTo(point.y * 50, 1);
  });
});
