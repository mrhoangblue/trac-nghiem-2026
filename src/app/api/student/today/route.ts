import { Timestamp } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { parseExamDateTime } from "@/lib/examAccess";
import { loadStudentResults } from "@/lib/examResults";
import { examQuestionCount, loadClassExams } from "@/lib/examSummaryQuery";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyAuth } from "@/lib/verifyAuth";
import { petEvents, practiceRef, readPractice, syncPet } from "@/lib/studentPet";
import { petView } from "@/utils/pet";
import { practiceReady } from "@/utils/practice";
import { resolveUserSettings } from "@/utils/userSettings";
import { buildToday, type TodayAssignment, type TodayExam, type TodayView } from "@/utils/studentToday";

export const runtime = "nodejs";

const EXAM_FIELDS = ["title", "questionCount", "duration", "startTime", "endTime"];
const MAX_CLASSES = 20;
const millis = (value: unknown) => (value instanceof Timestamp ? value.toMillis() : null);

/** Cú và số câu sai có thể luyện. Lỗi ở đây không được làm mất danh sách bài cần làm. */
async function companion(uid: string, inClass: boolean, results: Awaited<ReturnType<typeof loadStudentResults>>, submitted: Map<string, number>, now: number): Promise<Pick<TodayView, "pet" | "practice">> {
  try {
    const [user, practice] = await Promise.all([adminDb.collection("users").doc(uid).get(), practiceRef(uid).get()]);
    const { items, open } = readPractice(practice.data());
    return {
      practice: practice.exists ? { ready: open.filter((key) => practiceReady(items[key], now)).length } : null,
      pet: inClass && resolveUserSettings(user.data()?.settings).showPet ? petView(await syncPet(uid, petEvents(results.values(), submitted), now), now) : null,
    };
  } catch (error) {
    console.error("Load student pet failed:", error);
    return { pet: null, practice: null };
  }
}

/** Việc cần làm của chính người đang đăng nhập, gom từ mọi lớp đang học. */
export async function GET(request: NextRequest) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser?.email) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    // Giáo viên xem ở Chế độ học sinh: lấy các lớp mình dạy, như trang Lớp học.
    const preview = ["admin", "mod"].includes(authUser.role) && request.nextUrl.searchParams.get("preview") === "student";
    const classes = preview
      ? adminDb.collection("classes").where("teacherId", "==", authUser.uid)
      : adminDb.collection("classes").where("studentIds", "array-contains", authUser.uid);

    const [classSnapshot, results, submissionSnapshot, progressSnapshot] = await Promise.all([
      classes.select("name", "isActive").get(),
      loadStudentResults(authUser.uid, authUser.email),
      adminDb.collection("class_assignment_submissions").where("studentId", "==", authUser.uid).select("assignmentId", "submittedAt").get(),
      adminDb.collection("submissions").where("studentEmail", "==", authUser.email).where("status", "==", "IN_PROGRESS").select("examId", "uid").get(),
    ]);
    const active = classSnapshot.docs.filter((item) => item.data().isActive === true).slice(0, MAX_CLASSES);
    const submitted = new Map(submissionSnapshot.docs.map((item) => [String(item.data().assignmentId ?? ""), millis(item.data().submittedAt) ?? 0]));
    const now = Date.now();

    const perClass = await Promise.all(active.map(async (item) => {
      const className = String(item.data().name ?? "Lớp học");
      const [examDocuments, assignmentSnapshot] = await Promise.all([
        loadClassExams(item.id, EXAM_FIELDS),
        adminDb.collection("class_assignments").where("classId", "==", item.id).select("title", "dueAt", "acceptingSubmissions").get(),
      ]);
      const exams: TodayExam[] = await Promise.all(examDocuments.map(async (document) => {
        const data = document.data();
        const result = results.get(document.id);
        const start = parseExamDateTime(data.startTime)?.getTime() ?? null;
        const end = parseExamDateTime(data.endTime)?.getTime() ?? null;
        return {
          id: document.id, classId: item.id, className,
          title: String(data.title ?? "Bài kiểm tra"),
          questionCount: await examQuestionCount(document),
          duration: Number(data.duration ?? 0),
          status: start !== null && now < start ? "upcoming" : end !== null && now > end ? "closed" : "open",
          endMillis: end,
          submittedAtMillis: result?.latestSubmittedAtMillis ?? null,
          submissionId: result?.latestSubmissionId ?? null,
          total: result?.latestTotal ?? null,
        };
      }));
      const assignments: TodayAssignment[] = assignmentSnapshot.docs.map((document) => {
        const data = document.data();
        const due = millis(data.dueAt);
        return {
          id: document.id, classId: item.id, className,
          title: String(data.title ?? "Bài tập"),
          open: data.acceptingSubmissions !== false && (due === null || due >= now),
          dueMillis: due,
          submittedAtMillis: submitted.get(document.id) ?? null,
        };
      });
      return { exams, assignments };
    }));

    let pendingClasses: string[] = [];
    if (!preview && active.length === 0) {
      const waiting = await adminDb.collection("class_members").where("studentId", "==", authUser.uid).where("status", "==", "pending").select("classId").limit(5).get();
      if (!waiting.empty) {
        const rows = await adminDb.getAll(...waiting.docs.map((item) => adminDb.collection("classes").doc(String(item.data().classId))));
        pendingClasses = rows.filter((item) => item.exists).map((item) => String(item.data()?.name ?? "Lớp học"));
      }
    }

    // Đề em tự luyện ngoài lớp cũng là kết quả gần đây.
    const classExamIds = new Set(perClass.flatMap((item) => item.exams.map((exam) => exam.id)));
    const practised = [...results].filter(([id, result]) => !classExamIds.has(id) && result.latestSubmissionId && result.latestSubmittedAtMillis)
      .sort(([, a], [, b]) => (b.latestSubmittedAtMillis ?? 0) - (a.latestSubmittedAtMillis ?? 0)).slice(0, 10);
    const practiceDocuments = practised.length ? await adminDb.getAll(...practised.map(([id]) => adminDb.collection("exams").doc(id)), { fieldMask: ["title"] }) : [];
    const practice: TodayExam[] = practised.flatMap(([id, result], index) => practiceDocuments[index]?.exists ? [{
      id, classId: "", className: "", title: String(practiceDocuments[index].data()?.title ?? "Đề luyện tập"), questionCount: 0, duration: 0,
      status: "closed" as const, endMillis: null, submittedAtMillis: result.latestSubmittedAtMillis ?? null, submissionId: result.latestSubmissionId ?? null, total: result.latestTotal ?? null,
    }] : []);

    const inProgress = new Set(progressSnapshot.docs
      .filter((item) => !item.data().uid || item.data().uid === authUser.uid)
      .map((item) => String(item.data().examId ?? "")));
    const view: TodayView = {
      ...await companion(authUser.uid, active.length > 0, results, submitted, now),
      classCount: active.length,
      pendingClasses,
      ...buildToday({ exams: [...perClass.flatMap((item) => item.exams), ...practice], assignments: perClass.flatMap((item) => item.assignments), inProgress }, now),
    };
    return NextResponse.json(view, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/student/today failed:", error);
    return NextResponse.json({ error: "TODAY_LOAD_FAILED" }, { status: 500 });
  }
}
