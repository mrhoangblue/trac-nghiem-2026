import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyAuth } from "@/lib/verifyAuth";
import { resolveExamQuestions } from "@/lib/examAnswerKey";
import { answerReleaseState } from "@/lib/examAnswerRelease";
import { uploadWindow } from "@/lib/essaySubmission";
import { pendingEssayReopen } from "@/utils/essayReset";
import { loadStudentResults } from "@/lib/examResults";
import { parseExamDateTime } from "@/lib/examAccess";
import { canRetake } from "@/utils/examCatalog";

export const runtime = "nodejs";

/**
 * Đề kèm đáp án và lời giải để học sinh xem lại bài của CHÍNH MÌNH.
 * Chỉ trả khi bài đã nộp; đề có tự luận thì phải chờ giáo viên chấm xong.
 * Câu hỏi giữ thứ tự gốc; máy khách tự dựng lại bản đề theo mã đề đã làm.
 */
export async function GET(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser?.email) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }
    const submissionId = request.nextUrl.searchParams.get("submissionId")?.trim();
    if (!submissionId) {
      return NextResponse.json({ error: "SUBMISSION_ID_REQUIRED" }, { status: 400 });
    }

    const submissionSnapshot = await adminDb.collection("submissions").doc(submissionId).get();
    const submission = submissionSnapshot.data();
    // Không phân biệt "không tồn tại" và "của người khác" để không dò được mã bài nộp.
    if (!submission || (submission.uid && submission.uid !== authUser.uid) || String(submission.studentEmail ?? "").toLowerCase() !== authUser.email.toLowerCase()) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    if (submission.status !== "COMPLETED") {
      return NextResponse.json({ error: "NOT_SUBMITTED" }, { status: 409 });
    }
    if (submission.gradingStatus === "pending") {
      // Giáo viên reset tự luận (hoặc còn khung nộp ảnh): chỉ học sinh về màn hình nộp bài.
      const essayUploadOpen = uploadWindow(submission).open || pendingEssayReopen(submission, Date.now()) !== null;
      return NextResponse.json({
        error: "GRADING_PENDING",
        examTitle: submission.examTitle ?? null,
        essayUploadExamId: essayUploadOpen ? String(submission.examId ?? "") || null : null,
      }, { status: 423 });
    }

    const examSnapshot = await adminDb.collection("exams").doc(String(submission.examId ?? "")).get();
    if (!examSnapshot.exists) {
      return NextResponse.json({ error: "EXAM_NOT_FOUND" }, { status: 404 });
    }
    const exam = examSnapshot.data() ?? {};

    const release = await answerReleaseState(examSnapshot.id, exam, submission.isTeacherPreview === true);
    if (!release.released) {
      return NextResponse.json(
        { error: "ANSWERS_NOT_RELEASED", examTitle: submission.examTitle ?? null, releaseAtMillis: release.releaseAtMillis, answerRelease: release.mode },
        { status: 423, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    // Còn lượt và đề còn mở thì mời làm lại ngay ở trang kết quả. Lỗi ở bước này không được chặn em xem bài.
    const now = Date.now();
    const start = parseExamDateTime(exam.startTime)?.getTime() ?? null;
    const end = parseExamDateTime(exam.endTime)?.getTime() ?? null;
    const status = start !== null && now < start ? "upcoming" : end !== null && now > end ? "closed" : "open";
    const attempts = status === "open"
      ? await loadStudentResults(authUser.uid, authUser.email).then((results) => results.get(examSnapshot.id)?.attempts ?? 1).catch(() => null)
      : null;

    return NextResponse.json({
      canRetake: attempts !== null && canRetake(status, Number(exam.maxRetries ?? 1), attempts),
      examId: examSnapshot.id,
      examTitle: submission.examTitle ?? exam.title ?? "Bài thi",
      structure: exam.structure ?? null,
      versioning: submission.examVersioning ?? exam.versioning ?? null,
      scoringConfig: exam.scoringConfig ?? null,
      examCode: typeof submission.examCode === "string" ? submission.examCode : null,
      gradingStatus: submission.gradingStatus ?? null,
      answersJson: typeof submission.answersJson === "string" ? submission.answersJson : "{}",
      scores: submission.scores ?? null,
      questions: resolveExamQuestions(exam),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/submissions/review failed:", error);
    return NextResponse.json({ error: "REVIEW_LOAD_FAILED" }, { status: 500 });
  }
}
