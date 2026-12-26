import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import MathCover from "@/components/MathCover";

/** Đầu trang lớp học, dùng chung cho học sinh và giáo viên. Màu và đồ thị theo từng lớp. */
export default function ClassHero({ seed, name, subtitle, description, back, children }: {
  /** Mã lớp. */
  seed: string;
  name: string;
  subtitle?: ReactNode;
  description?: string;
  back?: { href: string; label: string };
  /** Chip/hành động, nằm bên phải tên lớp trên màn rộng. */
  children?: ReactNode;
}) {
  const meta = [subtitle, description].filter(Boolean);
  return (
    <header className="relative overflow-hidden rounded-2xl py-3 pl-2 pr-4 text-white sm:py-4 sm:pl-3 sm:pr-5">
      <MathCover seed={seed} place="right" />
      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-1.5">
          {back && (
            <Link href={back.href} aria-label={`Quay lại ${back.label}`} title={back.label} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white">
              <ArrowLeft size={21} aria-hidden="true" />
            </Link>
          )}
          <div className={`min-w-0 ${back ? "" : "pl-2"}`}>
            <h1 className="line-clamp-2 font-display text-xl font-extrabold leading-7 tracking-tight sm:text-2xl sm:leading-8" title={name}>{name}</h1>
            {meta.length > 0 && (
              <p className="truncate text-[13px] leading-5 text-white/90" title={typeof description === "string" ? description : undefined}>
                {meta.map((item, index) => <span key={index}>{index > 0 && " · "}{item}</span>)}
              </p>
            )}
          </div>
        </div>
        {children && <div className="flex flex-wrap items-center gap-2 pl-2 text-xs font-semibold sm:pl-0">{children}</div>}
      </div>
    </header>
  );
}

/** Chip trên nền màu của đầu trang lớp. */
export function HeroChip({ children }: { children: ReactNode }) {
  return <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-black/20 px-3 py-1">{children}</span>;
}
