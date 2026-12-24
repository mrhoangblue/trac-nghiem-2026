"use client";

import { useAuth } from "@/lib/AuthContext";
import { useStudentMode } from "@/lib/StudentModeContext";

/** Đang xem với tư cách học sinh: học sinh thật, hoặc giáo viên bật Chế độ học sinh. */
export function useStudentView(): { student: boolean; preview: boolean } {
  const { user, userProfile, isMod } = useAuth();
  const { isStudentMode } = useStudentMode();
  const preview = isMod && isStudentMode;
  return { student: Boolean(user && userProfile) && (!isMod || preview), preview };
}
