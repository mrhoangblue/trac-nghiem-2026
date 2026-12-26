import { describe, expect, it } from "vitest";
import { appendPages, movePage } from "@/utils/uploadPages";

const pages = (...keys: string[]) => keys.map((key) => ({ key }));

describe("các trang bài tập em chụp", () => {
  it("chụp thêm trang thì giữ các trang trước, không vượt quá số trang cho phép", () => {
    expect(appendPages(pages("a"), pages("b", "c"), 10)).toEqual(pages("a", "b", "c"));
    expect(appendPages(pages("a", "b"), pages("c", "d"), 3)).toEqual(pages("a", "b", "c"));
  });
  it("đổi thứ tự trang, ra ngoài hai đầu thì giữ nguyên", () => {
    expect(movePage(pages("a", "b", "c"), 2, -1)).toEqual(pages("a", "c", "b"));
    expect(movePage(pages("a", "b"), 0, -1)).toEqual(pages("a", "b"));
    expect(movePage(pages("a", "b"), 1, 1)).toEqual(pages("a", "b"));
  });
});
