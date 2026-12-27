import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";

/** Lối vào Luyện câu sai. ready = null khi em chưa mở trang này lần nào nên chưa biết có mấy câu. */
export default function PracticeCard({ ready }: { ready: number | null }) {
  if (ready === 0) return null;
  return (
    <Link href="/student/luyen-lai" className="group flex min-h-20 items-center gap-4 rounded-3xl border border-gray-200 bg-white p-4 transition hover:border-brand-300 hover:shadow-[var(--shadow-soft)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
      <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-100 text-brand-800"><RefreshCw size={22} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-gray-900">Luyện câu sai</span>
        <span className="block text-sm text-gray-600">{ready === null ? "Làm lại 5 câu em từng sai" : `${ready} câu đang chờ, mỗi lượt ${Math.min(5, ready)} câu`}</span>
      </span>
      <ArrowRight size={18} aria-hidden="true" className="shrink-0 text-brand-700 transition-transform group-hover:translate-x-1" />
    </Link>
  );
}
