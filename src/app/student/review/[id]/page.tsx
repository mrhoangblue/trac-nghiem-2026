"use client";

import { useNhapXemLai } from "@/components/toPhieu/NetXemLai";
import { answerReleaseMessage } from "@/utils/examAnswerRelease";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import type { ParsedQuestion } from "@/utils/latexParser";
import { ScoreResult, P2_TABLE, normalizeAnswer } from "@/utils/examTypes";
import ReviewMode, { type EssayReview } from "@/components/ReviewMode";
import EssayGradedWork, { useEssayResult } from "@/components/essay/EssayGradedWork";
import { useAuth } from "@/lib/AuthContext";
import { usePageTitle } from "@/lib/usePageTitle";
import { essayQuestionPoints, examMaxScore, hasEssayPart } from "@/utils/examStructure";
import { answersToDisplay, buildExamVersion } from "@/utils/examVersions";
import StateIcon from "@/components/StateIcon";

interface StoredAnswers {
  p1Ans: Record<string, number>;        // qId (string from JSON) → optionIndex
  p2Ans: Record<string, (boolean | null)[]>;
  p3Ans: Record<string, string>;
}

// Chuyển string key từ JSON.parse → number key mà ReviewMode cần
function strKeysToNum<T>(obj: Record<string, T>): Record<number, T> {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [Number(k), v]));
}

function parseAnswers(json: string): {
  p1Ans: Record<number, number>;
  p2Ans: Record<number, (boolean | null)[]>;
  p3Ans: Record<number, string>;
} {
  try {
    const raw: StoredAnswers = JSON.parse(json);
    return {
      p1Ans: strKeysToNum(raw.p1Ans ?? {}),
      p2Ans: strKeysToNum(raw.p2Ans ?? {}),
      p3Ans: strKeysToNum(raw.p3Ans ?? {}),
    };
  } catch {
    return { p1Ans: {}, p2Ans: {}, p3Ans: {} };
  }
}

// Tái tính điểm từ đáp án + câu hỏi (để không phụ thuộc vào dữ liệu cũ)
function recalcScore(
  questions: ParsedQuestion[],
  p1Ans: Record<number, number>,
  p2Ans: Record<number, (boolean | null)[]>,
  p3Ans: Record<number, string>,
  storedScore?: Partial<ScoreResult>
): ScoreResult {
  const p1Qs = questions.filter((q) => q.type === "multiple_choice");
  const p2Qs = questions.filter((q) => q.type === "true_false");
  const p3Qs = questions.filter((q) => q.type === "short_answer");

  let p1 = 0; let p1Correct = 0;
  p1Qs.forEach((q) => {
    if (p1Ans[q.id] === (q.correctAnswer as number)) { p1++; p1Correct++; }
  });
  // Đọc điểm thực từ stored nếu có, fallback về số câu
  p1 = storedScore?.p1 ?? (p1Qs.length > 0 ? p1 / p1Qs.length * 3 : 0);

  let p2 = 0;
  const p2Details: ScoreResult["part2"]["details"] = [];
  p2Qs.forEach((q) => {
    const correct = q.correctAnswer as boolean[];
    const student = p2Ans[q.id] ?? new Array(correct.length).fill(null);
    const hits = correct.filter((c, i) => c === student[i]).length;
    const qScore = P2_TABLE[hits] ?? 0;
    p2 += qScore;
    p2Details.push({ match: hits, maxMatch: correct.length, score: qScore });
  });

  let p3 = 0; let p3Correct = 0;
  p3Qs.forEach((q) => {
    const ns = normalizeAnswer(p3Ans[q.id] ?? "");
    const nc = normalizeAnswer(String(q.correctAnswer ?? ""));
    if (ns !== "" && ns === nc) { p3Correct++; }
  });
  p3 = storedScore?.p3 ?? (p3Qs.length > 0 ? p3Correct / p3Qs.length * 1 : 0);

  const r = (n: number) => Math.round(n * 100) / 100;

  // Ưu tiên dùng điểm đã lưu (chính xác nhất)
  const finalP1 = storedScore?.p1 ?? r(p1);
  const finalP2 = storedScore?.p2 ?? r(p2);
  const finalP3 = storedScore?.p3 ?? r(p3);

  return {
    p1: finalP1,
    p2: finalP2,
    p3: finalP3,
    p4: storedScore?.p4 ?? null,
    total: storedScore?.total ?? r(finalP1 + finalP2 + finalP3),
    part1: storedScore?.part1 ?? { correct: p1Correct, total: p1Qs.length, score: finalP1 },
    part2: storedScore?.part2 ?? { details: p2Details, totalScore: finalP2 },
    part3: storedScore?.part3 ?? { correct: p3Correct, total: p3Qs.length, score: finalP3 },
  };
}

