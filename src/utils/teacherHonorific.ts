/** Danh xưng giáo viên tự chọn trong hồ sơ (users/{uid}.honorific). Không suy đoán từ tên. */
export const TEACHER_HONORIFICS = ["Thầy", "Cô"] as const;
export type TeacherHonorific = (typeof TEACHER_HONORIFICS)[number];

export function normalizeHonorific(value: unknown): TeacherHonorific | null {
  return TEACHER_HONORIFICS.find((item) => item === value) ?? null;
}
