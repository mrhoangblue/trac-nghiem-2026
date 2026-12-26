import { describe, expect, it } from "vitest";
import { readClassCode } from "@/utils/classCode";

describe("mã lớp em gõ hoặc dán", () => {
  it("bỏ dấu cách, gạch và viết hoa", () => {
    expect(readClassCode(" abc-23 4 ")).toEqual({ code: "ABC234", rejected: "" });
  });
  it("báo ký tự mã lớp không bao giờ có", () => {
    expect(readClassCode("O1BC23")).toEqual({ code: "BC23", rejected: "O1" });
  });
  it("chỉ lấy 6 ký tự đầu", () => {
    expect(readClassCode("ABC234XY").code).toBe("ABC234");
  });
});
