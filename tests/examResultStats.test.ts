import { describe, expect, test } from "vitest";
import { classBreakdown, compareVietnameseNames, matchesSearch, questionStats, scoreSummary, sortStudents, type ResultStudent } from "@/utils/examResultStats";

const student = (over: Partial<ResultStudent>): ResultStudent => ({
  key: over.email ?? "x", name: "Học sinh", email: "x@example.com", total: 0, p1: 0, p2: 0, p3: 0,
  part1Results: [], part2Results: [], part3Results: [], ...over,
});

describe("questionStats", () => {
  const students = [
    student({ email: "a@x", part1Results: [true, false], part2Results: [4], part3Results: [true], p1Choices: [0, 2] }),
    student({ email: "b@x", part1Results: [true, false], part2Results: [2], part3Results: [false], p1Choices: [0, 2] }),
    student({ email: "c@x", part1Results: [false, true], part2Results: [3], part3Results: [false], p1Choices: [null, 1] }),
  ];
  const stats = questionStats(students, { p1: 2, p2: 1, p3: 1 }, [0, 1]);

  test("đánh số câu liên tục qua các phần và tính tỉ lệ đúng", () => {
    expect(stats.map((item) => [item.number, item.part, item.correct])).toEqual([[1, "P1", 2], [2, "P1", 1], [3, "P2", 1], [4, "P3", 1]]);
    expect(stats[0].rate).toBeCloseTo(2 / 3);
  });
  test("phần I: đếm lựa chọn, bỏ trống và phương án sai phổ biến nhất", () => {
    expect(stats[0].choices).toEqual([2, 0, 0, 0]);
    expect(stats[0].blank).toBe(1);
    expect(stats[0].topWrong).toBeNull();
    expect(stats[1].topWrong).toEqual({ option: 2, count: 2 });
  });
  test("phần II: số ý đúng trung bình", () => {
    expect(stats[2].averageMatches).toBe(3);
  });
  test("không có dữ liệu lựa chọn thì không bịa", () => {
    const plain = questionStats([student({ part1Results: [true] })], { p1: 1, p2: 0, p3: 0 }, [0]);
    expect(plain[0].choices).toBeUndefined();
  });
});

describe("scoreSummary", () => {
  test("trung bình, trung vị, phân loại và tỉ lệ đạt", () => {
    const summary = scoreSummary([student({ total: 9, p1: 3 }), student({ total: 6, p1: 2 }), student({ total: 4, p1: 1 }), student({ total: 8, p1: 2 })]);
    expect(summary).toMatchObject({ count: 4, average: 6.75, p1: 2, highest: 9, lowest: 4, median: 7, high: 2, mid: 1, low: 1, passRate: 0.75 });
  });
  test("không có học sinh", () => {
    expect(scoreSummary([]).count).toBe(0);
  });
});

describe("classBreakdown", () => {
  const classes = [
    { id: "c1", name: "11A1", students: [{ uid: "u1", name: "Trần An", email: "an@x" }, { uid: "u2", name: "Lê Bình", email: "binh@x" }, { uid: "u3", name: "Phan Chi", email: "chi@x" }] },
    { id: "c2", name: "11A3", students: [{ uid: "u4", name: "Vũ Dũng", email: "dung@x" }] },
  ];
  const rows = [
    student({ email: "an@x", studentId: "u1", total: 8 }),
    student({ email: "BINH@x", studentId: null, total: 4 }),
    student({ email: "khac@x", studentId: "u9", total: 10 }),
  ];
  const result = classBreakdown(rows, classes);

  test("ghép học sinh theo uid hoặc email, liệt kê người chưa nộp", () => {
    expect(result[0]).toMatchObject({ rosterSize: 3, submitted: 2 });
    expect(result[0].missing.map((item) => item.name)).toEqual(["Phan Chi"]);
    expect(result[0].summary.average).toBe(6);
    expect(result[1]).toMatchObject({ submitted: 0 });
    expect(result[1].missing).toHaveLength(1);
  });
});

describe("sắp xếp và tìm", () => {
  test("tên tiếng Việt xếp theo tên gọi", () => {
    expect(["Trần Văn Bình", "Lê An", "Nguyễn Thị Ánh", "Đỗ Bình"].sort(compareVietnameseNames)).toEqual(["Lê An", "Nguyễn Thị Ánh", "Đỗ Bình", "Trần Văn Bình"]);
  });
  test("xếp theo điểm giảm dần, bằng điểm thì theo tên", () => {
    const rows = [student({ name: "Lê Bình", total: 7 }), student({ name: "Lê An", total: 7 }), student({ name: "Vũ Chi", total: 9 })];
    expect(sortStudents(rows, "total", "desc").map((row) => row.name)).toEqual(["Vũ Chi", "Lê An", "Lê Bình"]);
  });
  test("tìm không phân biệt dấu", () => {
    expect(matchesSearch({ name: "Nguyễn Hoàng Đức", email: "duc@x" }, "hoang duc")).toBe(true);
    expect(matchesSearch({ name: "Nguyễn Hoàng Đức", email: "duc@x" }, "lan")).toBe(false);
  });
});
