import { describe, expect, it } from "vitest";
import {
  ESSAY_OPEN_WINDOW_DEFAULT, ESSAY_RESET_MINUTES, essayFileKeysOf, essayOpenWindowMinutes, essayResetMinutes, pendingEssayReopen, pickEssayResetTarget,
} from "@/utils/essayReset";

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

describe("reset tự luận: hạn để học sinh mở bài", () => {
  it("mặc định 24 giờ; đổi phút/giờ ra phút, giới hạn 1 phút – 30 ngày", () => {
    expect(ESSAY_OPEN_WINDOW_DEFAULT).toEqual({ value: 24, unit: "hour" });
    expect(essayOpenWindowMinutes(undefined, undefined)).toBe(24 * 60);
    expect(essayOpenWindowMinutes(90, "minute")).toBe(90);
    expect(essayOpenWindowMinutes(2, "hour")).toBe(120);
    expect(essayOpenWindowMinutes("rác", "hour")).toBe(24 * 60);
    expect(essayOpenWindowMinutes(0, "minute")).toBe(1);
    expect(essayOpenWindowMinutes(10_000, "hour")).toBe(30 * 24 * 60);
    expect(essayOpenWindowMinutes(5, "lạ")).toBe(5 * 60);
  });
});

describe("reset tự luận: chờ học sinh mở bài mới tính giờ", () => {
  const at = (millis: number) => ({ toMillis: () => millis });
  const base = { status: "COMPLETED", gradingStatus: "pending" };

  it("nhận lượt đang chờ mở, còn trong hạn", () => {
    const data = { ...base, essay: { reopen: { minutes: 10, openBy: at(5_000) } } };
    expect(pendingEssayReopen(data, 1_000)).toEqual({ minutes: 10, openByMillis: 5_000 });
  });

  it("quá hạn mở, đã bắt đầu tính giờ, đã chấm hoặc đã hoàn tất thì không nhận", () => {
    const reopen = { minutes: 10, openBy: at(5_000) };
    expect(pendingEssayReopen({ ...base, essay: { reopen } }, 6_000)).toBeNull();
    expect(pendingEssayReopen({ ...base, essay: { reopen, uploadDeadline: at(9_000) } }, 1_000)).toBeNull();
    expect(pendingEssayReopen({ ...base, gradingStatus: "graded", essay: { reopen } }, 1_000)).toBeNull();
    expect(pendingEssayReopen({ ...base, essay: { reopen, finalizedAt: at(500) } }, 1_000)).toBeNull();
    expect(pendingEssayReopen({ ...base, essay: {} }, 1_000)).toBeNull();
    expect(pendingEssayReopen(base, 1_000)).toBeNull();
  });

  it("số phút hỏng thì dùng 10 phút", () => {
    const data = { ...base, essay: { reopen: { minutes: "rác", openBy: at(5_000) } } };
    expect(pendingEssayReopen(data, 1_000)?.minutes).toBe(10);
  });
});
