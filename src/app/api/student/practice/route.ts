import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { stripQuestionAnswers } from "@/lib/examAnswerKey";
import { adminDb } from "@/lib/firebaseAdmin";
import { canHavePet, petRef, practiceRef, readPet, readPractice } from "@/lib/studentPet";
import { loadMistake, loadMistakes } from "@/lib/studentPractice";
import { verifyAuth } from "@/lib/verifyAuth";
import { creditPractice } from "@/utils/pet";
import { checkPractice, nextPractice, PRACTICE_SET, practiceQueue, practiceReady } from "@/utils/practice";

export const runtime = "nodejs";
const PRIVATE = { headers: { "Cache-Control": "private, no-store" } };

/** Một lượt luyện: tối đa năm câu em từng làm sai, không kèm đáp án. */
export async function GET(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    if (!user?.email) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const now = Date.now();
    const [found, snapshot] = await Promise.all([loadMistakes(user), practiceRef(user.uid).get()]);
    const { items, open } = readPractice(snapshot.data());
    const queue = practiceQueue(found, items, now);
    const still = found.filter((item) => items[item.key]?.stage !== 2).map((item) => item.key);
    // Trang Hôm nay đọc danh sách này để báo số câu mà không phải mở lại từng đề.
    if (!snapshot.exists || still.join() !== open.join()) await practiceRef(user.uid).set({ open: still }, { merge: true });
    return NextResponse.json({
      set: queue.slice(0, PRACTICE_SET).map((item) => ({ key: item.key, examId: item.examId, examTitle: item.examTitle, again: items[item.key]?.stage === 1, blank: item.blank, question: stripQuestionAnswers(item.question) })),
      ready: queue.length,
      waiting: still.length - queue.length,
      done: Object.values(items).filter((item) => item.stage === 2).length,
    }, PRIVATE);
  } catch (error) {
    console.error("GET /api/student/practice failed:", error);
    return NextResponse.json({ error: "PRACTICE_LOAD_FAILED" }, { status: 500 });
  }
}

const bodySchema = z.object({
  examId: z.string().min(1).max(200).refine((value) => !value.includes("/")),
  questionId: z.number().int(),
  answer: z.union([z.number(), z.string().max(100), z.array(z.boolean().nullable()).max(10)]).nullable(),
});

/** Chấm một câu luyện. Không đụng tới điểm bài thi. */
export async function POST(request: NextRequest) {
  try {
    const user = await verifyAuth(request);
    if (!user?.email) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return NextResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    const [mistake, withPet] = await Promise.all([loadMistake(user, body.data.examId, body.data.questionId), canHavePet(user)]);
    if (!mistake) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

    const { question, key } = mistake;
    const correct = checkPractice(question, body.data.answer);
    const now = Date.now();
    const saved = await adminDb.runTransaction(async (transaction) => {
      const [practiceSnapshot, petSnapshot] = [await transaction.get(practiceRef(user.uid)), await transaction.get(petRef(user.uid))];
      const state = readPractice(practiceSnapshot.data()).items[key];
      // Vừa xem lời giải thì chưa tính: tới hạn hỏi lại mới được làm tiếp.
      if (!practiceReady(state, now)) return null;
      const pet = readPet(petSnapshot.data(), now);
      const fed = creditPractice(pet, correct, now);
      const next = nextPractice(state, correct, now);
      transaction.set(practiceRef(user.uid), { items: { [key]: next } }, { merge: true });
      // Chưa vào lớp thì vẫn luyện được, chỉ là chưa có cú để nhận hạt.
      if (withPet) transaction.set(petRef(user.uid), fed);
      return { stage: next.stage, seed: withPet && fed.seeds > pet.seeds };
    });
    if (!saved) return NextResponse.json({ error: "NOT_DUE" }, { status: 409 });
    return NextResponse.json({
      correct, ...saved,
      correctAnswer: question.correctAnswer, correctAnswerImageUrl: question.correctAnswerImageUrl ?? null,
      explanation: question.explanation ?? "", explanationTikzImageUrl: question.explanationTikzImageUrl ?? null, explanationTikzCode: question.explanationTikzCode ?? null,
    }, PRIVATE);
  } catch (error) {
    console.error("POST /api/student/practice failed:", error);
    return NextResponse.json({ error: "PRACTICE_SAVE_FAILED" }, { status: 500 });
  }
}
