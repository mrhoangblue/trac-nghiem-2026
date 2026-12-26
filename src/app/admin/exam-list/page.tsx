"use client";

import { Suspense, useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import AdminGuard from "@/components/AdminGuard";
import ExamShareDialog from "@/components/ExamShareDialog";
import { useAuth } from "@/lib/AuthContext";
import { authedFetch, fetchExamSubmissionCounts } from "@/lib/staffApi";
import { foldText } from "@/utils/examResultStats";
import type { StaffExamRow } from "@/utils/staffExamRow";
import StateIcon from "@/components/StateIcon";
import { BarChart3, Copy, Eye, Pencil, PenLine, Plus, RefreshCw, Share2, Trash2 } from "lucide-react";
import ActionMenu from "@/components/ActionMenu";
import FormDialog from "@/components/FormDialog";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ExamRow extends StaffExamRow {
  submissionCount: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="relative w-12 h-12">
        <div className="absolute inset-0 rounded-full border-4 border-brand-100" />
        <div className="absolute inset-0 rounded-full border-4 border-brand-500 border-t-transparent animate-spin" />
      </div>
      <p className="text-gray-500 text-sm animate-pulse">Đang tải danh sách bài thi…</p>
    </div>
  );
}

function formatDate(ts: number | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("vi-VN", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

// ── Main content (reads ?tab= search param) ───────────────────────────────────

function ExamListContent() {
  const { user, isMod, isAdmin, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab"); // "mine" | "shared" | null

  const [exams, setExams] = useState<ExamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ExamRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
  /** Số bài tự luận chờ chấm của từng đề (chỉ có với đề của mình). */
  const [pendingByExam, setPendingByExam] = useState<Record<string, number>>({});
  const [sharingExam, setSharingExam] = useState<ExamRow | null>(null);

  const userEmail = user?.email ?? "";

  const fetchExams = useCallback(async () => {
    if (authLoading) return;
    setLoading(true);
    setLoadError(false);
    try {
      const scope = isAdmin ? "all" : tab === "shared" ? "shared" : "own";
      const response = isAdmin || (isMod && userEmail) ? await authedFetch(`/api/exams/mine?scope=${scope}`) : null;
      if (response && !response.ok) throw new Error("LOAD_FAILED");
      const list = response ? (await response.json() as { exams: StaffExamRow[] }).exams : [];
      // Số lượt làm lấy qua API; đề của giáo viên khác (tab chia sẻ) không có số liệu.
      const counts = await fetchExamSubmissionCounts(list.map((exam) => exam.id));
      const rows: ExamRow[] = list.map((exam) => ({ ...exam, submissionCount: counts[exam.id] ?? 0 }));
      setExams(rows);
      // Số bài chờ chấm tải sau, không chặn danh sách.
      void authedFetch("/api/staff/overview")
        .then((response) => (response.ok ? response.json() : null))
        .then((payload: { perExam?: Record<string, { pendingEssays?: number }> } | null) => {
          setPendingByExam(Object.fromEntries(Object.entries(payload?.perExam ?? {}).map(([examId, item]) => [examId, item.pendingEssays ?? 0])));
        })
        .catch(() => { /* thiếu số chờ chấm thì chỉ mất bộ lọc đó */ });
    } catch (err) {
      console.error("Lỗi tải danh sách:", err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [tab, isAdmin, isMod, userEmail, authLoading]);

  useEffect(() => {
    queueMicrotask(() => void fetchExams());
  }, [fetchExams]);

  const handleDelete = async (examId: string) => {
    setDeleteError(null);
    setDeleting(examId);
    try {
      const token = await user?.getIdToken();
      if (!token) throw new Error("Phiên đăng nhập đã hết hạn.");
      const response = await fetch(`/api/exams/${encodeURIComponent(examId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Không thể xóa bài thi.");
      setExams((prev) => prev.filter((e) => e.id !== examId));
      setPendingDelete(null);
    } catch (err) {
      console.error(err);
      setDeleteError("Chưa xóa được. Thử lại nhé.");
    } finally {
      setDeleting(null);
    }
  };

  // ── Tab filtering ─────────────────────────────────────────────────────────
  let tabFiltered = exams;
  if (isMod && !isAdmin) {
    if (!tab || tab === "mine") {
      // Own original exams (not cloned from shared)
      tabFiltered = exams.filter(
        (e) => e.authorEmail === userEmail && !e.isClonedFromShared
      );
    } else if (tab === "shared") {
      // Others' shared exams + own cloned shared exams
      tabFiltered = exams.filter(
        (e) =>
          (e.isShared && e.authorEmail !== userEmail) ||
          (e.isClonedFromShared && e.authorEmail === userEmail)
      );
    }
  }

  const gradeOptions = Array.from(new Set(tabFiltered.map((e) => e.gradeLevel).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
  const typeOptions = Array.from(new Set(tabFiltered.map((e) => e.examType).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, "vi"));
  const pendingTotal = tabFiltered.filter((e) => (pendingByExam[e.id] ?? 0) > 0).length;
  const filtered = tabFiltered.filter((e) =>
    foldText(e.title).includes(foldText(search.trim()))
    && (!gradeFilter || e.gradeLevel === gradeFilter)
    && (!typeFilter || e.examType === typeFilter)
    && (!pendingOnly || (pendingByExam[e.id] ?? 0) > 0)
  );
  const filtering = Boolean(search.trim() || gradeFilter || typeFilter || pendingOnly);

  // Can a mod edit this exam?
  const canEdit = (exam: ExamRow) => {
    if (isAdmin) return exam.hasSource;
    if (isMod) return exam.hasSource && (exam.authorEmail === userEmail || exam.isShared);
    return false;
  };

  // Can a mod delete this exam?
  const canDelete = (exam: ExamRow) => {
    if (isAdmin) return true;
    return exam.authorEmail === userEmail;
  };

  // ── Tab titles ────────────────────────────────────────────────────────────
  let listTitle = "Tất cả đề thi";
  if (isMod && !isAdmin) {
    if (!tab || tab === "mine") listTitle = "Đề của tôi";
    else if (tab === "shared") listTitle = "Đề được chia sẻ";
  }

  return (
    <div className="workspace-page mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">
      {/* Header */}
      <div className="workspace-header mb-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-gray-900 sm:text-3xl">{listTitle}</h1>
          
        </div>
        <div className="flex gap-3">
          {isAdmin && (
            <Link
              href="/admin/dashboard"
              className="inline-flex items-center gap-2 border border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-300 font-semibold py-2.5 px-5 rounded-xl transition-all text-sm"
            >
              ← Dashboard
            </Link>
          )}
          <Link
            href="/admin/create-exam"
            className="edu-btn inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white"
          >
            <Plus size={17} aria-hidden="true" />Tạo đề
          </Link>
        </div>
      </div>

      {/* Mod tab switcher */}
      {isMod && !isAdmin && (
        <div className="flex gap-1 bg-gray-100 rounded-2xl p-1 mb-6 max-w-xs">
          {[
            { label: "Đề của tôi", value: "mine" },
            { label: "Chia sẻ", value: "shared" },
          ].map((t) => (
            <Link
              key={t.value}
              href={`/admin/exam-list?tab=${t.value}`}
              className={`flex min-h-11 flex-1 items-center justify-center rounded-xl text-center text-sm font-semibold transition-all ${
                (!tab && t.value === "mine") || tab === t.value
                  ? "bg-white shadow text-brand-700"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </div>
      )}

      {/* Tìm và lọc */}
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center">
        <input
          type="search"
          placeholder="Tìm kiếm tên đề thi…"
          aria-label="Tìm kiếm tên đề thi"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-md p-3 border-2 border-gray-200 rounded-xl text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-500/10 outline-none transition-all"
        />
        <div className="flex items-center gap-2">
          {gradeOptions.length > 1 && (
            <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} aria-label="Lọc theo khối" className="min-w-0 flex-1 sm:flex-none rounded-xl border-2 border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold text-gray-700 outline-none focus:border-brand-400">
              <option value="">Mọi khối</option>
              {gradeOptions.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          )}
          {typeOptions.length > 1 && (
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Lọc theo loại đề" className="min-w-0 flex-1 sm:flex-none max-w-56 rounded-xl border-2 border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold text-gray-700 outline-none focus:border-brand-400">
              <option value="">Mọi loại đề</option>
              {typeOptions.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          )}
          {pendingTotal > 0 && (
            <button
              type="button"
              onClick={() => setPendingOnly((value) => !value)}
              aria-pressed={pendingOnly}
              className={`rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition ${pendingOnly ? "border-violet-500 bg-violet-600 text-white" : "border-violet-200 bg-violet-50 text-violet-700 hover:border-violet-400"}`}
            >
              Còn bài chờ chấm ({pendingTotal})
            </button>
          )}
          {filtering && (
            <button type="button" onClick={() => { setSearch(""); setGradeFilter(""); setTypeFilter(""); setPendingOnly(false); }} className="px-2 py-2.5 text-sm font-semibold text-gray-500 hover:text-brand-700">
              Bỏ lọc
            </button>
          )}
        </div>
      </div>

      <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-gray-700">{loading ? "Đang tải…" : `${filtered.length} đề thi`}</h2>
        {!loading && <button type="button" onClick={() => void fetchExams()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-gray-600 hover:bg-white hover:text-brand-700"><RefreshCw size={15} aria-hidden="true" />Làm mới</button>}
      </div>
      {loadError && !loading && <p role="alert" className="mb-3 rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-700">Chưa tải được danh sách đề. Bấm Làm mới để thử lại.</p>}

      {loading ? <Spinner /> : filtered.length === 0 ? (!loadError &&
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center text-sm text-gray-600">
          <StateIcon icon="inbox" />
          <p>{filtering ? "Không có đề thi nào khớp bộ lọc." : "Chưa có đề thi nào."}</p>
        </div>
      ) : (
        <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {filtered.map((exam) => {
            const parts = [["TN", exam.part1Count], ["Đ/S", exam.part2Count], ["TLN", exam.part3Count], ["TL", exam.part4Count]].filter(([, count]) => Number(count) > 0);
            const pending = pendingByExam[exam.id] ?? 0;
            const own = exam.authorEmail === userEmail;
            const tags = [exam.isShared && "Đang chia sẻ", exam.isClonedFromShared && "Bản sao", !exam.hasSource && "Đề cũ, không sửa được"].filter(Boolean);
            return (
              <li key={exam.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3 pl-4 pr-1.5 sm:flex-nowrap sm:pl-5">
                <div className="min-w-0 flex-1 basis-full pr-2 sm:basis-0">
                  <Link href={`/admin/exam/${exam.id}/review`} target="_blank" className="line-clamp-2 text-[15px] font-bold leading-6 text-gray-900 hover:text-brand-700">{exam.title}</Link>
                  <p className="mt-0.5 text-sm leading-6 text-gray-600">
                    {[exam.gradeLevel, exam.examType, parts.map(([label, count]) => `${count} ${label}`).join(" + ") || `${exam.questionCount} câu`, exam.maxRetries === 0 ? "làm không giới hạn" : `làm ${exam.maxRetries} lần`].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-xs leading-5 text-gray-500">{formatDate(exam.createdAt)}{tags.length > 0 && ` · ${tags.join(" · ")}`}{isAdmin && exam.authorEmail && ` · ${exam.authorEmail}`}</p>
                </div>
                {pending > 0 && <Link href={`/admin/grade/${exam.id}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-50 px-3 text-sm font-semibold text-violet-800 hover:bg-violet-100"><PenLine size={15} aria-hidden="true" />Chấm {pending} bài</Link>}
                <Link href={`/admin/exam/${exam.id}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-gray-700 hover:border-brand-300 hover:text-brand-700"><BarChart3 size={16} aria-hidden="true" />{exam.submissionCount} bài nộp</Link>
                {canEdit(exam) && <Link href={`/admin/edit-exam/${exam.id}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-gray-700 hover:border-brand-300 hover:text-brand-700">{own ? <Pencil size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}{own ? "Sửa" : "Nhân bản"}</Link>}
                <span className="ml-auto sm:ml-0"><ActionMenu label={`Thao tác khác với ${exam.title}`} items={[
                  { label: "Xem đề", icon: Eye, href: `/admin/exam/${exam.id}/review`, newTab: true },
                  { label: "Chia sẻ link, mã QR", icon: Share2, onSelect: () => setSharingExam(exam) },
                  ...(canDelete(exam) ? [{ label: "Xóa đề", icon: Trash2, danger: true, onSelect: () => { setDeleteError(null); setPendingDelete(exam); } }] : []),
                ]} /></span>
              </li>
            );
          })}
        </ul>
      )}
      {pendingDelete && (
        <FormDialog title="Xóa đề thi này?" size="sm" danger submitLabel="Xóa vĩnh viễn" busyLabel="Đang xóa…" busy={deleting !== null} error={deleteError} onClose={() => setPendingDelete(null)} onSubmit={() => void handleDelete(pendingDelete.id)}>
          <p className="text-sm leading-6 text-gray-700"><b>{pendingDelete.title}</b> sẽ mất hẳn, không lấy lại được.{pendingDelete.submissionCount > 0 && ` Đề đang có ${pendingDelete.submissionCount} bài nộp của học sinh.`}</p>
        </FormDialog>
      )}
      {sharingExam && (
        <ExamShareDialog
          examId={sharingExam.id}
          examTitle={sharingExam.title}
          onClose={() => setSharingExam(null)}
        />
      )}
    </div>
  );
}

// ── Page (wrap in AdminGuard + Suspense for useSearchParams) ──────────────────

export default function ExamListPage() {
  return (
    <AdminGuard>
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center py-24">
            <div className="relative w-12 h-12">
              <div className="absolute inset-0 rounded-full border-4 border-brand-100" />
              <div className="absolute inset-0 rounded-full border-4 border-brand-500 border-t-transparent animate-spin" />
            </div>
          </div>
        }
      >
        <ExamListContent />
      </Suspense>
    </AdminGuard>
  );
}
