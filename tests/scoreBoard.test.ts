import { describe, expect, it } from "vitest";
import { scoreBoardForStudent } from "@/utils/classRanking";
const s = (id: string, done: number, avg: number) => ({ studentId: id, fullName: id, avatarUrl: "", completedExamCount: done, bestScoreAverage: avg, attemptCount: done });
const list = [s("a", 1, 9), s("b", 1, 8), s("c", 1, 7), s("d", 1, 6), s("e", 1, 5), s("f", 0, 0)];

describe("bảng điểm học sinh nhìn thấy", () => {
  it("chỉ ba bạn đầu và chính em, kèm đúng hạng", () => {
    const view = scoreBoardForStudent(list, "e");
    expect(view.scoreBoard.map((row) => [row.student.studentId, row.rank])).toEqual([["a", 1], ["b", 2], ["c", 3], ["e", 5]]);
  });
  it("điểm của các bạn khác không được gửi xuống máy", () => {
    const view = scoreBoardForStudent(list, "e");
    expect(view.students.find((item) => item.studentId === "d")?.bestScoreAverage).toBeNull();
    expect(view.students.find((item) => item.studentId === "a")?.bestScoreAverage).toBeNull();
    expect(JSON.stringify(view)).not.toContain('"bestScoreAverage":6');
  });
  it("em đứng trong ba bạn đầu thì không lặp", () => {
    expect(scoreBoardForStudent(list, "b").scoreBoard).toHaveLength(3);
  });
  it("em chưa làm bài thì chỉ có ba bạn đầu", () => {
    expect(scoreBoardForStudent(list, "f").scoreBoard.map((row) => row.student.studentId)).toEqual(["a", "b", "c"]);
  });
});
