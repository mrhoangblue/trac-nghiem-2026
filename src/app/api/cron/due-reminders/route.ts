import { timingSafeEqual } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { after, NextRequest, NextResponse } from "next/server";
import { sweepExpiredAttempts } from "@/lib/attemptSubmission";
import { sweepAutoGrades } from "@/lib/essayGrading";
import { adminDb } from "@/lib/firebaseAdmin";
import { notifyUsers } from "@/lib/notifications";
import { sweepPaperInk } from "@/lib/r2Storage";
import { inkExpired } from "@/utils/paperInk";
import { formatVnDateTime } from "@/utils/vnTime";

export const runtime = "nodejs";
export const maxDuration = 300;

const DAY = 24 * 60 * 60 * 1000;

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Chạy mỗi ngày: nhắc học sinh chưa nộp các bài tập có hạn trong 24 giờ tới. */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  try {
    after(() => sweepExpiredAttempts().then(() => undefined).catch((error) => console.error("Attempt sweep failed:", error)));
    after(() => sweepAutoGrades(5).then(() => undefined).catch((error) => console.error("Auto grade sweep failed:", error)));
    after(() => sweepPaperInk((savedAt) => inkExpired(savedAt, Date.now())).then(() => undefined).catch((error) => console.error("Paper ink sweep failed:", error)));
    const now = Date.now();
    const snapshot = await adminDb.collection("class_assignments")
      .where("dueAt", ">", Timestamp.fromMillis(now))
      .where("dueAt", "<=", Timestamp.fromMillis(now + DAY)).get();
    let reminded = 0;
    for (const document of snapshot.docs) {
      const data = document.data();
      if (data.dueReminderSent === true || data.acceptingSubmissions === false) continue;
      const classSnapshot = await adminDb.collection("classes").doc(String(data.classId)).get();
      const studentIds = Array.isArray(classSnapshot.data()?.studentIds) ? classSnapshot.data()!.studentIds as string[] : [];
      const submitted = await adminDb.collection("class_assignment_submissions").where("assignmentId", "==", document.id).get();
      const done = new Set(submitted.docs.map((item) => String(item.data().studentId ?? "")));
      const late = studentIds.filter((id) => !done.has(id));
      await document.ref.update({ dueReminderSent: true });
      if (late.length === 0) continue;
      await notifyUsers(late, {
        type: "assignment_due",
        title: `Sắp hết hạn: ${String(data.title ?? "Bài tập")}`,
        body: `${String(classSnapshot.data()?.name ?? "Lớp học")} · Hạn nộp ${formatVnDateTime((data.dueAt as Timestamp).toDate())}`,
        url: `/student/classes/${data.classId}?tab=assignments&bai=${document.id}`,
        classId: String(data.classId),
      }, { email: true }).catch((error) => console.error("Due reminder failed:", error));
      reminded += late.length;
    }
    return NextResponse.json({ assignments: snapshot.size, reminded });
  } catch (error) {
    console.error("Due reminder cron failed:", error);
    return NextResponse.json({ error: "FAILED" }, { status: 500 });
  }
}
