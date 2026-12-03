import { describe, expect, it } from "vitest";
import { ESSAY_RESET_MINUTES, essayFileKeysOf, essayResetMinutes, pickEssayResetTarget } from "@/utils/essayReset";

const sub = (id: string, data: Record<string, unknown>, submittedAtMillis = 0) => ({ id, data, submittedAtMillis });

describe("reset tự luận: chọn lượt cần mở lại", () => {
  it("chọn lượt đã nộp gần nhất có phần tự luận (chờ chấm hoặc đã chấm)", () => {
    const target = pickEssayResetTarget([
      sub("old", { status: "COMPLETED", gradingStatus: "graded" }, 100),
      sub("new", { status: "COMPLETED", gradingStatus: "pending" }, 200),
    ]);
    expect(target?.id).toBe("new");
  });

  it("bỏ qua lượt đang làm, lượt không có tự luận và lượt giáo viên làm thử", () => {
    const target = pickEssayResetTarget([
      sub("doing", { status: "IN_PROGRESS" }, 900),
      sub("plain", { status: "COMPLETED" }, 800),
      sub("preview", { status: "COMPLETED", gradingStatus: "pending", isTeacherPreview: true }, 700),
      sub("real", { status: "COMPLETED", gradingStatus: "graded" }, 100),
    ]);
    expect(target?.id).toBe("real");
  });

  it("không có lượt phù hợp thì trả null", () => {
    expect(pickEssayResetTarget([sub("doing", { status: "IN_PROGRESS" })])).toBeNull();
    expect(pickEssayResetTarget([])).toBeNull();
  });
});

describe("reset: gom ảnh bài làm cần xoá", () => {
  it("lấy key ảnh tự luận của mọi lượt, bỏ trùng và bỏ key lạ", () => {
    const keys = essayFileKeysOf([
      { essay: { files: [{ key: "essay-submissions/a.jpg" }, { key: "essay-submissions/b.pdf" }] } },
      { essay: { files: [{ key: "essay-submissions/a.jpg" }, { key: "exam-assets/x.png" }, { nope: 1 }] } },
      {},
      { essay: { files: "rác" } },
    ]);
    expect(keys).toEqual(["essay-submissions/a.jpg", "essay-submissions/b.pdf"]);
  });
});

describe("reset tự luận: số phút mở lại", () => {
  it("mặc định 10 phút, giới hạn 1–120 phút", () => {
    expect(ESSAY_RESET_MINUTES).toBe(10);
    expect(essayResetMinutes(undefined)).toBe(10);
    expect(essayResetMinutes("rác")).toBe(10);
    expect(essayResetMinutes(15)).toBe(15);
    expect(essayResetMinutes(0)).toBe(1);
    expect(essayResetMinutes(500)).toBe(120);
    expect(essayResetMinutes(7.6)).toBe(8);
  });
});
