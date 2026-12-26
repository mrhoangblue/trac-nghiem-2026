"use client";

import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo, memo, type RefObject } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AlertTriangle, ArrowLeft, ArrowRight, ChevronUp, Ban, CalendarClock, Check, Clock3, DoorOpen, Flag, GraduationCap, History, Info, Lock, LogIn, Send, Sparkles, Timer } from "lucide-react";
import { ParsedQuestion } from "@/utils/latexParser";
import { processLatexText } from "@/utils/textProcessor";
import TikzRenderer from "@/components/TikzRenderer";
import ReviewMode from "@/components/ReviewMode";
import EssayUploadPanel from "@/components/essay/EssayUploadPanel";
import EssayUploadStage from "@/components/essay/EssayUploadStage";
import ConnectionNotice from "@/components/ConnectionNotice";
import { FitCard, FitStage } from "@/components/QuizFit";
import ExamDialog from "@/components/ExamDialog";
import FigureZoom from "@/components/FigureZoom";
import SubmitDialog from "@/components/SubmitDialog";
import { ESSAY_UPLOAD_GRACE_MINUTES, examMaxScore, examPartSummary, hasEssayPart, isEssayOnly, type ExamPart, type ExamStructure } from "@/utils/examStructure";
import { answersToDisplay, answersToOriginal, buildExamVersion } from "@/utils/examVersions";
import { useAuth } from "@/lib/AuthContext";
import { useStudentMode } from "@/lib/StudentModeContext";
import { resolveUserSettings } from "@/utils/userSettings";
import {
  ScoringConfig,
  TimingConfig,
  ScoreResult,
  ExamActivityEvent,
  ExamActivitySummary,
  QuestionTimingStat,
  formatCountdown,
  formatDateTime,
} from "@/utils/examTypes";
import { saveDraft, loadDraft, clearDraft } from "@/utils/examDraft";
import { answerReleaseMessage } from "@/utils/examAnswerRelease";
import { earlySubmitHeadline, isEarlySubmit } from "@/utils/earlySubmitWarning";
import { examProgress, missingWorkText, pointNote, trueFalseState, unfinishedQuestions } from "@/utils/examProgress";
import { useExamSession } from "@/hooks/useExamSession";
import Sheet from "@/components/Sheet";
import { toggleMinusCells } from "@/utils/shortAnswer";
import CourseReturnBar from "@/components/classroom/CourseReturnBar";

// ── WakeLock type (may not be present in all TS lib configurations) ────────────

interface WakeLockSentinel {
  release(): Promise<void>;
}

interface StudentSubmissionState {
  completedCount: number;
  /** Bài nộp gần nhất; total null khi còn chờ chấm. */
  previous?: { id: string; total: number | null } | null;
  essayUpload: { id: string; uploadDeadlineMillis: number | null } | null;
  inProgress: {
    id: string;
    answersJson: string;
    elapsedSeconds: number;
    remainingSeconds: number;
    activityLog: ExamActivityEvent[];
    questionTimings: QuestionTimingStat[];
    lastInteractionAtSeconds: number;
    currentQuestionIndex: number;
    examCode: string | null;
  } | null;
}

async function fetchStudentSubmissionState(
  user: { getIdToken: (forceRefresh?: boolean) => Promise<string> },
  examId: string,
): Promise<StudentSubmissionState> {
  const send = async (forceRefresh: boolean) => fetch(
    `/api/submissions?examId=${encodeURIComponent(examId)}`,
    {
      cache: "no-store",
      headers: { Authorization: `Bearer ${await user.getIdToken(forceRefresh)}` },
    },
  );
  let response = await send(false);
  if (response.status === 401) response = await send(true);
  const payload = await response.json().catch(() => null) as (StudentSubmissionState & { error?: string }) | null;
  if (!response.ok || !payload) throw new Error(payload?.error ?? "SUBMISSION_STATE_LOAD_FAILED");
  return payload;
}
class ReviewUnavailableError extends Error {
  constructor(code: string, readonly releaseAtMillis: number | null, readonly answerRelease: unknown) {
    super(code);
  }
}

/** Đề kèm đáp án để xem lại, lấy từ máy chủ sau khi nộp. Trả về câu hỏi đúng bản đề học sinh đã làm. */
async function fetchReviewQuestions(
  user: { getIdToken: (forceRefresh?: boolean) => Promise<string> },
  submissionId: string,
  examId: string,
): Promise<{ questions: ParsedQuestion[]; canRetake: boolean }> {
  const response = await fetch(`/api/submissions/review?submissionId=${encodeURIComponent(submissionId)}`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${await user.getIdToken()}` },
  });
  const payload = await response.json().catch(() => null) as { error?: string; releaseAtMillis?: number; answerRelease?: unknown; canRetake?: boolean; questions?: ParsedQuestion[]; versioning?: unknown; examCode?: string | null } | null;
  if (!response.ok || !Array.isArray(payload?.questions)) {
    throw new ReviewUnavailableError(payload?.error ?? "REVIEW_LOAD_FAILED", payload?.releaseAtMillis ?? null, payload?.answerRelease);
  }
  return { questions: buildExamVersion(payload.questions, payload.versioning, payload.examCode, examId).questions, canRetake: payload.canRetake === true };
}

function SubmittedSummary({ title, loading, message, totalScore, reviewHref }: {
  title: string;
  loading: boolean;
  message?: string;
  totalScore: number | null;
  reviewHref: string;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-4">
      <div role="status" className="w-full max-w-md rounded-[2rem] border border-gray-200 bg-white px-8 py-10 text-center shadow-[var(--shadow-lift)]">
        <h2 className="font-display text-xl font-extrabold text-gray-900">{title}</h2>
        <p className="mt-2 text-sm text-gray-500">Bài làm đã được nộp.</p>
        {totalScore !== null && (
          <p className="mt-5 font-display text-4xl font-extrabold text-brand-700">{totalScore}<span className="text-lg font-semibold text-gray-400"> điểm</span></p>
        )}
        <p className="mt-4 text-sm text-gray-500">
          {loading
            ? "Đang tải đáp án và lời giải…"
            : message ?? "Chưa tải được đáp án lúc này. Em có thể xem lại trong lịch sử làm bài."}
        </p>
        {!loading && (
          <a href={reviewHref} className="edu-btn mt-6 inline-flex min-h-11 items-center justify-center rounded-2xl px-6 font-semibold text-white">Xem lại bài làm</a>
        )}
      </div>
    </div>
  );
}

type WakeLockNav = Navigator & {
  wakeLock?: { request(type: "screen"): Promise<WakeLockSentinel> };
};

// ── Section metadata ──────────────────────────────────────────────────────────

export const SECTION_META: Record<string, { roman: string; label: string; note?: string; colors: string }> = {
  multiple_choice: {
    roman: "I",
    label: "Câu hỏi trắc nghiệm nhiều phương án lựa chọn",
    colors: "from-sky-400 to-indigo-500",
  },
  true_false: {
    roman: "II",
    label: "Câu hỏi trắc nghiệm Đúng – Sai",
    colors: "from-violet-500 to-fuchsia-500",
  },
  short_answer: {
    roman: "III",
    label: "Câu hỏi trắc nghiệm trả lời ngắn",
    colors: "from-emerald-400 to-teal-500",
  },
  essay: {
    roman: "IV",
    label: "Tự luận",
    note: "Làm ra giấy, chụp ảnh hoặc tải PDF vào khung bên dưới. Sau khi nộp bài có thêm 5 phút để nộp ảnh.",
    colors: "from-fuchsia-400 to-violet-500",
  },
};

// ── CountdownTimer ─────────────────────────────────────────────────────────────
//
// TASK 2 — Isolated timer component.
//
// KEY INSIGHT: The timer's `timeLeft` state was previously stored in the parent
// `QuizClient`. Every second `setTimeLeft` caused QuizClient (and all its
// children including KaTeX/TikZJax content) to re-render — this is what
// exhausted iOS Safari's memory and caused spontaneous reloads.
//
// By moving `timeLeft` into this isolated component, the parent only re-renders
// when the student actually interacts (navigation, answer selection).
// KaTeX and TikZ content are completely unaffected by the ticking clock.

/** Hết giờ mà chưa nộp được (mất mạng) thì thử lại sau mỗi khoảng này. */
const EXPIRE_RETRY_MS = 10_000;
/** Gom các lần chọn liên tiếp thành một lần lưu. */
const SAVE_DELAY_MS = 1500;
/** Máy ảnh/thư viện ảnh mở ra trong khoảng này sau khi bấm nút thì không tính rời màn hình. */
const FILE_PICKER_MS = 5000;

interface CountdownTimerProps {
  /** Mốc hết giờ theo đồng hồ của máy này (đã quy đổi từ số giây máy chủ trả về). */
  endsAtMillis: number;
  onExpire: () => void;
}

const CountdownTimer = memo(function CountdownTimer({
  endsAtMillis,
  onExpire,
}: CountdownTimerProps) {
  const secondsLeft = useCallback(() => Math.max(0, Math.ceil((endsAtMillis - Date.now()) / 1000)), [endsAtMillis]);
  const [timeLeft, setTimeLeft] = useState(secondsLeft);
  // Always call the latest version of onExpire even if it was re-created
  const onExpireRef = useRef(onExpire);
  useEffect(() => { onExpireRef.current = onExpire; }, [onExpire]);

  // Tính lại từ mốc hết giờ mỗi nhịp, không trừ dần: khóa máy hay chuyển app làm
  // interval ngủ, đồng hồ trừ dần sẽ chạy chậm hơn giờ thật.
  useEffect(() => {
    const tick = () => setTimeLeft(secondsLeft());
    tick();
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [secondsLeft]);

  // Hết giờ: nộp ngay; chưa nộp được thì thử lại định kỳ và khi có mạng.
  const expired = timeLeft === 0;
  useEffect(() => {
    if (!expired) return;
    const fire = () => onExpireRef.current();
    fire();
    const timer = setInterval(fire, EXPIRE_RETRY_MS);
    window.addEventListener("online", fire);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", fire);
    };
  }, [expired]);

  const isWarning = timeLeft <= 300 && timeLeft > 0;
  const isDanger  = timeLeft <= 60  && timeLeft > 0;

  return (
    <div className="flex shrink-0 tall:lg:block">
      <div
        role="timer"
        aria-live={isDanger ? "assertive" : "off"}
        className={`flex items-center h-11 gap-2 rounded-xl px-2.5 tall:lg:h-auto tall:lg:rounded-2xl tall:lg:shadow-[var(--shadow-soft)] transition-all duration-500 tall:lg:w-full tall:lg:gap-3 tall:lg:px-4 tall:lg:py-4 ${
          isDanger
            ? "animate-pulse bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-rose-500/30"
            : isWarning
            ? "bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-orange-500/30"
            : "border border-gray-200 bg-white/90 text-gray-900 backdrop-blur-xl"
        }`}
      >
        <span className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl tall:lg:flex ${isWarning || isDanger ? "bg-white/20" : "bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-500/30"}`}>
          <Timer className="h-[18px] w-[18px] lg:h-5 lg:w-5" aria-hidden="true" />
        </span>
        <div className="leading-none">
          <p className={`hidden text-xs font-medium tall:lg:block ${isWarning || isDanger ? "text-white/85" : "text-gray-500"}`}>{isDanger ? "Sắp hết giờ!" : isWarning ? "Còn ít thời gian" : "Thời gian còn lại"}</p>
          <p className="font-mono text-lg font-bold tabular-nums tall:lg:mt-1.5 tall:lg:text-2xl">{formatCountdown(timeLeft)}</p>
        </div>
      </div>
    </div>
  );
});

// ── Main component ────────────────────────────────────────────────────────────

const START_ERROR_MESSAGES: Record<string, string> = {
  NOT_OPEN: "Đề thi chưa đến giờ mở.",
  CLOSED: "Đề thi đã đóng.",
  NOT_IN_CLASS: "Đề này chỉ dành cho học sinh trong lớp được giao.",
  PASSWORD_REQUIRED: "Đề cần mật khẩu. Vui lòng tải lại trang và nhập mật khẩu.",
  INVALID_PASSWORD: "Mật khẩu đề chưa đúng. Vui lòng tải lại trang và nhập lại.",
  MAX_RETRIES_REACHED: "Em đã hết số lượt làm bài cho phép.",
};

export interface QuizClientProps {
  examId: string;
  title: string;
  questions: ParsedQuestion[];
  scoringConfig: ScoringConfig;
  /** Đề 4 phần: Phần IV tự luận, học sinh nộp ảnh/PDF. */
  structure?: ExamStructure;
  timing: TimingConfig;
  maxRetries?: number;
  /** Cấu hình trộn đề nhiều mã (exam.versioning). */
  versioning?: unknown;
  /** Mật khẩu đề học sinh đã nhập; máy chủ kiểm tra lại khi bắt đầu làm bài. */
  accessPassword?: string;
  /** Nhắc học sinh khi nộp hoặc thoát lúc còn nhiều thời gian. */
  warnEarlySubmit?: boolean;
  /** Họ tên giáo viên ra đề, hiện trong lời nhắc. */
  teacherName?: string;
  /** Thầy hoặc Cô; trống khi giáo viên chưa chọn. */
  teacherHonorific?: string;
}

