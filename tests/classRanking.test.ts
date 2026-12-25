import { describe, expect, it } from "vitest";
import { personalTrend, rankStudents } from "@/utils/classRanking";

const s = (id: string, done: number, avg: number) => ({ studentId: id, fullName: id, avatarUrl: "", completedExamCount: done, bestScoreAverage: avg, attemptCount: done });

describe("xếp hạng lớp", () => {
  it("em chưa làm bài nào thì chưa có hạng", () => {
    expect(rankStudents([s("a", 0, 0), s("b", 2, 6)], "completion").map((row) => [row.student.studentId, row.rank])).toEqual([["b", 1]]);
    expect(rankStudents([s("a", 0, 0)], "score")).toEqual([]);
  });
  it("bằng nhau thì cùng hạng, hạng sau nhảy số", () => {
    expect(rankStudents([s("a", 2, 5), s("b", 2, 9), s("c", 1, 10)], "completion").map((row) => row.rank)).toEqual([1, 1, 3]);
    expect(rankStudents([s("a", 2, 5), s("b", 2, 9), s("c", 1, 10)], "score").map((row) => row.student.studentId)).toEqual(["c", "b", "a"]);
  });
});

describe("so với chính mình", () => {
  it("cần từ hai đề mới so được", () => {
    expect(personalTrend([])).toBeNull();
    expect(personalTrend([{ score: 7 }])).toBeNull();
  });
  it("đề gần nhất so với trung bình các đề trước", () => {
    expect(personalTrend([{ score: 5 }, { score: 6 }, { score: 7.25 }])).toEqual({ latest: 7.25, previousAverage: 5.5, change: 1.75 });
    expect(personalTrend([{ score: 8 }, { score: 6 }])!.change).toBe(-2);
  });
});
