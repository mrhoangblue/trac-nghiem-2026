import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classAssignmentStorageConfigured, createR2DownloadUrl, createR2UploadUrl } from "@/lib/r2Storage";

beforeEach(() => {
  vi.stubEnv("R2_ACCOUNT_ID", "test-account");
  vi.stubEnv("R2_ACCESS_KEY_ID", "test-key");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "test-secret");
  vi.stubEnv("R2_ENDPOINT", "");
  vi.stubEnv("R2_BUCKET_NAME", "public-files");
  vi.stubEnv("R2_PUBLIC_BASE_URL", "https://public.example.test");
  vi.stubEnv("R2_CLASS_ASSIGNMENTS_BUCKET_NAME", "private-files");
});

afterEach(() => vi.unstubAllEnvs());

const upload = () => createR2UploadUrl({
  fileName: "bai-lam.pdf",
  contentType: "application/pdf",
  size: 123,
  folder: "class-assignment-files",
});

describe("lưu trữ tệp bài tập lớp", () => {
  it("ký tải lên và tải xuống từ bucket riêng, đồng thời ràng buộc MIME và dung lượng", async () => {
    const signed = await upload();
    const uploadUrl = new URL(signed.uploadUrl);
    const downloadUrl = new URL(await createR2DownloadUrl(signed.key));

    expect(classAssignmentStorageConfigured()).toBe(true);
    expect(signed.url).toBeNull();
    expect(uploadUrl.hostname).toBe("private-files.test-account.r2.cloudflarestorage.com");
    expect(downloadUrl.hostname).toBe(uploadUrl.hostname);
    expect(uploadUrl.pathname).toBe(`/${signed.key}`);
    expect(downloadUrl.pathname).toBe(uploadUrl.pathname);
    expect(uploadUrl.searchParams.get("X-Amz-SignedHeaders")?.split(";"))
      .toEqual(expect.arrayContaining(["content-type", "content-length"]));
  });

  it("từ chối dùng bucket công khai cho tệp bài tập", async () => {
    vi.stubEnv("R2_CLASS_ASSIGNMENTS_BUCKET_NAME", "public-files");
    expect(classAssignmentStorageConfigured()).toBe(false);
    await expect(upload()).rejects.toThrow("R2_PRIVATE_BUCKET_NOT_CONFIGURED");
  });
});

describe("lưu trữ ảnh bài làm tự luận", () => {
  const essayUpload = () => createR2UploadUrl({
    fileName: "trang-1.jpg",
    contentType: "image/jpeg",
    size: 456,
    folder: "essay-submissions",
  });

  it("ảnh bài làm tự luận nằm ở bucket riêng, không có đường dẫn công khai", async () => {
    const signed = await essayUpload();
    expect(signed.url).toBeNull();
    expect(new URL(signed.uploadUrl).hostname).toBe("private-files.test-account.r2.cloudflarestorage.com");
    expect(new URL(await createR2DownloadUrl(signed.key)).hostname).toBe("private-files.test-account.r2.cloudflarestorage.com");
  });

  it("tài nguyên đề (hình TikZ) vẫn ở bucket công khai", async () => {
    const signed = await createR2UploadUrl({ fileName: "hinh.png", contentType: "image/png", folder: "tikz-renders" });
    expect(new URL(signed.uploadUrl).hostname).toBe("public-files.test-account.r2.cloudflarestorage.com");
    expect(signed.url).toMatch(/^https:\/\/public\.example\.test\//);
  });
});
