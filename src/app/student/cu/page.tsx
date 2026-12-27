"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, Lock, Pencil, RotateCcw, Search } from "lucide-react";
import MathCover from "@/components/MathCover";
import Owl, { type OwlMood } from "@/components/student/Owl";
import SignInNotice from "@/components/student/SignInNotice";
import { useAuth } from "@/lib/AuthContext";
import type { Curve } from "@/utils/mathCover";
import { DAILY_SEEDS, PET_STAGES, type DecorItem, type PetView } from "@/utils/pet";
import { findHelp } from "@/utils/petHelp";

const SCENES: Record<string, { tone: number; curve: Curve }> = { sine: { tone: 2, curve: "sine" }, bell: { tone: 4, curve: "bell" }, cubic: { tone: 3, curve: "cubic" } };
const DEFAULT_SCENE = { tone: 1, curve: "parabola" as Curve };
const sceneOf = (id?: string) => (id && SCENES[id]) || DEFAULT_SCENE;

const EARN = [
  { title: "Nộp một bài tập", seeds: "1 hạt", href: "/student/classes", go: "Mở lớp học" },
  { title: "Làm một đề", seeds: "1 hạt", href: "/de-thi", go: "Mở kho đề" },
  { title: "Luyện đúng 3 câu từng sai", seeds: "1 hạt", href: "/student/luyen-lai", go: "Luyện câu sai" },
];

function speech(pet: PetView, mood: OwlMood, fed: boolean): string {
  if (mood === "sleep") return "Cú đang ngủ. Chạm vào để gọi cú dậy nhé.";
  const hungry = pet.seeds > 0;
  if (pet.stage.level === 0) return hungry ? "Có gì đó cựa quậy bên trong. Cho thêm hạt để sưởi ấm trứng nhé!" : "Trứng đang chờ hạt đầu tiên. Em nộp bài hoặc luyện câu sai là có hạt.";
  if (fed && !hungry) return pet.stage.next ? "Ngon quá, cảm ơn em! Học thêm một chút rồi mình ăn tiếp." : "Ngon quá, cảm ơn em!";
  if (hungry) return `Em có ${pet.seeds} hạt kìa. Cho mình ăn với!`;
  return pet.todaySeeds >= DAILY_SEEDS ? "Hôm nay em học đủ rồi. Nghỉ ngơi thôi, mai mình gặp lại." : "Mình đang tập tính nhẩm. Em học gì hôm nay?";
}

