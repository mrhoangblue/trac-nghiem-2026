"use client";

import { useState } from "react";
import { ChevronDown, FileDown, Loader2, Printer } from "lucide-react";
import { inputClass } from "@/components/exam-editor/EditorKit";
import { fetchWithAuth, type StudentRow } from "@/components/classroom/ClassStudents";
import { useAuth } from "@/lib/AuthContext";

interface ScoreRow {
  stt: number;
  number: string;
  fullName: string;
  email: string;
  school: string;
  p1: number | string;
  p2: number | string;
  p3: number | string;
  p4: number | string;
  total: number | string;
  submittedAt: string;
}

interface SubmissionData {
  p1: number;
  p2: number;
  p3: number;
  p4: number;
  total: number;
  submittedAt: Date;
}

interface ExamSubmissionResponse {
  submissions?: Array<{
    id: string;
    studentEmail: string;
    submittedAtMillis: number | null;
    gradingStatus?: "pending" | "graded" | null;
    scores?: { p1?: number; p2?: number; p3?: number; p4?: number | null; total?: number };
  }>;
  error?: string;
}

/** Điểm từng phần của một đề cho cả lớp, tải về CSV, Excel hoặc in. */
export default function ClassScoreExport({ className: classTitle, students, exams }: { className: string; students: StudentRow[]; exams: Array<{ id: string; title: string }> }) {
  const { user } = useAuth();
  const [selectedExamId, setSelectedExamId] = useState("");
  const [scoreRows, setScoreRows] = useState<ScoreRow[] | null>(null);
  const [loadingScores, setLoadingScores] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"csv" | "xlsx" | "pdf" | null>(null);
  const [error, setError] = useState("");

  const handleLoadScores = async () => {
    if (!selectedExamId || !user) return;
    setLoadingScores(true);
    setScoreRows(null);
    setError("");
    try {
      const studentEmails = new Set(students.map((student) => student.email.trim().toLowerCase()).filter(Boolean));
      const allSubmissions: Record<string, SubmissionData> = {};

      const response = await fetchWithAuth(
        user,
        `/api/exams/${encodeURIComponent(selectedExamId)}/submissions`,
        { cache: "no-store" },
      );
      const payload = await response.json().catch(() => null) as ExamSubmissionResponse | null;
      if (!response.ok) {
        throw new Error(payload?.error ?? "SUBMISSIONS_LOAD_FAILED");
      }
      for (const submission of payload?.submissions ?? []) {
        const email = String(submission.studentEmail ?? "").trim().toLowerCase();
        if (!studentEmails.has(email) || submission.gradingStatus === "pending") continue;
        const scores = submission.scores ?? {};
        const existing = allSubmissions[email];
        const submittedAt = submission.submittedAtMillis
          ? new Date(submission.submittedAtMillis)
          : new Date(0);
        if (!existing || (scores.total ?? 0) > existing.total) {
          allSubmissions[email] = {
            p1: scores.p1 ?? 0,
            p2: scores.p2 ?? 0,
            p3: scores.p3 ?? 0,
            p4: scores.p4 ?? 0,
            total: scores.total ?? 0,
            submittedAt,
          };
        }
      }

      const rows: ScoreRow[] = students.map((s, idx) => {
        const sub = allSubmissions[s.email.trim().toLowerCase()];
        return {
          stt: s.roll ?? idx + 1,
          number: s.number ?? "",
          fullName: s.fullName,
          email: s.email,
          school: s.school ?? "",
          p1: sub ? sub.p1 : "—",
          p2: sub ? sub.p2 : "—",
          p3: sub ? sub.p3 : "—",
          p4: sub ? sub.p4 : "—",
          total: sub ? sub.total : "—",
          submittedAt: sub ? sub.submittedAt.toLocaleString("vi-VN") : "Chưa làm",
        };
      });

      setScoreRows(rows);
    } catch (err) {
      console.error("[handleLoadScores]", err);
      setError("Chưa tải được điểm. Thử lại nhé.");
    } finally {
      setLoadingScores(false);
    }
  };

  const getExamTitle = () =>
    exams.find((e) => e.id === selectedExamId)?.title ?? selectedExamId;

  const csvCell = (v: string | number): string => {
    const s = String(v);
    return s.includes(",") || s.includes('"') || s.includes("\n")
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };

  const exportCSV = () => {
    if (!scoreRows) return;
    setExportingFormat("csv");
    try {
      const HEADERS = ["STT", "SBD", "Họ và tên", "Email", "Trường", "Phần I", "Phần II", "Phần III", "Phần IV", "Tổng", "Nộp lúc"];
      const lines = [
        HEADERS.map(csvCell).join(","),
        ...scoreRows.map((r) =>
          [r.stt, r.number, r.fullName, r.email, r.school, r.p1, r.p2, r.p3, r.p4, r.total, r.submittedAt]
            .map(csvCell).join(",")
        ),
      ];
      const csvContent = "﻿" + lines.join("\n"); // UTF-8 BOM for Excel
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bang-diem-${classTitle}-${getExamTitle()}.csv`.replace(/\s+/g, "_");
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingFormat(null);
    }
  };

  const exportXLSX = async () => {
    if (!scoreRows) return;
    setExportingFormat("xlsx");
    try {
      // Thư viện chỉ ghi file, không đọc file người dùng tải lên.
      const { default: writeExcelFile } = await import("write-excel-file/universal");
      const header = ["STT", "SBD", "Họ và tên", "Email", "Trường", "Phần I", "Phần II", "Phần III", "Phần IV", "Tổng", "Nộp lúc"]
        .map((value) => ({ value, fontWeight: "bold" as const }));
      const data = [
        header,
        ...scoreRows.map((r) => [r.stt, r.number, r.fullName, r.email, r.school, r.p1, r.p2, r.p3, r.p4, r.total, r.submittedAt]
          .map((value) => (typeof value === "number" ? value : String(value ?? "")))),
      ];
      const blob = await writeExcelFile(data, {
        sheet: "Bảng điểm",
        columns: [5, 10, 25, 28, 22, 8, 8, 8, 8, 8, 20].map((width) => ({ width })),
      }).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bang-diem-${classTitle}-${getExamTitle()}.xlsx`.replace(/\s+/g, "_");
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingFormat(null);
    }
  };

  const printPDF = () => {
    if (!scoreRows) return;
    setExportingFormat("pdf");
    // Tên, trường, email do học sinh tự nhập; cửa sổ in cùng origin với trang này nên phải escape.
    const esc = (value: unknown) => String(value ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    const examTitle = esc(getExamTitle());
    const className = esc(classTitle);
    const rows = scoreRows.map((r) => `<tr>
      <td>${esc(r.stt)}</td><td>${esc(r.number)}</td><td>${esc(r.fullName)}</td><td>${esc(r.email)}</td><td>${esc(r.school)}</td>
      <td>${esc(r.p1)}</td><td>${esc(r.p2)}</td><td>${esc(r.p3)}</td><td>${esc(r.p4)}</td>
      <td><strong>${esc(r.total)}</strong></td><td>${esc(r.submittedAt)}</td>
    </tr>`).join("");

    const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"/>
<title>Bảng điểm — ${className}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;margin:20px}
  h2{margin-bottom:4px} p.sub{color:#555;margin-bottom:16px;font-size:11px}
  table{border-collapse:collapse;width:100%}
  th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}
  th{background:#f0f4ff;font-weight:bold}
  tr:nth-child(even){background:#f9f9f9}
  @media print{body{margin:0}}
</style></head><body>
<h2>Bảng điểm lớp: ${className}</h2>
<p class="sub">Đề thi: ${examTitle} &nbsp;|&nbsp; Xuất lúc: ${new Date().toLocaleString("vi-VN")}</p>
<table><thead><tr>
  <th>STT</th><th>SBD</th><th>Họ và tên</th><th>Email</th><th>Trường</th>
  <th>Phần I</th><th>Phần II</th><th>Phần III</th><th>Phần IV</th><th>Tổng</th><th>Nộp lúc</th>
</tr></thead><tbody>${rows}</tbody></table>
</body></html>`;

    const win = window.open("", "_blank");
    if (!win) { setExportingFormat(null); return; }
    win.document.write(html);
    win.document.close();
    win.print();
    setExportingFormat(null);
  };

  const done = scoreRows?.filter((row) => row.total !== "—").length ?? 0;
  const formats = [
    { key: "xlsx" as const, label: "Excel", icon: FileDown, run: () => void exportXLSX() },
    { key: "csv" as const, label: "CSV", icon: FileDown, run: exportCSV },
    { key: "pdf" as const, label: "In / PDF", icon: Printer, run: printPDF },
  ];

  return (
    <details className="group rounded-2xl border border-gray-200 bg-white">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden">
        <span className="py-2"><span className="block text-[15px] font-bold text-gray-900">Điểm từng phần của một đề</span><span className="block text-sm text-gray-600">Xem Phần I đến IV, tải Excel, CSV hoặc in</span></span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-gray-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-gray-100 p-4">
        {exams.length === 0 ? <p className="text-sm text-gray-600">Thầy cô chưa có đề thi nào.</p> : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <select aria-label="Chọn đề thi" value={selectedExamId} onChange={(event) => { setSelectedExamId(event.target.value); setScoreRows(null); }} className={`${inputClass} h-11 min-w-0 flex-1`}>
              <option value="">Chọn đề thi…</option>
              {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}</option>)}
            </select>
            <button type="button" onClick={() => void handleLoadScores()} disabled={!selectedExamId || loadingScores || students.length === 0} className="edu-btn inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white disabled:opacity-50">{loadingScores && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}Xem điểm</button>
          </div>
        )}
        {error && <p role="alert" className="text-sm font-semibold text-danger-700">{error}</p>}
        {scoreRows && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-gray-700">{done}/{scoreRows.length} em đã làm</p>
              <div className="flex flex-wrap gap-2">
                {formats.map(({ key, label, icon: Icon, run }) => <button key={key} type="button" onClick={run} disabled={exportingFormat !== null} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-gray-200 px-3.5 text-sm font-semibold text-gray-700 hover:border-brand-300 hover:text-brand-700 disabled:opacity-50">{exportingFormat === key ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Icon size={16} aria-hidden="true" />}{label}</button>)}
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-gray-200">
              <table className="w-full min-w-max text-sm">
                <thead><tr className="bg-gray-50 text-xs font-bold text-gray-700">
                  <th scope="col" className="sticky left-0 bg-gray-50 px-3 py-2.5 text-left">Học sinh</th>
                  {["Phần I", "Phần II", "Phần III", "Phần IV", "Tổng"].map((label) => <th key={label} scope="col" className="px-3 py-2.5 text-center">{label}</th>)}
                  <th scope="col" className="px-3 py-2.5 text-left">Nộp lúc</th>
                </tr></thead>
                <tbody className="divide-y divide-gray-100 tabular-nums">
                  {scoreRows.map((row) => (
                    <tr key={row.email || row.stt}>
                      <th scope="row" className="sticky left-0 bg-white px-3 py-2.5 text-left font-semibold text-gray-900"><span className="block max-w-36 truncate sm:max-w-56">{row.fullName}</span></th>
                      {[row.p1, row.p2, row.p3, row.p4].map((value, index) => <td key={index} className="px-3 py-2.5 text-center text-gray-700">{value}</td>)}
                      <td className="px-3 py-2.5 text-center font-bold text-gray-900">{row.total}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-gray-600">{row.submittedAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
