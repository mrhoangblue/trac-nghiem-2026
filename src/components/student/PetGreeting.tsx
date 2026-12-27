import Link from "next/link";
import Owl from "@/components/student/Owl";
import type { PetView } from "@/utils/pet";

/** Một câu ngắn của cú: việc gì với cú làm được ngay bây giờ. */
export function petLine(pet: PetView): string {
  if (pet.seeds > 0) return pet.stage.level === 0 ? `Có ${pet.seeds} hạt sưởi trứng` : `Có ${pet.seeds} hạt cho cú`;
  if (pet.asleep) return "Đang ngủ";
  return pet.stage.next ? `Còn ${pet.stage.left} hạt nữa là lớn` : "Đã lớn hết cỡ";
}

/** Cú ở góc lời chào trang Hôm nay. Chạm vào để sang nhà cú. */
export default function PetGreeting({ pet }: { pet: PetView }) {
  const name = pet.name || pet.stage.name;
  return (
    <Link href="/student/cu" className="group flex shrink-0 items-center gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-1.5 transition-shadow hover:shadow-[var(--shadow-soft)] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-600 sm:pr-5">
      <span className="relative block text-amber-900">
        <Owl level={pet.stage.level} eaten={pet.eaten} wear={pet.wear} mood={pet.asleep ? "sleep" : "calm"} className="h-16 w-16 sm:h-[4.5rem] sm:w-[4.5rem]" />
        {pet.seeds > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full bg-danger-600 px-1 text-xs font-bold text-white sm:hidden">{pet.seeds}</span>}
      </span>
      <span className="sr-only sm:not-sr-only">
        <span className="block font-display text-base font-extrabold text-amber-950">{name}</span>
        <span className="block text-sm text-amber-900">{petLine(pet)}</span>
        <span aria-hidden="true" className="mt-1.5 hidden h-1.5 w-36 overflow-hidden rounded-full bg-amber-200 sm:block"><span className="block h-full rounded-full bg-amber-600" style={{ width: `${pet.stage.progress * 100}%` }} /></span>
      </span>
    </Link>
  );
}
