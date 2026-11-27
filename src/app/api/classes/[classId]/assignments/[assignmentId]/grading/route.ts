import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { AiGradingError, aiGradingConfigured } from "@/lib/aiGrading";
import {
  ASSIGNMENT_ANNOTATIONS, PUBLISHED_ASSIGNMENT_ANNOTATIONS, assignmentMaxScore, runAssignmentAiGrading, storedAiResult, submissionFiles, submissionId,
} from "@/lib/assignmentGrading";
import { notifyUsers } from "@/lib/notifications";
import { createR2DownloadUrl } from "@/lib/r2Storage";
import { verifyAuth } from "@/lib/verifyAuth";
import type { EssayAnnotations, EssayFileView } from "@/utils/essayTypes";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_ANNOTATION_BYTES = 900 * 1024;
type Params = { params: Promise<{ classId: string; assignmentId: string }> };

const iso = (value: unknown) => (value instanceof Timestamp ? value.toDate().toISOString() : null);
const round = (value: number) => Math.round(value * 100) / 100;

async function loadContext(request: NextRequest, { params }: Params) {
  const authUser = await verifyAuth(request);
  if (!authUser) return { error: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) } as const;
  const { classId, assignmentId } = await params;
  const [classSnapshot, assignmentSnapshot] = await Promise.all([
    adminDb.collection("classes").doc(classId).get(),
    adminDb.collection("class_assignments").doc(assignmentId).get(),
  ]);
  const classData = classSnapshot.data() ?? {};
  const assignment = assignmentSnapshot.data() ?? {};
  if (!classSnapshot.exists || !assignmentSnapshot.exists || assignment.classId !== classId) {
    return { error: NextResponse.json({ error: "NOT_FOUND" }, { status: 404 }) } as const;
  }
  const isTeacher = classData.teacherId === authUser.uid || authUser.role === "admin";
  const isStudent = Array.isArray(classData.studentIds) && classData.studentIds.includes(authUser.uid);
  if (!isTeacher && !isStudent) return { error: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) } as const;
  return { authUser, classId, assignmentId, classData, assignment, isTeacher } as const;
}

async function fileViews(data: FirebaseFirestore.DocumentData | undefined): Promise<EssayFileView[]> {
  return Promise.all(submissionFiles(data).map(async (file) => {
    const pdf = file.name.toLowerCase().endsWith(".pdf");
    return { key: file.key, kind: pdf ? "pdf" as const : "image" as const, contentType: file.contentType, size: file.size, name: file.name, url: await createR2DownloadUrl(file.key, 30 * 60, pdf) };
  }));
}

function gradeView(value: unknown): { score: number | null; comment: string; gradedAt: string | null } | null {
  const grade = value as { score?: unknown; comment?: unknown; gradedAt?: unknown } | undefined;
  return grade && (typeof grade.score === "number" || grade.score === null) ? { score: grade.score, comment: String(grade.comment ?? ""), gradedAt: iso(grade.gradedAt) } : null;
}

/**
 * GET: giáo viên nhận danh sách bài nộp và bài đang mở (?studentId=) kèm điểm nháp,
 * nét chấm, kết quả AI. Học sinh chỉ nhận bài của mình; điểm và nét chấm chỉ khi đã công bố.
 */
