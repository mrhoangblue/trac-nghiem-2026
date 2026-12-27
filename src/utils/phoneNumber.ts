/** Số điện thoại đã bỏ dấu cách, dấu chấm; null khi không hợp lệ. */
export function cleanPhoneNumber(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().replace(/[\s().-]+/g, "");
  return /^\+?\d{9,15}$/.test(normalized) ? normalized : null;
}
