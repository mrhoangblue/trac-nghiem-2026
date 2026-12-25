import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  hashExamPassword,
  parseExamDateTime,
  validateExamPassword,
  verifyExamPassword,
  type PasswordSecret,
} from "@/lib/examAccess";
import { submissionDeadline } from "@/lib/attemptSubmission";
import { loadOwnSubmissions } from "@/lib/ownSubmissions";
import { verifyAuth } from "@/lib/verifyAuth";
import { studentExamView } from "@/lib/examAnswerKey";
import { isClassOnly } from "@/utils/examAudience";
import { uploadWindow } from "@/lib/essaySubmission";
import { normalizeHonorific } from "@/utils/teacherHonorific";
import { pendingEssayReopen } from "@/utils/essayReset";

export const runtime = "nodejs";

function publicMetadata(data: FirebaseFirestore.DocumentData) {
  return {
    title: data.title ?? "Bài thi",
    duration: Number(data.duration ?? 90),
    startTime: data.startTime ?? null,
    endTime: data.endTime ?? null,
    requiresPassword: Boolean(data.requiresPassword),
  };
}

/** Họ tên và danh xưng giáo viên ra đề, dùng trong lời nhắc nộp bài sớm. Lỗi tra cứu không được chặn việc mở đề. */
async function earlySubmitTeacher(exam: FirebaseFirestore.DocumentData): Promise<{ teacherName: string; teacherHonorific: string }> {
  const email = String(exam.authorEmail ?? "").trim();
  const unknown = { teacherName: "", teacherHonorific: "" };
  if (exam.warnEarlySubmit !== true || !email) return unknown;
  try {
    const snapshot = await adminDb.collection("users").where("email", "in", [...new Set([email, email.toLowerCase()])]).limit(1).get();
    const teacher = snapshot.docs[0]?.data();
    return { teacherName: String(teacher?.fullName ?? "").trim(), teacherHonorific: normalizeHonorific(teacher?.honorific) ?? "" };
  } catch (error) {
    console.error("Load exam teacher name failed:", error);
    return unknown;
  }
}

/** Lượt làm dở được vào lại trong 7 ngày sau hạn, để nộp phần đã làm. */
const UNFINISHED_REOPEN_MS = 7 * 24 * 60 * 60 * 1000;

