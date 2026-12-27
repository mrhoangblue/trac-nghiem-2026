import { describe, expect, it } from "vitest";
import { planUpload, uploadFailure } from "@/utils/uploadQueue";

describe("xếp ảnh chờ tải", () => {
  it("vượt quá số trang cho phép thì nói rõ còn thiếu ảnh nào", () => {
    const plan = planUpload(["a", "b", "c"], 28, 30);
    expect(plan.accepted).toEqual(["a", "b"]);
    expect(plan.notice).toBe("Tối đa 30 trang nên 1 ảnh cuối chưa được thêm.");
  });
  it("đủ chỗ thì nhận hết", () => expect(planUpload(["a"], 0, 30)).toEqual({ accepted: ["a"], notice: "" }));
});

describe("ảnh tải lỗi", () => {
  it("lỗi mạng: giữ ảnh để tải lại", () => {
    expect(uploadFailure("PUT_FAILED").retry).toBe(true);
    expect(uploadFailure("REQUEST_FAILED").retry).toBe(true);
    expect(uploadFailure("Failed to fetch").retry).toBe(true);
  });
  it("ảnh hỏng, sai loại, quá lớn hoặc hết giờ: tải lại cũng vô ích", () => {
    for (const code of ["UNREADABLE", "FILE_TYPE_UNSUPPORTED", "FILE_SIZE_INVALID", "UPLOAD_CLOSED", "TOO_MANY_FILES"]) expect(uploadFailure(code).retry).toBe(false);
    expect(uploadFailure("UNREADABLE").text).toContain("Không đọc được ảnh");
  });
});
