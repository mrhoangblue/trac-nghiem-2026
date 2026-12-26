import { describe, expect, it } from "vitest";
import { compareCourseTitles, isSolutionResource, resourceBlocker } from "@/utils/courseProgress";
import type { ClassCourseLesson, ClassCourseResource } from "@/utils/classroomTypes";

const r = (id: string, title: string, extra: Partial<ClassCourseResource> = {}) => ({ id, title, type: "pdf", ...extra }) as ClassCourseResource;
const lesson = (id: string, ...resources: ClassCourseResource[]) => ({ id, title: id, resources }) as ClassCourseLesson;
const blocker = (lessons: ClassCourseLesson[], id: string, done: string[] = []) => resourceBlocker(lessons, id, new Set(done))?.id ?? null;

describe("nhận ra lời giải", () => {
  it("theo tên thầy đang đặt", () => {
    for (const title of ["Lời giải cho phiếu học tập số 01", "Bài 2. Giá trị lớn nhất _GV", "Bài 6. Vectơ_Lời giải", "Đáp án phiếu 3", "Phiếu 01 - Bản giáo viên"]) {
      expect(isSolutionResource(r("x", title)), title).toBe(true);
    }
  });
  it("phiếu, bản sửa bài, video và bài kiểm tra không phải lời giải", () => {
    for (const title of ["Phiếu học tập", "Bài 2 _HS", "Bài 3 _dòng chấm sửa bài", "Slide Bài 9"]) expect(isSolutionResource(r("x", title)), title).toBe(false);
    expect(isSolutionResource(r("x", "Video lời giải đề 3", { type: "exam" }))).toBe(false);
  });
});

describe("mở khóa nội dung", () => {
  const course = [
    lesson("b1", r("p1", "Phiếu học tập"), r("g1", "Lời giải phiếu 01")),
    lesson("b2", r("p2", "Bài 2 _HS"), r("g2", "Bài 2 _GV")),
  ];
  it("phiếu của mọi bài mở sẵn, chưa học bài trước vẫn vào được", () => {
    expect(blocker(course, "p1")).toBeNull();
    expect(blocker(course, "p2")).toBeNull();
  });
  it("lời giải chờ phiếu của chính bài đó", () => {
    expect(blocker(course, "g2")).toBe("p2");
    expect(blocker(course, "g2", ["p1", "g1"])).toBe("p2");
    expect(blocker(course, "g2", ["p2"])).toBeNull();
  });
  it("bài chỉ có lời giải thì mở luôn", () => {
    expect(blocker([lesson("b", r("g", "Lời giải"))], "g")).toBeNull();
  });
  it("bài kiểm tra có điểm sàn vẫn chặn mọi nội dung sau nó", () => {
    const gated = [lesson("b1", r("p", "Phiếu"), r("e", "Kiểm tra", { type: "exam", passScore: 5 })), lesson("b2", r("p2", "Phiếu 2"))];
    expect(blocker(gated, "p2")).toBe("e");
    expect(blocker(gated, "e")).toBeNull();
    expect(blocker(gated, "p2", ["e"])).toBeNull();
  });
  it("mục không có trong khóa thì không mở", () => {
    expect(resourceBlocker(course, "la", new Set())).toBeUndefined();
  });
});

describe("thứ tự chương", () => {
  it("Chương I đến VI, tên khác xếp sau", () => {
    const titles = ["Chương VI. Xác suất", "Chương IV. Nguyên hàm", "Ôn thi", "Chương I. Đạo hàm", "Chương 5 – Tọa độ", "Chương II. Vectơ"];
    expect([...titles].sort(compareCourseTitles)).toEqual(["Chương I. Đạo hàm", "Chương II. Vectơ", "Chương IV. Nguyên hàm", "Chương 5 – Tọa độ", "Chương VI. Xác suất", "Ôn thi"]);
  });
});
