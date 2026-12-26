import { describe, expect, it } from "vitest";
import { inkBounds, pageAtLine, textFit } from "@/utils/pdfView";

describe("trang đang đọc", () => {
  const pages = [{ top: 0, height: 1000 }, { top: 1010, height: 1000 }, { top: 2020, height: 1000 }];
  it("lấy trang nằm ở vạch đọc, dù trang cao hơn màn hình nhiều lần", () => {
    expect(pageAtLine(pages, 1510)).toEqual({ page: 2, fraction: 0.5 });
  });
  it("khe giữa hai trang tính là cuối trang trên", () => {
    expect(pageAtLine(pages, 1005)).toEqual({ page: 1, fraction: 1 });
  });
  it("chưa có trang nào thì là trang 1", () => expect(pageAtLine([], 50)).toEqual({ page: 1, fraction: 0 }));
});

describe("vừa chữ trên điện thoại", () => {
  it("phóng cho phần chữ đầy bề ngang", () => {
    const fit = textFit(0.1, 0.9);
    expect(fit.scale).toBeCloseTo(1 / 0.83, 3);
    expect(fit.offset).toBeCloseTo(0.085, 3);
  });
  it("chữ sát lề thì giữ nguyên", () => expect(textFit(0, 1)).toEqual({ scale: 1, offset: 0 }));
  it("trang gần như trống thì không phóng", () => expect(textFit(0.5, 0.6)).toEqual({ scale: 1, offset: 0 }));
  it("tìm mép mực, bỏ qua nền trắng", () => {
    const data = new Uint8ClampedArray(10 * 2 * 4).fill(255);
    for (const x of [2, 7]) data.set([0, 0, 0, 255], (10 + x) * 4);
    expect(inkBounds(data, 10, 2)).toEqual({ left: 0.2, right: 0.8 });
    expect(inkBounds(new Uint8ClampedArray(8).fill(255), 2, 1)).toBeNull();
  });
});