function DecorButton({ item, pet, busy, onWear }: { item: DecorItem; pet: PetView; busy: boolean; onWear: () => void }) {
  return (
    <button type="button" disabled={!item.open || busy} aria-pressed={item.open ? item.worn : undefined} onClick={onWear}
      className={`relative flex flex-col overflow-hidden rounded-2xl border-2 bg-white text-left transition-colors ${item.worn ? "border-brand-600" : "border-gray-200"} ${item.open ? "hover:border-brand-300" : ""}`}>
      <span aria-hidden="true" className={`relative block h-24 w-full shrink-0 overflow-hidden ${item.slot === "scene" ? "" : "bg-amber-50"} ${item.open ? "" : "opacity-40 grayscale"}`}>
        {item.slot === "scene" ? <MathCover seed={item.id} look={sceneOf(item.id)} /> : <Owl level={3} wear={{ [item.slot]: item.id }} className="mx-auto h-24" />}
      </span>
      {item.worn && <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-white"><Check size={15} aria-hidden="true" /></span>}
      <span className="block px-3 py-2.5">
        <span className="block text-sm font-bold text-gray-900">{item.name}</span>
        <span className="flex items-center gap-1 text-[13px] leading-5 text-gray-600">{item.open ? (item.worn ? "Đang dùng" : pet.stage.level === 0 && item.slot !== "scene" ? "Đợi trứng nở" : "Bấm để dùng") : <><Lock size={12} aria-hidden="true" className="mt-1 shrink-0 self-start" />{item.left}</>}</span>
      </span>
    </button>
  );
}

function AskOwl() {
  const [query, setQuery] = useState("");
  const found = findHelp(query);
  return (
    <section aria-labelledby="hoi-cu" className="rounded-3xl border border-gray-200 bg-white p-4 sm:p-6">
      <h2 id="hoi-cu" className="font-display text-xl font-extrabold text-gray-900">Hỏi cú cách dùng web</h2>
      <label className="relative mt-3 block">
        <span className="sr-only">Em cần tìm gì?</span>
        <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ví dụ: nộp bài, lời giải, cỡ chữ" className="h-12 w-full rounded-2xl border border-gray-300 bg-white pl-11 pr-4 text-base text-gray-900 placeholder:text-gray-500 focus:border-brand-500" />
      </label>
      <div className="mt-2 divide-y divide-gray-100">
        {found.slice(0, query.trim() ? 6 : 5).map((item) => (
          <details key={item.q} className="group">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-2 text-[15px] font-semibold text-gray-900 [&::-webkit-details-marker]:hidden">{item.q}<ChevronDown size={18} aria-hidden="true" className="shrink-0 text-gray-500 transition-transform group-open:rotate-180" /></summary>
            <div className="pb-3 text-[15px] leading-7 text-gray-700">
              <p>{item.a}</p>
              {item.href && <Link href={item.href} className="inline-flex min-h-11 items-center gap-1 font-bold text-brand-700">{item.go}<ArrowRight size={16} aria-hidden="true" /></Link>}
            </div>
          </details>
        ))}
      </div>
      {found.length === 0 && <p role="status" className="mt-3 text-[15px] leading-7 text-gray-700">Cú chưa biết câu này. Em hỏi giáo viên ở phần Hỏi đáp trong bài học nhé.</p>}
    </section>
  );
}

export default function PetPage() {
  const { user, loading } = useAuth();
  const [pet, setPet] = useState<PetView | null>(null);
  const [failed, setFailed] = useState(false);
  const [noClass, setNoClass] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [awake, setAwake] = useState(false);
  const [fed, setFed] = useState(0);
  const [happy, setHappy] = useState(false);
  const [grew, setGrew] = useState("");
  const [naming, setNaming] = useState<string | null>(null);
  const calm = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(calm.current), []);

  const call = useCallback(async (body?: object): Promise<PetView> => {
    const response = await fetch("/api/student/pet", { cache: "no-store", method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${await user!.getIdToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) });
    if (response.status === 403) setNoClass(true);
    if (!response.ok) throw new Error("PET_FAILED");
    return await response.json() as PetView;
  }, [user]);

  const load = useCallback(async () => {
    if (!user) return;
    setFailed(false);
    try { setPet(await call()); } catch { setFailed(true); }
  }, [user, call]);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);

  const change = async (body: object): Promise<PetView | null> => {
    if (busy) return null;
    setBusy(true); setError("");
    try { const next = await call(body); setPet(next); return next; }
    catch { setError("Chưa lưu được. Kiểm tra mạng rồi thử lại."); return null; }
    finally { setBusy(false); }
  };
  const cheer = () => { setHappy(true); clearTimeout(calm.current); calm.current = setTimeout(() => setHappy(false), 2200); };
  const feed = async () => {
    const before = pet?.stage;
    const next = await change({ action: "feed" });
    if (!next || !before) return;
    setAwake(true); setFed((value) => value + 1); cheer();
    setGrew(next.stage.level > before.level ? (before.level === 0 ? "Trứng nở rồi! Chào em, mình là cú con." : `Mình lớn thành ${next.stage.name.toLowerCase()} rồi!`) : "");
  };
  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (await change({ action: "name", name: naming ?? "" })) setNaming(null);
  };

  if (!loading && !user) return <SignInNotice>Đăng nhập để gặp cú của em.</SignInNotice>;
  if (noClass) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-10">
        <section className="rounded-3xl border border-gray-200 bg-white px-5 py-10 text-center">
          <Owl level={0} className="mx-auto h-36 w-36" />
          <h1 className="mt-3 font-display text-2xl font-extrabold text-gray-900">Vào lớp để nhận trứng cú</h1>
          <p className="mx-auto mt-2 max-w-md text-base leading-7 text-gray-700">Khi giáo viên duyệt em vào lớp, một quả trứng sẽ chờ em ở đây.</p>
          <Link href="/student/classes" className="edu-btn mt-6 inline-flex min-h-12 items-center rounded-xl px-6 text-base font-bold text-white">Nhập mã lớp</Link>
        </section>
      </div>
    );
  }
  if (failed && !pet) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10">
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-200 bg-danger-50 p-4">
          <p className="text-sm font-semibold text-danger-700">Chưa gặp được cú. Kiểm tra mạng rồi thử lại.</p>
          <button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-danger-200 bg-white px-4 text-sm font-semibold text-danger-700"><RotateCcw size={16} aria-hidden="true" />Thử lại</button>
        </div>
      </div>
    );
  }
  if (!pet) return <div role="status" className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-10"><span className="sr-only">Đang gọi cú…</span><div className="h-[28rem] rounded-3xl bg-white motion-safe:animate-pulse" /></div>;

  const mood: OwlMood = happy ? "happy" : pet.asleep && !awake ? "sleep" : "calm";
  const name = pet.name || pet.stage.name;
  const egg = pet.stage.level === 0;
  return (
    <div className="workspace-page mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:py-10">
      <section aria-label="Cú của em" className="relative overflow-hidden rounded-3xl text-white">
        {/* Đồ thị chỉ chạy sau lưng cú, không đè lên chữ. */}
        <span className="sm:hidden"><MathCover seed="cu" look={sceneOf(pet.wear.scene)} place="top" /></span>
        <span className="hidden sm:block"><MathCover seed="cu" look={sceneOf(pet.wear.scene)} place="right" /></span>
        <div className="relative grid items-center gap-2 p-5 sm:grid-cols-2 sm:gap-8 sm:p-8">
          <div className="relative mx-auto sm:order-2">
            <button type="button" onClick={() => { setAwake(true); cheer(); }} aria-label={mood === "sleep" ? "Gọi cú dậy" : egg ? "Chạm vào trứng" : "Vuốt ve cú"} className="block rounded-full focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-white">
              <span key={fed} className={`block ${happy ? "owl-hop" : ""}`}><Owl level={pet.stage.level} eaten={pet.eaten} wear={pet.wear} mood={mood} className="h-56 w-56 sm:h-72 sm:w-72" /></span>
            </button>
            {fed > 0 && <span key={`hat-${fed}`} aria-hidden="true" className="owl-seed pointer-events-none absolute left-1/2 top-[52%] -ml-2 h-5 w-4 rounded-[50%_50%_50%_50%/60%_60%_40%_40%] bg-amber-300" />}
          </div>
          <div className="min-w-0">
            {naming === null ? (
              <h1 className="flex items-center gap-1 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{name}
                <button type="button" onClick={() => setNaming(pet.name)} aria-label="Đặt tên cho cú" className="grid h-11 w-11 place-items-center rounded-xl hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"><Pencil size={18} aria-hidden="true" /></button></h1>
            ) : (
              <form onSubmit={(event) => void rename(event)} className="flex gap-2">
                <label className="min-w-0 flex-1"><span className="sr-only">Tên của cú</span><input autoFocus value={naming} onChange={(event) => setNaming(event.target.value)} maxLength={16} placeholder="Tên của cú" className="h-12 w-full rounded-xl bg-white px-4 text-lg font-bold text-gray-900 placeholder:text-gray-500" /></label>
                <button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-amber-300 px-5 font-bold text-amber-950">Lưu</button>
              </form>
            )}
            <p role="status" className="mt-3 rounded-2xl bg-white px-4 py-3 text-base leading-7 text-gray-900">{happy && grew ? grew : speech(pet, mood, fed > 0)}</p>
            <p className="mt-4 flex justify-between gap-3 text-sm font-semibold"><span>{pet.stage.name}</span><span>{pet.stage.next ? `Còn ${pet.stage.left} hạt là thành ${pet.stage.next.toLowerCase()}` : "Đã lớn hết cỡ"}</span></p>
            <span aria-hidden="true" className="mt-2 block h-3 overflow-hidden rounded-full bg-black/25"><span className="block h-full rounded-full bg-amber-300 transition-[width] duration-700" style={{ width: `${pet.stage.progress * 100}%` }} /></span>
            {pet.seeds > 0
              ? <button type="button" onClick={() => void feed()} disabled={busy} className="mt-5 inline-flex min-h-13 w-full items-center justify-center rounded-xl bg-amber-300 px-7 text-base font-extrabold text-amber-950 transition-colors hover:bg-amber-200 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-70 sm:w-auto">{egg ? "Sưởi trứng" : "Cho cú ăn"} · còn {pet.seeds} hạt</button>
              : <Link href="/student/luyen-lai" className="mt-5 inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-white px-7 text-base font-extrabold text-gray-900 sm:w-auto">Luyện câu sai để có hạt<ArrowRight size={18} aria-hidden="true" /></Link>}
            {error && <p role="alert" className="mt-3 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-danger-700">{error}</p>}
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <section aria-labelledby="do-cua-cu">
          <h2 id="do-cua-cu" className="font-display text-xl font-extrabold text-gray-900">Đồ của cú</h2>
          <p className="mt-1 text-[15px] text-gray-600">Mỗi món mở khi em học tới mốc. Món đã mở là của em luôn.</p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{pet.decor.map((item) => <DecorButton key={item.id} item={item} pet={pet} busy={busy} onWear={() => void change({ action: "wear", id: item.id })} />)}</div>
          <h2 className="mt-7 font-display text-xl font-extrabold text-gray-900">Cú lớn lên thế nào</h2>
          <ol className="mt-3 grid grid-cols-5 gap-1 rounded-3xl border border-gray-200 bg-white px-1 py-4 text-center sm:px-4">
            {PET_STAGES.map((stage, level) => (
              <li key={stage.name} aria-current={level === pet.stage.level ? "step" : undefined} className={level > pet.stage.level ? "opacity-55" : ""}>
                <Owl level={level} className="mx-auto h-14 w-14 sm:h-20 sm:w-20" />
                <span className={`mt-1 block text-xs leading-4 sm:text-sm ${level === pet.stage.level ? "font-bold text-brand-800" : "text-gray-800"}`}>{stage.name}</span>
                <span className="block text-xs text-gray-600">{stage.from} hạt</span>
              </li>
            ))}
          </ol>
        </section>
        <div className="space-y-6">
          <section aria-labelledby="kiem-hat" className="rounded-3xl border border-gray-200 bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 id="kiem-hat" className="font-display text-xl font-extrabold text-gray-900">Hạt hôm nay</h2>
              <p className="flex items-center gap-1.5"><span className="sr-only">{pet.todaySeeds} trên {DAILY_SEEDS} hạt</span>{Array.from({ length: DAILY_SEEDS }, (_, index) => <span key={index} aria-hidden="true" className={`h-6 w-5 rounded-[50%_50%_50%_50%/60%_60%_40%_40%] ${index < pet.todaySeeds ? "bg-amber-400" : "border-2 border-dashed border-gray-300"}`} />)}</p>
            </div>
            <ul className="mt-2 divide-y divide-gray-100">
              {EARN.map((item) => <li key={item.title}><Link href={item.href} className="flex min-h-14 items-center justify-between gap-3 py-2"><span><span className="block text-[15px] font-semibold text-gray-900">{item.title}</span><span className="text-sm font-semibold text-brand-700">{item.go}</span></span><span className="shrink-0 rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-950">{item.seeds}</span></Link></li>)}
            </ul>
          </section>
          <AskOwl />
        </div>
      </div>
    </div>
  );
}
