import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { loadStudentResults } from "@/lib/examResults";
import { verifyAuth } from "@/lib/verifyAuth";
import { heartbeatCredit, progressDocumentId, requiredWatchSeconds, resourceBlocker } from "@/utils/courseProgress";
import type { ClassCourseLesson, ClassCourseResource } from "@/utils/classroomTypes";

interface RouteParams {
  params: Promise<{ classId: string }>;
}

interface ProgressBody {
  courseId?: unknown;
  resourceId?: unknown;
  /** true: nhịp báo học sinh đang xem tài nguyên (cộng thời gian xem thật). */
  heartbeat?: unknown;
  mode?: unknown;
}

function courseLessons(data: FirebaseFirestore.DocumentData): ClassCourseLesson[] {
  if (Array.isArray(data.lessons)) {
    return (data.lessons as ClassCourseLesson[]).map((lesson) => ({ ...lesson, resources: Array.isArray(lesson.resources) ? lesson.resources : [] }));
  }
  // Khóa học cũ chưa chia bài: coi mọi tài nguyên là một bài.
  return [{ id: "", title: "", resources: Array.isArray(data.resources) ? data.resources as ClassCourseResource[] : [] } as unknown as ClassCourseLesson];
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });

    const { classId } = await params;
    const body = (await request.json().catch(() => null)) as ProgressBody | null;
    const courseId = typeof body?.courseId === "string" ? body.courseId.trim() : "";
    const resourceId = typeof body?.resourceId === "string" ? body.resourceId.trim() : "";
    if (!/^[^/]{1,200}$/.test(courseId) || !/^[^/]{1,200}$/.test(resourceId)) {
      return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    }

    const [classSnapshot, courseSnapshot] = await Promise.all([
      adminDb.collection("classes").doc(classId).get(),
      adminDb.collection("class_courses").doc(courseId).get(),
    ]);
    if (!classSnapshot.exists || !courseSnapshot.exists || courseSnapshot.data()?.classId !== classId) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const classData = classSnapshot.data() ?? {};
    const isMember = Array.isArray(classData.studentIds) && classData.studentIds.includes(authUser.uid);
    if (!isMember) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (courseSnapshot.data()?.published !== true) {
      return NextResponse.json({ error: "COURSE_NOT_PUBLISHED" }, { status: 403 });
    }

    const lessons = courseLessons(courseSnapshot.data() ?? {});
    const resources = lessons.flatMap((lesson) => lesson.resources);
    const resourceIndex = resources.findIndex((resource) => resource.id === resourceId);
    if (resourceIndex < 0) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

    const progressRef = adminDb
      .collection("class_course_progress")
      .doc(progressDocumentId(classId, courseId, authUser.uid));
    const examResult = resources[resourceIndex].type === "exam" && body?.heartbeat !== true
      ? (await loadStudentResults(authUser.uid, authUser.email ?? "")).get(resources[resourceIndex].examId ?? "")
      : undefined;
    return await adminDb.runTransaction(async (transaction) => {
      const progressSnapshot = await transaction.get(progressRef);
      const previousCompleted = progressSnapshot.data()?.completedResourceIds;
      const completedResourceIds: string[] = Array.isArray(previousCompleted) ? previousCompleted : [];
      const completedSet = new Set(completedResourceIds);
      if (resourceBlocker(lessons, resourceId, completedSet)) {
        return NextResponse.json({ error: "PREREQUISITE_REQUIRED" }, { status: 409 });
      }

      const resource = resources[resourceIndex];
      const watched = (progressSnapshot.data()?.watchSeconds ?? {}) as Record<string, number>;
      const beats = (progressSnapshot.data()?.lastBeat ?? {}) as Record<string, number>;
      const seconds = typeof watched[resourceId] === "number" ? watched[resourceId] : 0;
      const required = requiredWatchSeconds(resource);

      if (body?.heartbeat === true) {
        if (completedSet.has(resourceId) || resource.type === "exam") {
          return NextResponse.json({ success: true, watchedSeconds: seconds, requiredSeconds: required });
        }
        // "peek": chỉ hỏi đã xem bao lâu. "start": bấm phát, đặt lại mốc để quãng nghỉ trước đó không được cộng.
        if (body.mode === "peek") return NextResponse.json({ success: true, watchedSeconds: seconds, requiredSeconds: required });
        const starting = body.mode === "start";
        const now = Date.now();
        const credit = starting ? 0 : heartbeatCredit(typeof beats[resourceId] === "number" ? beats[resourceId] : null, now);
        const total = seconds + credit;
        // Chỉ ghi khi có thay đổi có nghĩa để tránh ghi liên tục.
        if (credit > 0 || starting || typeof beats[resourceId] !== "number") {
          transaction.set(progressRef, {
            classId, courseId, studentId: authUser.uid,
            watchSeconds: { [resourceId]: total },
            lastBeat: { [resourceId]: now },
            updatedAt: FieldValue.serverTimestamp(),
            ...(!progressSnapshot.exists && { createdAt: FieldValue.serverTimestamp() }),
          }, { merge: true });
        }
        return NextResponse.json({ success: true, watchedSeconds: total, requiredSeconds: required });
      }

      if (!completedSet.has(resourceId)) {
        if (resource.type === "exam") {
          if (!resource.examId) return NextResponse.json({ error: "EXAM_NOT_FOUND" }, { status: 404 });
          const passScore = typeof resource.passScore === "number" ? resource.passScore : 0;
          const result = examResult;
          const best = result?.bestTotal ?? null;
          if (best === null) {
            return NextResponse.json({ error: result ? "EXAM_AWAITING_GRADING" : "EXAM_NOT_TAKEN", passScore }, { status: 409 });
          }
          if (best + 1e-9 < passScore) return NextResponse.json({ error: "EXAM_BELOW_PASS", best, passScore }, { status: 409 });
        } else if (seconds < required) {
          return NextResponse.json({ error: "WATCH_MORE", watchedSeconds: seconds, requiredSeconds: required }, { status: 409 });
        }
      }

      const nextCompleted = completedSet.has(resourceId)
        ? completedResourceIds
        : [...completedResourceIds, resourceId];
      transaction.set(progressRef, {
        classId,
        courseId,
        studentId: authUser.uid,
        completedResourceIds: nextCompleted,
        updatedAt: FieldValue.serverTimestamp(),
        ...(!progressSnapshot.exists && { createdAt: FieldValue.serverTimestamp() }),
      }, { merge: true });

      return NextResponse.json({ success: true, completedResourceIds: nextCompleted });
    });
  } catch (error) {
    console.error("PUT /api/classes/[classId]/content/progress failed:", error);
    return NextResponse.json({ error: "PROGRESS_FAILED" }, { status: 500 });
  }
}
