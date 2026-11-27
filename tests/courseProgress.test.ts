import { describe, expect, it } from "vitest";
import { bestPublishedScore, heartbeatCredit, requiredWatchSeconds } from "@/utils/courseProgress";

describe("thời gian xem tối thiểu", () => {
  it("dùng mặc định theo loại, giáo viên đặt riêng thì theo giáo viên", () => {
    expect(requiredWatchSeconds({ type: "video" })).toBe(60);
    expect(requiredWatchSeconds({ type: "pdf" })).toBe(30);
    expect(requiredWatchSeconds({ type: "pdf", minSeconds: 0 })).toBe(0);
    expect(requiredWatchSeconds({ type: "video", minSeconds: 600 })).toBe(600);
    expect(requiredWatchSeconds({ type: "video", minSeconds: 99999 })).toBe(3600);
    expect(requiredWatchSeconds({ type: "exam", minSeconds: 600 })).toBe(0);
  });
});

describe("nhịp xem", () => {
  it("nhịp đầu không có điểm", () => expect(heartbeatCredit(null, 1000)).toBe(0));
  it("nhịp dồn dập không được cộng", () => expect(heartbeatCredit(1000, 3000)).toBe(0));
  it("cộng thời gian thật, tối đa 20 giây", () => {
    expect(heartbeatCredit(0, 10_000)).toBe(10);
    expect(heartbeatCredit(0, 600_000)).toBe(20);
  });
});

describe("điểm sàn bài kiểm tra", () => {
  it("lấy điểm cao nhất, bỏ bài còn chờ chấm", () => {
    expect(bestPublishedScore([{ scores: { total: 4 } }, { scores: { total: 7.5 } }, { gradingStatus: "pending", scores: { total: 9 } }])).toBe(7.5);
  });
  it("chưa có bài nào thì null", () => {
    expect(bestPublishedScore([])).toBeNull();
    expect(bestPublishedScore([{ gradingStatus: "pending", scores: { total: 9 } }])).toBeNull();
  });
});

import { summarizeSubmissions } from "@/utils/examResultSummary";
import { gradebookAverage } from "@/utils/gradebook";

describe("tóm tắt kết quả theo đề", () => {
  const sub = (id: string, total: number, at: number, extra: object = {}) => ({ id, examId: "e1", status: "COMPLETED", scores: { total }, submittedAtMillis: at, ...extra });
  it("lấy lần gần nhất và điểm cao nhất, đếm số lần", () => {
    const [summary] = summarizeSubmissions("u1", [sub("a", 8, 100), sub("b", 5, 200), sub("c", 6, 150)]);
    expect(summary).toMatchObject({ latestSubmissionId: "b", latestTotal: 5, bestTotal: 8, attempts: 3 });
  });
  it("bài chờ chấm không tính vào điểm cao nhất; bài thử và bài dở bị bỏ", () => {
    const [summary] = summarizeSubmissions("u1", [sub("a", 9, 300, { gradingStatus: "pending" }), sub("b", 4, 100), sub("t", 10, 400, { isTeacherPreview: true }), sub("d", 10, 500, { status: "IN_PROGRESS" })]);
    expect(summary).toMatchObject({ latestSubmissionId: "a", latestTotal: null, bestTotal: 4, attempts: 2 });
  });
});

describe("sổ điểm", () => {
  it("trung bình quy về thang 10 và bỏ ô chưa có điểm", () => {
    const columns = [{ max: 10 }, { max: 20 }, { max: 10 }];
    expect(gradebookAverage([{ state: "scored", score: 8 }, { state: "scored", score: 10 }, { state: "pending" }], columns)).toBe(6.5);
    expect(gradebookAverage([{ state: "none" }, { state: "pending" }], columns)).toBeNull();
  });
});
