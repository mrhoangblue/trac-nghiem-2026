/** Bước học dẫn tới bài kiểm tra, mang theo trên địa chỉ đề để nộp xong quay lại đúng chỗ. */
export interface CourseStep { classId: string; courseId: string; resourceId: string }

const ID = /^[A-Za-z0-9_-]{1,200}$/;

export function courseExamHref(examUrl: string, step: CourseStep): string {
  return `${examUrl}?${new URLSearchParams({ lop: step.classId, khoa: step.courseId, muc: step.resourceId })}`;
}

export function readCourseReturn(search: string): CourseStep | null {
  const params = new URLSearchParams(search);
  const [classId, courseId, resourceId] = ["lop", "khoa", "muc"].map((key) => params.get(key) ?? "");
  return [classId, courseId, resourceId].every((id) => ID.test(id)) ? { classId, courseId, resourceId } : null;
}

export function courseStepHref(step: CourseStep, area: "student" | "teacher" = "student"): string {
  return `/${area}/classes/${encodeURIComponent(step.classId)}/courses/${encodeURIComponent(step.courseId)}?muc=${encodeURIComponent(step.resourceId)}`;
}
