import { describe, expect, it } from "vitest";
import { toggleMinusCells } from "@/utils/shortAnswer";

describe("dấu âm ở ô trả lời ngắn", () => {
  it("đủ 4 ô thì không chèn, không làm mất chữ số cuối", () => expect(toggleMinusCells(["1", "2", "3", "4"])).toBeNull());
  it("còn chỗ thì chèn vào đầu", () => expect(toggleMinusCells(["1", ",", "5", ""])).toEqual(["-", "1", ",", "5"]));
  it("bấm lần nữa thì bỏ dấu âm", () => expect(toggleMinusCells(["-", "1", ",", "5"])).toEqual(["1", ",", "5", ""]));
  it("ô trống ở giữa thì dồn lại", () => expect(toggleMinusCells(["", "7", "", ""])).toEqual(["-", "7", "", ""]));
});
