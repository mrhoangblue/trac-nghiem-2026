import { describe, expect, test } from "vitest";
import { attentionList, attentionOf, buildProgress, type StudentProgress } from "@/utils/teacherInsights";

const progress = (totals: number[], over: Partial<StudentProgress> = {}): StudentProgress => ({
  key: "k", studentId: "u", name: "Học sinh", email: "hs@x", assigned: 0, missed: 0, classNames: [],
  scores: totals.map((total, index) => ({ examId: `e${index}`, title: `Đề ${index + 1}`, total, millis: index })),
  ...over,
});

describe("attentionOf", () => {
  test("điểm giảm mạnh so với các đề trước", () => {
    const item = attentionOf(progress([8, 8.5, 9, 6]));
    expect(item.reasons).toEqual(["dropping"]);
    expect(item.drop).toBe(2.5);
  });
  test("chưa đủ 3 đề thì không kết luận là giảm", () => {
    expect(attentionOf(progress([9, 5])).reasons).toEqual([]);
  });
  test("điểm thấp kéo dài", () => {
    expect(attentionOf(progress([4, 4.5, 3])).reasons).toEqual(["low"]);
  });
  test("một đề thấp duy nhất chưa đủ để báo", () => {
    expect(attentionOf(progress([3])).reasons).toEqual([]);
  });
  test("bỏ từ 2 đề và ít nhất một nửa số đề được giao", () => {
    expect(attentionOf(progress([8], { assigned: 4, missed: 2 })).reasons).toEqual(["missing"]);
    expect(attentionOf(progress([8], { assigned: 4, missed: 1 })).reasons).toEqual([]);
    expect(attentionOf(progress([8], { assigned: 8, missed: 2 })).reasons).toEqual([]);
  });
});

test("attentionList xếp học sinh nhiều dấu hiệu lên trước", () => {
  const list = attentionList([
    progress([8, 8, 8], { name: "Ổn" }),
    progress([4, 4, 4], { name: "Thấp" }),
    progress([8, 8, 2], { name: "Giảm và bỏ bài", assigned: 5, missed: 3 }),
  ]);
  expect(list.map((item) => item.name)).toEqual(["Giảm và bỏ bài", "Thấp"]);
});

describe("buildProgress", () => {
  const classes = [{ name: "11A1", examIds: ["e1", "e2", "e3"], students: [{ uid: "u1", name: "Trần An", email: "an@x" }, { uid: "u2", name: "Lê Bình", email: "binh@x" }] }];
  const titles = new Map([["e1", "Đề 1"], ["e2", "Đề 2"], ["e3", "Đề 3"]]);
  const result = buildProgress([
    { examId: "e1", studentId: "u1", email: "an@x", name: "Trần An", total: 6, millis: 10 },
    { examId: "e1", studentId: "u1", email: "AN@x", name: "Trần An", total: 8, millis: 20 },
    { examId: "e2", studentId: "u1", email: "an@x", name: "Trần An", total: 7, millis: 30 },
  ], titles, classes);

  test("mỗi đề lấy lượt điểm cao nhất, xếp theo thời gian", () => {
    const an = result.find((item) => item.email.toLowerCase() === "an@x")!;
    expect(an.scores.map((point) => [point.title, point.total])).toEqual([["Đề 1", 8], ["Đề 2", 7]]);
    expect(an).toMatchObject({ assigned: 3, missed: 1, classNames: ["11A1"] });
  });
  test("học sinh trong lớp chưa nộp đề nào vẫn được tính", () => {
    const binh = result.find((item) => item.email === "binh@x")!;
    expect(binh).toMatchObject({ assigned: 3, missed: 3 });
    expect(binh.scores).toEqual([]);
  });
});

test("học sinh nộp bài chỉ có email vẫn nhận mã từ danh sách lớp", () => {
  const rows = buildProgress(
    [{ examId: "e1", studentId: null, email: "A@x.vn", name: "A", total: 7, millis: 1 }],
    new Map([["e1", "Đề 1"]]),
    [{ name: "12A", examIds: ["e1"], students: [{ uid: "u1", name: "A", email: "a@x.vn" }] }],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].studentId).toBe("u1");
});
