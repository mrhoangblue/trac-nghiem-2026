import Link from "next/link";
import { ArrowRight, LockKeyhole } from "lucide-react";
import type { CatalogExam } from "@/lib/useExamCatalog";

const GRADES: Record<string, { tone: string; short: string }> = {
  "Lớp 10": { tone: "bg-sky-100 text-sky-800", short: "10" },
  "Lớp 11": { tone: "bg-emerald-100 text-emerald-800", short: "11" },
  "Lớp 12": { tone: "bg-violet-100 text-violet-800", short: "12" },
  "Thi Thử TN THPT": { tone: "bg-amber-100 text-amber-900", short: "TN" },
};

/** Một đề trong kho: gọn để điện thoại thấy được nhiều đề một lúc. Cả thẻ là một nút bấm. */
export default function ExamRow({ exam }: { exam: CatalogExam }) {
  const grade = (exam.gradeLevel && GRADES[exam.gradeLevel]) || { tone: "bg-indigo-100 text-indigo-800", short: "∑" };
  const done = Boolean(exam.submissionId);
  const locked = !done && (exam.status === "closed" || exam.status === "upcoming");
  // Còn lượt thì vào bìa đề: ở đó có cả điểm lần trước, "Xem lại" và nút bắt đầu.
  const action = done && exam.canRetake ? { href: `/quiz/${exam.id}`, label: "Làm lại" } : done ? { href: `/student/review/${exam.submissionId}`, label: "Xem lại" } : { href: `/quiz/${exam.id}`, label: "Làm bài" };
  const body = (
    <>
      <span aria-hidden="true" className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl font-display text-lg font-extrabold ${grade.tone}`}>{grade.short}</span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[15px] font-bold leading-5 text-gray-900">{exam.title}</span>
        <span className="mt-1 flex flex-wrap gap-x-2 text-[13px] leading-5 text-gray-600">
          <span>{exam.examType || "Đề ôn tập"}</span><span aria-hidden="true">·</span><span>{exam.questionCount ?? 0} câu, {exam.duration || 90} phút</span>
          {exam.requiresPassword && <span className="inline-flex items-center gap-1"><LockKeyhole size={12} aria-hidden="true" />Cần mật khẩu</span>}
        </span>
        {done && <span className="mt-0.5 block text-[13px] font-semibold text-emerald-800">{typeof exam.total === "number" ? `Lần gần nhất: ${exam.total.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} điểm` : "Đã làm, chờ chấm"}</span>}
      </span>
      {locked
        ? <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-gray-600"><LockKeyhole size={14} aria-hidden="true" />{exam.status === "closed" ? "Đã đóng" : "Chưa mở"}</span>
        : <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-indigo-700">{action.label}<ArrowRight size={15} aria-hidden="true" /></span>}
    </>
  );
  const box = "flex min-h-[5.5rem] w-full items-center gap-3 rounded-2xl border border-gray-200 px-3.5 py-3";
  return locked ? <div className={`${box} bg-gray-50`}>{body}</div> : <Link href={action.href} className={`${box} bg-white transition-colors hover:border-indigo-300 hover:bg-indigo-50/50`}>{body}</Link>;
}
