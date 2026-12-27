import { normalizePaperMode } from "@/utils/paperMode";
import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { examAudienceChanged, isAnswerReleaseMode } from "@/utils/examAnswerRelease";
import { answerReleaseMode, EXAM_RELEASE_ROSTERS, releaseRoster } from "@/lib/examAnswerRelease";
import { adminDb } from "@/lib/firebaseAdmin";
import { hashExamPassword, parseExamDateTime, validateExamPassword } from "@/lib/examAccess";
import {
  deleteExamSource,
  normalizeRawLatex,
  storeExamSource,
  type ExamSourceReference,
} from "@/lib/examSourceStorage";
import { verifyAuth } from "@/lib/verifyAuth";
import { normalizeTargetType, sanitizeTargetClassIds } from "@/utils/examAudience";
import { countQuestionsByPart, hasEssayPart, normalizeStructure, sanitizeScoringConfig, structureProblems } from "@/utils/examStructure";
import { getMissingShortAnswerQuestionNumbers, type ParsedQuestion } from "@/utils/latexParser";
import { normalizeVersioning } from "@/utils/examVersions";

export const runtime = "nodejs";
export const maxDuration = 300;
const MAX_FIRESTORE_QUESTIONS_BYTES = 850 * 1024;

interface UpdateExamBody {
  mode?: unknown;
  title?: unknown;
  description?: unknown;
  questions?: unknown;
  scoringConfig?: { part1TotalScore?: unknown; part3TotalScore?: unknown; part4TotalScore?: unknown };
  structure?: unknown;
  duration?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  answerRelease?: unknown;
  rawLatex?: unknown;
  tikzProcessed?: unknown;
  tikzImageCount?: unknown;
  maxRetries?: unknown;
  versioning?: unknown;
  warnEarlySubmit?: unknown;
  paperMode?: unknown;
  aiAutoGrade?: unknown;
  enabled?: unknown;
  gradeLevel?: unknown;
  examType?: unknown;
  targetType?: unknown;
  targetClassIds?: unknown;
  isShared?: unknown;
  passwordAction?: unknown;
  password?: unknown;
}

function serializeDate(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "toDate" in value) {
    const toDate = (value as { toDate?: unknown }).toDate;
    if (typeof toDate === "function") {
      // Firestore Timestamp#toDate reads the internal `_seconds` field from
      // `this`, so the method must stay bound to its original object.
      return (toDate as (this: object) => Date).call(value).toISOString();
    }
  }
  return null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ examId: string }> },
) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser || !["admin", "mod"].includes(authUser.role)) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }

    const { examId } = await params;
    const snapshot = await adminDb.collection("exams").doc(examId).get();
    if (!snapshot.exists) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const exam = snapshot.data() ?? {};
    const authorEmail = String(exam.authorEmail ?? "").trim().toLowerCase();
    const canReview =
      authUser.role === "admin" ||
      authorEmail === authUser.email.toLowerCase() ||
      exam.isShared === true;
    if (!canReview) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    return NextResponse.json({
      id: snapshot.id,
      title: String(exam.title ?? "Đề thi chưa đặt tên"),
      description: String(exam.description ?? ""),
      authorEmail: String(exam.authorEmail ?? ""),
      gradeLevel: String(exam.gradeLevel ?? ""),
      examType: String(exam.examType ?? ""),
      duration: Number(exam.duration ?? 0),
      createdAt: serializeDate(exam.createdAt),
      updatedAt: serializeDate(exam.updatedAt),
      tikzProcessed: exam.tikzProcessed === true,
      tikzImageCount: Number(exam.tikzImageCount ?? 0),
      tikzFailedCount: Number(exam.tikzFailedCount ?? 0),
      questions: Array.isArray(exam.questions) ? exam.questions : [],
      structure: normalizeStructure(exam.structure),
      part4TotalScore: Number(exam.scoringConfig?.part4TotalScore ?? 0),
      versioning: normalizeVersioning(exam.versioning),
    }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("GET /api/exams/[examId] failed:", error);
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }
}

