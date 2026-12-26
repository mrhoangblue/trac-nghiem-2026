/**
 * classroomService.ts — Firebase service layer for the Classroom module.
 */

// ── createClass ───────────────────────────────────────────────────────────────

export interface CreateClassInput {
  name: string;
  description?: string;
  maxStudents?: number;
}

export type CreateClassError =
  | "INVALID_INPUT"
  | "FORBIDDEN"
  | "UNAUTHENTICATED"
  | "CREATE_FAILED";

export type CreateClassResult =
  | { success: true; classId: string; classCode: string; name: string }
  | { success: false; error: CreateClassError };

/** Creates a class through the authenticated server API. */
export async function createClass(
  input: CreateClassInput,
  idToken: string
): Promise<CreateClassResult> {
  const response = await fetch("/api/classes", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });

  const payload = (await response.json().catch(() => null)) as
    | { classId?: string; classCode?: string; name?: string; error?: CreateClassError }
    | null;

  if (
    response.ok &&
    payload?.classId &&
    payload.classCode &&
    payload.name
  ) {
    return {
      success: true,
      classId: payload.classId,
      classCode: payload.classCode,
      name: payload.name,
    };
  }

  return { success: false, error: payload?.error ?? "CREATE_FAILED" };
}

// ── joinClass ─────────────────────────────────────────────────────────────────

export type JoinClassError =
  | "NOT_FOUND"
  | "INACTIVE"
  | "FULL"
  | "ALREADY_JOINED"
  | "ALREADY_PENDING"
  | "SUSPENDED"
  | "STUDENT_ONLY"
  | "UNAUTHENTICATED"
  | "JOIN_FAILED";

export interface JoinClassResult {
  success: boolean;
  classId?: string;
  className?: string;
  error?: JoinClassError;
}

/**
 * Submits a join request by class code. The teacher must approve it.
 */
export async function joinClass(
  classCode: string,
  idToken: string
): Promise<JoinClassResult> {
  return requestClassMembership({ classCode: classCode.toUpperCase().trim() }, idToken);
}

// ── getClassById ──────────────────────────────────────────────────────────────

export interface PublicClassInfo {
  id: string;
  name: string;
  teacherName: string;
  studentCount: number;
  isActive: boolean;
  /** Người đang xem đã ở trong lớp (chỉ có khi hỏi đúng một lớp). */
  isMember?: boolean;
}

/** Thông tin công khai tối thiểu của lớp (qua API; luật Firestore không cho người ngoài lớp đọc tài liệu lớp). */
export async function getClassById(classId: string, idToken: string): Promise<PublicClassInfo | null> {
  const response = await fetch(`/api/classes/public?classId=${encodeURIComponent(classId)}`, {
    headers: { Authorization: `Bearer ${idToken}` },
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("LOAD_FAILED");
  const payload = await response.json() as { class?: PublicClassInfo };
  return payload.class ?? null;
}

/** Các lớp đang mở của một giáo viên (thông tin công khai tối thiểu). */
export async function listTeacherClasses(teacherId: string, idToken: string): Promise<PublicClassInfo[]> {
  const response = await fetch(`/api/classes/public?teacherId=${encodeURIComponent(teacherId)}`, {
    headers: { Authorization: `Bearer ${idToken}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("LOAD_FAILED");
  const payload = await response.json() as { classes?: PublicClassInfo[] };
  return payload.classes ?? [];
}

// ── deleteClass ───────────────────────────────────────────────────────────────

export type DeleteClassError = "NOT_FOUND" | "FORBIDDEN" | "UNAUTHENTICATED" | "DELETE_FAILED";

export interface DeleteClassResult {
  success: boolean;
  error?: DeleteClassError;
}

/**
 * Deletes a class through the authenticated server API. The server verifies
 * ownership and cleans up mirrored membership documents with Admin SDK.
 */
export async function deleteClass(
  classId: string,
  idToken: string
): Promise<DeleteClassResult> {
  const response = await fetch(`/api/classes/${encodeURIComponent(classId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (response.ok) return { success: true };

  const payload = (await response.json().catch(() => null)) as { error?: DeleteClassError } | null;
  return { success: false, error: payload?.error ?? "DELETE_FAILED" };
}

// ── joinClassById ─────────────────────────────────────────────────────────────

/**
 * Submits a join request from a class-specific link.
 */
export async function joinClassById(
  classId: string,
  idToken: string
): Promise<JoinClassResult> {
  return requestClassMembership({ classId }, idToken);
}

async function requestClassMembership(
  input: { classCode?: string; classId?: string },
  idToken: string
): Promise<JoinClassResult> {
  const response = await fetch("/api/classes/join", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });
  const payload = (await response.json().catch(() => null)) as
    | { classId?: string; className?: string; error?: JoinClassError }
    | null;
  if (response.ok) {
    return { success: true, classId: payload?.classId, className: payload?.className };
  }
  return { success: false, error: payload?.error ?? "JOIN_FAILED" };
}
