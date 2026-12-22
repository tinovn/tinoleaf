// tino-ui 2.22.1 (5dbf3c0). Không sửa tay: chạy sync
// Tên nhóm có ô chọn ở thanh bên, VD "Dự án · Cửa hàng A" của Feedback. Ẩn khi thanh bên thu gọn.
import { ChevronDown } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { cx, FOCUS_RING } from "../utils";
import { PickerList, type PickerOption } from "./picker-list";

export interface SidebarPickerProps {
  /** Tên nhóm, VD "Dự án". */
  label: string;
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  /** Dưới danh sách, VD link "Tất cả dự án". */
  footer?: ReactNode;
}

export function SidebarPicker({ label, value, options, onChange, footer }: SidebarPickerProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const current = options.find((o) => o.value === value);
  return (
    <div className="relative mt-4 mini:hidden">
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cx(
          "flex h-[34px] w-full items-center gap-1.5 rounded-nav px-3 text-left text-xs font-semibold text-frame-ink-3 hover:bg-frame-hover hover:text-frame-ink",
          FOCUS_RING,
        )}
      >
        <span className="shrink-0">{label} ·</span>
        <span className="truncate text-frame-ink">{current?.label}</span>
        <ChevronDown className="ml-auto size-3.5 shrink-0" strokeWidth={2} />
      </button>
      <PickerList
        open={open}
        onClose={() => setOpen(false)}
        trigger={button}
        label={label}
        options={options}
        value={value}
        onChange={onChange}
        footer={footer}
        className="right-0 left-0"
      />
    </div>
  );
}
