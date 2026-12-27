"use client";

import { FormEvent, useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import { GraduationCap, School } from "lucide-react";
import { cleanPhoneNumber } from "@/utils/phoneNumber";
import { readReturnPath } from "@/utils/returnPath";
import { TEACHER_HONORIFICS, type TeacherHonorific } from "@/utils/teacherHonorific";

type Tab = "student" | "teacher";

export default function OnboardingPage() {
  const { user, refreshProfile } = useAuth();

  const [tab, setTab] = useState<Tab>("student");
  const [fullName, setFullName] = useState(() => user?.displayName ?? "");
  const [invited] = useState(() => readReturnPath());
  const [school, setSchool] = useState("Royal School");
  const [classValue, setClassValue] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [honorific, setHonorific] = useState<TeacherHonorific | "">("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    setError("");

    if (!fullName.trim()) { setError("Vui lòng nhập họ và tên."); return; }
    if (tab === "teacher" && !honorific) { setError("Vui lòng chọn danh xưng Thầy hoặc Cô."); return; }
    if (!school.trim()) { setError("Vui lòng nhập tên trường."); return; }
    if (tab === "student" && !classValue.trim()) { setError("Vui lòng nhập lớp ở trường, ví dụ 12A1."); return; }
    if (!phoneNumber.trim()) { setError("Vui lòng nhập số điện thoại."); return; }
    if (!cleanPhoneNumber(phoneNumber)) { setError("Số điện thoại chưa đúng. Kiểm tra lại, ví dụ 0901234567."); return; }

    setSaving(true);
    try {
      const role = tab === "student" ? "student" : "pending_teacher";
      const saveProfile = async (forceRefresh = false) => {
        const token = await user.getIdToken(forceRefresh);
        return fetch("/api/profile/onboarding", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            role,
            fullName,
            school,
            className: tab === "student" ? classValue : "",
            phoneNumber,
            ...(tab === "teacher" ? { honorific } : {}),
          }),
        });
      };

      let response = await saveProfile();
      if (response.status === 401) {
        response = await saveProfile(true);
      }

      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        if (result?.error === "INVALID_INPUT") {
          throw new Error("INVALID_INPUT");
        }
        if (result?.error === "UNAUTHENTICATED") {
          throw new Error("UNAUTHENTICATED");
        }
        throw new Error("SAVE_FAILED");
      }

      await refreshProfile();
      // AuthProvider route guard sẽ tự redirect về / sau khi profile đầy đủ
    } catch (err) {
      console.error("Lỗi lưu profile:", err);
      const code = err instanceof Error ? err.message : "SAVE_FAILED";
      if (code === "INVALID_INPUT") {
        setError("Thông tin chưa hợp lệ. Kiểm tra lại họ tên, trường, lớp và số điện thoại.");
      } else if (code === "UNAUTHENTICATED") {
        setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
      } else {
        setError("Không thể lưu thông tin lúc này. Vui lòng thử lại.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 via-brand-50 to-brand-50 flex items-center justify-center p-4">
      <div className="workspace-surface bg-white rounded-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="bg-indigo-700 px-5 py-6 sm:px-8">
          <h1 className="font-display text-2xl font-extrabold text-white">Chào mừng!</h1>
          <p className="mt-1 text-[15px] leading-6 text-white">
            {invited?.startsWith("/join/") ? "Điền xong bước này sẽ quay lại đúng lớp được mời." : invited ? "Điền xong bước này sẽ quay lại đúng đề đang mở." : "Chỉ điền một lần, sau này vào học ngay."}
          </p>
          {user?.email && <p className="mt-2 truncate text-[13px] text-white">Tài khoản: <strong>{user.email}</strong></p>}
        </div>

        <form noValidate className="p-5 sm:p-8" onSubmit={handleSubmit}>
          {/* Tab switcher */}
          <div className="flex bg-gray-100 rounded-xl p-1 mb-6 gap-1">
            {(["student", "teacher"] as Tab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                aria-pressed={tab === t}
                className={`min-h-11 flex-1 py-2.5 rounded-lg font-semibold text-sm transition-all ${
                  tab === t
                    ? "bg-white shadow text-brand-700"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <span className="inline-flex items-center justify-center gap-2">{t === "student" ? <GraduationCap size={16} aria-hidden="true" /> : <School size={16} aria-hidden="true" />}{t === "student" ? "Học sinh" : "Giáo viên"}</span>
              </button>
            ))}
          </div>

          {/* Form fields */}
          <div className="space-y-4">
            <div>
              <label htmlFor="ob-name" className="block text-sm font-semibold text-gray-700 mb-1.5">
                Họ và tên <span className="text-danger-500">*</span>
              </label>
              <input
                id="ob-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                autoComplete="name"
                maxLength={120}
                required
                className="min-h-12 w-full border-2 border-gray-300 rounded-xl px-4 py-2.5 text-base focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 outline-none transition-all"
              />
            </div>

            {tab === "teacher" && (
              <fieldset>
                <legend className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Học sinh gọi bạn là <span className="text-danger-500">*</span>
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {TEACHER_HONORIFICS.map((item) => (
                    <label key={item} className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 px-4 py-2.5 text-sm font-semibold transition-all ${honorific === item ? "border-brand-400 bg-brand-50 text-brand-700" : "border-gray-200 text-gray-600"}`}>
                      <input type="radio" name="honorific" value={item} checked={honorific === item} onChange={() => setHonorific(item)} className="accent-brand-600" />
                      {item}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div>
              <label htmlFor="ob-school" className="block text-sm font-semibold text-gray-700 mb-1.5">
                Trường <span className="text-danger-500">*</span>
              </label>
              <input
                id="ob-school"
                type="text"
                value={school}
                onChange={(e) => setSchool(e.target.value)}
                maxLength={200}
                required
                className="min-h-12 w-full border-2 border-gray-300 rounded-xl px-4 py-2.5 text-base focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 outline-none transition-all"
              />
            </div>

            {tab === "student" && (
              <div>
                <label htmlFor="ob-class" className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Lớp <span className="text-danger-500">*</span>
                </label>
                <input
                id="ob-class"
                  type="text"
                  value={classValue}
                  onChange={(e) => setClassValue(e.target.value)}
                  placeholder="VD: 12A1"
                  maxLength={80}
                  required
                  className="min-h-12 w-full border-2 border-gray-300 rounded-xl px-4 py-2.5 text-base focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 outline-none transition-all"
                />
              </div>
            )}

            <div>
              <label htmlFor="ob-phone" className="block text-sm font-semibold text-gray-700 mb-1.5">
                Số điện thoại <span className="text-danger-500">*</span>
              </label>
              <input
                id="ob-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="VD: 0901234567"
                maxLength={20}
                required
                className="min-h-12 w-full border-2 border-gray-300 rounded-xl px-4 py-2.5 text-base focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 outline-none transition-all"
              />
              <p className="mt-1 text-[13px] leading-5 text-gray-600">
                Dùng để xác minh hồ sơ và hỗ trợ liên hệ khi cần.
              </p>
            </div>

            {/* Notice for teacher */}
            {tab === "teacher" && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex gap-3">
                <span className="text-amber-500 text-lg shrink-0">⏳</span>
                <div>
                  <p className="text-sm font-semibold text-amber-800">Chờ phê duyệt</p>
                  <p className="text-xs text-amber-700 mt-0.5 leading-relaxed">
                    Tài khoản giáo viên cần được admin phê duyệt trước khi tạo được đề thi.
                    Bạn vẫn có thể làm bài và xem lịch sử trong thời gian chờ.
                  </p>
                </div>
              </div>
            )}

            {/* Error */}
            {error && (
              <div role="alert" className="bg-danger-50 border border-danger-200 rounded-xl px-4 py-3">
                <p className="text-sm text-danger-700 font-medium">{error}</p>
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={saving}
              className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white min-h-12 font-bold py-3 rounded-xl transition-all hover:-translate-y-0.5 active:translate-y-0 text-base mt-2"
            >
              {saving ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Đang lưu…
                </span>
              ) : (
                "Bắt đầu sử dụng →"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
