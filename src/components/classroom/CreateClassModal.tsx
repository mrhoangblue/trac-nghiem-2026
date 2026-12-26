"use client";

import { useState } from "react";
import { createClass } from "@/lib/classroomService";
import { useAuth } from "@/lib/AuthContext";
import { useRouter } from "next/navigation";
import { Check, Link2 } from "lucide-react";
import FormDialog from "@/components/FormDialog";
import { Field, inputClass } from "@/components/exam-editor/EditorKit";

interface Props {
  onClose: () => void;
  /** Called after the class is successfully created. */
  onCreated: (result: { classId: string; classCode: string; name: string }) => void;
}

export default function CreateClassModal({ onClose, onCreated }: Props) {
  const { user } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [maxStudents, setMaxStudents] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ classId: string; classCode: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async () => {
    if (!name.trim()) { setError("Vui lòng nhập tên lớp."); return; }
    setCreating(true);
    setError("");
    try {
      if (!user) {
        setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
        return;
      }

      const input = {
        name: name.trim(),
        description: description.trim(),
        maxStudents: maxStudents ? parseInt(maxStudents, 10) : undefined,
      };
      let result = await createClass(input, await user.getIdToken());
      if (!result.success && result.error === "UNAUTHENTICATED") {
        result = await createClass(input, await user.getIdToken(true));
      }
      if (!result.success) {
        const errorMessages = {
          INVALID_INPUT: "Thông tin lớp chưa hợp lệ. Vui lòng kiểm tra lại.",
          FORBIDDEN: "Tài khoản của bạn chưa có quyền tạo lớp.",
          UNAUTHENTICATED: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
          CREATE_FAILED: "Máy chủ chưa thể tạo lớp. Vui lòng thử lại.",
        } as const;
        setError(errorMessages[result.error]);
        return;
      }
      setCreated(result);
      onCreated(result);
    } catch (error) {
      console.error("Failed to create class:", error);
      setError("Có lỗi xảy ra khi tạo lớp. Vui lòng thử lại.");
    } finally {
      setCreating(false);
    }
  };

  const copyLink = () => {
    if (!created) return;
    void navigator.clipboard.writeText(`${window.location.origin}/join/${created.classId}`).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => undefined);
  };

  if (created) {
    return (
      <FormDialog title={`Đã tạo ${created.name}`} size="sm" submitLabel="Vào lớp" cancelLabel="Để sau" onClose={onClose} onSubmit={() => router.push(`/teacher/classes/${created.classId}`)}>
        <p className="text-sm leading-6 text-gray-700">Gửi link mời vào nhóm lớp. Học sinh bấm vào là xin tham gia, hoặc tự nhập mã lớp.</p>
        <p className="text-center font-mono text-4xl font-bold tracking-[0.2em] text-brand-700" aria-label={`Mã lớp ${created.classCode}`}>{created.classCode}</p>
        <button type="button" onClick={copyLink} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-300 text-sm font-semibold text-brand-700 hover:bg-brand-50">{copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}{copied ? "Đã sao chép" : "Sao chép link mời"}</button>
      </FormDialog>
    );
  }

  return (
    <FormDialog title="Tạo lớp học" submitLabel="Tạo lớp" busyLabel="Đang tạo…" busy={creating} disabled={!name.trim()} error={error} onClose={onClose} onSubmit={() => void handleSubmit()}>
      <Field label="Tên lớp" htmlFor="class-name">
        <input id="class-name" data-autofocus required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ví dụ: Toán 12A1 (2026–2027)" className={`${inputClass} h-12 text-base`} />
      </Field>
      <Field label="Mô tả" optional htmlFor="class-description">
        <textarea id="class-description" rows={2} maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Ví dụ: Học thứ 3, thứ 7 lúc 19 giờ" className={`${inputClass} resize-y py-2.5 leading-6`} />
      </Field>
      <Field label="Số học sinh tối đa" optional htmlFor="class-max" hint="Để trống nếu không giới hạn.">
        <input id="class-max" type="number" inputMode="numeric" min={1} max={500} value={maxStudents} onChange={(event) => setMaxStudents(event.target.value)} className={`${inputClass} h-11 sm:max-w-40`} />
      </Field>
    </FormDialog>
  );
}
