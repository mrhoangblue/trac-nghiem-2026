/**
 * Gọi thật (chỉ đọc) hai API thống kê của giáo viên trên dữ liệu Firestore.
 * Chỉ chạy khi RUN_STAFF_LIVE=1 và có TEACHER_EMAIL; xem lệnh ở cuối file.
 * Không ghi gì vào cơ sở dữ liệu. OUT_DIR (tuỳ chọn) nhận bản JSON để xem thử giao diện.
 */
import { writeFileSync } from "node:fs";
import { expect, test, vi } from "vitest";

const live = process.env.RUN_STAFF_LIVE === "1" && Boolean(process.env.TEACHER_EMAIL);
const auth = { uid: "", email: "", role: "mod" };
vi.mock("@/lib/verifyAuth", () => ({ verifyAuth: async () => auth }));

const request = (url: string) => ({ nextUrl: new URL(url), headers: new Headers() }) as never;

test.skipIf(!live)("tổng quan và kết quả đề chạy được trên dữ liệu thật", async () => {
  const { adminDb } = await import("@/lib/firebaseAdmin");
  const users = await adminDb.collection("users").where("email", "==", process.env.TEACHER_EMAIL).limit(1).get();
  expect(users.empty).toBe(false);
  auth.uid = users.docs[0].id;
  auth.email = String(users.docs[0].data().email);
  auth.role = String(users.docs[0].data().role);

  const overviewRoute = await import("@/app/api/staff/overview/route");
  const overviewResponse = await overviewRoute.GET(request("http://localhost/api/staff/overview"));
  expect(overviewResponse.status).toBe(200);
  const overview = await overviewResponse.json();
  console.log("Tổng quan:", overview.totals, "| việc cần làm:", {
    choCham: overview.todo.pendingEssays.length, choDuyet: overview.todo.pendingMembers.length, sapDong: overview.todo.closingSoon.length,
  }, "| cần chú ý:", overview.attention.length, overview.attention.map((item: { reasons: string[] }) => item.reasons.join("+")));
  expect(overview.totals.students).toBeLessThanOrEqual(overview.totals.submissions);

  const busiest = Object.entries(overview.perExam as Record<string, { students: number }>).sort((a, b) => b[1].students - a[1].students)[0];
  const submissionsRoute = await import("@/app/api/exams/[examId]/submissions/route");
  const resultResponse = await submissionsRoute.GET(request(`http://localhost/api/exams/${busiest[0]}/submissions`), { params: Promise.resolve({ examId: busiest[0] }) });
  expect(resultResponse.status).toBe(200);
  const result = await resultResponse.json();
  console.log("Đề đông nhất:", {
    luotNop: result.submissions.length,
    lop: result.classes.map((item: { name: string; students: unknown[] }) => `${item.name}:${item.students.length}`),
    coLuaChon: result.submissions.filter((item: { p1Choices: unknown }) => Array.isArray(item.p1Choices)).length,
    dapAnP1: result.p1Correct.length,
  });
  expect(Array.isArray(result.classes)).toBe(true);
  if (process.env.OUT_DIR) {
    writeFileSync(`${process.env.OUT_DIR}/overview.json`, JSON.stringify(overview));
    writeFileSync(`${process.env.OUT_DIR}/result.json`, JSON.stringify(result));
  }
}, 120_000);

// RUN_STAFF_LIVE=1 TEACHER_EMAIL=<email giáo viên> node --env-file=.env.local node_modules/vitest/vitest.mjs run tests/staffApis.live.test.ts
