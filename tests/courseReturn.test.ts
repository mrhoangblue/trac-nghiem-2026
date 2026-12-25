import { describe, expect, it } from "vitest";
import { courseExamHref, courseStepHref, readCourseReturn } from "@/utils/courseReturn";

describe("đường về bài học sau khi làm bài kiểm tra", () => {
  const at = { classId: "lop11", courseId: "kh_1", resourceId: "e-1" };
  it("đi rồi về đúng bước", () => {
    const href = courseExamHref("/quiz/de3", at);
    expect(readCourseReturn(href.slice(href.indexOf("?")))).toEqual(at);
    expect(courseStepHref(at)).toBe("/student/classes/lop11/courses/kh_1?muc=e-1");
  });
  it("tham số thiếu hoặc lạ thì bỏ qua", () => {
    expect(readCourseReturn("")).toBeNull();
    expect(readCourseReturn("?lop=a&khoa=b")).toBeNull();
    expect(readCourseReturn("?lop=../../x&khoa=b&muc=c")).toBeNull();
    expect(readCourseReturn("?lop=//evil.com&khoa=b&muc=c")).toBeNull();
  });
});
