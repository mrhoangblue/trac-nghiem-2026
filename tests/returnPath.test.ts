import { describe, expect, it } from "vitest";
import { onboardingReturnPath } from "@/utils/returnPath";

describe("quay lại đúng chỗ sau khi điền hồ sơ", () => {
  it("giữ link mời lớp và link đề", () => {
    expect(onboardingReturnPath("/join/lop11")).toBe("/join/lop11");
    expect(onboardingReturnPath("/quiz/uDJN8qshiqg")).toBe("/quiz/uDJN8qshiqg");
  });
  it("bỏ mọi địa chỉ khác, kể cả địa chỉ ngoài web", () => {
    for (const path of [null, "", "/", "/admin/users", "/join/", "/join/a/b", "/join/../admin", "//evil.com/join/a", "https://evil.com", "/join/a?next=//evil.com"]) {
      expect(onboardingReturnPath(path)).toBeNull();
    }
  });
});
