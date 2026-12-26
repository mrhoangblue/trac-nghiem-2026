import Link from "next/link";
import { ArrowRight, LockKeyhole } from "lucide-react";
import MathCover from "@/components/MathCover";
import type { CatalogExam } from "@/lib/useExamCatalog";

const GRADE_LABEL: Record<string, string> = { "Thi Thử TN THPT": "Thi thử TN" };

/** Một đề trong kho: gọn để điện thoại thấy được nhiều đề một lúc. Cả thẻ là một nút bấm. */
export default function ExamRow({ exam }: { exam: CatalogExam }) {
  const done = Boolean(exam.submissionId);
  const locked = !done && (exam.status === "closed" || exam.status === "upcoming");
  // Còn lượt thì vào bìa đề: ở đó có cả điểm lần trước, "Xem lại" và nút bắt đầu.
  const action = done && exam.canRetake ? { href: `/quiz/${exam.id}`, label: "Làm lại" } : done ? { href: `/student/review/${exam.submissionId}`, label: "Xem lại" } : { href: `/quiz/${exam.id}`, label: "Làm bài" };
  const body = (
    <>
      {/* Cùng hình với bìa đề khi mở ra, để em nhận lại đề đã làm. */}
      <span aria-hidden="true" className={`relative w-16 shrink-0 self-stretch overflow-hidden ${locked ? "opacity-50 grayscale" : ""}`}><MathCover seed={exam.title} /></span>
      <span className="min-w-0 flex-1 py-3">
        <span className="line-clamp-2 text-[15px] font-bold leading-5 text-gray-900">{exam.title}</span>
        <span className="mt-1 flex flex-wrap gap-x-2 text-[13px] leading-5 text-gray-600">
          <span>{[exam.gradeLevel && (GRADE_LABEL[exam.gradeLevel] ?? exam.gradeLevel), exam.examType || "Đề ôn tập", `${exam.questionCount ?? 0} câu`, `${exam.duration || 90} phút`].filter(Boolean).join(" · ")}</span>
          {exam.requiresPassword && <span className="inline-flex items-center gap-1"><LockKeyhole size={12} aria-hidden="true" />Cần mật khẩu</span>}
        </span>
        {done && <span className="mt-0.5 block text-[13px] font-semibold text-emerald-800">{typeof exam.total === "number" ? `Lần gần nhất: ${exam.total.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} điểm` : "Đã làm, chờ chấm"}</span>}
      </span>
      {locked
        ? <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-gray-600"><LockKeyhole size={14} aria-hidden="true" />{exam.status === "closed" ? "Đã đóng" : "Chưa mở"}</span>
        : <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-indigo-700">{action.label}<ArrowRight size={15} aria-hidden="true" /></span>}
    </>
  );
  const box = "flex min-h-[5.5rem] w-full items-center gap-3 overflow-hidden rounded-2xl border border-gray-200 pr-3.5";
  return locked ? <div className={`${box} bg-gray-50`}>{body}</div> : <Link href={action.href} className={`${box} bg-white transition-colors hover:border-indigo-300 hover:bg-indigo-50/50`}>{body}</Link>;
}
