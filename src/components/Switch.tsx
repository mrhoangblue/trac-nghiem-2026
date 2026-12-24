/** Công tắc bật/tắt: vùng chạm cao 44px, dùng được bằng bàn phím và trình đọc màn hình. */
export default function Switch({ checked, onToggle, labelledBy, describedBy, disabled }: {
  checked: boolean;
  onToggle: () => void;
  labelledBy: string;
  describedBy?: string;
  disabled?: boolean;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-labelledby={labelledBy} aria-describedby={describedBy} disabled={disabled} onClick={onToggle}
      className="grid min-h-11 w-14 shrink-0 place-items-center rounded-full disabled:opacity-50">
      <span aria-hidden="true" className={`relative block h-8 w-14 rounded-full transition-colors ${checked ? "bg-violet-600" : "bg-gray-400"}`}>
        <span className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${checked ? "translate-x-6" : ""}`} />
      </span>
    </button>
  );
}