export default function QuizClient({
  examId,
  title,
  questions: baseQuestions,
  structure = "p123",
  timing,
  maxRetries = 1,
  versioning,
  accessPassword,
  warnEarlySubmit,
  scoringConfig,
  teacherName,
  teacherHonorific,
}: QuizClientProps) {
  const { user, userProfile, login } = useAuth();
  const getIdToken = useCallback(async () => {
    if (!user) throw new Error("UNAUTHENTICATED");
    return user.getIdToken();
  }, [user]);
  const { isStudentMode } = useStudentMode();
  const router = useRouter();

  // ── Mã đề ──────────────────────────────────────────────────────────────────
  // Máy chủ giao mã khi bắt đầu. Mọi state đáp án trong component theo thứ tự
  // của bản đề này; chỉ đổi về thứ tự gốc khi gửi lên máy chủ.
  const [examCode, setExamCode] = useState<string | null>(null);
  const version = useMemo(() => buildExamVersion(baseQuestions, versioning, examCode, examId), [baseQuestions, versioning, examCode, examId]);
  const questions = version.questions;
  const versionOrders = version.orders;
  // Nháp trên máy tách theo mã để không lẫn thứ tự giữa hai lượt làm.
  const draftId = version.code ? `${examId}~${version.code}` : examId;

  // ── Screen state ──────────────────────────────────────────────────────────
  const [manuallyStarted, setManuallyStarted] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Blocks ALL UI until the Firestore IN_PROGRESS check resolves on mount.
  // Prevents the Start screen from flashing before we know a session exists.
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  // Mốc hết giờ: máy chủ trả số giây còn lại, quy đổi sang đồng hồ của máy này.
  const [endsAtMillis, setEndsAtMillis] = useState<number | null>(null);
  // Hết giờ mà chưa nộp được: khóa màn làm bài và tự thử lại.
  const [expiredUnsent, setExpiredUnsent] = useState(false);
  // Tracks the IN_PROGRESS submission doc ID so handleSubmit can UPDATE it
  // (rather than creating a duplicate completed record).
  const inProgressDocIdRef = useRef<string | null>(null);
  // Bản state của id bài làm để khung nộp tự luận render được (ref không đọc trong render).
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  // Đã nộp Phần I–III của đề tự luận: chuyển sang bước nộp ảnh, không hiện điểm.
  const [essayStage, setEssayStage] = useState<{ submissionId: string; deadlineMillis: number | null } | null>(null);
  const [essayFileCount, setEssayFileCount] = useState(0);

  // NOTE: `timeLeft` state has been REMOVED from this component.
  // It now lives inside <CountdownTimer> to isolate per-second re-renders.

  // ── Exam session persistence ───────────────────────────────────────────────
  // startSession/clearSession write a backup timestamp to sessionStorage.
  // Primary session detection is done via Firestore in the mount useEffect.
  const { startSession, clearSession } =
    useExamSession(examId, user?.uid ?? null, timing.duration);

  // `started` is true once the student clicks "Bắt đầu" OR when a Firestore
  // IN_PROGRESS session is found on reload (both paths set manuallyStarted=true).
  const started = manuallyStarted;

  // Đổi màn (vào bài, sang bước nộp ảnh, xem kết quả) thì lên đầu trang, nếu không
  // vị trí cuộn của màn trước làm đồng hồ và tiêu đề bị khuất trên điện thoại.
  useLayoutEffect(() => {
    if (manuallyStarted || essayStage || isSubmitted) window.scrollTo({ top: 0, behavior: "instant" });
  }, [manuallyStarted, essayStage, isSubmitted]);

  // ── Student answers ───────────────────────────────────────────────────────
  const [p1Ans, setP1Ans] = useState<Record<number, number>>({});
  const [p2Ans, setP2Ans] = useState<Record<number, (boolean | null)[]>>({});
  const [p3Ans, setP3Ans] = useState<Record<number, string>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [submissionCount, setSubmissionCount] = useState<number | null>(null);
  const [previousAttempt, setPreviousAttempt] = useState<StudentSubmissionState["previous"]>(null);
  const activityLogRef = useRef<ExamActivityEvent[]>([]);
  const questionTimingsRef = useRef<Map<number, QuestionTimingStat>>(new Map());
  const attemptStartedAtRef = useRef<number | null>(null);
  const questionEnteredAtRef = useRef<number | null>(null);
  const currentIdxRef = useRef(0);
  const lastInteractionAtSecondsRef = useRef(0);

  const [notice, setNotice] = useState<{ title: string; detail: string } | null>(null);
  const noticeDialog = notice && (
    <ExamDialog labelledBy="notice-title" describedBy="notice-detail" onEscape={() => setNotice(null)}>
      <div className="w-full max-w-sm rounded-[2rem] border border-gray-100 bg-white p-7 text-center shadow-2xl">
        <AlertTriangle size={36} className="mx-auto text-amber-600" aria-hidden="true" />
        <h2 id="notice-title" className="mt-3 font-display text-xl font-extrabold text-gray-900">{notice.title}</h2>
        <p id="notice-detail" className="mt-2 text-base leading-7 text-gray-600">{notice.detail}</p>
        <button data-autofocus onClick={() => setNotice(null)} className="edu-btn mt-6 min-h-12 w-full rounded-2xl font-semibold text-white">Em hiểu</button>
      </div>
    </ExamDialog>
  );

  // ── Mount effect: check Firestore for an existing IN_PROGRESS session ────
  //
  // STATE MACHINE:
  //   isCheckingSession=true (initial) → query Firestore → isCheckingSession=false
  //
  // While isCheckingSession is true the component returns a loading spinner
  // (see guard below), so the Start screen never flashes on reload.
  //
  // IF an IN_PROGRESS doc is found:
  //   1. Store its ID so handleSubmit can UPDATE instead of creating a duplicate.
  //   2. Hydrate answers from localStorage.
  //   3. Calculate remaining seconds from the server-issued examStartTime.
  //   4. Set manuallyStarted=true → bypass the Start screen entirely.
  //
  // IF no IN_PROGRESS doc is found → reveal the Start screen normally.
  const applyClock = useCallback((clock: { elapsedSeconds: number; remainingSeconds: number }) => {
    const now = Date.now();
    attemptStartedAtRef.current = now - clock.elapsedSeconds * 1000;
    setEndsAtMillis(now + clock.remainingSeconds * 1000);
  }, []);

  const restoreSession = useCallback((session: NonNullable<StudentSubmissionState["inProgress"]>, uid: string) => {
    inProgressDocIdRef.current = session.id;
    setSubmissionId(session.id);
    setExamCode(session.examCode ?? null);
    const sessionVersion = buildExamVersion(baseQuestions, versioning, session.examCode, examId);

    // Hydrate saved answers from localStorage draft
    const draft = loadDraft(sessionVersion.code ? `${examId}~${sessionVersion.code}` : examId, uid);
    if (draft) {
      if (Object.keys(draft.p1Ans).length) setP1Ans(draft.p1Ans);
      if (Object.keys(draft.p2Ans).length) setP2Ans(draft.p2Ans);
      if (Object.keys(draft.p3Ans).length) setP3Ans(draft.p3Ans);
    } else if (typeof session.answersJson === "string") {
      try {
        const parsed = JSON.parse(session.answersJson);
        const stored = answersToDisplay({ p1Ans: parsed.p1Ans ?? {}, p2Ans: parsed.p2Ans ?? {}, p3Ans: parsed.p3Ans ?? {} }, sessionVersion.orders);
        setP1Ans(stored.p1Ans);
        setP2Ans(stored.p2Ans);
        setP3Ans(stored.p3Ans);
      } catch {
        // Bài cũ hoặc dữ liệu nháp lỗi: tiếp tục với đáp án rỗng.
      }
    }

    applyClock(session);

    activityLogRef.current = Array.isArray(session.activityLog) ? session.activityLog : [];
    const storedTimings = Array.isArray(session.questionTimings) ? session.questionTimings : [];
    questionTimingsRef.current = new Map(storedTimings.map((item) => [item.questionId, item]));
    lastInteractionAtSecondsRef.current = Number(session.lastInteractionAtSeconds ?? 0);
    const restoredIndex = Math.min(
      Math.max(0, Number(session.currentQuestionIndex ?? 0)),
      Math.max(0, questions.length - 1)
    );
    currentIdxRef.current = restoredIndex;
    setCurrentIdx(restoredIndex);
    questionEnteredAtRef.current = Date.now();

    // Skip the Start screen — student is already mid-exam
    setManuallyStarted(true);
  }, [applyClock, baseQuestions, examId, questions.length, versioning]);

  useEffect(() => {
    if (!user?.uid || !user?.email) return;

    const checkAndRestoreSession = async () => {
      try {
        const state = await fetchStudentSubmissionState(user, examId);
        setSubmissionCount(state.completedCount);
        setPreviousAttempt(state.previous ?? null);
        if (state.essayUpload) {
          setEssayStage({ submissionId: state.essayUpload.id, deadlineMillis: state.essayUpload.uploadDeadlineMillis });
          return;
        }
        const session = state.inProgress;

        if (session) {
          restoreSession(session, user.uid);
        }
      } catch (err) {
        console.error("Session restore failed:", err);
        setSubmissionCount(0);
        // Non-fatal: fall through to reveal the Start screen
      } finally {
        setIsCheckingSession(false);
      }
    };

    checkAndRestoreSession();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // user, examId, timing.duration are stable for the lifetime of this mount.

  // ── Stable refs so answer callbacks can write drafts without re-creation ──
  // Each ref always holds the latest answer map; read inside the functional updater.
  const p1AnsRef = useRef(p1Ans);
  const p2AnsRef = useRef(p2Ans);
  const p3AnsRef = useRef(p3Ans);
  useEffect(() => { p1AnsRef.current = p1Ans; }, [p1Ans]);
  useEffect(() => { p2AnsRef.current = p2Ans; }, [p2Ans]);
  useEffect(() => { p3AnsRef.current = p3Ans; }, [p3Ans]);

  const elapsedSeconds = useCallback(() => {
    if (!attemptStartedAtRef.current) return 0;
    return Math.max(0, Math.round((Date.now() - attemptStartedAtRef.current) / 1000));
  }, []);

  const answerSummary = useCallback((question: ParsedQuestion): string => {
    if (question.type === "multiple_choice") {
      const selected = p1AnsRef.current[question.id];
      return selected === undefined ? "Chưa trả lời" : String.fromCharCode(65 + selected);
    }
    if (question.type === "true_false") {
      const answers = p2AnsRef.current[question.id] ?? [];
      return answers
        .map((value, index) => `${String.fromCharCode(97 + index)}:${value == null ? "—" : value ? "Đ" : "S"}`)
        .join(", ");
    }
    return p3AnsRef.current[question.id]?.trim() || "Chưa trả lời";
  }, []);

  const recordAnswer = useCallback((questionId: number, answer: string) => {
    const questionIndex = questions.findIndex((question) => question.id === questionId);
    const atSeconds = elapsedSeconds();
    lastInteractionAtSecondsRef.current = atSeconds;
    const previous = questionTimingsRef.current.get(questionId);
    if (previous) {
      questionTimingsRef.current.set(questionId, { ...previous, lastAnsweredAtSeconds: atSeconds });
    }
    activityLogRef.current.push({
      atSeconds,
      questionId,
      questionNumber: questionIndex + 1,
      action: "answer",
      answer,
    });
    if (activityLogRef.current.length > 500) activityLogRef.current.shift();
  }, [elapsedSeconds, questions]);

  const enterQuestion = useCallback((index: number) => {
    const question = questions[index];
    if (!question) return;
    const atSeconds = elapsedSeconds();
    const previous = questionTimingsRef.current.get(question.id);
    questionTimingsRef.current.set(question.id, {
      questionId: question.id,
      questionNumber: index + 1,
      totalSeconds: previous?.totalSeconds ?? 0,
      visits: (previous?.visits ?? 0) + 1,
      firstVisitedAtSeconds: previous?.firstVisitedAtSeconds ?? atSeconds,
      ...(previous?.lastAnsweredAtSeconds !== undefined
        ? { lastAnsweredAtSeconds: previous.lastAnsweredAtSeconds }
        : {}),
    });
    currentIdxRef.current = index;
    questionEnteredAtRef.current = Date.now();
    lastInteractionAtSecondsRef.current = atSeconds;
    activityLogRef.current.push({
      atSeconds,
      questionId: question.id,
      questionNumber: index + 1,
      action: "enter",
    });
    if (activityLogRef.current.length > 500) activityLogRef.current.shift();
  }, [elapsedSeconds, questions]);

  const finalizeCurrentQuestion = useCallback((action: "leave" | "submit") => {
    const question = questions[currentIdxRef.current];
    const enteredAt = questionEnteredAtRef.current;
    if (!question || enteredAt === null) return;
    const atSeconds = elapsedSeconds();
    const spentSeconds = Math.max(0, Math.round((Date.now() - enteredAt) / 1000));
    const previous = questionTimingsRef.current.get(question.id);
    questionTimingsRef.current.set(question.id, {
      questionId: question.id,
      questionNumber: currentIdxRef.current + 1,
      totalSeconds: (previous?.totalSeconds ?? 0) + spentSeconds,
      visits: previous?.visits ?? 1,
      firstVisitedAtSeconds: previous?.firstVisitedAtSeconds ?? 0,
      ...(previous?.lastAnsweredAtSeconds !== undefined
        ? { lastAnsweredAtSeconds: previous.lastAnsweredAtSeconds }
        : {}),
    });
    activityLogRef.current.push({
      atSeconds,
      questionId: question.id,
      questionNumber: currentIdxRef.current + 1,
      action,
      answer: answerSummary(question),
      spentSeconds,
    });
    if (activityLogRef.current.length > 500) activityLogRef.current.shift();
    questionEnteredAtRef.current = null;
  }, [answerSummary, elapsedSeconds, questions]);

  const getActivitySummary = useCallback((): ExamActivitySummary => {
    const totalElapsedSeconds = elapsedSeconds();
    const lastInteractionAtSeconds = lastInteractionAtSecondsRef.current;
    return {
      activityLog: activityLogRef.current.slice(-500),
      questionTimings: Array.from(questionTimingsRef.current.values())
        .sort((a, b) => a.questionNumber - b.questionNumber),
      totalElapsedSeconds,
      lastInteractionAtSeconds,
      idleBeforeSubmitSeconds: Math.max(0, totalElapsedSeconds - lastInteractionAtSeconds),
    };
  }, [elapsedSeconds]);

  // ── Lưu tiến độ lên máy chủ ───────────────────────────────────────────────
  // Bài quá hạn được chấm theo bản lưu này nên lưu cả sau mỗi lần chọn, không chỉ
  // khi chuyển câu. Mỗi lúc một yêu cầu để bản cũ không ghi đè bản mới.
  const savingRef = useRef(false);
  const pendingSaveRef = useRef<"answers" | "full" | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushProgress = useCallback(async () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    if (savingRef.current || !user) return;
    savingRef.current = true;
    try {
      while (pendingSaveRef.current && inProgressDocIdRef.current) {
        const scope = pendingSaveRef.current;
        pendingSaveRef.current = null;
        try {
          const response = await fetch(`/api/submissions/${encodeURIComponent(inProgressDocIdRef.current)}/progress`, {
            method: "PUT",
            keepalive: scope === "answers",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
            body: JSON.stringify({
              ...(scope === "full" ? getActivitySummary() : {}),
              currentQuestionIndex: currentIdxRef.current,
              answersJson: JSON.stringify(answersToOriginal({
                p1Ans: p1AnsRef.current,
                p2Ans: p2AnsRef.current,
                p3Ans: p3AnsRef.current,
              }, versionOrders)),
            }),
          });
          if (response.status >= 500) throw new Error("SAVE_FAILED");
        } catch (error) {
          // Mất mạng: giữ lại, lưu khi có mạng hoặc ở lần chọn kế tiếp.
          pendingSaveRef.current = pendingSaveRef.current ?? scope;
          console.warn("Không thể lưu tiến độ làm bài:", error);
          break;
        }
      }
    } finally {
      savingRef.current = false;
    }
  }, [getActivitySummary, user, versionOrders]);

  const flushProgressRef = useRef(flushProgress);
  useEffect(() => { flushProgressRef.current = flushProgress; }, [flushProgress]);
  const queueSave = useCallback(() => {
    pendingSaveRef.current = pendingSaveRef.current ?? "answers";
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => void flushProgressRef.current(), SAVE_DELAY_MS);
  }, []);
  useEffect(() => {
    const retry = () => void flushProgressRef.current();
    window.addEventListener("online", retry);
    return () => {
      window.removeEventListener("online", retry);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistActivitySnapshot = useCallback(() => {
    pendingSaveRef.current = "full";
    void flushProgress();
  }, [flushProgress]);

  // saveDraftRef stays stable (empty-dep callbacks read it via ref).
  const saveDraftRef = useRef<(
    p1: Record<number, number>,
    p2: Record<number, (boolean | null)[]>,
    p3: Record<number, string>
  ) => void>(() => {});
  useEffect(() => {
    if (!user?.uid) return;
    const uid = user.uid;
    saveDraftRef.current = (p1, p2, p3) =>
      saveDraft(draftId, uid, { p1Ans: p1, p2Ans: p2, p3Ans: p3 });
  }, [user?.uid, draftId]);

  // ── handleStartExam: called when student clicks "Bắt đầu" ─────────────────
  // 1. Creates an IN_PROGRESS record in Firestore so a reload can find it.
  // 2. Writes a backup timestamp to sessionStorage via startSession().
  // 3. Transitions to the active quiz UI.
  const handleStartExam = useCallback(async () => {
    if (!user?.email || !user?.uid) return;
    attemptStartedAtRef.current = Date.now();
    activityLogRef.current = [];
    questionTimingsRef.current = new Map();
    lastInteractionAtSecondsRef.current = 0;
    enterQuestion(0);
    // Create the IN_PROGRESS record through the authenticated server API so
    // session tracking does not depend on client Firestore indexes or rules.
    try {
      const response = await fetch("/api/submissions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${await user.getIdToken()}`,
        },
        body: JSON.stringify({
          action: "start",
          examId,
          studentName: userProfile?.fullName ?? user.displayName ?? "Khách",
          studentAvatar: user.photoURL ?? "",
          isTeacherPreview: isStudentMode,
          ...(accessPassword ? { password: accessPassword } : {}),
        }),
      });
      const payload = await response.json().catch(() => null) as { id?: string; error?: string; examCode?: string | null; resumed?: boolean; elapsedSeconds?: number; remainingSeconds?: number } | null;
      if (!response.ok || !payload?.id) throw new Error(payload?.error ?? "SESSION_START_FAILED");
      if (payload.resumed) {
        // Lúc mở trang chưa đọc được lượt làm dở: khôi phục đáp án thay vì bắt đầu với bài trống.
        const session = (await fetchStudentSubmissionState(user, examId)).inProgress;
        if (!session) throw new Error("SESSION_START_FAILED");
        restoreSession(session, user.uid);
        return;
      }
      applyClock({ elapsedSeconds: payload.elapsedSeconds ?? 0, remainingSeconds: payload.remainingSeconds ?? timing.duration * 60 });
      inProgressDocIdRef.current = payload.id;
      setSubmissionId(payload.id);
      setExamCode(payload.examCode ?? null);
    } catch (err) {
      console.error("Failed to write IN_PROGRESS record:", err);
      const code = err instanceof Error ? err.message : "";
      const message = START_ERROR_MESSAGES[code]
        ?? "Chưa thể tạo phiên làm bài trên máy chủ. Vui lòng kiểm tra mạng và thử lại.";
      setNotice({ title: "Chưa bắt đầu được", detail: message });
      return;
    }
    startSession(); // sessionStorage fallback for timer reference
    setManuallyStarted(true);
  }, [isStudentMode, examId, user, userProfile, startSession, enterQuestion, timing, accessPassword, applyClock, restoreSession]);

  const [scoreResult, setScoreResult] = useState<ScoreResult | null>(null);
  const [submittedTotalScore, setSubmittedTotalScore] = useState<number | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [reviewState, setReviewState] = useState<
    { status: "idle" } | { status: "loading" } | { status: "error"; message?: string } | { status: "ready"; questions: ParsedQuestion[]; canRetake: boolean }
  >({ status: "idle" });

  // ── TASK 1: Wake Lock ─────────────────────────────────────────────────────
  //
  // Prevents the screen from dimming/locking while the student is mid-exam.
  // The OS automatically releases the lock when the user switches apps or hides
  // the browser — we re-request it when the tab becomes visible again.

  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const requestWakeLock = useCallback(async () => {
    const nav = navigator as WakeLockNav;
    if (!nav.wakeLock) return; // API not supported (older browsers/iOS < 16.4)
    try {
      // Release any stale sentinel before acquiring a new one
      if (wakeLockRef.current) {
        await wakeLockRef.current.release().catch(() => {});
      }
      wakeLockRef.current = await nav.wakeLock.request("screen");
    } catch {
      // User/OS denied — not a critical error, exam still works
    }
  }, []);

  // Acquire wake lock when quiz starts; release on unmount / submission
  useEffect(() => {
    if (!started || isSubmitted) return;
    requestWakeLock();
    return () => {
      wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [started, isSubmitted, requestWakeLock, isStudentMode]);

  // ── Retry limit ───────────────────────────────────────────────────────────
  // In student-preview mode the teacher is not a real student — bypass the
  // retry limit entirely so the toggle never blocks the teacher from previewing.
  // ── Anti-cheat + Wake Lock re-acquire (merged visibility handler) ─────────
  // Anti-cheat is disabled in student-preview mode — the teacher is deliberately
  // navigating away to test the experience and should not be penalised.
  const [cheatCount, setCheatCount] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [showCheatWarning, setShowCheatWarning] = useState(false);
  const cheatCountRef = useRef(0);
  const filePickerAtRef = useRef(0);
  const onFilePicker = useCallback(() => { filePickerAtRef.current = Date.now(); }, []);

  useEffect(() => {
    if (!started || isSubmitted) return;
    const handleVisibility = () => {
      if (document.hidden) {
        void flushProgressRef.current();
        // Mở máy ảnh/thư viện để nộp ảnh tự luận: bỏ qua đúng một lần rời trang.
        const pickedAt = filePickerAtRef.current;
        filePickerAtRef.current = 0;
        if (Date.now() - pickedAt < FILE_PICKER_MS) return;
        // Student left the exam tab — only count when NOT in preview mode
        if (!isStudentMode) {
          cheatCountRef.current += 1;
          setCheatCount(cheatCountRef.current);
          setShowCheatWarning(true);
        }
      } else {
        // TASK 1 edge case: tab became visible again.
        // The OS always releases wake lock when the page is hidden — re-request it.
        requestWakeLock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [started, isSubmitted, isStudentMode, requestWakeLock]);

  // ── Exit-navigation guard ─────────────────────────────────────────────────
  // While the student is mid-exam (started, not yet submitted), intercept ALL
  // navigation attempts (link clicks, back button, tab close) and show a
  // confirmation modal. On confirm: save progress then navigate.
  const [exitConfirmHref, setExitConfirmHref] = useState<string | null>(null);
  const [isSavingExit, setIsSavingExit] = useState(false);
  // Bảng hỏi trước khi nộp. minutes: số phút còn lại khi nộp sớm; null = không nhắc giờ.
  const [submitAsk, setSubmitAsk] = useState<{ minutes: number | null } | null>(null);
  const [earlyExitMinutes, setEarlyExitMinutes] = useState<number | null>(null);
  const earlyMinutesLeft = useCallback((): number | null => {
    const remaining = endsAtMillis === null ? timing.duration * 60 : Math.max(0, Math.floor((endsAtMillis - Date.now()) / 1000));
    return isEarlySubmit(warnEarlySubmit, timing.duration, remaining) ? Math.max(1, Math.floor(remaining / 60)) : null;
  }, [endsAtMillis, timing, warnEarlySubmit]);
  const openExitConfirm = useCallback((href: string) => {
    setEarlyExitMinutes(earlyMinutesLeft());
    setExitConfirmHref(href);
  }, [earlyMinutesLeft]);
  // Ref to bypass guard during the actual save-and-navigate phase
  const isExitingRef = useRef(false);

  // 1. Intercept in-app link clicks (capture phase fires before Next.js router)
  useEffect(() => {
    if (!started || isSubmitted) return;
    const handleClick = (e: MouseEvent) => {
      if (isExitingRef.current) return;
      const anchor = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute("href") ?? "";
      // Allow hash anchors, external URLs, and same-page navigation
      if (!href || href.startsWith("#") || href.startsWith("http") || href.startsWith("mailto")) return;
      if (href === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      openExitConfirm(href);
    };
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [started, isSubmitted, openExitConfirm]);

  // 2. Intercept browser back / forward button
  useEffect(() => {
    if (!started || isSubmitted) return;
    // Push a guard state so the first back-press can be caught
    window.history.pushState({ examGuard: true }, "", window.location.href);
    const handlePopState = () => {
      if (isExitingRef.current) return;
      // Re-push to keep us on the quiz URL while showing the modal
      window.history.pushState({ examGuard: true }, "", window.location.href);
      openExitConfirm("__back__");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [started, isSubmitted, openExitConfirm]);

  // 3. Intercept tab close / page refresh (browser native dialog)
  useEffect(() => {
    if (!started || isSubmitted) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [started, isSubmitted]);

  // ── Question partitioning — memoized to avoid array churn ─────────────────
  const hasEssay = hasEssayPart(structure) && questions.some((q) => q.type === "essay");
  const essayCount = hasEssay ? questions.filter((q) => q.type === "essay").length : 0;

  const p2AnsweredCount = Object.values(p2Ans).filter((row) => trueFalseState(row) === "done").length;

  const totalAnswered =
    Object.keys(p1Ans).length +
    p2AnsweredCount +
    Object.keys(p3Ans).filter((k) => (p3Ans[Number(k)] ?? "").trim() !== "").length;
  const totalQuestions = questions.length;
  const work = examProgress({ answered: totalAnswered, total: totalQuestions, essayCount, essayPages: essayFileCount });
  const progress = work.percent;
  const missingWork = missingWorkText(work);

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = useCallback(
    async (force = false, expired = false) => {
      if (isSubmitted || submitting) return;

      // Nút Nộp bài có ở mọi câu nên luôn hỏi lại, tránh bấm nhầm là mất lượt.
      if (!force) {
        setSubmitAsk({ minutes: earlyMinutesLeft() });
        return;
      }
      setSubmitAsk(null);

      setSubmitting(true);
      finalizeCurrentQuestion("submit");
      const activitySummary = getActivitySummary();

      let savedSubmissionId: string | undefined;
      let serverScores: ScoreResult | null = null;
      let withheldMessage: string | undefined;

      // ── Always write to Firestore ─────────────────────────────────────────────
      // In student-preview mode (teacher testing), tag the doc with isTeacherPreview: true.
      // This lets gradebook queries filter it out while still recording the teacher's work.
      try {
        const submissionPayload = {
          studentName: userProfile?.fullName ?? user?.displayName ?? "Khách",
          studentAvatar: user?.photoURL ?? "",
          answersJson: JSON.stringify(answersToOriginal({ p1Ans, p2Ans, p3Ans }, versionOrders)),
          cheatCount: cheatCountRef.current,
        };

        const token = await user?.getIdToken();
        if (!token) throw new Error("Phiên đăng nhập đã hết hạn.");
        const response = await fetch("/api/submissions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            examId,
            submissionId: inProgressDocIdRef.current,
            studentName: submissionPayload.studentName,
            studentAvatar: submissionPayload.studentAvatar,
            answersJson: submissionPayload.answersJson,
            cheatCount: submissionPayload.cheatCount,
            activityLog: activitySummary.activityLog,
            questionTimings: activitySummary.questionTimings,
            totalElapsedSeconds: activitySummary.totalElapsedSeconds,
            idleBeforeSubmitSeconds: activitySummary.idleBeforeSubmitSeconds,
            lastInteractionAtSeconds: activitySummary.lastInteractionAtSeconds,
            isTeacherPreview: isStudentMode,
          }),
        });
        const saved = await response.json().catch(() => null) as { id?: string; error?: string; scores?: ScoreResult | null; totalScore?: number | null; releaseAtMillis?: number | null; answersReleased?: boolean; answerRelease?: unknown; essayUpload?: { uploadDeadlineMillis: number | null } } | null;
        if (!response.ok || !saved?.id) {
          throw new Error(saved?.error ?? "Không thể lưu bài nộp.");
        }
        savedSubmissionId = saved.id;
        serverScores = saved.scores ?? null;
        if (saved.answersReleased === false && saved.totalScore !== null) {
          withheldMessage = answerReleaseMessage(saved.answerRelease, saved.releaseAtMillis ?? null);
        }
        setSubmittedTotalScore(saved.totalScore ?? serverScores?.total ?? null);
        if (saved.essayUpload) {
          // Đề có tự luận: không gửi email, không hiện điểm; còn 5 phút nộp ảnh.
          if (user?.uid) clearDraft(draftId, user.uid);
          clearSession();
          setEssayStage({ submissionId: saved.id, deadlineMillis: saved.essayUpload.uploadDeadlineMillis });
          setIsSubmitted(true);
          setSubmitting(false);
          return;
        }

        // Clear persistence artifacts — draft and sessionStorage backup
        if (user?.uid) clearDraft(draftId, user.uid);
        clearSession();
      } catch (err) {
        console.error("Lỗi lưu bài nộp:", err);
        if (expired) setExpiredUnsent(true);
        else setNotice({ title: "Bài chưa nộp được", detail: "Đáp án của em vẫn còn trên máy này. Kiểm tra mạng rồi bấm Nộp bài lần nữa, đừng đóng trang." });
        setSubmitting(false);
        return;
      }

      // Email kết quả: bỏ qua khi giáo viên xem thử; học sinh có thể tắt ở trang Tài khoản.
      // Máy chủ tự dựng nội dung từ bài đã chấm, máy khách chỉ gửi mã bài nộp.
      const wantsResultEmail = resolveUserSettings(userProfile?.settings).resultEmail;
      if (serverScores && !isStudentMode && wantsResultEmail && user?.email && user.email !== "—" && savedSubmissionId) {
        const token = await user.getIdToken();
        fetch("/api/send-result", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify({ submissionId: savedSubmissionId }),
        }).catch((err) => console.warn("Gửi email thất bại (non-critical):", err));
      }

      // Điểm do máy chủ chấm; đáp án chỉ tải về sau khi bài đã được lưu.
      setScoreResult(serverScores);
      setIsSubmitted(true);
      setSubmitting(false);
      if (serverScores && savedSubmissionId) {
        setReviewState({ status: "loading" });
        fetchReviewQuestions(user!, savedSubmissionId, examId)
          .then((reviewed) => setReviewState({ status: "ready", ...reviewed }))
          .catch((err) => {
            console.error("Không tải được đáp án xem lại:", err);
            const message = err instanceof ReviewUnavailableError && err.message === "ANSWERS_NOT_RELEASED"
              ? answerReleaseMessage(err.answerRelease, err.releaseAtMillis)
              : undefined;
            setReviewState({ status: "error", message });
          });
      } else {
        setReviewState({ status: "error", message: withheldMessage });
      }
      setSubmittedId(savedSubmissionId ?? null);
    },
    [
      draftId, versionOrders, earlyMinutesLeft,
      isStudentMode, isSubmitted, submitting,
      p1Ans, p2Ans, p3Ans, examId, user, userProfile,
      clearSession, finalizeCurrentQuestion, getActivitySummary,
      // cheatCount intentionally OMITTED — read via cheatCountRef.current inside
    ]
  );

  // ── handleExitWithSave: save progress then navigate away ─────────────────────
  // Called from the exit-confirmation modal. Calculates score from whatever
  // answers the student has entered so far, writes a COMPLETED doc tagged with
  // exitedEarly:true, then navigates to the requested href.
  const handleExitWithSave = useCallback(async () => {
    if (!exitConfirmHref || isSavingExit) return;
    isExitingRef.current = true;
    setIsSavingExit(true);

    finalizeCurrentQuestion("submit");
    const activitySummary = getActivitySummary();

    try {
      const submissionPayload = {
        studentName: userProfile?.fullName ?? user?.displayName ?? "Khách",
        studentAvatar: user?.photoURL ?? "",
        answersJson: JSON.stringify(answersToOriginal({ p1Ans, p2Ans, p3Ans }, versionOrders)),
        cheatCount: cheatCountRef.current,
      };
      const token = await user?.getIdToken();
      if (!token) throw new Error("Phiên đăng nhập đã hết hạn.");
      const response = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          examId,
          submissionId: inProgressDocIdRef.current,
          studentName: submissionPayload.studentName,
          studentAvatar: submissionPayload.studentAvatar,
          answersJson: submissionPayload.answersJson,
          cheatCount: submissionPayload.cheatCount,
          activityLog: activitySummary.activityLog,
          questionTimings: activitySummary.questionTimings,
          totalElapsedSeconds: activitySummary.totalElapsedSeconds,
          idleBeforeSubmitSeconds: activitySummary.idleBeforeSubmitSeconds,
          lastInteractionAtSeconds: activitySummary.lastInteractionAtSeconds,
          isTeacherPreview: isStudentMode,
          exitedEarly: true,
        }),
      });
      if (!response.ok) throw new Error("Không thể lưu bài nộp khi thoát.");
      if (user?.uid) clearDraft(draftId, user.uid);
      clearSession();
    } catch (err) {
      console.error("Lỗi lưu bài khi thoát:", err);
      setNotice({ title: "Bài chưa nộp được", detail: "Đáp án của em vẫn còn trên máy này. Kiểm tra mạng rồi thử lại trước khi rời trang." });
      isExitingRef.current = false;
      setIsSavingExit(false);
      return;
    }

    const href = exitConfirmHref;
    setExitConfirmHref(null);
    // Navigate: back-button exits go to home, link clicks go to the target href
    router.push(href === "__back__" ? "/" : href);
  }, [
    draftId, versionOrders,
    exitConfirmHref, isSavingExit,
    p1Ans, p2Ans, p3Ans,
    examId, user, userProfile,
    clearSession, isStudentMode, router, finalizeCurrentQuestion, getActivitySummary,
  ]);

  // Keep a ref so CountdownTimer.onExpire always calls the latest handleSubmit
  const handleSubmitRef = useRef(handleSubmit);
  useEffect(() => { handleSubmitRef.current = handleSubmit; }, [handleSubmit]);

  // Stable callback passed to CountdownTimer — empty deps because it reads
  // handleSubmit through the ref, never needs to be recreated.
  const onExpire = useCallback(() => handleSubmitRef.current(true, true), []);

  // ── Stable answer handlers (useCallback with empty deps) ───────────────────
  // Using functional updater form (setX(prev => ...)) means no external deps.
  // Stable refs ensure React.memo on QuestionCard is not bypassed by handler
  // identity changes on every parent render.
  const onP1 = useCallback(
    (qId: number, optIdx: number) => {
      const next = { ...p1AnsRef.current, [qId]: optIdx };
      p1AnsRef.current = next;
      setP1Ans(next);
      saveDraftRef.current(next, p2AnsRef.current, p3AnsRef.current);
      recordAnswer(qId, String.fromCharCode(65 + optIdx));
      queueSave();
    },
    [recordAnswer, queueSave]
  );
  const onP2 = useCallback(
    (qId: number, stmtIdx: number, value: boolean) => {
      const current = p2AnsRef.current[qId] ?? new Array(4).fill(null);
      const row = [...current];
      row[stmtIdx] = value;
      const next = { ...p2AnsRef.current, [qId]: row };
      p2AnsRef.current = next;
      setP2Ans(next);
      saveDraftRef.current(p1AnsRef.current, next, p3AnsRef.current);
      recordAnswer(qId, `${String.fromCharCode(97 + stmtIdx)}:${value ? "Đ" : "S"}`);
      queueSave();
    },
    [recordAnswer, queueSave]
  );
  const onP3 = useCallback(
    (qId: number, val: string) => {
      const next = { ...p3AnsRef.current, [qId]: val };
      p3AnsRef.current = next;
      setP3Ans(next);
      saveDraftRef.current(p1AnsRef.current, p2AnsRef.current, next);
      queueSave();
      lastInteractionAtSecondsRef.current = elapsedSeconds();
      const previousTiming = questionTimingsRef.current.get(qId);
      if (previousTiming) {
        questionTimingsRef.current.set(qId, {
          ...previousTiming,
          lastAnsweredAtSeconds: lastInteractionAtSecondsRef.current,
        });
      }
    },
    [elapsedSeconds, queueSave]
  );

  const onNavigate = useCallback((index: number) => {
    if (index === currentIdxRef.current || index < 0 || index >= questions.length) return;
    finalizeCurrentQuestion("leave");
    setCurrentIdx(index);
    enterQuestion(index);
    persistActivitySnapshot();
  }, [enterQuestion, finalizeCurrentQuestion, persistActivitySnapshot, questions.length, setCurrentIdx]);

  // ── Đánh dấu xem lại ───────────────────────────────────────────────────────
  // Giữ trong tab theo bài làm: tải lại trang vẫn còn, bài khác không lẫn.
  const [flagged, setFlagged] = useState<ReadonlySet<number>>(() => new Set());
  const flagKey = submissionId ? `exam-flags:${submissionId}` : null;
  useEffect(() => {
    if (!flagKey) return;
    queueMicrotask(() => {
      try {
        const saved: unknown = JSON.parse(window.sessionStorage.getItem(flagKey) ?? "[]");
        if (Array.isArray(saved) && saved.length) setFlagged(new Set(saved.map(Number)));
      } catch { /* trình duyệt chặn bộ nhớ: đánh dấu chỉ giữ tới khi tải lại trang */ }
    });
  }, [flagKey]);
  const onFlag = useCallback((questionId: number) => {
    setFlagged((current) => {
      const next = new Set(current);
      if (!next.delete(questionId)) next.add(questionId);
      try { if (flagKey) window.sessionStorage.setItem(flagKey, JSON.stringify([...next])); } catch { /* như trên */ }
      return next;
    });
  }, [flagKey]);

  // Đang làm bài thì ẩn menu, chuông và chân trang (globals.css) để em tập trung;
  // lối ra là nút Thoát cạnh tên đề.
  const focusMode = started && !isSubmitted && !essayStage && Boolean(user);
  useLayoutEffect(() => {
    if (!focusMode) return;
    document.body.dataset.exam = "1";
    return () => { delete document.body.dataset.exam; };
  }, [focusMode]);

  // ── Auth guard ────────────────────────────────────────────────────────────
  if (!user) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="result-pop w-full max-w-md overflow-hidden rounded-[2rem] border border-gray-200 bg-white shadow-[var(--shadow-lift)]">
          <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 px-8 py-9 text-center text-white">
            <div aria-hidden="true" className="edu-dots absolute inset-0 opacity-50 mix-blend-overlay" />
            <span className="relative mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur"><Lock size={26} aria-hidden="true" /></span>
            <h2 className="relative font-display text-xl font-extrabold">{title}</h2>
          </div>
          <div className="px-8 py-8 text-center">
            <h3 className="mb-2 font-display text-xl font-bold text-gray-900">Vui lòng đăng nhập</h3>
            <p className="mb-6 text-sm leading-relaxed text-gray-500">
              Đăng nhập bằng Gmail để tham gia làm bài thi và lưu kết quả của em.
            </p>
            <button onClick={login} className="edu-btn flex min-h-12 w-full items-center justify-center gap-2.5 rounded-2xl font-semibold text-white">
              <LogIn size={18} aria-hidden="true" />
              Đăng nhập ngay
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Essay upload stage: Phần I–III đã khóa, chỉ còn nộp ảnh tự luận ──────
  if (essayStage) {
    return (
      <EssayUploadStage
        title={title}
        submissionId={essayStage.submissionId}
        deadlineMillis={essayStage.deadlineMillis}
        essayOnly={isEssayOnly(structure)}
        essayCount={essayCount}
        getToken={getIdToken}
      />
    );
  }

  // ── Review mode ───────────────────────────────────────────────────────────
  // Đáp án chỉ có sau khi nộp: tải từ máy chủ rồi mới ghép vào màn xem lại.
  if (isSubmitted) {
    if (reviewState.status === "ready" && scoreResult) {
      return (
        <>
          <CourseReturnBar />
          <ReviewMode
            title={title}
            questions={reviewState.questions}
            p1Ans={p1Ans}
            p2Ans={p2Ans}
            p3Ans={p3Ans}
            scoreResult={scoreResult}
            maxScore={examMaxScore(reviewState.questions, scoringConfig)}
            retakeHref={reviewState.canRetake ? `/quiz/${encodeURIComponent(examId)}` : null}
          />
        </>
      );
    }
    return (
      <>
      <CourseReturnBar />
      <SubmittedSummary
        title={title}
        loading={reviewState.status === "loading"}
        message={reviewState.status === "error" ? reviewState.message : undefined}
        totalScore={submittedTotalScore}
        reviewHref={submittedId ? `/student/review/${submittedId}` : "/student/history"}
      />
      </>
    );
  }

  // ── Session check guard ───────────────────────────────────────────────────
  // Blocks ALL rendering until the Firestore IN_PROGRESS query resolves.
  // Without this, the Start screen renders first (manuallyStarted=false),
  // then the effect fires and the component jumps to quiz mode — the student
  // would see a flash of the Start screen and could accidentally reset their exam.
  if (isCheckingSession) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div role="status" className="flex flex-col items-center gap-4 text-gray-500">
          <div className="relative h-12 w-12">
            <div className="absolute inset-0 rounded-full border-4 border-brand-100" />
            <div className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-indigo-500 border-r-violet-500" />
          </div>
          <p className="text-sm font-medium">Đang khôi phục bài làm…</p>
        </div>
      </div>
    );
  }

  // ── Intro screen ──────────────────────────────────────────────────────────
  if (!started) {
    // In student-preview mode the teacher is never blocked by the retry limit
    const retryLimitReached =
      !isStudentMode &&
      maxRetries > 0 &&
      submissionCount !== null &&
      submissionCount >= maxRetries;

    return (<>
      {noticeDialog}
      <IntroScreen
        title={title}
        questions={questions}
        timing={timing}
        maxRetries={maxRetries}
        submissionCount={submissionCount}
        retryLimitReached={retryLimitReached}
        isPreviewMode={isStudentMode}
        previous={isStudentMode ? null : previousAttempt}
        onStart={handleStartExam}
      />
    </>);
  }

  // ── Quiz UI ───────────────────────────────────────────────────────────────
  const currentQ = questions[currentIdx];

  // Câu chưa xong kế tiếp, hết danh sách thì vòng lại từ đầu.
  const unfinished = unfinishedQuestions(questions, p1Ans, p2Ans, p3Ans).filter((number) => number !== currentIdx + 1);
  const nextBlank = unfinished.find((number) => number > currentIdx + 1) ?? unfinished[0] ?? null;

  // Section banner: show when this is the first question of a new section
  const prevType = currentIdx > 0 ? questions[currentIdx - 1].type : null;
  const isFirstOfSection = currentIdx === 0 || prevType !== currentQ.type;

  // Anti-cheat warning modal
  const CheatWarningModal = showCheatWarning ? (
    <ExamDialog labelledBy="cheat-title">
      <div className="result-pop w-full max-w-sm rounded-[2rem] border border-rose-100 bg-white p-8 text-center shadow-2xl">
        <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-lg shadow-rose-500/30"><AlertTriangle size={30} aria-hidden="true" /></span>
        <h2 id="cheat-title" className="mb-2 font-display text-2xl font-extrabold text-gray-900">Em vừa rời màn hình</h2>
        <p className="mb-1 text-sm leading-relaxed text-gray-600">
          Hệ thống đã ghi nhận em <strong>rời khỏi màn hình bài thi</strong>.
        </p>
        <p className="mb-6 text-sm text-gray-500">
          Số lần vi phạm: <strong className="text-lg text-rose-600">{cheatCount}</strong>
        </p>
        <button
          onClick={() => setShowCheatWarning(false)}
          className="min-h-12 w-full rounded-2xl bg-gradient-to-r from-rose-500 to-pink-600 font-semibold text-white shadow-lg shadow-rose-500/30 transition hover:-translate-y-0.5"
        >
          Em hiểu, quay lại làm bài
        </button>
      </div>
    </ExamDialog>
  ) : null;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-3 pb-3 pt-1 sm:px-5 lg:py-4 short:px-[max(.75rem,env(safe-area-inset-left))]">
      {CheatWarningModal}
      {noticeDialog}

      {/* ── Hết giờ nhưng chưa gửi được bài ───────────────────────────────────── */}
      {expiredUnsent && (
        <ExamDialog labelledBy="expired-title" describedBy="expired-detail">
          <div className="result-pop w-full max-w-md rounded-[2rem] border border-gray-100 bg-white p-7 text-center shadow-2xl sm:p-8">
            <h2 id="expired-title" className="mb-3 font-display text-xl font-extrabold text-gray-900">Hết giờ, bài chưa gửi được</h2>
            <p id="expired-detail" className="mb-6 text-sm leading-relaxed text-gray-600">
              Đáp án của em vẫn giữ trên máy này. Em đừng đóng trang, có mạng lại bài sẽ tự nộp.
            </p>
            <button data-autofocus onClick={onExpire} disabled={submitting} className="edu-btn min-h-12 w-full rounded-2xl px-4 text-sm font-semibold text-white disabled:opacity-60">
              {submitting ? "Đang nộp…" : "Nộp lại ngay"}
            </button>
          </div>
        </ExamDialog>
      )}

      {/* ── Hỏi lại trước khi nộp ─────────────────────────────────────────────── */}
      {submitAsk && (
        <SubmitDialog
          headline={earlySubmitHeadline(teacherName, teacherHonorific)}
          minutesLeft={submitAsk.minutes}
          missingText={missingWork ?? ""}
          unfinished={unfinishedQuestions(questions, p1Ans, p2Ans, p3Ans)}
          flagged={questions.flatMap((question, index) => (flagged.has(question.id) ? [index + 1] : []))}
          onGo={(number) => { setSubmitAsk(null); onNavigate(number - 1); }}
          onClose={() => setSubmitAsk(null)}
          onSubmit={() => void handleSubmit(true)}
        />
      )}

      {/* ── Exit-confirmation modal ───────────────────────────────────────────── */}
      {exitConfirmHref && (
        <ExamDialog labelledBy="exit-title" onEscape={() => { if (!isSavingExit) setExitConfirmHref(null); }}>
          <div className="result-pop w-full max-w-sm rounded-[2rem] border border-gray-100 bg-white p-8 text-center shadow-2xl">
            <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-orange-500/30">
              <DoorOpen size={30} aria-hidden="true" />
            </span>
            <h2 id="exit-title" className="mb-2 font-display text-xl font-extrabold text-gray-900">Thoát khỏi bài thi?</h2>
            <p className="mb-1 text-sm leading-relaxed text-gray-600">
              Thoát là <strong className="font-bold text-orange-700">nộp bài luôn</strong>, em không quay lại làm tiếp được.
            </p>
            {earlyExitMinutes !== null && (
              <p className="my-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold leading-relaxed text-amber-900">
                {earlySubmitHeadline(teacherName, teacherHonorific)} Em còn {earlyExitMinutes} phút.
              </p>
            )}
            <p className="mb-6 text-sm text-gray-600">
              Đã trả lời:{" "}
              <span className="font-bold text-gray-700">{work.answered}/{work.total}</span> câu{work.essayLabel && <> · {work.essayLabel}</>}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row-reverse">
              <button
                data-autofocus
                onClick={() => setExitConfirmHref(null)}
                disabled={isSavingExit}
                className="edu-btn min-h-12 flex-1 rounded-2xl px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Tiếp tục làm bài
              </button>
              <button
                onClick={handleExitWithSave}
                disabled={isSavingExit}
                className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-gray-300 px-4 text-sm font-semibold text-gray-800 transition-colors hover:bg-gray-50 disabled:opacity-60"
              >
                {isSavingExit ? (
                  <>
                    <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-gray-400 border-t-transparent" />
                    Đang lưu…
                  </>
                ) : (
                  "Nộp bài và thoát"
                )}
              </button>
            </div>
          </div>
        </ExamDialog>
      )}

      <ConnectionNotice />

      <div className="grid grid-cols-1 items-start gap-1.5 lg:gap-7 tall:lg:grid-cols-[minmax(0,1fr)_18rem]">
        <FitStage className="flex min-w-0 flex-col">
          <div className="mb-3 hidden shrink-0 rounded-2xl border border-gray-200 bg-white px-3.5 py-2.5 shadow-[var(--shadow-soft)] tall:lg:block">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <h1 className="truncate font-display text-base font-bold leading-tight text-gray-900 sm:text-lg" title={title}>{title}</h1>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 sm:text-[13px]">
                  <span className="hidden items-center gap-1.5 font-semibold text-brand-600 sm:inline-flex"><span className="relative flex h-1.5 w-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-75" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-indigo-500" /></span>Đang làm bài</span>
                  <span aria-hidden="true" className="hidden text-gray-300 sm:inline">·</span>
                  <span>Câu <span className="font-semibold text-gray-800">{currentIdx + 1}</span>/{totalQuestions}</span>
                  <span aria-hidden="true" className="text-gray-300">·</span>
                  {work.total > 0 && <span>Đã trả lời <span className="font-semibold text-brand-700">{work.answered}/{work.total}</span></span>}
                  {work.essayLabel && <span className={essayFileCount > 0 ? "font-semibold text-brand-700" : undefined}>{work.essayLabel}</span>}
                  {version.code && <span className="inline-flex items-center rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-bold text-brand-700 ring-1 ring-brand-100">Mã đề {version.code}</span>}
                  {isStudentMode && <span title="Bài làm được lưu và chỉ hiển thị cho giáo viên và admin." className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200"><GraduationCap size={12} aria-hidden="true" />Chế độ học sinh</span>}
                </p>
              </div>
              <button type="button" onClick={() => openExitConfirm("/")} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-gray-600 transition hover:bg-gray-100"><DoorOpen size={17} aria-hidden="true" />Thoát</button>
              <div className="relative hidden h-11 w-11 shrink-0 sm:block" aria-label={`Hoàn thành ${Math.round(progress)}%`}>
                <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke="#EEF2FF" strokeWidth="4" />
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke="url(#quiz-progress-g)" strokeWidth="4" strokeLinecap="round" strokeDasharray="97.4" strokeDashoffset={97.4 * (1 - progress / 100)} className="transition-[stroke-dashoffset] duration-700" />
                  <defs><linearGradient id="quiz-progress-g" x1="0" x2="1"><stop offset="0" stopColor="#4F46E5" /><stop offset="1" stopColor="#A855F7" /></linearGradient></defs>
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-gray-800">{Math.round(progress)}%</span>
              </div>
            </div>
            <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 transition-all duration-700" style={{ width: `${((currentIdx + 1) / Math.max(1, totalQuestions)) * 100}%` }} />
            </div>
          </div>

          <FitCard key={currentQ.id} className="quiz-question-shell quiz-option-enter min-h-0 flex-1 overflow-y-auto md:max-lg:tall:min-h-[24rem] md:max-lg:tall:flex-initial rounded-[1.75rem] border border-gray-200 bg-white p-4 shadow-[var(--shadow-soft)] sm:p-5 md:px-7 md:py-6">
            <QuestionCard
              key={currentQ.id}
              question={currentQ}
              questionNumber={currentIdx + 1}
              partNote={isFirstOfSection ? SECTION_META[currentQ.type]?.note ?? pointNote(currentQ.type, questions, scoringConfig) : null}
              flagged={flagged.has(currentQ.id)}
              onFlag={onFlag}
              p1Ans={p1Ans}
              p2Ans={p2Ans}
              p3Ans={p3Ans}
              onP1={onP1}
              onP2={onP2}
              onP3={onP3}
            />
            {currentQ.type === "essay" && hasEssay && (
              <div className="mt-5">
                <EssayUploadPanel onFilePicker={onFilePicker} submissionId={submissionId} getToken={getIdToken} onFilesChange={setEssayFileCount} />
              </div>
            )}
          </FitCard>

          <div className="sticky bottom-3 z-30 mt-2 flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-gray-200 bg-white p-1.5 shadow-[var(--shadow-lift)] lg:static lg:shadow-[var(--shadow-soft)] short:fixed short:bottom-auto short:right-[max(.5rem,env(safe-area-inset-right))] short:top-1 short:mt-0 short:border-0 short:p-0 short:shadow-none">
            <button
              onClick={() => onNavigate(Math.max(0, currentIdx - 1))}
              disabled={currentIdx === 0}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-transparent sm:px-5"
            >
              <ArrowLeft size={18} aria-hidden="true" /><span className="sr-only sm:not-sr-only short:sr-only">Câu trước</span>
            </button>

            <button type="button" onClick={() => setPaletteOpen(true)} aria-haspopup="dialog" className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-gray-300 px-3 text-sm font-semibold tabular-nums text-gray-900 hover:bg-gray-50 tall:lg:hidden">Câu {currentIdx + 1}/{totalQuestions}<ChevronUp size={16} aria-hidden="true" /></button>

            {currentIdx < questions.length - 1 ? (
              <button onClick={() => onNavigate(Math.min(questions.length - 1, currentIdx + 1))} className="edu-btn inline-flex min-h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white">
                Câu tiếp <ArrowRight size={18} aria-hidden="true" />
              </button>
            ) : (
              <button onClick={() => handleSubmit(false)} disabled={submitting} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/30 transition hover:-translate-y-0.5 disabled:opacity-60">
                {submitting ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Send size={17} aria-hidden="true" />}
                Nộp bài
              </button>
            )}
          </div>
        </FitStage>

        {/* Điện thoại, iPad dọc: một hàng gồm Thoát, đồng hồ, số câu đã làm, Nộp bài. Danh sách câu mở từ nút "Câu 8/18" bên dưới. */}
        <aside className="order-first flex min-h-12 min-w-0 items-center gap-1.5 short:pr-[20rem] tall:lg:sticky tall:lg:top-4 tall:lg:order-last tall:lg:block tall:lg:space-y-4">
          <button type="button" onClick={() => openExitConfirm("/")} aria-label="Thoát" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-700 hover:bg-gray-100 tall:lg:hidden"><DoorOpen size={20} aria-hidden="true" /></button>
          {endsAtMillis !== null && <CountdownTimer endsAtMillis={endsAtMillis} onExpire={onExpire} />}
          <p className="min-w-0 flex-1 truncate px-1 text-center text-sm font-medium text-gray-800 tall:lg:hidden">
            {version.code && <span className="mr-1.5 hidden font-bold text-brand-700 sm:inline">Mã {version.code}</span>}
            {work.total > 0 ? <><span className="hidden min-[380px]:inline">Đã làm </span><b className="tabular-nums">{work.answered}/{work.total}</b></> : work.essayLabel}
          </p>
          <button type="button" onClick={() => handleSubmit(false)} disabled={submitting} className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-emerald-700 bg-white px-3.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60 tall:lg:hidden">Nộp bài</button>
          <div className="hidden min-w-0 flex-1 rounded-3xl border border-gray-200 bg-white p-4 shadow-[var(--shadow-soft)] tall:lg:block">
            <div className="mb-3 hidden items-center justify-between lg:flex">
              <p className="text-sm font-bold text-gray-900">Danh sách câu</p>
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">{work.total > 0 ? `${work.answered}/${work.total}` : `${essayFileCount} trang`}</span>
            </div>
            <QuestionPalette questions={questions} currentIdx={currentIdx} p1Ans={p1Ans} p2Ans={p2Ans} p3Ans={p3Ans} essayPages={essayFileCount} flagged={flagged} onNavigate={onNavigate} />
            <div className="mt-4 hidden flex-wrap gap-x-3 gap-y-2 border-t border-gray-100 pt-3 text-xs text-gray-500 lg:flex">
              <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-gradient-to-br from-indigo-500 to-violet-500" />Đang xem</span>
              <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-brand-100 ring-1 ring-brand-200" />Đã làm</span>
              <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-amber-50 ring-1 ring-amber-300" />Làm dở</span>
              <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded bg-white ring-1 ring-gray-200" />Chưa làm</span>
              <span className="flex items-center gap-1.5"><Flag size={12} className="fill-orange-500 text-orange-600" aria-hidden="true" />Xem lại</span>
            </div>
            {currentIdx < questions.length - 1 && <button type="button" onClick={() => handleSubmit(false)} disabled={submitting} className="mt-4 hidden min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-60 lg:inline-flex"><Send size={16} aria-hidden="true" />Nộp bài</button>}
          </div>
        </aside>
      </div>

      <Sheet open={paletteOpen} onClose={() => setPaletteOpen(false)} title="Danh sách câu">
        <div className="space-y-4 p-4">
          <QuestionPalette grid questions={questions} currentIdx={currentIdx} p1Ans={p1Ans} p2Ans={p2Ans} p3Ans={p3Ans} essayPages={essayFileCount} flagged={flagged} onNavigate={(index) => { setPaletteOpen(false); onNavigate(index); }} />
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-gray-700">
            <span className="flex items-center gap-1.5"><i className="h-3.5 w-3.5 rounded bg-brand-100 ring-1 ring-brand-200" />Đã làm</span>
            <span className="flex items-center gap-1.5"><i className="h-3.5 w-3.5 rounded bg-amber-50 ring-1 ring-amber-300" />Làm dở</span>
            <span className="flex items-center gap-1.5"><i className="h-3.5 w-3.5 rounded bg-white ring-1 ring-gray-300" />Chưa làm</span>
            <span className="flex items-center gap-1.5"><Flag size={13} className="fill-orange-500 text-orange-600" aria-hidden="true" />Xem lại sau</span>
          </div>
          {nextBlank !== null && <button type="button" onClick={() => { setPaletteOpen(false); onNavigate(nextBlank - 1); }} className="edu-btn min-h-12 w-full rounded-xl text-sm font-semibold text-white">Tới câu chưa xong: câu {nextBlank}</button>}
        </div>
      </Sheet>
    </div>
  );
}

// ── IntroScreen ───────────────────────────────────────────────────────────────

const INTRO_PART_GRADIENT: Record<ExamPart, string> = {
  p1: "from-sky-400 to-indigo-500",
  p2: "from-violet-500 to-fuchsia-500",
  p3: "from-emerald-400 to-teal-500",
  p4: "from-amber-400 to-orange-500",
};
/** Bốn phần: điện thoại xếp 2×2, màn rộng một hàng. */
const INTRO_PART_COLUMNS = ["grid-cols-1", "grid-cols-1", "grid-cols-2", "grid-cols-3", "grid-cols-2 sm:grid-cols-4"];

function IntroScreen({
  title,
  questions,
  timing,
  maxRetries,
  submissionCount,
  retryLimitReached,
  isPreviewMode,
  previous,
  onStart,
}: {
  title: string;
  questions: ParsedQuestion[];
  timing: TimingConfig;
  maxRetries: number;
  submissionCount: number | null;
  retryLimitReached: boolean;
  isPreviewMode: boolean;
  previous: StudentSubmissionState["previous"];
  onStart: () => void;
}) {
  const now = new Date();
  const notYetOpen    = !!(timing.startTime && now < new Date(timing.startTime));
  const alreadyClosed = !!(timing.endTime   && now > new Date(timing.endTime));
  const canStart = !notYetOpen && !alreadyClosed && !retryLimitReached;

  const parts = examPartSummary(questions);
  const hasEssay = parts.some((part) => part.key === "p4");

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:py-14">
      {/* Preview mode notice — shown above the card */}
      {isPreviewMode && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-800">
          <GraduationCap size={18} className="shrink-0" aria-hidden="true" />
          <span>
            <strong className="font-bold">Chế độ học sinh</strong> — Bài làm được lưu và
            chỉ hiển thị cho giáo viên và admin (không tính vào thống kê học sinh).
          </span>
        </div>
      )}

      <div className="result-pop overflow-hidden rounded-[2rem] border border-gray-200 bg-white shadow-[var(--shadow-lift)]">
        <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 px-6 py-9 text-white sm:px-9 sm:py-11">
          <div aria-hidden="true" className="edu-dots absolute inset-0 opacity-50 mix-blend-overlay" />
          <div aria-hidden="true" className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-white/15 blur-3xl" />
          <span aria-hidden="true" className="edu-float absolute bottom-4 right-8 font-display text-7xl font-extrabold text-white/10">∫</span>
          <span aria-hidden="true" className="edu-float-slow absolute right-28 top-6 font-display text-4xl font-extrabold text-white/10">π</span>
          <div className="relative">
            <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold ring-1 ring-white/25 backdrop-blur"><Sparkles size={14} aria-hidden="true" />Sẵn sàng làm bài</span>
            <h1 className="max-w-xl font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{title}</h1>
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/80">
              <span className="inline-flex items-center gap-1.5"><Info size={15} aria-hidden="true" />{questions.length} câu hỏi</span>
              <span className="inline-flex items-center gap-1.5"><Clock3 size={15} aria-hidden="true" />{timing.duration} phút</span>
            </p>
          </div>
        </div>

        <div className="space-y-5 px-5 py-6 sm:px-8 sm:py-8">
          <div className={`grid gap-3 text-center ${INTRO_PART_COLUMNS[parts.length]}`}>
            {parts.map(({ key, label, count }) => (
              <div key={key} className="rounded-2xl border border-gray-200 bg-gray-50/60 p-3 sm:p-4">
                <p className={`bg-gradient-to-br bg-clip-text font-display text-3xl font-extrabold text-transparent ${INTRO_PART_GRADIENT[key]}`}>{count}</p>
                <p className="mt-0.5 text-xs font-medium text-gray-500">{label}</p>
              </div>
            ))}
          </div>

          {previous && (
            <a href={`/student/review/${previous.id}`} className="flex min-h-14 items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-indigo-950 transition hover:bg-indigo-100">
              <History size={20} className="shrink-0 text-indigo-700" aria-hidden="true" />
              <span className="min-w-0 flex-1 text-sm">{previous.total === null ? "Bài em đã nộp đang chờ chấm" : <>Lần gần nhất em được <b>{previous.total.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} điểm</b></>}</span>
              <span className="shrink-0 text-sm font-semibold text-indigo-700">Xem lại</span>
            </a>
          )}

          {(timing.startTime || timing.endTime) && (
            <div className="space-y-2 rounded-2xl border border-gray-200 px-5 py-4 text-sm">
              {timing.startTime && (
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Mở đề từ</span>
                  <span className="font-semibold text-gray-800">{formatDateTime(timing.startTime)}</span>
                </div>
              )}
              {timing.endTime && (
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Đóng đề lúc</span>
                  <span className="font-semibold text-gray-800">{formatDateTime(timing.endTime)}</span>
                </div>
              )}
            </div>
          )}

          {notYetOpen && (
            <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-800">
              <CalendarClock size={22} className="shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold">Đề thi chưa mở</p>
                <p className="mt-0.5 text-xs opacity-80">Mở lúc {formatDateTime(timing.startTime)}</p>
              </div>
            </div>
          )}
          {alreadyClosed && (
            <div className="flex items-center gap-3 rounded-2xl border border-danger-200 bg-danger-50 p-4 text-danger-800">
              <Lock size={22} className="shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold">Đề thi đã đóng</p>
                <p className="mt-0.5 text-xs opacity-80">Đã đóng lúc {formatDateTime(timing.endTime)}</p>
              </div>
            </div>
          )}
          {retryLimitReached && (
            <div className="flex items-center gap-3 rounded-2xl border border-danger-200 bg-danger-50 p-4 text-danger-800">
              <Ban size={22} className="shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold">Hết lượt làm bài</p>
                <p className="mt-0.5 text-xs opacity-80">
                  Em đã hết số lượt làm bài cho phép (Đã làm {submissionCount}/{maxRetries} lần).
                </p>
              </div>
            </div>
          )}

          <ul className="space-y-2.5 text-sm text-gray-600">
            {[
              "Đồng hồ bắt đầu đếm ngay khi em nhấn Bắt đầu.",
              "Khi hết giờ bài sẽ tự động được nộp.",
              "Không thể quay lại làm bài sau khi nộp.",
              ...(hasEssay ? [`Phần tự luận làm ra giấy rồi chụp ảnh nộp; sau khi nộp bài có thêm ${ESSAY_UPLOAD_GRACE_MINUTES} phút để gửi ảnh.`] : []),
              ...(maxRetries > 0 ? [`Số lượt làm bài: ${submissionCount ?? "…"}/${maxRetries}.`] : []),
            ].map((rule) => (
              <li key={rule} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600"><Check size={12} strokeWidth={3} aria-hidden="true" /></span>
                {rule}
              </li>
            ))}
          </ul>

          <button
            onClick={onStart}
            disabled={!canStart}
            className={`flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl text-lg font-semibold transition-all ${
              canStart ? "edu-btn text-white" : "cursor-not-allowed bg-gray-100 text-gray-400"
            }`}
          >
            {retryLimitReached
              ? `Đã làm ${submissionCount}/${maxRetries} lần (hết lượt)`
              : notYetOpen
              ? "Chưa đến giờ mở đề"
              : alreadyClosed
              ? "Đề thi đã đóng"
              : <>Bắt đầu làm bài <ArrowRight size={20} aria-hidden="true" /></>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── QuestionCard ──────────────────────────────────────────────────────────────
//
// TASK 2 — Wrapped with React.memo + custom comparator.
//
// The custom comparator checks ONLY whether the currently-displayed question or
// its specific answer changed. This means:
//   • Navigating to a different question → re-render (question.id changed)
//   • Student selects/changes their answer → re-render (answer changed)
//   • Timer ticks (no longer a parent re-render) → NO re-render
//   • Progress bar or palette updates → NO re-render for the card itself
//
// Together with CountdownTimer isolation this eliminates the ~60 unnecessary
// KaTeX/TikZ re-renders per minute that were crashing iOS Safari.

interface CardProps {
  question: ParsedQuestion;
  questionNumber: number;
  p1Ans: Record<number, number>;
  p2Ans: Record<number, (boolean | null)[]>;
  p3Ans: Record<number, string>;
  onP1: (qId: number, optIdx: number) => void;
  onP2: (qId: number, stmtIdx: number, value: boolean) => void;
  onP3: (qId: number, val: string) => void;
  /** Câu đầu của mỗi phần: cách tính điểm của phần đó. */
  partNote?: string | null;
  /** Em đánh dấu để quay lại xem trước khi nộp. */
  flagged: boolean;
  onFlag: (qId: number) => void;
}

/**
 * Số cột đoán trước cho 4 phương án theo độ dài chữ (bỏ lệnh LaTeX). Chỉ dùng
 * cho lần vẽ đầu; ngay sau đó useOptionColumns đo bề rộng thật và sửa lại.
 */
function guessOptionColumns(options: string[]): 1 | 2 | 4 {
  if (options.some((opt) => /\\begin|\[\[EXAM_|\$\$|\\\[/.test(opt))) return 1;
  const visible = (opt: string) => opt
    .replace(/\\(?:d?frac|tfrac)/g, "")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/[{}$^_\\]/g, "")
    .replace(/\s+/g, " ")
    .trim().length;
  const longest = Math.max(0, ...options.map(visible));
  if (longest <= 6) return 4;
  if (longest <= 22) return 2;
  return 1;
}

const OPTION_GAP_PX = 10;

/**
 * Xếp 4 phương án như đề in, theo bề rộng thật trên màn hình: một hàng 4 cột
 * khi mọi phương án vừa một dòng, không thì 2 cột, không nữa thì mỗi phương án
 * một dòng (chữ tự xuống dòng, công thức quá dài thì cuộn ngang trong ô).
 *
 * Bề rộng được quy về cỡ chữ gốc (chia cho --fit) để việc FitCard thu nhỏ chữ
 * không làm số cột đổi qua lại.
 */
function useOptionColumns(options: string[] | undefined): [RefObject<HTMLDivElement | null>, 1 | 2 | 4] {
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState<1 | 2 | 4>(() => (options ? guessOptionColumns(options) : 1));

  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    let lastWidth = -1;
    const measure = () => {
      const texts = Array.from(grid.querySelectorAll<HTMLElement>("[data-option-text]"));
      if (texts.length === 0 || grid.clientWidth === 0) return;
      lastWidth = grid.clientWidth;
      const fit = Number.parseFloat(getComputedStyle(grid).getPropertyValue("--fit")) || 1;
      let widest = 0;
      let block = false;
      // Bề rộng của phần không ngắt dòng được (công thức dài) trong từng phương án.
      const unbreakable: number[] = [];
      for (const text of texts) {
        const inner = text.firstElementChild as HTMLElement | null;
        text.style.removeProperty("font-size");
        if (!inner) { unbreakable.push(0); continue; }
        if (inner.querySelector("table, img, .katex-display, br")) { block = true; break; }
        // Bề rộng khi viết trên một dòng.
        const previous = inner.style.width;
        inner.style.maxWidth = "none";
        inner.style.width = "max-content";
        widest = Math.max(widest, inner.getBoundingClientRect().width / fit);
        inner.style.width = "min-content";
        unbreakable.push(inner.getBoundingClientRect().width / fit);
        inner.style.width = previous;
        inner.style.removeProperty("max-width");
      }
      // Phần ô không dành cho chữ: lề, chữ cái A–D, dấu chọn.
      const button = texts[0].closest("button");
      const chrome = button ? button.getBoundingClientRect().width - texts[0].getBoundingClientRect().width : 0;
      const room = (count: number) => (grid.clientWidth - OPTION_GAP_PX * (count - 1)) / count - chrome - 8;
      const next: 1 | 2 | 4 = block ? 1 : widest <= room(4) ? 4 : widest <= room(2) ? 2 : 1;
      // Một cột mà công thức vẫn dài hơn ô: thu chữ của riêng phương án đó (không
      // dưới 78%); dài hơn nữa thì ô cuộn ngang.
      if (next === 1 && !block) {
        texts.forEach((text, index) => {
          const need = unbreakable[index] ?? 0;
          if (need > room(1)) text.style.fontSize = `${Math.max(0.78, room(1) / need).toFixed(3)}em`;
        });
      }
      setColumns((current) => {
        if (current !== next) requestAnimationFrame(() => grid.dispatchEvent(new CustomEvent("quiz:refit", { bubbles: true })));
        return next;
      });
    };
    measure();
    const observer = new ResizeObserver(() => {
      if (Math.abs(grid.clientWidth - lastWidth) >= 2) measure();
    });
    observer.observe(grid);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, []);

  return [ref, columns];
}

export const QuestionCard = memo(
  function QuestionCard({ question, questionNumber, p1Ans, p2Ans, p3Ans, onP1, onP2, onP3, partNote, flagged, onFlag }: CardProps) {
    const { id, type, questionText, options, tikzCode, tikzImageUrl, imageUrls } = question;

    // ── Memoize ALL LaTeX rendering — only recompute when the question changes ──
    // Without useMemo, every answer click re-runs the full KaTeX pipeline for
    // the question stem AND all options/statements (5 KaTeX calls per click).
    // With useMemo, KaTeX runs exactly ONCE per question, never on answer clicks.
    const renderedQuestion = useMemo(
      () => processLatexText(questionText),
      [questionText]   // question text is stable for the same question
    );
    const renderedOptions = useMemo(
      () => options?.map((opt) => processLatexText(opt)) ?? [],
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [id]             // options are immutably tied to the question id
    );

    const typeBadge =
      type === "multiple_choice"
        ? { label: "Trắc nghiệm",   cls: "bg-sky-50 text-sky-700 ring-1 ring-sky-200" }
        : type === "true_false"
        ? { label: "Đúng / Sai",    cls: "bg-violet-50 text-violet-700 ring-1 ring-violet-200" }
        : type === "essay"
        ? { label: "Tự luận",      cls: "bg-fuchsia-50 text-fuchsia-700 ring-1 ring-fuchsia-200" }
        : { label: "Trả lời ngắn", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" };
    const part = SECTION_META[type];
    const [optionRef, optionColumns] = useOptionColumns(type === "multiple_choice" ? options : undefined);

    return (
      <div className="exam-reading">
        {/* Điện thoại xoay ngang: đề bên trái, đáp án bên phải, bên nào ngắn hơn thì đứng yên khi cuộn. */}
        <div className="short:grid short:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] short:items-start short:gap-4">
        <div className="min-w-0 short:sticky short:top-0">
        <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 font-sans">
          <span className="rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1 text-xs font-bold text-white shadow-sm shadow-indigo-500/30">
            Câu {questionNumber}
          </span>
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${typeBadge.cls}`} title={part ? `Phần ${part.roman}: ${part.label}` : undefined}>
            {part && <span className="font-bold">Phần {part.roman} ·</span>}{typeBadge.label}
          </span>
          {partNote && <span className="order-last basis-full text-xs text-gray-600 sm:order-none sm:basis-auto">{partNote}</span>}
          <button type="button" aria-pressed={flagged} onClick={() => onFlag(id)} className={`-my-1.5 ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold transition ${flagged ? "bg-orange-50 text-orange-800" : "text-gray-600 hover:bg-gray-100"}`}><Flag size={16} aria-hidden="true" className={flagged ? "fill-orange-500 text-orange-600" : ""} /><span className="sr-only sm:not-sr-only">{flagged ? "Đã đánh dấu" : "Xem lại sau"}</span></button>
        </div>

        {tikzCode || tikzImageUrl ? (
          <div className="exam-question-visual mb-3 grid grid-cols-1 items-center gap-4 md:tall:grid-cols-[minmax(0,1.1fr)_minmax(15rem,.9fr)]">
            <div className="text-gray-900">
              {renderedQuestion}
            </div>
            {/* TikzRenderer is React.memo — never re-renders on answer clicks.    */}
            {/* key={currentQ.id} on QuestionCard (parent) ensures a fresh iframe  */}
            {/* is mounted when navigating, so TikZJax WebAssembly is fully freed. */}
            <div className="flex min-w-0 flex-col">
            <div className="exam-figure flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-white p-2">
              {tikzImageUrl ? (
                <Image
                  src={tikzImageUrl}
                  alt="Hình vẽ Toán học"
                  width={960}
                  height={640}
                  unoptimized
                  className="h-auto w-full object-contain"
                />
              ) : (
                <TikzRenderer code={tikzCode as string} />
              )}
            </div>
            {tikzImageUrl && <FigureZoom src={tikzImageUrl} alt="Hình vẽ của câu hỏi" />}
            </div>
          </div>
        ) : (
          <div className="mb-3 text-gray-900">
            {renderedQuestion}
          </div>
        )}

        {imageUrls && imageUrls.length > 0 && (
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            {imageUrls.map((url, index) => (
              <div key={`${url}-${index}`} className="flex min-w-0 flex-col">
              <div className="exam-figure flex min-h-28 items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-white p-2">
                <Image src={url} alt={`Hình minh họa câu ${questionNumber}.${index + 1}`} width={960} height={640} unoptimized className="h-auto w-full object-contain" />
              </div>
              <FigureZoom src={url} alt={`Hình minh họa câu ${questionNumber}.${index + 1}`} />
              </div>
            ))}
          </div>
        )}

        </div>
        <div className="min-w-0 short:sticky short:top-0">
        {/* P1 — Multiple choice */}
        {type === "multiple_choice" && options && (
          <div ref={optionRef} className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${optionColumns}, minmax(0, 1fr))` }} role="radiogroup" aria-label={`Phương án câu ${questionNumber}`}>
            {options.map((opt, i) => {
              const selected = p1Ans[id] === i;
              return (
                <button
                  key={i}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onP1(id, i)}
                  className={`group/opt relative flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-left transition-all duration-200 active:scale-[.99] sm:px-4 ${
                    selected
                      ? "border-indigo-500 bg-gradient-to-r from-indigo-50 to-violet-50 shadow-md shadow-indigo-500/10"
                      : "border-gray-200 bg-white hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md hover:shadow-indigo-500/5"
                  }`}
                >
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-sans text-sm font-bold transition-all duration-200 ${selected ? "scale-105 bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-500/30" : "bg-gray-100 text-gray-500 group-hover/opt:bg-indigo-50 group-hover/opt:text-indigo-600"}`}>
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span data-option-text className={`-my-1.5 min-w-0 flex-1 overflow-x-auto overflow-y-hidden py-1.5 leading-relaxed [overflow-wrap:anywhere] ${selected ? "font-medium text-indigo-950" : "text-gray-700"}`}>
                    <span className="inline-block max-w-full align-top">{renderedOptions[i]}</span>
                  </span>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${selected ? "scale-100 bg-indigo-500 text-white opacity-100" : "scale-50 opacity-0"}`} aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
                </button>
              );
            })}
          </div>
        )}

        {/* P2 — True / False statements */}
        {type === "true_false" && options && (
          <div className="grid gap-2.5">
            {options.map((stmt, i) => {
              const selected = (p2Ans[id] ?? [])[i];
              const isDung = selected === true;
              const isSai  = selected === false;
              return (
                <div key={i} className={`flex flex-row items-center gap-2 rounded-2xl border-2 px-2.5 py-2 transition-colors sm:gap-3 sm:px-4 ${isDung ? "border-emerald-200 bg-emerald-50/40" : isSai ? "border-rose-200 bg-rose-50/40" : "border-gray-200 bg-white"}`}>
                  <div className="flex min-w-0 flex-1 items-start gap-2 sm:gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-50 font-sans text-sm font-bold text-violet-600">{String.fromCharCode(97 + i)}</span>
                    <div className="min-w-0 flex-1 pt-px leading-relaxed text-gray-800">{renderedOptions[i]}</div>
                  </div>
                  <div className="exam-true-false grid w-[6.75rem] shrink-0 grid-cols-2 gap-0.5 rounded-xl bg-gray-100 p-0.5 font-sans sm:w-40 sm:gap-1" role="radiogroup" aria-label={`Ý ${String.fromCharCode(97 + i)}`}>
                    <button
                      role="radio"
                      aria-checked={isDung}
                      onClick={() => onP2(id, i, true)}
                      className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-lg text-sm font-semibold transition-all duration-200 ${isDung ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md shadow-emerald-500/30" : "text-gray-500 hover:bg-white hover:text-emerald-700"}`}
                    >{isDung && <Check size={14} strokeWidth={3} aria-hidden="true" />}Đúng</button>
                    <button
                      role="radio"
                      aria-checked={isSai}
                      onClick={() => onP2(id, i, false)}
                      className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-lg text-sm font-semibold transition-all duration-200 ${isSai ? "bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-md shadow-rose-500/30" : "text-gray-500 hover:bg-white hover:text-rose-700"}`}
                    >Sai</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* P3 — Short answer */}
        {type === "short_answer" && (
          <ShortAnswerInput key={id} value={p3Ans[id] ?? ""} onChange={(v) => onP3(id, v)} />
        )}
        </div>
        </div>
      </div>
    );
  },
  // Custom comparator — re-render ONLY when question or its specific answer changes
  (prev, next) => {
    const id = prev.question.id;
    return (
      prev.question.id      === next.question.id &&
      prev.questionNumber   === next.questionNumber &&
      prev.flagged          === next.flagged &&
      prev.p1Ans[id]        === next.p1Ans[id] &&
      // Array comparison via JSON (P2 arrays are small: max 4 booleans)
      JSON.stringify(prev.p2Ans[id]) === JSON.stringify(next.p2Ans[id]) &&
      prev.p3Ans[id]        === next.p3Ans[id]
      // onP1/onP2/onP3 are stable useCallback refs — always equal, no need to check
    );
  }
);

// ── QuestionPalette ───────────────────────────────────────────────────────────
//
// Memoized palette of numbered buttons. Custom comparator ensures it only
// re-renders when:
//   • The current active question changes (currentIdx)
//   • An answer for any question changes (affects button colour)
// This prevents 28 buttons from re-rendering on every keystroke / click when
// none of the palette-relevant state actually changed.

interface PaletteProps {
  questions: ParsedQuestion[];
  currentIdx: number;
  p1Ans: Record<number, number>;
  p2Ans: Record<number, (boolean | null)[]>;
  p3Ans: Record<number, string>;
  /** Số trang ảnh đã nộp, chung cho mọi câu tự luận. */
  essayPages: number;
  /** Id các câu em đánh dấu xem lại. */
  flagged: ReadonlySet<number>;
  onNavigate: (i: number) => void;
  /** Trong tấm trượt: lưới 6 cột, ô to. */
  grid?: boolean;
}

const QuestionPalette = memo(
  function QuestionPalette({ questions, currentIdx, p1Ans, p2Ans, p3Ans, essayPages, flagged, onNavigate, grid = false }: PaletteProps) {
    // Điện thoại: dải số câu nằm ngang, luôn cuộn để câu đang làm ở giữa.
    return (
      <div className={`grid gap-2 ${grid ? "grid-cols-6" : "grid-cols-5"}`}>
        {questions.map((q, i) => {
          const answered =
            q.type === "multiple_choice"
              ? p1Ans[q.id] !== undefined
              : q.type === "true_false"
              ? trueFalseState(p2Ans[q.id]) === "done"
              : q.type === "essay"
              ? false
              : (p3Ans[q.id] ?? "").trim() !== "";
          const partial = q.type === "true_false" && trueFalseState(p2Ans[q.id]) === "partial";
          return (
            <button
              key={q.id}
              onClick={() => onNavigate(i)}
              title={q.type === "essay" ? `Câu ${i + 1} · tự luận, ${essayPages > 0 ? `đã nộp chung ${essayPages} trang` : "chưa có ảnh"}` : `Câu ${i + 1}${partial ? " · chưa chọn đủ 4 ý" : ""}${flagged.has(q.id) ? " · đánh dấu xem lại" : ""}`}
              aria-current={i === currentIdx ? "step" : undefined}
              className={`relative w-full rounded-xl text-sm font-semibold transition-all duration-200 ${grid ? "h-12" : "h-10"} ${
                i === currentIdx
                  ? "scale-105 bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-500/30"
                  : q.type === "essay" && essayPages > 0
                  ? "bg-violet-50 text-violet-700 ring-1 ring-violet-300"
                  : answered
                  ? "bg-brand-100 text-brand-700 ring-1 ring-brand-200 hover:bg-brand-200"
                  : partial
                  ? "bg-amber-50 text-amber-800 ring-1 ring-amber-300 hover:bg-amber-100"
                  : "bg-white text-gray-500 ring-1 ring-gray-200 hover:-translate-y-0.5 hover:text-brand-600 hover:ring-brand-200"
              }`}
            >
              {i + 1}
              {flagged.has(q.id) && <Flag size={12} aria-hidden="true" className="absolute right-0.5 top-0.5 fill-orange-500 text-orange-600" />}
            </button>
          );
        })}
      </div>
    );
  },
  (prev, next) => {
    // Re-render if active question changed
    if (prev.currentIdx !== next.currentIdx) return false;
    if (prev.essayPages !== next.essayPages) return false;
    if (prev.flagged !== next.flagged) return false;
    // Re-render if any answer state changed (affects button colour)
    for (const q of prev.questions) {
      const id = q.id;
      if (prev.p1Ans[id] !== next.p1Ans[id]) return false;
      if (JSON.stringify(prev.p2Ans[id]) !== JSON.stringify(next.p2Ans[id])) return false;
      if (prev.p3Ans[id] !== next.p3Ans[id]) return false;
    }
    return true; // nothing changed — skip render
  }
);

// ── ShortAnswerInput ──────────────────────────────────────────────────────────

const NUM_CELLS = 4;
const ALLOWED_RE = /^[0-9,-]$/;

function ShortAnswerInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [cells, setCells] = useState<string[]>(() => {
    const chars = value
      .replace(/\./g, ",")
      .split("")
      .filter((char) => ALLOWED_RE.test(char))
      .slice(0, NUM_CELLS);
    return Array.from({ length: NUM_CELLS }, (_, i) => chars[i] ?? "");
  });
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const [full, setFull] = useState(false);
  const commit = (next: string[]) => {
    setFull(false);
    setCells(next);
    const answer = next.filter(Boolean).join("");
    onChange(answer);
  };

  const toggleMinus = () => {
    const next = toggleMinusCells(cells);
    if (!next) { setFull(true); return; }
    commit(next);
    refs.current[cells[0] === "-" ? 0 : Math.min(1, NUM_CELLS - 1)]?.focus();
  };

  const hasDigit = cells.some((char) => /\d/.test(char));
  const lastFilledIndex = cells.reduce((last, char, index) => char ? index : last, -1);
  const canInsertComma = hasDigit && !cells.includes(",") && lastFilledIndex < NUM_CELLS - 1;

  const insertComma = () => {
    if (!canInsertComma) return;
    const next = [...cells];
    const index = lastFilledIndex + 1;
    next[index] = ",";
    commit(next);
    refs.current[Math.min(index + 1, NUM_CELLS - 1)]?.focus();
  };

  // Tầng 1: chặn tại nguồn trước khi ký tự vào DOM (iOS Safari)
  const handleBeforeInput = (e: React.FormEvent<HTMLInputElement> & { data?: string }) => {
    const raw = e.data ?? "";
    if (!raw) return;
    // Dấu chấm → cho qua để xử lý thành phẩy ở bước tiếp theo
    if (raw === ".") return;
    if (raw === "-") {
      e.preventDefault();
      toggleMinus();
      return;
    }
    // Mọi ký tự không hợp lệ → chặn hoàn toàn
    if (!ALLOWED_RE.test(raw)) e.preventDefault();
  };

  // Tầng 2: chặn phím vật lý trên desktop + Backspace
  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (cells[idx] !== "") { const next = [...cells]; next[idx] = ""; commit(next); }
      else if (idx > 0) refs.current[idx - 1]?.focus();
      return;
    }
    if (e.key === "-") {
      e.preventDefault();
      toggleMinus();
      return;
    }
    // Cho phép phím điều hướng và phím hệ thống đi qua
    if (e.key.length > 1) return;
    const mapped = e.key === "." ? "," : e.key;
    if (mapped === "," && (!cells.slice(0, idx).some((char) => /\d/.test(char)) || cells.includes(","))) {
      e.preventDefault();
      return;
    }
    if (!ALLOWED_RE.test(mapped)) e.preventDefault();
  };

  // Tầng 3: safety net — đổi dấu chấm thành phẩy, lọc ký tự lạ còn sót
  const handleChange = (idx: number, raw: string) => {
    let char = raw.replace(/\./g, ",").replace(/[^0-9,-]/g, "").slice(-1);
    if (char === "-") {
      toggleMinus();
      return;
    }
    if (char === "," && (!cells.slice(0, idx).some((item) => /\d/.test(item)) || cells.includes(","))) {
      char = "";
    }
    const next = [...cells]; next[idx] = char; commit(next);
    if (char && idx < NUM_CELLS - 1) refs.current[idx + 1]?.focus();
  };

  const joined = cells.filter(Boolean).join("");
  const isNegative = cells[0] === "-";

  return (
    <div className="mt-3 rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-50/60 to-teal-50/30 p-4 font-sans sm:p-5">
      <p className="mb-3 text-sm font-semibold text-gray-800">Nhập đáp án của em</p>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleMinus}
          aria-pressed={isNegative}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-bold transition-all ${isNegative ? "border-rose-300 bg-rose-50 text-rose-700 ring-2 ring-rose-100" : "border-gray-200 bg-white text-gray-600 hover:border-rose-300 hover:text-rose-700"}`}
        >
          <span className={`flex h-6 w-6 items-center justify-center rounded-lg text-lg leading-none ${isNegative ? "bg-rose-500 text-white" : "bg-gray-100 text-gray-600"}`}>−</span>
          {isNegative ? "Bỏ dấu âm" : "Dấu âm"}
        </button>
        <button
          type="button"
          onClick={insertComma}
          disabled={!canInsertComma}
          title={!hasDigit ? "Nhập ít nhất một chữ số trước dấu phẩy" : undefined}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-700 transition-all hover:border-brand-300 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-50 text-lg leading-none text-brand-700">,</span>
          Dấu phẩy
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-2">
          {cells.map((cell, i) => (
            <input
              key={i}
              ref={(el) => { refs.current[i] = el; }}
              type="text"
              inputMode="decimal"
              pattern="[0-9,]*"
              aria-label={`Ô đáp số ${i + 1}`}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={1}
              value={cell}
              onBeforeInput={(e) => handleBeforeInput(e as React.FormEvent<HTMLInputElement> & { data?: string })}
              onChange={(e) => handleChange(i, e.target.value)}
              onKeyDown={(e) => handleKeyDown(i, e)}
              className={`h-14 w-12 rounded-xl border-2 text-center text-xl font-extrabold outline-none transition-all sm:w-14 ${cell ? "border-indigo-500 bg-white text-indigo-950 shadow-md shadow-indigo-500/10" : "border-gray-300 bg-white text-gray-800 hover:border-indigo-300"} focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100`}
            />
          ))}
        </div>
        {joined && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
            <span className="text-xs font-medium text-emerald-700">Đáp án</span>
            <span className="text-lg font-extrabold leading-none text-emerald-900">{joined}</span>
          </div>
        )}
      </div>
      {full && <p role="alert" className="mt-3 text-sm font-semibold text-rose-800">Đã đủ 4 ô. Em xóa bớt một số rồi mới thêm được dấu âm.</p>}
    </div>
  );
}
