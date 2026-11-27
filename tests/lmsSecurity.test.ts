import { beforeEach, describe, expect, it, vi } from "vitest";
import { Timestamp } from "firebase-admin/firestore";

const state = vi.hoisted(() => ({
  data: new Map<string, Record<string, unknown>>(),
  auth: { uid: "teacher", email: "teacher@example.com", role: "mod" } as { uid: string; email: string; role: string } | null,
  ai: vi.fn(), metadata: vi.fn(),
}));
vi.mock("@/lib/firebaseAdmin", () => {
  const snapshot = (path: string) => ({ id: path.split("/").pop(), exists: state.data.has(path), updateTime: Timestamp.fromMillis(1), data: () => state.data.get(path), ref: ref(path) });
  const ref = (path: string) => ({ path, get: async () => snapshot(path), set: async (data: Record<string, unknown>) => { state.data.set(path, data); } });
  const collection = (name: string, filters: Array<[string, unknown]> = []) => ({
    doc: (id = "generated") => ref(`${name}/${id}`),
    where: (key: string, op: string, value: unknown) => collection(name, [...filters, [key, op === "array-contains" ? { contains: value } : value]]),
    select() { return this; },
    async get() {
      const docs = [...state.data].filter(([path, data]) => path.startsWith(`${name}/`) && filters.every(([key, value]) =>
        value && typeof value === "object" && "contains" in value ? Array.isArray(data[key]) && data[key].includes(value.contains) : data[key] === value,
      )).map(([path]) => snapshot(path));
      return { docs, empty: !docs.length, size: docs.length };
    },
  });
  const writer = () => ({
    get: async (target: { get: () => Promise<unknown> }) => target.get(),
    set: (target: { path: string }, data: Record<string, unknown>, options?: { merge: boolean }) => state.data.set(target.path, { ...(options?.merge ? state.data.get(target.path) : {}), ...data }),
    update: (target: { path: string }, data: Record<string, unknown>) => state.data.set(target.path, { ...state.data.get(target.path), ...data }),
    delete: (target: { path: string }) => state.data.delete(target.path),
    commit: async () => undefined,
  });
  return { adminDb: {
    collection,
    getAll: async (...refs: Array<{ get: () => Promise<unknown> }>) => {
      if (!refs.length) throw new Error("getAll requires a document");
      return Promise.all(refs.map((item) => item.get()));
    },
    runTransaction: async (callback: (tx: ReturnType<typeof writer>) => unknown) => callback(writer()),
    batch: writer,
  } };
});
vi.mock("@/lib/verifyAuth", () => ({ verifyAuth: async () => state.auth }));
vi.mock("@/lib/aiGrading", async (original) => ({
  ...await original<object>(), aiGradingConfigured: () => true, gradeAssignmentWithAI: (...args: unknown[]) => state.ai(...args),
}));
vi.mock("@/lib/notifications", () => ({ notifyUsers: vi.fn() }));
vi.mock("@/lib/r2Storage", () => ({ createR2DownloadUrl: async () => "https://example.com/file", getR2ObjectMetadata: (...args: unknown[]) => state.metadata(...args), deleteFromR2: vi.fn() }));

import { normalizeAssignmentOutput } from "@/lib/aiGrading";
import { runAssignmentAiGrading } from "@/lib/assignmentGrading";
import { buildParentReport, hashToken } from "@/lib/parentReport";
import { loadStudentResults, recordGrade, recordSubmission } from "@/lib/examResults";
import { GET, PUT } from "@/app/api/classes/[classId]/assignments/[assignmentId]/grading/route";
import { POST as activityPost } from "@/app/api/classes/[classId]/activity/route";

const route = () => ({ params: Promise.resolve({ classId: "c", assignmentId: "a" }) });
const request = (body?: unknown) => ({ nextUrl: new URL("https://example.com/?studentId=u"), json: async () => body }) as never;
const file = { key: "learning-materials/file.pdf", name: "file.pdf", contentType: "application/pdf", size: 100 };
const result = { score: 5, maxScore: 10, items: [], comment: "", confidence: "high", unreadable: false };

beforeEach(() => {
  state.data.clear(); state.ai.mockReset(); state.metadata.mockReset();
  state.auth = { uid: "teacher", email: "teacher@example.com", role: "mod" };
  state.data.set("classes/c", { teacherId: "teacher", studentIds: ["u"] });
  state.data.set("class_assignments/a", { classId: "c", maxScore: 10 });
  state.data.set("class_assignment_submissions/a_u", { classId: "c", assignmentId: "a", studentId: "u", files: [file], submittedAt: Timestamp.fromMillis(1000) });
});

