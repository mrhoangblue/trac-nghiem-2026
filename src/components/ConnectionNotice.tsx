"use client";

import { useEffect, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Báo mất mạng khi đang làm bài; đáp án vẫn được lưu nháp trên máy sau mỗi lần chọn. */
export default function ConnectionNotice() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  // Dải báo hiện/ẩn đẩy khung câu hỏi lên xuống: cho FitStage đo lại chiều cao.
  useEffect(() => { window.dispatchEvent(new Event("resize")); }, [online]);
  return (
    <div role="status">
      {!online && (
        <p className="mb-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-semibold leading-5 text-amber-900">
          <WifiOff size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          Mất mạng. Đáp án vẫn giữ trên máy này, em cứ làm tiếp và đừng đóng trang. Có mạng lại hãy nộp bài.
        </p>
      )}
    </div>
  );
}