async function hasOpenWork(examId: string, exam: FirebaseFirestore.DocumentData, email: string | null | undefined): Promise<boolean> {
  const own = await loadOwnSubmissions(examId, String(email ?? ""));
  return own.some((document) => {
    const data = document.data();
    if (data.status === "IN_PROGRESS") {
      const deadline = submissionDeadline(exam, data);
      return deadline !== null && Date.now() < deadline + UNFINISHED_REOPEN_MS;
    }
    return data.status === "COMPLETED"
      && (uploadWindow(data).open || pendingEssayReopen(data, Date.now()) !== null);
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ examId: string }> }
) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }

    const { examId } = await params;
    const examSnapshot = await adminDb.collection("exams").doc(examId).get();
    if (!examSnapshot.exists) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const exam = examSnapshot.data()!;
    const metadata = publicMetadata(exam);

    const isTeacher = authUser.role === "admin" || authUser.role === "mod";
    // Đề bị quản trị hệ thống ẩn: học sinh không vào được, giáo viên vẫn xem để biết lý do.
    if (!isTeacher && exam.moderation?.hidden === true) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    if (!isTeacher && isClassOnly(exam.targetType, exam.targetClassIds)) {
      const targets = new Set<string>(exam.targetClassIds);
      const memberships = await adminDb.collection("classes").where("studentIds", "array-contains", authUser.uid).select().get();
      if (!memberships.docs.some((item) => targets.has(item.id))) {
        return NextResponse.json({ error: "NOT_IN_CLASS", metadata }, { status: 403 });
      }
    }

    const now = new Date();
    const opensAt = parseExamDateTime(exam.startTime);
    const closesAt = parseExamDateTime(exam.endTime);

    if (opensAt && now < opensAt) {
      return NextResponse.json({ error: "NOT_OPEN", metadata }, { status: 403 });
    }
    const closed = Boolean(closesAt && now >= closesAt);
    // Học sinh có lượt làm dở (sập nguồn, lỡ đóng trang): vào lại để nộp; máy chủ vẫn
    // chấm theo đáp án lưu trước hạn (xem /api/submissions).
    // Học sinh còn khung nộp ảnh tự luận (vừa nộp, hoặc được giáo viên reset phần
    // tự luận và còn hạn mở bài) vẫn vào được màn hình nộp ảnh dù đề đã đóng hay có mật khẩu.
    const openWork = !isTeacher && (closed || metadata.requiresPassword)
      && await hasOpenWork(examId, exam, authUser.email);
    if (closed && !openWork) {
      return NextResponse.json({ error: "CLOSED", metadata }, { status: 403 });
    }

    if (metadata.requiresPassword && !openWork) {
      const body = (await request.json().catch(() => ({}))) as { password?: string };
      if (!body.password) {
        return NextResponse.json({ error: "PASSWORD_REQUIRED", metadata }, { status: 423 });
      }

      const secretSnapshot = await adminDb.collection("exam_secrets").doc(examId).get();
      const secret = secretSnapshot.data() as PasswordSecret | undefined;
      if (!secret || !verifyExamPassword(body.password, secret)) {
        return NextResponse.json({ error: "INVALID_PASSWORD", metadata }, { status: 403 });
      }
    }

    const teacher = await earlySubmitTeacher(exam);
    if (!isTeacher) {
      // Học sinh chỉ nhận đề, không nhận đáp án/lời giải/mã nguồn LaTeX.
      // Điểm do /api/submissions chấm; đáp án trả lại sau khi nộp qua /api/submissions/review.
      return NextResponse.json({ exam: { ...studentExamView(examSnapshot.id, exam), ...teacher } });
    }
    return NextResponse.json({ exam: { id: examSnapshot.id, ...exam, ...teacher } });
  } catch (error) {
    console.error("POST /api/exams/[examId]/access failed:", error);
    return NextResponse.json({ error: "ACCESS_FAILED" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ examId: string }> }
) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser || !["admin", "mod"].includes(authUser.role)) {
      return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    }

    const { examId } = await params;
    const examRef = adminDb.collection("exams").doc(examId);
    const examSnapshot = await examRef.get();
    if (!examSnapshot.exists) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const exam = examSnapshot.data()!;
    if (authUser.role !== "admin" && exam.authorEmail !== authUser.email) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const body = (await request.json()) as {
      passwordAction?: "keep" | "set" | "remove";
      password?: string;
      startTime?: string | null;
      endTime?: string | null;
    };

    const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
    if ("startTime" in body) updates.startTime = body.startTime || null;
    if ("endTime" in body) updates.endTime = body.endTime || null;

    const nextStart = parseExamDateTime(
      "startTime" in body ? body.startTime : exam.startTime
    );
    const nextEnd = parseExamDateTime("endTime" in body ? body.endTime : exam.endTime);
    if (exam.answerRelease === "after_close" && !nextEnd) {
      return NextResponse.json({ error: "END_TIME_REQUIRED", message: "Hãy đặt giờ đóng đề." }, { status: 400 });
    }
    if (nextStart && nextEnd && nextEnd <= nextStart) {
      return NextResponse.json({ error: "INVALID_TIME_RANGE" }, { status: 400 });
    }

    const batch = adminDb.batch();
    const secretRef = adminDb.collection("exam_secrets").doc(examId);

    if (body.passwordAction === "set") {
      const password = body.password ?? "";
      const validationError = validateExamPassword(password);
      if (validationError) {
        return NextResponse.json({ error: "INVALID_PASSWORD", message: validationError }, { status: 400 });
      }
      batch.set(secretRef, {
        ...hashExamPassword(password),
        updatedAt: FieldValue.serverTimestamp(),
      });
      updates.requiresPassword = true;
    } else if (body.passwordAction === "remove") {
      batch.delete(secretRef);
      updates.requiresPassword = false;
    }

    batch.update(examRef, updates);
    await batch.commit();
    return NextResponse.json({ success: true, ...publicMetadata({ ...exam, ...updates }) });
  } catch (error) {
    console.error("PATCH /api/exams/[examId]/access failed:", error);
    return NextResponse.json({ error: "UPDATE_FAILED" }, { status: 500 });
  }
}
