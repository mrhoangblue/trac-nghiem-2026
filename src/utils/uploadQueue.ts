/** Quy tắc xếp ảnh chờ tải của bài tự luận. */
export function planUpload<T>(selected: T[], current: number, max: number): { accepted: T[]; notice: string } {
  const accepted = selected.slice(0, Math.max(0, max - current));
  const left = selected.length - accepted.length;
  return { accepted, notice: left > 0 ? `Tối đa ${max} trang nên ${left} ảnh cuối chưa được thêm.` : "" };
}

const FATAL: Record<string, string> = {
  UPLOAD_CLOSED: "Đã hết thời gian nộp bài tự luận.",
  TOO_MANY_FILES: "Đã đủ số trang tối đa, không thêm được nữa.",
  FILE_TYPE_UNSUPPORTED: "Chỉ nhận ảnh (JPG, PNG, WebP, HEIC) hoặc PDF.",
  FILE_SIZE_INVALID: "File quá lớn: ảnh tối đa 8 MB, PDF tối đa 20 MB.",
  R2_NOT_READY: "Kho lưu trữ chưa sẵn sàng, hãy báo giáo viên.",
  UNREADABLE: "Không đọc được ảnh này trên máy của em. Em bấm Chụp ảnh để chụp lại nhé.",
};

/** retry: còn cơ hội tải lại chính ảnh đó (mạng yếu); ngược lại phải chụp hoặc chọn ảnh khác. */
export function uploadFailure(code: string): { retry: boolean; text: string } {
  return FATAL[code] ? { retry: code === "R2_NOT_READY", text: FATAL[code] } : { retry: true, text: "Mạng yếu nên ảnh chưa gửi được." };
}

/** Ảnh còn dở khi em sắp nộp; null khi mọi ảnh đã lên. */
export function pendingUploadText(uploading: boolean, failed: number): string | null {
  const parts = [...(uploading ? ["ảnh đang tải lên dở"] : []), ...(failed > 0 ? [`${failed} ảnh chưa gửi được`] : [])];
  return parts.length ? parts.join(" và ") : null;
}