export async function GET(request: NextRequest, route: Params) {
  try {
    const context = await loadContext(request, route);
    if ("error" in context) return context.error;
    const { authUser, classId, assignmentId, classData, assignment, isTeacher } = context;
    const info = {
      id: assignmentId,
      title: String(assignment.title ?? "Bài tập"),
      description: String(assignment.description ?? ""),
      maxScore: assignmentMaxScore(assignment),
      ...(isTeacher ? { gradingGuide: String(assignment.gradingGuide ?? "") } : {}),
    };

    if (!isTeacher) {
      const snapshot = await adminDb.collection("class_assignment_submissions").doc(submissionId(assignmentId, authUser.uid)).get();
      const data = snapshot.data();
      const grade = data?.gradingStatus === "graded" ? gradeView(data.grade) : null;
      let annotations: EssayAnnotations | null = null;
      if (grade) {
        const published = await adminDb.collection(PUBLISHED_ASSIGNMENT_ANNOTATIONS).doc(snapshot.id).get();
        const pages = published.exists
          ? published.data()?.pages
          : (await adminDb.collection(ASSIGNMENT_ANNOTATIONS).doc(snapshot.id).get()).data()?.publishedPages;
        annotations = (pages ?? null) as EssayAnnotations | null;
      }
      return NextResponse.json({
        viewerRole: "student", assignment: info,
        current: snapshot.exists ? { studentId: authUser.uid, files: await fileViews(data), note: String(data?.note ?? ""), submittedAt: iso(data?.submittedAt), grade, annotations } : null,
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    const activeIds = new Set(Array.isArray(classData.studentIds) ? classData.studentIds as string[] : []);
    const listSnapshot = await adminDb.collection("class_assignment_submissions").where("assignmentId", "==", assignmentId).get();
    const documents = listSnapshot.docs.filter((item) => item.data().classId === classId && activeIds.has(String(item.data().studentId ?? "")));
    const roster = documents.map((item) => {
      const data = item.data();
      return {
        studentId: String(data.studentId ?? ""),
        studentName: String(data.studentName ?? "Học sinh"),
        submittedAt: iso(data.submittedAt),
        fileCount: submissionFiles(data).length,
        graded: data.gradingStatus === "graded",
        score: data.gradingStatus === "graded" ? gradeView(data.grade)?.score ?? null : null,
        hasAi: Boolean(storedAiResult(data)),
      };
    }).sort((a, b) => Number(a.graded) - Number(b.graded) || (a.submittedAt ?? "").localeCompare(b.submittedAt ?? ""));

    const studentId = request.nextUrl.searchParams.get("studentId") ?? "";
    const target = documents.find((item) => item.data().studentId === studentId);
    let current = null;
    if (target) {
      const data = target.data();
      const annotationSnapshot = await adminDb.collection(ASSIGNMENT_ANNOTATIONS).doc(target.id).get();
      current = {
        studentId,
        studentName: String(data.studentName ?? "Học sinh"),
        studentEmail: String(data.studentEmail ?? ""),
        files: await fileViews(data),
        note: String(data.note ?? ""),
        submittedAt: iso(data.submittedAt),
        graded: data.gradingStatus === "graded",
        // Bản nháp mới nhất nếu có, không thì điểm đã công bố.
        grade: gradeView(data.gradeDraft) ?? gradeView(data.grade),
        annotations: (annotationSnapshot.data()?.pages ?? null) as EssayAnnotations | null,
        ai: storedAiResult(data),
      };
    }
    return NextResponse.json({ viewerRole: "teacher", assignment: info, aiConfigured: aiGradingConfigured(), roster, current }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET assignment grading failed:", error);
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }
}

const gradeBody = z.object({
  studentId: z.string().regex(/^[^/]{1,200}$/),
  score: z.number().min(0).max(100).nullable(),
  submittedAt: z.string().datetime(),
  comment: z.string().max(4000).default(""),
  annotations: z.record(z.string(), z.array(z.unknown())).default({}),
  final: z.boolean().default(false),
});

/** Giáo viên lưu nháp hoặc công bố điểm một bài nộp. */
export async function PUT(request: NextRequest, route: Params) {
  try {
    const context = await loadContext(request, route);
    if ("error" in context) return context.error;
    const { authUser, classId, assignmentId, assignment, classData, isTeacher } = context;
    if (!isTeacher) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const parsed = gradeBody.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    const { studentId, score, comment, annotations, final } = parsed.data;
    if (!Array.isArray(classData.studentIds) || !classData.studentIds.includes(studentId)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const max = assignmentMaxScore(assignment);
    if (score !== null && score > max + 1e-9) return NextResponse.json({ error: "SCORE_OUT_OF_RANGE", max }, { status: 400 });
    if (final && score === null) return NextResponse.json({ error: "SCORE_REQUIRED" }, { status: 400 });
    if (Buffer.byteLength(JSON.stringify(annotations), "utf8") > MAX_ANNOTATION_BYTES) return NextResponse.json({ error: "ANNOTATIONS_TOO_LARGE" }, { status: 413 });

    const ref = adminDb.collection("class_assignment_submissions").doc(submissionId(assignmentId, studentId));
    const snapshot = await ref.get();
    if (!snapshot.exists || snapshot.data()?.classId !== classId) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

    if (iso(snapshot.data()?.submittedAt) !== parsed.data.submittedAt) return NextResponse.json({ error: "SUBMISSION_CHANGED" }, { status: 409 });

    const grade = { score: score === null ? null : round(score), comment: comment.trim(), gradedBy: authUser.email, gradedAt: FieldValue.serverTimestamp() };
    const batch = adminDb.batch();
    const annotationData = { classId, assignmentId, studentId, pages: annotations, updatedBy: authUser.email, updatedAt: FieldValue.serverTimestamp() };
    const annotationRef = adminDb.collection(ASSIGNMENT_ANNOTATIONS).doc(ref.id);
    const publishedRef = adminDb.collection(PUBLISHED_ASSIGNMENT_ANNOTATIONS).doc(ref.id);
    if (final) {
      batch.set(publishedRef, annotationData);
    } else {
      const legacyPublished = (await annotationRef.get()).data()?.publishedPages;
      if (legacyPublished && !(await publishedRef.get()).exists) {
        batch.create(publishedRef, { classId, assignmentId, studentId, pages: legacyPublished });
      }
    }
    batch.set(annotationRef, annotationData);
    batch.update(ref, final
      ? { grade, gradingStatus: "graded", gradeDraft: FieldValue.delete() }
      : { gradeDraft: grade }, { lastUpdateTime: snapshot.updateTime! });
    await batch.commit();

    if (final) {
      await notifyUsers([studentId], {
        type: "assignment_graded",
        title: `Bài tập đã được chấm: ${String(assignment.title ?? "Bài tập")}`,
        body: `Điểm: ${String(round(score!)).replace(".", ",")}/${String(max).replace(".", ",")}`,
        url: `/student/classes/${classId}/assignments/${assignmentId}`,
        classId,
      }).catch((error) => console.error("Notify graded assignment failed:", error));
    }
    return NextResponse.json({ success: true, graded: final || snapshot.data()?.gradingStatus === "graded" });
  } catch (error) {
    if ((error as { code?: number }).code === 9) return NextResponse.json({ error: "SUBMISSION_CHANGED" }, { status: 409 });
    console.error("PUT assignment grading failed:", error);
    return NextResponse.json({ error: "SAVE_FAILED" }, { status: 500 });
  }
}

/** Giáo viên yêu cầu AI chấm nháp một bài nộp. */
export async function POST(request: NextRequest, route: Params) {
  try {
    const context = await loadContext(request, route);
    if ("error" in context) return context.error;
    const { authUser, classId, assignmentId, classData, isTeacher } = context;
    if (!isTeacher) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const body = await request.json().catch(() => null) as { studentId?: unknown } | null;
    const studentId = typeof body?.studentId === "string" ? body.studentId : "";
    if (!/^[^/]{1,200}$/.test(studentId)) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    if (!Array.isArray(classData.studentIds) || !classData.studentIds.includes(studentId)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const result = await runAssignmentAiGrading({ classId, assignmentId, studentId, requestedBy: authUser.email });
    if (!result) return NextResponse.json({ error: "ALREADY_RUNNING" }, { status: 409 });
    return NextResponse.json({ result });
  } catch (error) {
    if (error instanceof AiGradingError) {
      console.error("Assignment AI grading failed:", error.message);
      const status = error.code === "RATE_LIMITED" ? 429 : error.code === "FILES_TOO_LARGE" ? 413 : error.code === "AI_NOT_CONFIGURED" ? 503 : 502;
      return NextResponse.json({ error: error.code }, { status });
    }
    const code = error instanceof Error ? error.message : "";
    if (code === "SUBMISSION_NOT_FOUND" || code === "ASSIGNMENT_NOT_FOUND") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (code === "NO_FILES" || code === "SUBMISSION_CHANGED") return NextResponse.json({ error: code }, { status: 409 });
    console.error("POST assignment grading failed:", error);
    return NextResponse.json({ error: "AI_GRADE_FAILED" }, { status: 500 });
  }
}

const settingsBody = z.object({ maxScore: z.number().min(0.25).max(100), gradingGuide: z.string().max(6000) });

/** Giáo viên đặt điểm tối đa và hướng dẫn chấm của bài tập. */
export async function PATCH(request: NextRequest, route: Params) {
  try {
    const context = await loadContext(request, route);
    if ("error" in context) return context.error;
    if (!context.isTeacher) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const parsed = settingsBody.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    await adminDb.collection("class_assignments").doc(context.assignmentId).update({
      maxScore: round(parsed.data.maxScore), gradingGuide: parsed.data.gradingGuide.trim(), updatedAt: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH assignment grading failed:", error);
    return NextResponse.json({ error: "UPDATE_FAILED" }, { status: 500 });
  }
}
