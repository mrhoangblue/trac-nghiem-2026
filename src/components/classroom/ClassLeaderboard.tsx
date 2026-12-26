"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Award, CheckCircle2, RefreshCw, Sprout, Trophy } from "lucide-react";
import ScoreLine from "@/components/student/ScoreLine";
import { selectClassTab } from "@/components/classroom/ClassTabs";
import { useAuth } from "@/lib/AuthContext";
import { personalTrend, rankStudents, type RankingKey as BoardKey } from "@/utils/classRanking";
import type { ClassLeaderboardStudent, ClassLeaderboardView } from "@/utils/classroomTypes";

const BOARD_META: Record<BoardKey, {
  title: string;
  description: string;
  icon: typeof Trophy;
  value: (student: ClassLeaderboardStudent) => string;
  detail: (student: ClassLeaderboardStudent) => string;
}> = {
  completion: {
    title: "Hoàn thành nhiều nhất",
    description: "Số đề khác nhau đã hoàn thành",
    icon: CheckCircle2,
    value: (student) => `${student.completedExamCount} đề`,
    detail: (student) => `${student.attemptCount} lượt nộp hợp lệ`,
  },
  score: {
    title: "Điểm số nổi bật",
    description: "Điểm tốt nhất trung bình mỗi đề",
    icon: Award,
    value: (student) => `${(student.bestScoreAverage ?? 0).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}/10`,
    detail: (student) => `Đã hoàn thành ${student.completedExamCount} đề`,
  },
};

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(-2).map((part) => part[0] ?? "").join("").toUpperCase() || "HS";
}

