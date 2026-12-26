"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2, MessageSquareText } from "lucide-react";
import StateIcon from "@/components/StateIcon";
import EssayAnnotator from "@/components/essay/EssayAnnotator";
import { useEssayPages } from "@/components/essay/useEssayPages";
import { useAuth } from "@/lib/AuthContext";
import type { EssayAnnotations, EssayFileView } from "@/utils/essayTypes";

const MathText = dynamic(() => import("@/components/MathText"));

interface Payload {
  assignment: { title: string; maxScore: number };
  current: {
    files: EssayFileView[];
    submittedAt: string | null;
    grade: { score: number; comment: string; gradedAt: string | null; byAi?: boolean } | null;
    annotations: EssayAnnotations | null;
  } | null;
}

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

export default function StudentAssignmentResultPage() {
  const { classId, assignmentId } = useParams<{ classId: string; assignmentId: string }>();
  const { user, loading: authLoading } = useAuth();
  const [state, setState] = useState<{ data: Payload | null; error: string; done: boolean }>({ data: null, error: "", done: false });
  const { pages, loading: pagesLoading } = useEssayPages(state.data?.current?.files ?? null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignmentId)}/grading`, {
          headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: "no-store",
        });
        const payload = await response.json().catch(() => null) as Payload | null;
        if (cancelled) return;
        setState(response.ok && payload ? { data: payload, error: "", done: true } : { data: null, error: response.status === 403 ? "Em không thuộc lớp học này." : "Không tải được bài tập.", done: true });
      } catch {
        if (!cancelled) setState({ data: null, error: "Không tải được bài tập. Kiểm tra mạng rồi thử lại.", done: true });
      }
    })();
    return () => { cancelled = true; };
  }, [assignmentId, classId, user]);

  const back = <Link href={`/student/classes/${classId}?tab=assignments&bai=${assignmentId}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50"><ArrowLeft size={16} aria-hidden="true" />Về lớp học</Link>;

  if (authLoading || (user && !state.done)) {
    return <p role="status" className="flex items-center justify-center py-24 text-sm text-gray-500"><Loader2 size={18} className="mr-2 animate-spin" aria-hidden="true" />Đang tải bài tập…</p>;
  }
  if (!user || state.error || !state.data) {
    return <div className="mx-auto max-w-md px-4 py-24 text-center"><StateIcon icon={user ? "alert" : "lock"} /><p className="mb-6 mt-4 font-semibold text-gray-800">{user ? state.error : "Em cần đăng nhập để xem bài đã chấm."}</p>{back}</div>;
  }

  const { assignment, current } = state.data;
  return (
    <div className="workspace-page mx-auto w-full max-w-4xl px-4 py-8">
      {back}
      <h1 className="mt-5 font-display text-2xl font-extrabold text-gray-900">{assignment.title}</h1>
      {!current ? (
        <div className="mt-6 rounded-2xl border border-gray-200 bg-white px-5 py-10 text-center">
          <p className="text-gray-600">Em chưa nộp bài tập này.</p>
          <Link href={`/student/classes/${classId}?tab=assignments`} className="edu-btn mt-5 inline-flex min-h-11 items-center rounded-xl px-5 text-sm font-semibold text-white">Mở phần nộp bài</Link>
        </div>
      ) : (
        <>
          {current.grade ? (
            <div className="mt-5 rounded-3xl border border-violet-200 bg-violet-50/70 p-5">
              <p className="font-display text-4xl font-extrabold tabular-nums text-violet-800">{fmt(current.grade.score)}<span className="text-lg font-bold text-violet-500"> / {fmt(assignment.maxScore)}</span></p>
              {current.grade.comment && <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-violet-950"><MessageSquareText size={17} className="mt-1 shrink-0" aria-hidden="true" /><span><b>{current.grade.byAi ? "Nhận xét của AI:" : "Nhận xét của giáo viên:"}</b> <MathText text={current.grade.comment} /></span></p>}
              {current.grade.byAi && <p className="mt-3 text-xs leading-5 text-violet-900">Bài do AI chấm theo hướng dẫn của giáo viên. Nếu thấy chưa đúng, em nhắn giáo viên xem lại nhé.</p>}
            </div>
          ) : (
            <p className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">Giáo viên chưa công bố điểm cho bài này. Em sẽ nhận thông báo khi có điểm.</p>
          )}
          <section aria-label="Bài làm của em" className="mt-5 rounded-3xl bg-gray-100/80 px-2 pb-6 sm:px-5">
            {pagesLoading ? (
              <p role="status" className="flex items-center justify-center py-16 text-sm text-gray-500"><Loader2 size={17} className="mr-2 animate-spin" aria-hidden="true" />Đang mở bài làm…</p>
            ) : pages.length ? (
              <EssayAnnotator pages={pages} annotations={current.annotations ?? {}} readOnly />
            ) : (
              <ul className="space-y-2 py-10 text-center text-sm">{current.files.map((file) => <li key={file.key}><a href={file.url} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">{file.name}</a></li>)}</ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
