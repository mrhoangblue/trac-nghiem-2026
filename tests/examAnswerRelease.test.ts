import { beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  exam: {} as Record<string, unknown>,
  roster: ["u1", "u2"],
  submissions: [] as Record<string, unknown>[],
  update: vi.fn(),
}));

vi.mock("@/lib/firebaseAdmin", () => {
  const query = {
    where: () => query,
    select: () => query,
    get: async () => ({ docs: fixtures.submissions.map((data) => ({ data: () => data })) }),
  };
  return { adminDb: {
    collection: (name: string) => ({
      doc: (id: string) => name === "submissions"
        ? { id, get: async () => ({ data: () => fixtures.submissions.find((submission) => submission.id === id) }) }
        : { id, get: async () => ({ exists: true, id, data: () => name === "exams" ? fixtures.exam : { studentIds: fixtures.roster } }) },
      where: () => query,
    }),
    runTransaction: async (run: (tx: unknown) => Promise<unknown>) => run({
      get: (ref: { get: () => Promise<unknown> }) => ref.get(),
      update: fixtures.update,
    }),
  } };
});

vi.mock("@/lib/verifyAuth", () => ({ verifyAuth: async () => ({ uid: "u1", email: "u1@example.test", role: "student" }) }));

import { answerReleaseState, configuredReleaseState } from "@/lib/examAnswerRelease";
import { GET as review } from "@/app/api/submissions/review/route";
import { POST as sendResult } from "@/app/api/send-result/route";

const submission = { id: "s1", uid: "u1", examId: "e1", studentEmail: "u1@example.test", status: "COMPLETED", scores: { total: 8 } };

beforeEach(() => {
  fixtures.exam = { answerRelease: "all_submitted" };
  fixtures.submissions = [submission];
  fixtures.update.mockReset();
});

describe("công bố đáp án", () => {
  it("mở ngay nếu cấu hình xem sau nộp, kể cả khi đề chưa đóng", () => {
    expect(configuredReleaseState({ answerRelease: "on_submit", endTime: "2030-01-01T12:00:00Z" }, false, 0).released).toBe(true);
  });

  it("giữ cách công bố của đề cũ theo giờ Việt Nam", () => {
    const exam = { endTime: "2030-01-01T19:00" };
    const deadline = Date.parse("2030-01-01T12:00:00Z");
    expect(configuredReleaseState(exam, false, deadline - 1)).toMatchObject({ released: false, releaseAtMillis: deadline });
    expect(configuredReleaseState(exam, false, deadline).released).toBe(true);
    expect(configuredReleaseState({}, false, deadline).released).toBe(true);
  });

  it("chế độ thủ công chỉ mở sau khi có dấu công bố, không tự mở theo giờ đóng", () => {
    const exam = { answerRelease: "manual", endTime: "2020-01-01T12:00:00Z" };
    expect(configuredReleaseState(exam, false).released).toBe(false);
    expect(configuredReleaseState({ ...exam, answersPublishedAt: {} }, false).released).toBe(true);
  });

  it("không đếm bài thử, lần nộp trùng hoặc bài tự luận còn mở tải tệp", async () => {
    fixtures.submissions.push(
      { ...submission, id: "another-attempt" },
      { uid: "u2", isTeacherPreview: true },
      { uid: "u2", essay: { uploadDeadline: { toMillis: () => Date.now() + 60_000 } } },
    );
    expect((await answerReleaseState("e1", fixtures.exam, false)).released).toBe(false);
    expect(fixtures.update).not.toHaveBeenCalled();
    fixtures.submissions.push({ uid: "u2", essay: { finalizedAt: {} } });
    expect((await answerReleaseState("e1", fixtures.exam, false)).released).toBe(true);
    expect(fixtures.update).toHaveBeenCalledOnce();
  });

  it("chặn cả trang xem lại và email khi chưa công bố", async () => {
    fixtures.exam = { answerRelease: "manual", questions: [{ id: 1, correctAnswer: 0 }] };
    const response = await review({ nextUrl: new URL("https://example.test/?submissionId=s1") } as never);
    const email = await sendResult({ json: async () => ({ submissionId: "s1" }) } as never);
    expect(response.status).toBe(423);
    expect(await response.json()).not.toHaveProperty("questions");
    expect(email.status).toBe(423);
    fixtures.exam.answersPublishedAt = {};
    const published = await review({ nextUrl: new URL("https://example.test/?submissionId=s1") } as never);
    expect(published.status).toBe(200);
    expect(await published.json()).toHaveProperty("questions");
  });
});