function RankingRow({
  student,
  rank,
  board,
  current,
}: {
  student: ClassLeaderboardStudent;
  rank: number;
  board: BoardKey;
  current: boolean;
}) {
  const meta = BOARD_META[board];
  const medalClasses = rank === 1
    ? "bg-amber-300 text-amber-950"
    : rank === 2
      ? "bg-slate-300 text-slate-900"
      : rank === 3
        ? "bg-orange-300 text-orange-950"
        : "bg-gray-100 text-gray-700";

  return (
    <li className={`flex min-h-14 items-center gap-3 rounded-xl px-2.5 py-2 ${current ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-gray-50"}`}>
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums ${medalClasses}`} aria-label={`Hạng ${rank}`}>
        {rank}
      </span>
      <span className="relative hidden h-9 w-9 min-[380px]:flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-100 text-xs font-bold text-brand-800">
        {student.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={student.avatarUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
        ) : initials(student.fullName)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate text-[15px] font-bold leading-6 text-gray-900" title={student.fullName}>{student.fullName}</span>
          {current && <span className="shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">Em</span>}
        </span>
        <span className="block overflow-hidden text-ellipsis whitespace-nowrap text-[13px] leading-5 text-gray-600">{meta.detail(student)}</span>
      </span>
      <strong className="shrink-0 whitespace-nowrap text-right text-base font-bold tabular-nums text-gray-900">{meta.value(student)}</strong>
    </li>
  );
}

function RankingBoard({ board, data }: { board: BoardKey; data: ClassLeaderboardView }) {
  const [expanded, setExpanded] = useState(false);
  const meta = BOARD_META[board];
  const Icon = meta.icon;
  // Học sinh chỉ nhận ba bạn điểm cao nhất và chính mình từ máy chủ.
  const limited = board === "score" && Boolean(data.scoreBoard);
  const rows = useMemo(() => (board === "score" && data.scoreBoard) || rankStudents(data.students, board), [board, data.scoreBoard, data.students]);
  const viewerUnranked = data.viewerStudentId !== null && !rows.some((row) => row.student.studentId === data.viewerStudentId);
  const visible = expanded ? rows : rows.slice(0, 10);
  const currentIndex = data.viewerStudentId
    ? rows.findIndex((row) => row.student.studentId === data.viewerStudentId)
    : -1;
  const currentOutsideTop = !expanded && currentIndex >= 10 ? rows[currentIndex] : null;

  return (
    <article className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <header className="border-b border-gray-100 bg-gray-50 px-4 py-3 text-gray-900">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-extrabold leading-6">{meta.title}</h3>
            <p className="mt-0.5 text-sm leading-5 text-gray-600">{limited ? "Ba bạn dẫn đầu và vị trí của em" : meta.description}</p>
          </div>
          <span className="rounded-xl bg-white p-2 text-brand-700"><Icon className="h-4 w-4" /></span>
        </div>
      </header>
      {rows.length ? (
        <div className="p-2">
          <ol className="space-y-1">
            {visible.map(({ student, rank }) => (
              <RankingRow key={student.studentId} student={student} rank={rank} board={board} current={student.studentId === data.viewerStudentId} />
            ))}
          </ol>
          {currentOutsideTop && (
            <ol start={currentIndex + 1} className="mt-2 border-t border-dashed border-gray-200 pt-2">
              <RankingRow student={currentOutsideTop.student} rank={currentOutsideTop.rank} board={board} current />
            </ol>
          )}
          {viewerUnranked && <p className="mt-2 rounded-xl bg-brand-50 px-3 py-2.5 text-sm text-brand-900">Em chưa có hạng. Làm xong một bài thi của lớp là có tên ở đây.</p>}
          {rows.length > 10 && (
            <button type="button" onClick={() => setExpanded((value) => !value)} className="mt-2 min-h-11 w-full rounded-xl py-2 text-sm font-bold text-brand-700 hover:bg-brand-50">
              {expanded ? "Thu gọn còn 10 học sinh" : `Xem thêm ${rows.length - 10} học sinh`}
            </button>
          )}
        </div>
      ) : (
        <div className="px-5 py-9 text-center">
          <p className="text-sm font-bold text-gray-600">Chưa ai có hạng</p>
          <p className="mt-1 text-xs leading-5 text-gray-500">Làm xong một bài thi của lớp là có tên ở đây.</p>
        </div>
      )}
    </article>
  );
}

const BOARDS = [
  { id: "progress", label: "Tiến bộ của em" },
  { id: "completion", label: "Hoàn thành" },
  { id: "score", label: "Điểm cao" },
] as const;

const point = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** So với chính mình: điểm từng đề và đề gần nhất so với các đề trước. */
function MyProgress({ data }: { data: ClassLeaderboardView }) {
  const history = data.viewerHistory;
  const trend = personalTrend(history);
  if (history.length === 0) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white px-5 py-9 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><Sprout size={24} aria-hidden="true" /></span>
        <p className="mt-3 font-display text-lg font-extrabold text-gray-900">{data.assignedExamCount ? "Em chưa làm bài thi nào của lớp" : "Lớp chưa có bài thi"}</p>
        <p className="mx-auto mt-1 max-w-md text-base leading-7 text-gray-600">{data.assignedExamCount ? "Làm xong một bài là em thấy điểm của mình ở đây, từ bài thứ hai thì so được với lần trước." : "Khi giáo viên giao bài thi, điểm và tiến bộ của em sẽ hiện ở đây."}</p>
        {data.assignedExamCount > 0 && <button type="button" onClick={() => selectClassTab("exams")} className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-700 px-6 text-base font-bold text-white hover:bg-brand-800">Xem bài thi của lớp<ArrowRight size={18} aria-hidden="true" /></button>}
      </div>
    );
  }
  const headline = !trend ? "Đã có điểm đề đầu tiên. Làm thêm một đề để so sánh nhé."
    : trend.change > 0 ? `Đề gần nhất cao hơn các đề trước ${point(trend.change)} điểm.`
    : trend.change === 0 ? "Đề gần nhất bằng mức trung bình các đề trước."
    : `Đề gần nhất được ${point(trend.latest)}, trung bình các đề trước là ${point(trend.previousAverage)}. Xem lại câu sai rồi thử lại nhé.`;
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <h3 className="font-display text-lg font-extrabold leading-7 text-gray-900">{headline}</h3>
      <p className="mt-0.5 text-sm text-gray-500">Đã làm {history.length}/{data.assignedExamCount} đề của lớp. Chỉ mình em thấy phần này.</p>
      {history.length >= 3 && <div className="mt-4"><ScoreLine scores={history.slice(-8).map((item) => item.score)} label="Điểm từng đề, cũ đến mới" /></div>}
      <ol className="mt-4 space-y-3">
        {history.slice(-8).map((item, index, list) => (
          <li key={`${item.atMillis}-${index}`}>
            <p className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate font-medium text-gray-700">{item.title}</span><strong className="tabular-nums text-gray-900">{point(item.score)}</strong></p>
            <span aria-hidden="true" className="mt-1 block h-2 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full ${index === list.length - 1 ? "bg-amber-500" : "bg-brand-500"}`} style={{ width: `${item.score * 10}%` }} /></span>
          </li>
        ))}
      </ol>
    </article>
  );
}