function optionalDate(value: unknown): string | null | undefined {
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  return parseExamDateTime(value) ? value : undefined;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ examId: string }> },
) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser || !["admin", "mod"].includes(authUser.role)) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }

    const { examId } = await params;
    const examRef = adminDb.collection("exams").doc(examId);
    const examSnapshot = await examRef.get();
    if (!examSnapshot.exists) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const current = examSnapshot.data() ?? {};
    const currentAuthor = typeof current.authorEmail === "string" ? current.authorEmail.toLowerCase() : "";
    if (authUser.role !== "admin" && currentAuthor !== authUser.email.toLowerCase()) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const body = await request.json() as UpdateExamBody;
    if (body.mode === "publish_answers") {
      const result = await adminDb.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(examRef);
        const exam = snapshot.data();
        if (!exam) return "NOT_FOUND";
        if (authUser.role !== "admin" && String(exam.authorEmail ?? "").toLowerCase() !== authUser.email.toLowerCase()) return "FORBIDDEN";
        const mode = answerReleaseMode(exam);
        if (mode !== "manual" && mode !== "all_submitted") return "INVALID_MODE";
        if (!exam.answersPublishedAt) transaction.update(examRef, { answersPublishedAt: FieldValue.serverTimestamp() });
        return "PUBLISHED";
      });
      if (result === "PUBLISHED") return NextResponse.json({ success: true });
      return NextResponse.json({ error: result }, { status: result === "NOT_FOUND" ? 404 : result === "FORBIDDEN" ? 403 : 409 });
    }
    // Công tắc ở màn chấm: đổi riêng chế độ AI chấm và công bố, không đụng cài đặt khác.
    if (body.mode === "ai_auto_grade") {
      if (typeof body.enabled !== "boolean" || !hasEssayPart(current.structure)) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      await examRef.update({ aiAutoGrade: body.enabled, updatedAt: FieldValue.serverTimestamp() });
      return NextResponse.json({ success: true, aiAutoGrade: body.enabled });
    }
    const mode = body.mode === "content" || body.mode === "settings"
      ? body.mode
      : Array.isArray(body.questions) ? "content" : "settings";
    const title = typeof body.title === "string" ? body.title.trim() : String(current.title ?? "").trim();
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (!title || title.length > 240) {
      return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    }
    if (description.length > 1000) {
      return NextResponse.json({ error: "DESCRIPTION_TOO_LONG" }, { status: 400 });
    }
    const questions = mode === "content" && Array.isArray(body.questions)
      ? body.questions as ParsedQuestion[]
      : null;
    if (mode === "content") {
      if (!questions || questions.length === 0 || questions.length > 300) {
        return NextResponse.json({ error: "INVALID_QUESTION_COUNT" }, { status: 400 });
      }
      if (Buffer.byteLength(JSON.stringify(questions), "utf8") > MAX_FIRESTORE_QUESTIONS_BYTES) {
        return NextResponse.json(
          { error: "EXAM_DOCUMENT_TOO_LARGE", message: "Nội dung câu hỏi vượt giới hạn an toàn của Firestore." },
          { status: 413 },
        );
      }
      const problems = structureProblems(normalizeStructure(body.structure), countQuestionsByPart(questions));
      if (problems.length > 0) {
        return NextResponse.json({ error: "STRUCTURE_MISMATCH", message: problems.join(" ") }, { status: 422 });
      }
      const missingShortAnswers = getMissingShortAnswerQuestionNumbers(questions);
      if (missingShortAnswers.length > 0) {
        return NextResponse.json({
          error: "MISSING_SHORT_ANSWERS",
          message: `Câu ${missingShortAnswers.join(", ")} chưa có đáp án trả lời ngắn.`,
          questionNumbers: missingShortAnswers,
        }, { status: 422 });
      }
      const hasUnprocessedTikz = questions.some((question) =>
        Boolean(
          question.tikzCode ||
          question.explanationTikzCode ||
          question.tikzImageUrl?.startsWith("data:image/") ||
          question.explanationTikzImageUrl?.startsWith("data:image/") ||
          question.questionText?.includes("\\begin{tikzpicture}") ||
          question.explanation?.includes("\\begin{tikzpicture}") ||
          question.options?.some((option) => option.includes("\\begin{tikzpicture}"))
        )
      );
      if (body.tikzProcessed !== true || hasUnprocessedTikz) {
        return NextResponse.json({
          error: "TIKZ_NOT_PROCESSED",
          message: "Còn hình TikZ chưa được biên dịch và lưu lên R2.",
        }, { status: 422 });
      }
    }
    const startTime = mode === "settings" ? optionalDate(body.startTime) : null;
    const endTime = mode === "settings" ? optionalDate(body.endTime) : null;
    if (mode === "settings") {
      if (startTime === undefined || endTime === undefined) {
        return NextResponse.json({ error: "INVALID_TIME" }, { status: 400 });
      }
      if (body.answerRelease !== undefined && !isAnswerReleaseMode(body.answerRelease)) {
        return NextResponse.json({ error: "INVALID_ANSWER_RELEASE" }, { status: 400 });
      }
      if (answerReleaseMode({ answerRelease: body.answerRelease ?? current.answerRelease, endTime }) === "after_close" && !endTime) {
        return NextResponse.json({ error: "END_TIME_REQUIRED", message: "Hãy đặt giờ đóng đề." }, { status: 400 });
      }
      const startsAt = parseExamDateTime(startTime);
      const endsAt = parseExamDateTime(endTime);
      if (startsAt && endsAt && endsAt <= startsAt) {
        return NextResponse.json({ error: "INVALID_TIME_RANGE" }, { status: 400 });
      }
    }

    const passwordAction = ["keep", "set", "remove"].includes(String(body.passwordAction))
      ? String(body.passwordAction) as "keep" | "set" | "remove"
      : "keep";
    const password = typeof body.password === "string" ? body.password : "";
    if (passwordAction === "set") {
      const passwordError = validateExamPassword(password);
      if (passwordError) return NextResponse.json({ error: "INVALID_PASSWORD", message: passwordError }, { status: 400 });
    }

    const updates: Record<string, unknown> = {
      updatedAt: FieldValue.serverTimestamp(),
    };

    let rosterToSave: string[] | null = null;
    if (mode === "settings") {
      const targetType = normalizeTargetType(body.targetType);
      const targetClassIds = sanitizeTargetClassIds(targetType, body.targetClassIds);
      const releaseMode = answerReleaseMode({ answerRelease: body.answerRelease ?? current.answerRelease, endTime });
      if (releaseMode === "all_submitted") {
        const previousIds = sanitizeTargetClassIds(current.targetType, current.targetClassIds);
        const rosterUnchanged = answerReleaseMode(current) === "all_submitted" && targetType === "classes"
          && [...new Set(previousIds)].sort().join(",") === [...new Set(targetClassIds)].sort().join(",");
        if (!rosterUnchanged) {
          rosterToSave = await releaseRoster(targetType, targetClassIds, authUser);
          if (!rosterToSave) {
            return NextResponse.json({ error: "INVALID_RELEASE_ROSTER", message: "Hãy chọn lớp có học sinh thuộc quyền quản lý và đặt phạm vi Chỉ lớp được giao." }, { status: 400 });
          }
        }
      }

      Object.assign(updates, {
        title,
        description,
        scoringConfig: sanitizeScoringConfig(body.scoringConfig, normalizeStructure(current.structure)),
        duration: Math.max(1, Math.min(600, Number(body.duration ?? 90))),
        startTime,
        endTime,
        answerRelease: releaseMode,
        maxRetries: Math.max(0, Math.min(100, Number(body.maxRetries ?? 1))),
        versioning: normalizeVersioning(body.versioning),
        // Trang sửa đề mở từ bản cũ không gửi trường này: giữ nguyên giá trị đang có.
        ...(typeof body.warnEarlySubmit === "boolean" ? { warnEarlySubmit: body.warnEarlySubmit } : {}),
        ...(body.paperMode !== undefined ? { paperMode: normalizePaperMode(body.paperMode) } : {}),
        ...(typeof body.aiAutoGrade === "boolean" ? { aiAutoGrade: body.aiAutoGrade && hasEssayPart(current.structure) } : {}),
        gradeLevel: typeof body.gradeLevel === "string" ? body.gradeLevel.slice(0, 80) : "",
        examType: typeof body.examType === "string" ? body.examType.slice(0, 120) : null,
        targetType,
        targetClassIds,
        isShared: Boolean(body.isShared),
        authorEmail: currentAuthor || authUser.email,
      });
      // Giao đề cho nhóm học sinh khác thì dấu "đã công bố" cũ không còn đúng: xoá để
      // học sinh mới không thấy đáp án ngay khi nộp. Giáo viên công bố lại khi sẵn sàng.
      if (current.answersPublishedAt && examAudienceChanged(current, { targetType, targetClassIds })) {
        updates.answersPublishedAt = FieldValue.delete();
      }
    }

    if (mode === "content" && questions) {
      updates.questions = questions;
      updates.questionCount = questions.length;
      updates.part1Count = questions.filter((question) => question.type === "multiple_choice").length;
      updates.part2Count = questions.filter((question) => question.type === "true_false").length;
      updates.part3Count = questions.filter((question) => question.type === "short_answer").length;
      updates.part4Count = questions.filter((question) => question.type === "essay").length;
      updates.structure = normalizeStructure(body.structure);
      // Đổi cấu trúc thì giữ điểm Phần I–III, thêm hoặc bỏ điểm Phần IV.
      updates.scoringConfig = sanitizeScoringConfig(
        { ...(current.scoringConfig ?? {}), ...(body.scoringConfig ?? {}) },
        normalizeStructure(body.structure),
      );
      updates.tikzProcessed = Boolean(body.tikzProcessed);
      updates.tikzImageCount = Math.max(0, Number(body.tikzImageCount ?? 0));
      updates.tikzFailedCount = 0;
    }

    let nextSource: ExamSourceReference | null = null;
    if (mode === "content") {
      const normalizedRawLatex = normalizeRawLatex(body.rawLatex);
      if (!normalizedRawLatex) {
        return NextResponse.json({ error: "INVALID_LATEX_SOURCE" }, { status: 400 });
      }
      nextSource = await storeExamSource({
        examId,
        rawLatex: normalizedRawLatex,
        uploadedBy: authUser.uid,
      });
      updates.rawLatexSource = nextSource;
      updates.rawLatex = FieldValue.delete();
    }

    const batch = adminDb.batch();
    const secretRef = adminDb.collection("exam_secrets").doc(examId);
    if (mode === "settings" && passwordAction === "set") {
      batch.set(secretRef, { ...hashExamPassword(password), updatedAt: FieldValue.serverTimestamp() });
      updates.requiresPassword = true;
    } else if (mode === "settings" && passwordAction === "remove") {
      batch.delete(secretRef);
      updates.requiresPassword = false;
    }
    batch.update(examRef, updates);
    if (rosterToSave) batch.set(adminDb.collection(EXAM_RELEASE_ROSTERS).doc(examId), { studentIds: rosterToSave });
    try {
      await batch.commit();
    } catch (error) {
      await deleteExamSource(nextSource).catch(() => undefined);
      throw error;
    }
    if (nextSource && current.rawLatexSource) {
      await deleteExamSource(current.rawLatexSource).catch((error) => {
        console.error("Failed to delete previous exam source:", error);
      });
    }
    const answersPublished = "answersPublishedAt" in updates ? false : Boolean(current.answersPublishedAt);
    return NextResponse.json({ success: true, id: examId, answersPublished });
  } catch (error) {
    console.error("PATCH /api/exams/[examId] failed:", error);
    return NextResponse.json({ error: "UPDATE_FAILED" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ examId: string }> },
) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser || !["admin", "mod"].includes(authUser.role)) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }
    const { examId } = await params;
    const examRef = adminDb.collection("exams").doc(examId);
    const snapshot = await examRef.get();
    if (!snapshot.exists) return NextResponse.json({ success: true });
    const exam = snapshot.data() ?? {};
    const authorEmail = String(exam.authorEmail ?? "").trim().toLowerCase();
    if (authUser.role !== "admin" && authorEmail !== authUser.email.toLowerCase()) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const batch = adminDb.batch();
    batch.delete(examRef);
    batch.delete(adminDb.collection(EXAM_RELEASE_ROSTERS).doc(examId));
    batch.delete(adminDb.collection("exam_secrets").doc(examId));
    await batch.commit();
    await deleteExamSource(exam.rawLatexSource).catch((error) => {
      console.error("Failed to delete exam source after exam removal:", error);
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/exams/[examId] failed:", error);
    return NextResponse.json({ error: "DELETE_FAILED" }, { status: 500 });
  }
}
