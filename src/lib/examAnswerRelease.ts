import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { ESSAY_ATTACH_GRACE_MS } from "@/lib/essaySubmission";
import { parseExamDateTime } from "@/lib/examAccess";
import type { AuthContextData } from "@/lib/verifyAuth";
import { isAnswerReleaseMode, type AnswerReleaseMode } from "@/utils/examAnswerRelease";

export const EXAM_RELEASE_ROSTERS = "exam_release_rosters";

interface ReleaseConfig {
  answerRelease?: unknown;
  endTime?: unknown;
  answersPublishedAt?: unknown;
}

export function answerReleaseMode(exam: ReleaseConfig): AnswerReleaseMode {
  if (isAnswerReleaseMode(exam.answerRelease)) return exam.answerRelease;
  return parseExamDateTime(exam.endTime) ? "after_close" : "on_submit";
}

export async function releaseRoster(
  targetType: string,
  classIds: string[],
  user: AuthContextData,
): Promise<string[] | null> {
  if (targetType !== "classes" || classIds.length === 0 || classIds.some((id) => id.includes("/"))) return null;
  const classes = await adminDb.getAll(...[...new Set(classIds)].map((id) => adminDb.collection("classes").doc(id)));
  const uids = new Set<string>();
  for (const snapshot of classes) {
    const data = snapshot.data();
    if (!data || (user.role !== "admin" && data.teacherId !== user.uid)) return null;
    if (!Array.isArray(data.studentIds)) continue;
    for (const uid of data.studentIds) {
      if (typeof uid === "string" && uid) uids.add(uid);
    }
  }
  return uids.size ? [...uids] : null;
}

interface ReleaseState {
  mode: AnswerReleaseMode;
  released: boolean;
  releaseAtMillis: number | null;
}

export function configuredReleaseState(exam: ReleaseConfig, preview: boolean, now = Date.now()): ReleaseState {
  const mode = answerReleaseMode(exam);
  if (preview || mode === "on_submit" || exam.answersPublishedAt) return { mode, released: true, releaseAtMillis: null };
  const releaseAtMillis = mode === "after_close" ? parseExamDateTime(exam.endTime)?.getTime() ?? null : null;
  return { mode, released: releaseAtMillis !== null && now >= releaseAtMillis, releaseAtMillis };
}

function essayUploadFinished(data: FirebaseFirestore.DocumentData, now: number): boolean {
  if (data.essay?.finalizedAt) return true;
  const deadline = data.essay?.uploadDeadline?.toMillis?.();
  return typeof deadline !== "number" || now >= deadline + ESSAY_ATTACH_GRACE_MS;
}

export async function answerReleaseState(examId: string, exam: ReleaseConfig, preview: boolean): Promise<ReleaseState> {
  const release = configuredReleaseState(exam, preview);
  if (release.released || release.mode !== "all_submitted") return release;

  const examRef = adminDb.collection("exams").doc(examId);
  const rosterRef = adminDb.collection(EXAM_RELEASE_ROSTERS).doc(examId);
  return adminDb.runTransaction(async (transaction) => {
    const current = (await transaction.get(examRef)).data();
    if (!current) return release;
    const now = Date.now();
    const fresh = configuredReleaseState(current, false, now);
    if (fresh.released || fresh.mode !== "all_submitted") return fresh;

    const roster = (await transaction.get(rosterRef)).data()?.studentIds;
    if (!Array.isArray(roster) || roster.length === 0) return fresh;

    const submissions = await transaction.get(adminDb.collection("submissions")
      .where("examId", "==", examId).where("status", "==", "COMPLETED")
      .select("uid", "studentEmail", "isTeacherPreview", "essay.finalizedAt", "essay.uploadDeadline"));
    const submitted = new Set<string>();
    const legacyEmails = new Set<string>();
    for (const doc of submissions.docs) {
      const data = doc.data();
      if (data.isTeacherPreview === true || !essayUploadFinished(data, now)) continue;
      if (typeof data.uid === "string" && data.uid) submitted.add(data.uid);
      else if (typeof data.studentEmail === "string") legacyEmails.add(data.studentEmail.toLowerCase());
    }
    const remaining = roster.filter((uid): uid is string => typeof uid === "string" && !submitted.has(uid));
    if (remaining.length) {
      if (legacyEmails.size === 0) return fresh;
      const profiles = await transaction.getAll(...remaining.map((uid) => adminDb.collection("users").doc(uid)));
      if (!profiles.every((profile) => legacyEmails.has(String(profile.data()?.email ?? "").toLowerCase()))) return fresh;
    }
    transaction.update(examRef, { answersPublishedAt: FieldValue.serverTimestamp() });
    return { ...fresh, released: true };
  });
}
