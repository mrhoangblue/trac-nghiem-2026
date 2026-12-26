"use client";

import { Field, inputClass } from "@/components/exam-editor/EditorKit";
import { useMinuteNow } from "@/components/classroom/ClassExamCard";
import { quickDue } from "@/utils/teacherClass";

const QUICK = [{ days: 0, label: "Tối nay" }, { days: 1, label: "Tối mai" }, { days: 3, label: "3 ngày" }, { days: 7, label: "1 tuần" }];

/** Ô hạn nộp kèm các mốc hay dùng (22:00), khỏi phải bấm lịch. */
export default function DueField({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const now = useMinuteNow();
  const chip = (active: boolean) => `min-h-11 rounded-xl border px-3 text-sm font-semibold transition ${active ? "border-brand-400 bg-brand-50 text-brand-800" : "border-gray-200 bg-white text-gray-700 hover:border-gray-300"}`;
  const past = Boolean(value && now && Date.parse(value) < now);
  return (
    <Field label="Hạn nộp" htmlFor={id} hint={past ? undefined : value ? undefined : "Không đặt hạn: học sinh nộp được cho đến khi thầy cô khóa bài."}>
      <div className="mb-2 flex flex-wrap gap-2">
        {QUICK.map((item) => {
          const due = quickDue(item.days, now);
          return <button key={item.days} type="button" aria-pressed={value === due} onClick={() => onChange(due)} className={chip(value === due)}>{item.label}</button>;
        })}
        <button type="button" aria-pressed={!value} onClick={() => onChange("")} className={chip(!value)}>Không hạn</button>
      </div>
      <input id={id} type="datetime-local" value={value} onChange={(event) => onChange(event.target.value)} className={`${inputClass} h-11`} />
      {past && <p role="status" className="mt-1.5 text-xs font-semibold text-amber-800">Giờ này đã qua: học sinh sẽ không nộp được.</p>}
    </Field>
  );
}
