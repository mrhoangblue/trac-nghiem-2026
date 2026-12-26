import { describe, expect, it } from "vitest";
import { followingStep, stepAfterDone, trackedEmbedUrl, youtubeTime } from "@/utils/courseProgress";
import { formatClock, momentText, resumeSecond, splitMoments } from "@/utils/lessonMoment";
import type { ClassCourseLesson } from "@/utils/classroomTypes";

const item = (id: string, type = "pdf", extra = {}) => ({ id, title: id, type, ...extra });
const lessons = (...rows: object[][]) => rows.map((resources, i) => ({ id: `b${i}`, title: `Bài ${i}`, resources })) as unknown as ClassCourseLesson[];

describe("bước tiếp theo sau khi học xong một mục", () => {
  const plain = lessons([item("a"), item("b")], [item("c")]);
  it("sang mục chưa học kế tiếp, bỏ qua mục đã học", () => {
    expect(stepAfterDone(plain, "a", new Set())).toBe("b");
    expect(stepAfterDone(plain, "a", new Set(["b"]))).toBe("c");
  });
  it("xong mục cuối mà còn mục bỏ qua thì quay lại mục đó, không báo xong chương", () => {
    expect(stepAfterDone(plain, "c", new Set(["b"]))).toBe("a");
  });
  it("học đủ mọi mục mới là xong chương", () => {
    expect(stepAfterDone(plain, "c", new Set(["a", "b"]))).toBeNull();
  });
});

describe("nút đi tiếp ở mục đã học", () => {
  const gated = lessons([item("a"), item("kt", "exam", { passScore: 5 }), item("b")]);
  it("mục kế tiếp mở được thì sang luôn, kể cả đã học", () => {
    expect(followingStep(gated, "a", new Set(["a", "kt", "b"]))).toEqual({ kind: "next", id: "kt" });
  });
  it("mục kế tiếp đang khóa thì chỉ về mục cần học trước", () => {
    const two = lessons([item("kt", "exam", { passScore: 5 }), item("a"), item("b")]);
    expect(followingStep(two, "a", new Set(["a"]))).toEqual({ kind: "missed", id: "kt" });
  });
  it("ở mục cuối: còn mục sót thì chỉ về, đủ hết thì xong", () => {
    expect(followingStep(gated, "b", new Set(["kt", "b"]))).toEqual({ kind: "missed", id: "a" });
    expect(followingStep(gated, "b", new Set(["a", "kt", "b"]))).toEqual({ kind: "done" });
  });
});

describe("chỗ trong bài", () => {
  it("viết phút và trang", () => {
    expect(formatClock(192.7)).toBe("3:12");
    expect(formatClock(3723)).toBe("1:02:03");
    expect(momentText("video", 192)).toBe("Phút 3:12");
    expect(momentText("pdf", 2)).toBe("Trang 2");
  });
  it("tách chỗ bấm được ra khỏi câu hỏi, đúng loại tài liệu đang mở", () => {
    expect(splitMoments("Phút 3:12: sao lại bằng 0?", "video")).toEqual([{ text: "Phút 3:12", at: 192 }, { text: ": sao lại bằng 0?" }]);
    expect(splitMoments("Em xem phút 1:02:03 và trang 2", "video")).toEqual([{ text: "Em xem " }, { text: "phút 1:02:03", at: 3723 }, { text: " và trang 2" }]);
    expect(splitMoments("Trang 2 dòng cuối", "pdf")).toEqual([{ text: "Trang 2", at: 2 }, { text: " dòng cuối" }]);
    expect(splitMoments("Không nhắc chỗ nào", "pdf")).toEqual([{ text: "Không nhắc chỗ nào" }]);
  });
  it("xem tiếp video: bỏ qua lúc mới mở và lúc sắp hết", () => {
    expect(resumeSecond({ at: 12, of: 600 })).toBe(0);
    expect(resumeSecond({ at: 192.6, of: 600 })).toBe(192);
    expect(resumeSecond({ at: 590, of: 600 })).toBe(0);
    expect(resumeSecond(undefined)).toBe(0);
  });
});

describe("trình phát YouTube", () => {
  it("mở từ phút đang xem dở", () => {
    expect(trackedEmbedUrl("https://www.youtube.com/embed/x", "https://a.b", 192)).toContain("start=192");
    expect(trackedEmbedUrl("https://www.youtube.com/embed/x", "https://a.b")).not.toContain("start=");
  });
  it("đọc phút đang phát", () => {
    expect(youtubeTime(JSON.stringify({ event: "infoDelivery", info: { currentTime: 12.5, duration: 600 } }))).toEqual({ at: 12.5, of: 600 });
    expect(youtubeTime(JSON.stringify({ event: "infoDelivery", info: { currentTime: 13 } }))).toEqual({ at: 13 });
    expect(youtubeTime(JSON.stringify({ event: "infoDelivery", info: { volume: 100 } }))).toBeNull();
    expect(youtubeTime("rác")).toBeNull();
  });
});
