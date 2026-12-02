import { describe, expect, it } from "vitest";
import { examAudienceChanged } from "@/utils/examAnswerRelease";

describe("đổi đối tượng được giao thì phải công bố lại đáp án", () => {
  it("giữ dấu công bố khi lớp được giao không đổi (kể cả khác thứ tự, trùng lặp)", () => {
    expect(examAudienceChanged(
      { targetType: "classes", targetClassIds: ["12A1", "12A2"] },
      { targetType: "classes", targetClassIds: ["12A2", "12A1", "12A1"] },
    )).toBe(false);
  });

  it("xoá dấu công bố khi giao cho lớp khác", () => {
    expect(examAudienceChanged(
      { targetType: "classes", targetClassIds: ["12A1"] },
      { targetType: "classes", targetClassIds: ["12A2"] },
    )).toBe(true);
  });

  it("xoá dấu công bố khi thêm lớp mới vào danh sách", () => {
    expect(examAudienceChanged(
      { targetType: "classes", targetClassIds: ["12A1"] },
      { targetType: "classes", targetClassIds: ["12A1", "12A2"] },
    )).toBe(true);
  });

  it("xoá dấu công bố khi đổi phạm vi giao đề", () => {
    expect(examAudienceChanged(
      { targetType: "classes", targetClassIds: ["12A1"] },
      { targetType: "both", targetClassIds: ["12A1"] },
    )).toBe(true);
    expect(examAudienceChanged(
      { targetType: "all", targetClassIds: [] },
      { targetType: "classes", targetClassIds: ["12A1"] },
    )).toBe(true);
  });

  it("đề cũ không có trường phạm vi được coi là giao cho tất cả", () => {
    expect(examAudienceChanged({}, { targetType: "all", targetClassIds: [] })).toBe(false);
  });
});
