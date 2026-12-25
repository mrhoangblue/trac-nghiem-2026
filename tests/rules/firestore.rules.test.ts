import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "rules-test",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "users/teacher"), { role: "mod", email: "t@example.com" });
    await setDoc(doc(db, "users/admin"), { role: "admin", email: "a@example.com" });
    await setDoc(doc(db, "users/member"), { role: "student", email: "m@example.com" });
    await setDoc(doc(db, "users/outsider"), { role: "student", email: "o@example.com" });
    await setDoc(doc(db, "classes/c1"), { teacherId: "teacher", studentIds: ["member"], classCode: "ABC234", name: "Lớp 12A", isActive: true });
    await setDoc(doc(db, "class_groups/g1"), { ownerId: "teacher", classIds: ["c1"], name: "Nhóm" });
    await setDoc(doc(db, "submissions/s1"), { studentEmail: "m@example.com", status: "COMPLETED", examId: "e1", scores: { total: 5 } });
    await setDoc(doc(db, "submissions/active"), { studentEmail: "m@example.com", status: "IN_PROGRESS", examId: "e1" });
    await setDoc(doc(db, "notifications/n1"), { userId: "member", title: "x" });
    await setDoc(doc(db, "exam_results/e1_member"), { uid: "member", examId: "e1", bestTotal: 9 });
  });
});

const as = (uid: string, email?: string) => env.authenticatedContext(uid, email ? { email } : {}).firestore();

describe("lớp học", () => {
  it("giáo viên chủ lớp, học sinh trong lớp và admin đọc được", async () => {
    await assertSucceeds(getDoc(doc(as("teacher"), "classes/c1")));
    await assertSucceeds(getDoc(doc(as("member"), "classes/c1")));
    await assertSucceeds(getDoc(doc(as("admin"), "classes/c1")));
  });
  it("người ngoài lớp và người chưa đăng nhập không đọc được (mã lớp không lộ)", async () => {
    await assertFails(getDoc(doc(as("outsider"), "classes/c1")));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "classes/c1")));
  });
  it("giáo viên liệt kê được lớp của mình nhưng người ngoài không liệt kê được lớp của người khác", async () => {
    await assertSucceeds(getDocs(query(collection(as("teacher"), "classes"), where("teacherId", "==", "teacher"))));
    await assertFails(getDocs(query(collection(as("outsider"), "classes"), where("teacherId", "==", "teacher"))));
    await assertFails(getDocs(collection(as("outsider"), "classes")));
  });
  it("học sinh không tự thêm mình vào lớp", async () => {
    await assertFails(updateDoc(doc(as("outsider"), "classes/c1"), { studentIds: ["member", "outsider"] }));
  });
  it("giáo viên không sửa trực tiếp danh sách học sinh hay danh sách thành viên", async () => {
    const db = as("teacher");
    await assertFails(updateDoc(doc(db, "classes/c1"), { studentIds: ["member", "outsider"] }));
    await assertFails(setDoc(doc(db, "class_members/c1_outsider"), { classId: "c1", studentId: "outsider", status: "active" }));
  });
  it("giáo viên khác không sửa được lớp", async () => {
    await assertFails(updateDoc(doc(as("outsider"), "classes/c1"), { name: "đổi tên" }));
  });
});

describe("nhóm lớp", () => {
  it("chỉ chủ nhóm và admin đọc", async () => {
    await assertSucceeds(getDoc(doc(as("teacher"), "class_groups/g1")));
    await assertSucceeds(getDoc(doc(as("admin"), "class_groups/g1")));
    await assertFails(getDoc(doc(as("outsider"), "class_groups/g1")));
  });
});

describe("bài nộp", () => {
  it("máy khách không đọc trực tiếp kết quả chi tiết kể cả chính chủ", async () => {
    await assertFails(getDoc(doc(as("member", "m@example.com"), "submissions/s1")));
    await assertFails(getDoc(doc(as("outsider", "o@example.com"), "submissions/s1")));
  });
  it("máy khách không ghi thẳng tiến độ (phải qua API có kiểm tra hạn nộp)", async () => {
    await assertFails(updateDoc(doc(as("member", "m@example.com"), "submissions/active"), { answersJson: "{}" }));
    await assertFails(updateDoc(doc(as("outsider", "o@example.com"), "submissions/active"), { answersJson: "{}" }));
  });
  it("client không tự tạo bài nộp hay sửa điểm", async () => {
    await assertFails(setDoc(doc(as("member", "m@example.com"), "submissions/s2"), { studentEmail: "m@example.com", status: "COMPLETED", scores: { total: 10 } }));
    await assertFails(updateDoc(doc(as("member", "m@example.com"), "submissions/s1"), { "scores.total": 10 }));
  });
});

describe("collection chỉ máy chủ dùng", () => {
  it("thông báo và tóm tắt kết quả không đọc/ghi được từ client", async () => {
    await assertFails(getDoc(doc(as("member"), "notifications/n1")));
    await assertFails(getDoc(doc(as("member"), "exam_results/e1_member")));
    await assertFails(setDoc(doc(as("member"), "exam_results/e1_member"), { uid: "member", bestTotal: 10 }));
    await assertFails(getDoc(doc(as("admin"), "notifications/n1")));
  });
});