export default function ClassLeaderboard({ classId }: { classId: string }) {
  const { user } = useAuth();
  const [data, setData] = useState<ClassLeaderboardView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [board, setBoard] = useState<typeof BOARDS[number]["id"] | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/leaderboard`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = await response.json() as ClassLeaderboardView & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "LOAD_FAILED");
      setData(payload);
    } catch (loadError) {
      console.error(loadError);
      setError("Không thể tải bảng xếp hạng. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }, [classId, user]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  // Học sinh mở ra thấy tiến bộ của mình trước; giáo viên không có phần này.
  const boards = data?.viewerStudentId ? BOARDS : BOARDS.filter((item) => item.id !== "progress");
  const active = board ?? boards[0].id;

  // Chưa bạn nào làm bài: bảng trống không giúp gì, chỉ giữ phần của em.
  const quiet = Boolean(data?.viewerStudentId) && data?.participatingStudentCount === 0;

  return (
    <section className="min-w-0 space-y-5" aria-labelledby="class-leaderboard-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="class-leaderboard-title" className="flex items-center gap-2 text-xl font-extrabold text-gray-900"><Trophy className="h-5 w-5 text-brand-700" /> Xếp hạng lớp</h2>
          <p className="mt-2 text-sm leading-6 text-gray-500">{data?.viewerStudentId === null ? "Chỉ xếp hạng học sinh đã làm ít nhất một bài thi của lớp." : "Xem mình tiến bộ ra sao và cả lớp đã làm được bao nhiêu."}</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} aria-label="Cập nhật bảng xếp hạng" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-brand-800 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /><span className="hidden sm:inline">Cập nhật</span>
        </button>
      </div>
      {data && !quiet && <p className="text-base leading-7 text-gray-700"><strong>{data.participatingStudentCount}/{data.studentCount}</strong> {data.viewerStudentId ? "bạn" : "học sinh"} đã làm ít nhất một trong {data.assignedExamCount} đề của lớp.</p>}
      {loading && !data ? <p role="status" className="py-12 text-center text-sm text-gray-500">Đang tổng hợp thành tích…</p>
        : error ? <p role="alert" className="rounded-xl bg-danger-50 p-4 text-sm text-danger-700">{error}</p>
        : data && quiet ? <MyProgress data={data} />
        : data ? <>
          <div role="radiogroup" aria-label="Tiêu chí xếp hạng" className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-gray-100 p-1">
            {boards.map((item) => (
              <button key={item.id} type="button" role="radio" aria-checked={active === item.id} onClick={() => setBoard(item.id)}
                className={`min-h-11 rounded-xl px-1.5 text-[13px] leading-4 sm:text-sm font-semibold transition ${active === item.id ? "bg-white text-brand-700 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}>
                {item.label}
              </button>
            ))}
          </div>
          {active === "progress" ? <MyProgress data={data} /> : <RankingBoard key={active} board={active} data={data} />}
        </> : null}
      {!quiet && <details className="text-sm leading-6 text-gray-600">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold text-gray-700">Cách tính xếp hạng</summary>
        <p>Mỗi đề chỉ tính một lần vào số bài hoàn thành. Điểm là trung bình kết quả cao nhất của từng đề. Em chưa làm bài nào thì chưa xếp hạng, bằng nhau thì cùng hạng. Bảng điểm chỉ hiện ba bạn dẫn đầu, điểm của em chỉ mình em và giáo viên thấy nếu em ngoài nhóm này. Chỉ tính bài thi được giao cho lớp.</p>
      </details>}
    </section>
  );
}
