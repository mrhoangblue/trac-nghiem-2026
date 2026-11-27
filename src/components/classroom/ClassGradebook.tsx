"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Download, Link2, Loader2, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import type { GradebookColumn, GradebookRow } from "@/utils/gradebook";

interface Payload { className: string; columns: GradebookColumn[]; rows: GradebookRow[] }

const fmt = (value: number | null) => value === null ? "" : value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Sổ điểm của lớp: học sinh × bài thi/bài tập, kèm trung bình thang 10 và xuất Excel. */
export default function ClassGradebook({ classId }: { classId: string }) {
  const { user } = useAuth();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [linkBusy, setLinkBusy] = useState<string | null>(null);
  const [linkNotice, setLinkNotice] = useState<{ studentId: string; text: string; url?: string } | null>(null);

  const parentLink = async (studentId: string, revoke: boolean) => {
    if (!user) return;
    setLinkBusy(studentId);
    setLinkNotice(null);
    try {
      const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/parent-links`, {
        method: revoke ? "DELETE" : "POST",
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ studentId }),
      });
      const payload = await response.json().catch(() => null) as { url?: string } | null;
      if (!response.ok) throw new Error("FAILED");
      if (revoke) { setLinkNotice({ studentId, text: "Đã thu hồi mọi link báo cáo của học sinh này." }); return; }
      let copied = false;
      try { await navigator.clipboard.writeText(payload?.url ?? ""); copied = true; } catch { /* trình duyệt chặn clipboard: hiện link để chép tay */ }
      setLinkNotice({ studentId, text: copied ? "Đã sao chép link (hiệu lực 90 ngày, link cũ đã bị thu hồi). Gửi cho phụ huynh qua Zalo." : "Link báo cáo (hiệu lực 90 ngày, link cũ đã bị thu hồi):", url: copied ? undefined : payload?.url });
    } catch {
      setLinkNotice({ studentId, text: "Không tạo được link. Thử lại sau." });
    } finally {
      setLinkBusy(null);
    }
  };

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const response = await fetch(`/api/classes/${encodeURIComponent(classId)}/gradebook`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: "no-store" });
      const payload = await response.json().catch(() => null) as Payload | null;
      if (!response.ok || !payload) throw new Error("LOAD_FAILED");
      setData(payload);
      setError("");
    } catch {
      setError("Không tải được sổ điểm. Thử tải lại trang.");
    }
  }, [classId, user]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const exportExcel = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const { default: writeExcelFile } = await import("write-excel-file/universal");
      const header = ["STT", "Họ và tên", "Email", ...data.columns.map((column) => `${column.title}${column.kind === "assignment" ? ` (/${column.max})` : ""}`), "Trung bình (thang 10)"]
        .map((value) => ({ value, fontWeight: "bold" as const }));
      const body = data.rows.map((row, index) => [
        index + 1, row.name, row.email,
        ...row.cells.map((cell) => cell.state === "scored" ? cell.score : cell.state === "pending" ? "Chờ chấm" : ""),
        row.average ?? "",
      ].map((value) => typeof value === "number" ? value : String(value)));
      const blob = await writeExcelFile([header, ...body], {
        sheet: "Sổ điểm",
        columns: [5, 26, 28, ...data.columns.map(() => 16), 18].map((width) => ({ width })),
      }).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `so-diem-${data.className}.xlsx`.replace(/\s+/g, "_");
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  if (error) return <p role="alert" className="rounded-2xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-700">{error}</p>;
  if (!data) return <p role="status" className="flex items-center justify-center py-16 text-sm text-gray-500"><Loader2 size={18} className="mr-2 animate-spin" aria-hidden="true" />Đang tải sổ điểm…</p>;

  return (
    <section className="space-y-4" aria-labelledby="gradebook-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-700">Toàn lớp</p>
          <h2 id="gradebook-title" className="mt-1 text-2xl font-extrabold text-gray-900">Sổ điểm</h2>
          <p className="mt-1 text-sm text-gray-500">Bài thi lấy điểm cao nhất đã công bố. Trung bình quy về thang 10, chỉ tính các bài đã có điểm.</p>
        </div>
        <button type="button" onClick={() => void exportExcel()} disabled={exporting || data.rows.length === 0} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 hover:border-brand-300 hover:text-brand-700 disabled:opacity-50">
          {exporting ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}Xuất Excel
        </button>
      </div>

      {linkNotice && (
        <p role="status" className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
          <b>{data.rows.find((row) => row.studentId === linkNotice.studentId)?.name}:</b> {linkNotice.text}
          {linkNotice.url && <input readOnly value={linkNotice.url} onFocus={(event) => event.currentTarget.select()} className="mt-2 w-full rounded-lg border border-brand-200 bg-white px-3 py-2 text-xs" />}
        </p>
      )}
      {data.rows.length === 0 || data.columns.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center text-sm text-gray-500">{data.rows.length === 0 ? "Lớp chưa có học sinh." : "Lớp chưa có bài thi hay bài tập nào."}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
          <table className="w-full min-w-max border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-xs font-bold text-gray-600">
                <th scope="col" className="sticky left-0 z-10 bg-gray-50 px-3 py-3">Học sinh</th>
                {data.columns.map((column) => (
                  <th key={column.id} scope="col" className="max-w-40 px-3 py-3 align-bottom">
                    <span className="line-clamp-2">{column.title}</span>
                    <span className={`mt-1 inline-block rounded-full px-1.5 py-0.5 text-[10px] ${column.kind === "exam" ? "bg-brand-50 text-brand-700" : "bg-violet-50 text-violet-700"}`}>{column.kind === "exam" ? "Bài thi" : `Bài tập /${fmt(column.max)}`}</span>
                  </th>
                ))}
                <th scope="col" className="px-3 py-3">TB (10)</th>
                <th scope="col" className="px-3 py-3">Phụ huynh</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.studentId} className="border-t border-gray-100">
                  <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2.5 text-left font-semibold text-gray-900"><span className="block max-w-44 truncate">{row.name}</span></th>
                  {row.cells.map((cell, index) => (
                    <td key={data.columns[index].id} className="px-3 py-2.5 tabular-nums">
                      {cell.state === "scored" ? <b className="text-gray-900">{fmt(cell.score)}</b> : cell.state === "pending" ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">Chờ chấm</span> : <span className="text-gray-300">—</span>}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 font-display font-extrabold tabular-nums text-brand-700">{fmt(row.average)}</td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-1">
                      <button type="button" disabled={linkBusy === row.studentId} onClick={() => void parentLink(row.studentId, false)} aria-label={`Tạo link báo cáo cho phụ huynh của ${row.name}`} title="Tạo và sao chép link báo cáo cho phụ huynh" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 text-xs font-semibold text-gray-700 hover:border-brand-300 hover:text-brand-700 disabled:opacity-50">
                        {linkBusy === row.studentId ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : linkNotice?.studentId === row.studentId && !linkNotice.url && linkNotice.text.startsWith("Đã sao") ? <Check size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}Link
                      </button>
                      <button type="button" disabled={linkBusy === row.studentId} onClick={() => void parentLink(row.studentId, true)} aria-label={`Thu hồi link báo cáo của ${row.name}`} title="Thu hồi link" className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 hover:bg-danger-50 hover:text-danger-600 disabled:opacity-50"><Trash2 size={14} aria-hidden="true" /></button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
