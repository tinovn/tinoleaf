// tino-ui 2.23.0 (3f28dfe). Không sửa tay: chạy sync
// Tiện ích và kiểu dùng chung của các component.

/** Ghép class, bỏ giá trị rỗng. */
export const cx = (...c: Array<string | false | null | undefined>): string => c.filter(Boolean).join(" ");

/** Sắc thái trạng thái: nền nhạt + chữ đậm cùng họ. */
export type Tone = "ok" | "warn" | "bad" | "info" | "off";
/** Màu ô icon. */
export type Hue = "green" | "blue" | "violet" | "amber" | "red" | "teal" | "slate";

export const TONE_CLASS: Record<Tone, string> = {
  ok: "bg-ok-bg text-ok",
  warn: "bg-warn-bg text-warn",
  bad: "bg-bad-bg text-bad",
  info: "bg-info-bg text-info",
  off: "bg-off-bg text-off",
};

export const HUE_CLASS: Record<Hue, string> = {
  green: "bg-hue-green-bg text-hue-green",
  blue: "bg-hue-blue-bg text-hue-blue",
  violet: "bg-hue-violet-bg text-hue-violet",
  amber: "bg-hue-amber-bg text-hue-amber",
  red: "bg-hue-red-bg text-hue-red",
  teal: "bg-hue-teal-bg text-hue-teal",
  slate: "bg-hue-slate-bg text-hue-slate",
};

/** Vòng focus 2px màu ink (DESIGN-SYSTEM §10). */
export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** Khung ô nhập chung (2.8.0; 2.14.0 viền nhạt lại theo thiết kế v2 và khu khách Tino): TextInput, Textarea,
 *  SelectInput, DateTimeInput, DateRangeInput, SearchBox, OtpInput, Combobox, MoneyInput, nút tìm Topbar, ô số dòng
 *  Pagination. Nền panel, viền nghỉ line-2, di chuột ink-4 (không đè focus hay khoá), focus viền brand-ink 1,5px +
 *  quầng focus-halo, lỗi viền bad-dot 1,5px (giữ cả khi focus), khoá nền panel-2 chữ ink-3 viền line. Chữ gợi ý
 *  ink-3 (≥ 4,5:1). Chiều cao do component đặt (md 42, filter 38, sm 36).
 *  `within`: khung là phần tử bọc (label/span/div chứa <input>), dùng focus-within/has-disabled; không thì khung là
 *  chính <input>/<textarea>/<select>/<button>. */
export function fieldBox({ within = false, invalid = false }: { within?: boolean; invalid?: boolean } = {}): string {
  const rest = invalid
    ? "ring-[1.5px] ring-bad-dot"
    : within
      ? "ring-1 ring-line-2 hover:not-focus-within:not-has-disabled:ring-ink-4"
      : "ring-1 ring-line-2 hover:not-focus:not-disabled:ring-ink-4";
  const focus = within
    ? invalid
      ? "focus-within:ring-[1.5px] focus-within:ring-bad-dot focus-within:shadow-[0_0_0_4px_var(--color-focus-halo)]"
      : "focus-within:ring-[1.5px] focus-within:ring-brand-ink focus-within:shadow-[0_0_0_4px_var(--color-focus-halo)]"
    : invalid
      ? "focus:ring-[1.5px] focus:ring-bad-dot focus:shadow-[0_0_0_4px_var(--color-focus-halo)]"
      : "focus:ring-[1.5px] focus:ring-brand-ink focus:shadow-[0_0_0_4px_var(--color-focus-halo)]";
  return cx(
    "rounded-tile bg-panel text-ink ring-inset transition-shadow",
    rest,
    focus,
    within
      ? "has-disabled:cursor-not-allowed has-disabled:bg-panel-2 has-disabled:text-ink-3 has-disabled:ring-1 has-disabled:ring-line"
      : "placeholder:text-ink-3 disabled:cursor-not-allowed disabled:bg-panel-2 disabled:text-ink-3 disabled:ring-1 disabled:ring-line",
  );
}