describe("AI grading races and score bounds", () => {
  it("does not exceed a non-quarter maximum after rounding", () => {
    expect(normalizeAssignmentOutput(result, 0.4).score).toBeLessThanOrEqual(0.4);
  });
  it.each([false, true])("old AI run preserves a newer lock on success/failure (%s)", async (fail) => {
    state.ai.mockImplementation(async () => {
      state.data.set("class_assignment_submissions/a_u", { ...state.data.get("class_assignment_submissions/a_u"), submittedAt: Timestamp.fromMillis(2000), aiRunId: "new-run", aiRunningSince: Timestamp.now() });
      if (fail) throw new Error("upstream failed");
      return result;
    });
    const run = runAssignmentAiGrading({ classId: "c", assignmentId: "a", studentId: "u", requestedBy: "teacher" });
    await expect(run).rejects.toThrow(fail ? "upstream failed" : "SUBMISSION_CHANGED");
    expect(state.data.get("class_assignment_submissions/a_u")?.aiRunId).toBe("new-run");
    expect(state.data.get("class_assignment_submissions/a_u")?.aiGrading).toBeUndefined();
  });
});

describe("assignment authorization and unpublished grades", () => {
  it("rejects unauthenticated and unrelated teachers", async () => {
    state.auth = null;
    expect((await GET(request(), route()))!.status).toBe(401);
    state.auth = { uid: "other-teacher", email: "other@example.com", role: "mod" };
    expect((await GET(request(), route()))!.status).toBe(403);
  });
  it("students receive published annotations rather than a later draft", async () => {
    state.auth = { uid: "u", email: "u@example.com", role: "student" };
    state.data.set("class_assignment_submissions/a_u", { ...state.data.get("class_assignment_submissions/a_u"), gradingStatus: "graded", grade: { score: 5 }, gradeDraft: { score: 9 }, aiGrading: result });
    state.data.set("class_assignment_annotations/a_u", { pages: { draft: [] }, publishedPages: { published: [] } });
    const response = await GET(request(), route());
    const data = await response!.json();
    expect(data.current.annotations).toEqual({ published: [] });
    expect(data.current.grade.score).toBe(5);
    expect(data.current.ai).toBeUndefined();
    expect(data.current.gradeDraft).toBeUndefined();
  });
  it("rejects grading an outdated student submission", async () => {
    const response = await PUT(request({ studentId: "u", submittedAt: new Date(0).toISOString(), score: 5, final: true }), route());
    expect(response!.status).toBe(409);
    expect(state.data.get("class_assignment_submissions/a_u")?.grade).toBeUndefined();
  });
  it("rejects attaching another user's object even when the key is known", async () => {
    state.auth = { uid: "u", email: "u@example.com", role: "student" };
    state.metadata.mockResolvedValue({ size: 100, contentType: "application/pdf", metadata: { uploadedby: "other", classid: "c", purpose: "submission", assignmentid: "a" } });
    const response = await activityPost(request({ action: "submit_assignment", assignmentId: "a", files: [{ ...file, key: "class-assignment-files/file.pdf" }] }), { params: Promise.resolve({ classId: "c" }) });
    expect(response!.status).toBe(400);
    expect(state.data.get("class_assignment_submissions/a_u")?.files).toEqual([file]);
  });
});

describe("parent report and result summaries", () => {
  it("renders an empty class report without issuing an empty getAll", async () => {
    state.data.delete("class_assignments/a");
    const token = "t".repeat(43);
    state.data.set(`parent_report_links/${hashToken(token)}`, { classId: "c", studentId: "u", expiresAt: Timestamp.fromMillis(Date.now() + 60000) });
    expect(await buildParentReport(token)).toMatchObject({ assignments: [], courses: [], average: null });
  });
  it("repeated result recording is idempotent and lowering a grade lowers the best", async () => {
    state.data.set("submissions/s", { examId: "e", uid: "u", studentEmail: "u@example.com", status: "COMPLETED", scores: { total: 9 }, submittedAt: Timestamp.fromMillis(1000) });
    const input = { examId: "e", uid: "u", email: "u@example.com", name: "U", submissionId: "s", total: 9 };
    await recordSubmission(input); await recordSubmission(input);
    expect(state.data.get("exam_results/e_u")?.attempts).toBe(1);
    state.data.set("submissions/s", { ...state.data.get("submissions/s"), scores: { total: 4 } });
    await recordGrade({ ...input, total: 4 });
    expect(state.data.get("exam_results/e_u")?.bestTotal).toBe(4);
  });
  it("backfills legacy completed submissions without counting pending or previews", async () => {
    state.data.set("submissions/old", { examId: "e", studentEmail: "u@example.com", status: "COMPLETED", scores: { total: 7 }, submittedAt: Timestamp.fromMillis(1000) });
    state.data.set("submissions/pending", { examId: "e", studentEmail: "u@example.com", status: "COMPLETED", gradingStatus: "pending", scores: { total: 10 }, submittedAt: Timestamp.fromMillis(2000) });
    expect((await loadStudentResults("u", "u@example.com")).get("e")).toMatchObject({ bestTotal: 7, latestTotal: null, attempts: 2 });
  });
});