function Spinner() {
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="relative w-10 h-10">
        <div className="absolute inset-0 rounded-full border-4 border-brand-100" />
        <div className="absolute inset-0 rounded-full border-4 border-brand-500 border-t-transparent animate-spin" />
      </div>
      <p className="text-gray-500 text-sm animate-pulse">Đang tải bài làm…</p>
    </div>
  );
}

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [examTitle, setExamTitle] = useState("");
  usePageTitle(examTitle && `Xem lại: ${examTitle}`);
  const [questions, setQuestions] = useState<ParsedQuestion[]>([]);
  const [p1Ans, setP1Ans] = useState<Record<number, number>>({});
  const [p2Ans, setP2Ans] = useState<Record<number, (boolean | null)[]>>({});
  const [p3Ans, setP3Ans] = useState<Record<number, string>>({});
  const [scoreResult, setScoreResult] = useState<ScoreResult | null>(null);
  const [gradingStatus, setGradingStatus] = useState<"pending" | "graded" | null>(null);
  const [releaseMessage, setReleaseMessage] = useState<string | null>(null);
  const [part4TotalScore, setPart4TotalScore] = useState<number | null>(null);
  const [maxScore, setMaxScore] = useState(10);
  const [retakeHref, setRetakeHref] = useState<string | null>(null);
  const { user } = useAuth();
  const getToken = useCallback(() => user!.getIdToken(), [user]);
  const essayResult = useEssayResult(gradingStatus === "graded" ? id : null, user ? getToken : null);
  const ink = useNhapXemLai(scoreResult ? id : null, user ? getToken : null);
  const essayReview = useMemo<EssayReview | undefined>(() => {
    if (part4TotalScore === null || !essayResult.data?.grading) return undefined;
    return {
      scores: essayResult.data.grading.essayScores,
      comments: essayResult.data.grading.essayComments,
      byAi: essayResult.data.grading.byAi === true,
      maxPoints: essayQuestionPoints(questions, part4TotalScore),
      total: part4TotalScore,
      slot: <EssayGradedWork data={essayResult.data} />,
    };
  }, [essayResult.data, part4TotalScore, questions]);

  useEffect(() => {
    if (!id || !user) return;

    const load = async () => {
      try {
        const response = await fetch(`/api/submissions/review?submissionId=${encodeURIComponent(id)}`, {
          cache: "no-store",
          headers: { Authorization: `Bearer ${await user.getIdToken()}` },
        });
        const reviewPayload = await response.json().catch(() => null) as {
          error?: string;
          releaseAtMillis?: number;
          answerRelease?: unknown;
          examTitle?: string;
          examId?: string;
          canRetake?: boolean;
          answersJson?: string;
          scores?: ScoreResult | null;
          gradingStatus?: string;
          essayUploadExamId?: string | null;
          structure?: unknown;
          versioning?: unknown;
          scoringConfig?: { part4TotalScore?: unknown } | null;
          examCode?: string | null;
          questions?: ParsedQuestion[];
        } | null;
        setExamTitle(reviewPayload?.examTitle ?? "Bài thi");
        if (response.status === 423) {
          if (reviewPayload?.error === "ANSWERS_NOT_RELEASED") setReleaseMessage(answerReleaseMessage(reviewPayload.answerRelease, reviewPayload.releaseAtMillis ?? null));
          else if (reviewPayload?.essayUploadExamId) {
            // Giáo viên đã mở lại phần tự luận: vào thẳng màn hình nộp ảnh.
            router.replace(`/quiz/${encodeURIComponent(reviewPayload.essayUploadExamId)}`);
            return;
          } else setGradingStatus("pending");
          return;
        }
        if (!response.ok || !Array.isArray(reviewPayload?.questions)) {
          setError(response.status === 404 ? "Không tìm thấy bài làm này." : "Không tải được đáp án. Vui lòng thử lại.");
          return;
        }
        if (reviewPayload.gradingStatus === "graded" && hasEssayPart(reviewPayload.structure)) {
          setGradingStatus("graded");
          setPart4TotalScore(Number(reviewPayload.scoringConfig?.part4TotalScore ?? 0));
        }

        if (reviewPayload.canRetake && reviewPayload.examId) setRetakeHref(`/quiz/${encodeURIComponent(reviewPayload.examId)}`);

        // 3. Đề trộn nhiều mã: hiện đúng bản đề học sinh đã làm.
        const version = buildExamVersion(reviewPayload.questions, reviewPayload.versioning, reviewPayload.examCode, reviewPayload.examId ?? "");
        const qs = version.questions;
        setQuestions(qs);
        setMaxScore(examMaxScore(qs, reviewPayload.scoringConfig));

        // 4. Parse đáp án từ answersJson
        const { p1Ans: a1, p2Ans: a2, p3Ans: a3 } = answersToDisplay(parseAnswers(reviewPayload.answersJson ?? "{}"), version.orders);
        setP1Ans(a1);
        setP2Ans(a2);
        setP3Ans(a3);

        // 5. Tính / lấy điểm
        const score = recalcScore(qs, a1, a2, a3, reviewPayload.scores ?? undefined);
        setScoreResult(score);
      } catch (err) {
        console.error(err);
        setError("Lỗi khi tải dữ liệu. Vui lòng thử lại.");
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [id, user, router]);

  if (loading) return <Spinner />;

  if (error) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <StateIcon icon="alert" tone="danger" className="mb-4" />
        <p className="text-danger-500 font-semibold text-lg mb-6">{error}</p>
        <Link
          href="/student/history"
          className="px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold rounded-xl transition-colors"
        >
          ← Về kết quả
        </Link>
      </div>
    );
  }

  if (releaseMessage !== null) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <StateIcon icon="lock" tone="brand" className="mx-auto mb-4" />
        <h1 className="font-display text-xl font-extrabold text-gray-900">{examTitle}</h1>
        <p className="mt-2 text-sm leading-6 text-gray-500">
          {releaseMessage}
        </p>
        <Link href="/student/history" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-gray-100 px-5 text-sm font-bold text-gray-800 hover:bg-gray-200">← Về kết quả</Link>
      </div>
    );
  }
  if (gradingStatus === "pending") {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <StateIcon icon="lock" tone="brand" className="mx-auto mb-4" />
        <h1 className="font-display text-xl font-extrabold text-gray-900">{examTitle}</h1>
        <p className="mt-2 text-sm leading-6 text-gray-500">Phần tự luận chưa chấm xong. Điểm, đáp án và bài chữa sẽ hiện ở đây khi chấm xong.</p>
        <Link href="/student/history" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-gray-100 px-5 text-sm font-bold text-gray-800 hover:bg-gray-200">← Về kết quả</Link>
      </div>
    );
  }
  if (!scoreResult || (gradingStatus === "graded" && essayResult.loading)) return scoreResult ? <Spinner /> : null;

  return (
    <div>
      {/* Back link */}
      <div className="workspace-page max-w-3xl mx-auto px-4 pt-6">
        <Link
          href="/student/history"
          className="inline-flex items-center gap-1 text-sm min-h-11 font-semibold text-gray-600 hover:text-brand-700 transition-colors"
        >
          ← Về kết quả
        </Link>
      </div>

      <ReviewMode
        title={examTitle}
        questions={questions}
        p1Ans={p1Ans}
        p2Ans={p2Ans}
        p3Ans={p3Ans}
        scoreResult={scoreResult}
        maxScore={maxScore}
        standalone
        essay={essayReview}
        retakeHref={retakeHref}
        ink={ink}
      />

      {/* Footer */}
      <div className="max-w-3xl mx-auto px-4 pb-10 flex gap-3 justify-center">
        <Link
          href="/student/history"
          className="inline-flex min-h-12 items-center justify-center whitespace-nowrap px-4 sm:px-8 text-sm sm:text-base bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold rounded-xl transition-colors"
        >
          ← Kết quả của em
        </Link>
        <Link
          href="/"
          className="inline-flex min-h-12 items-center justify-center whitespace-nowrap px-4 sm:px-8 text-sm sm:text-base bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl transition-colors"
        >
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
