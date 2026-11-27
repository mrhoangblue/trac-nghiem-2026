import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { loadExamResults, loadStudentResults } from "@/lib/examResults";
import { assignmentMaxScore } from "@/lib/assignmentGrading";
import { verifyAuth } from "@/lib/verifyAuth";
import { gradebookAverage, type GradebookCell, type GradebookColumn, type GradebookRow } from "@/utils/gradebook";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Sổ điểm của lớp cho giáo viên: mỗi học sinh một dòng, mỗi bài thi/bài tập một cột. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ classId: string }> }) {
  try {
    const authUser = await verifyAuth(request);
    if (!authUser) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const { classId } = await params;
    const classSnapshot = await adminDb.collection("classes").doc(classId).get();
    if (!classSnapshot.exists) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const classData = classSnapshot.data() ?? {};
    if (classData.teacherId !== authUser.uid && authUser.role !== "admin") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

    const studentIds = [...new Set((Array.isArray(classData.studentIds) ? classData.studentIds : []).filter((id: unknown): id is string => typeof id === "string"))];
    const [targeted, legacy, assignmentSnapshot, userSnapshots] = await Promise.all([
      adminDb.collection("exams").where("targetClassIds", "array-contains", classId).select("title", "createdAt").get(),
      adminDb.collection("exams").where("classIds", "array-contains", classId).select("title", "createdAt").get(),
      adminDb.collection("class_assignments").where("classId", "==", classId).get(),
      studentIds.length ? adminDb.getAll(...studentIds.map((id) => adminDb.collection("users").doc(id))) : Promise.resolve([]),
    ]);

    const examMap = new Map([...targeted.docs, ...legacy.docs].map((item) => [item.id, item]));
    const exams = [...examMap.values()].sort((a, b) => (a.createTime?.toMillis() ?? 0) - (b.createTime?.toMillis() ?? 0));
    const assignments = assignmentSnapshot.docs.sort((a, b) => (a.createTime?.toMillis() ?? 0) - (b.createTime?.toMillis() ?? 0));

    const columns: GradebookColumn[] = [
      ...exams.map((item) => ({ id: item.id, kind: "exam" as const, title: String(item.data().title ?? "Bài thi"), max: 10 })),
      ...assignments.map((item) => ({ id: item.id, kind: "assignment" as const, title: String(item.data().title ?? "Bài tập"), max: assignmentMaxScore(item.data()) })),
    ];

    // Populate summaries for legacy students before reading the gradebook.
    for (let index = 0; index < studentIds.length; index += 20) {
      await Promise.all(studentIds.slice(index, index + 20).map((uid, offset) =>
        loadStudentResults(uid, String(userSnapshots[index + offset]?.data()?.email ?? ""))));
    }

    const [examResults, assignmentSubmissions] = await Promise.all([
      Promise.all(exams.map((item) => loadExamResults(item.id))),
      Promise.all(assignments.map((item) => adminDb.collection("class_assignment_submissions").where("assignmentId", "==", item.id).get())),
    ]);

    const cellOf: Array<Map<string, GradebookCell>> = [
      ...examResults.map((list) => new Map<string, GradebookCell>(list.map((result) => [result.uid,
        result.bestTotal !== null ? { state: "scored" as const, score: result.bestTotal } : { state: "pending" as const }]))),
      ...assignmentSubmissions.map((snapshot) => new Map<string, GradebookCell>(snapshot.docs.map((item) => {
        const data = item.data();
        const score = data.gradingStatus === "graded" && typeof data.grade?.score === "number" ? data.grade.score : null;
        return [String(data.studentId ?? ""), score !== null ? { state: "scored" as const, score } : { state: "pending" as const }];
      }))),
    ];

    const rows: GradebookRow[] = studentIds.map((studentId, index) => {
      const profile = userSnapshots[index]?.data() ?? {};
      const cells = cellOf.map((map) => map.get(studentId) ?? { state: "none" as const });
      return {
        studentId,
        name: String(profile.fullName ?? profile.displayName ?? profile.email ?? "Học sinh"),
        email: String(profile.email ?? ""),
        cells,
        average: gradebookAverage(cells, columns),
        submitted: cells.filter((cell) => cell.state !== "none").length,
      };
    }).sort((a, b) => a.name.localeCompare(b.name, "vi"));

    return NextResponse.json({ className: String(classData.name ?? "Lớp học"), columns, rows }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET gradebook failed:", error);
    return NextResponse.json({ error: "LOAD_FAILED" }, { status: 500 });
  }
}
