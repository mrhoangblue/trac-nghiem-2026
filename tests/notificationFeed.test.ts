import { describe, expect, it } from "vitest";
import { feedSections, isPageOfNotice } from "@/utils/notificationFeed";

const item = (id: string, type: string, read = false) => ({ id, type, read, url: "/" });

describe("chia nhóm thông báo", () => {
  it("việc cần làm lên trước, bài sắp hết hạn đứng đầu nhóm; tin đã xem xuống cuối", () => {
    const sections = feedSections([
      item("tin", "announcement"), item("cu", "exam_new", true), item("thi", "exam_new"),
      item("diem", "exam_graded"), item("han", "assignment_due"),
    ]);
    expect(sections.map((section) => [section.key, section.items.map((entry) => entry.id)])).toEqual([
      ["work", ["han", "thi"]], ["news", ["tin", "diem"]], ["seen", ["cu"]],
    ]);
  });
  it("giáo viên: bài chờ chấm và yêu cầu vào lớp là việc cần làm", () => {
    expect(feedSections([item("a", "essay_review_needed"), item("b", "join_request")])[0]).toMatchObject({ key: "work" });
  });
  it("nhóm trống thì không hiện", () => expect(feedSections([])).toEqual([]));
});

describe("mở đúng trang thì thông báo coi như đã đọc", () => {
  it("khớp đường dẫn và tab", () => {
    expect(isPageOfNotice("/quiz/de4", "/quiz/de4", "")).toBe(true);
    expect(isPageOfNotice("/student/classes/a?tab=exams", "/student/classes/a", "?tab=exams&x=1")).toBe(true);
  });
  it("khác tab hoặc khác trang thì giữ chưa đọc", () => {
    expect(isPageOfNotice("/student/classes/a?tab=exams", "/student/classes/a", "?tab=assignments")).toBe(false);
    expect(isPageOfNotice("/student/classes/a?tab=exams", "/student/classes/a", "")).toBe(false);
    expect(isPageOfNotice("/quiz/de4", "/quiz/de5", "")).toBe(false);
  });
  it("mở tab Bài tập là thấy mọi bài, không cần đúng bài trong thông báo", () => {
    expect(isPageOfNotice("/student/classes/a?tab=assignments&bai=b1", "/student/classes/a", "?tab=assignments")).toBe(true);
  });
  it("địa chỉ trang chủ không tính là đã đọc", () => expect(isPageOfNotice("/", "/", "")).toBe(false));
});
