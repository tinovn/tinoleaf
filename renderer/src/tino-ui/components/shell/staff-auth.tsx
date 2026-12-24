// tino-ui 2.24.2 (f5162ce). Không sửa tay: chạy sync
// Khối giao diện của khu nhân viên:
// - StaffBadge: nhãn NHÂN VIÊN. Kiểu "auth" (trang đăng nhập, nền mực chữ trắng) và "topbar" (thanh trên khu
//   nhân viên, nền neon mờ chữ neon).
// - LoginSteps: chỉ báo 2 bước đăng nhập (mật khẩu → mã 6 số). Chỉ hiện khi tài khoản thật sự có bước mã
//   (Sếp duyệt 10/12/2026, gap-khung.md D3a): app quyết định có render hay không.
import { Check } from "lucide-react";
import { useLabels } from "../../context/tino-ui-provider";
import { DuoIcon } from "../../icons/duo-icon";
import { cx } from "../utils";

export function StaffBadge({ variant = "auth" }: { variant?: "auth" | "topbar" }) {
  const labels = useLabels();
  return variant === "topbar" ? (
    <span className="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-full bg-adm-cur pr-3 pl-2 text-xs font-[650] tracking-[.05em] whitespace-nowrap text-neon uppercase max-sm:w-[30px] max-sm:justify-center max-sm:px-0">
      <DuoIcon name="badge" className="size-[17px] shrink-0" />
      {/* Dưới 640 px chỉ còn icon để thanh trên khu nhân viên đủ chỗ cho bộ chọn; chữ chuyển sang sr-only. */}
      <span className="max-sm:sr-only">{labels.staffBadge}</span>
    </span>
  ) : (
    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-adm pr-[11px] pl-[7px] text-[11.5px] font-[650] tracking-[.05em] whitespace-nowrap text-white uppercase max-md:pr-[7px]">
      <DuoIcon name="badge" className="size-4 text-neon [--duo-o:.45]" />
      {/* Dưới 768 px chỉ còn icon để header trang đăng nhập nằm một dòng; chữ chuyển sang sr-only. */}
      <span className="max-md:sr-only">{labels.staffBadge}</span>
    </span>
  );
}

export interface LoginStepsProps {
  /** Tên các bước, VD ["Mật khẩu", "Mã 6 số"]. */
  steps: string[];
  /** Chỉ số bước đang ở (0 là bước đầu). */
  current: number;
}

export function LoginSteps({ steps, current }: LoginStepsProps) {
  const labels = useLabels();
  return (
    <ol aria-label={labels.loginSteps} className="mb-6 flex items-center gap-2.5">
      {steps.map((s, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li
            key={s}
            aria-current={now ? "step" : undefined}
            className={cx("flex items-center gap-2", i < steps.length - 1 && "flex-1")}
          >
            <span
              className={cx(
                "grid size-[26px] shrink-0 place-items-center rounded-full text-[12.5px] font-[650]",
                done ? "bg-brand-fill text-on-brand" : now ? "bg-ink text-panel" : "text-ink-3 ring-1 ring-line-2 ring-inset",
              )}
            >
              {done ? <Check className="size-3.5" strokeWidth={2.8} /> : i + 1}
            </span>
            <span className={cx("text-[13.5px] whitespace-nowrap", now ? "font-[650] text-ink" : "font-medium text-ink-3")}>
              {s}
              {done && <span className="sr-only"> {labels.stepDone}</span>}
            </span>
            {i < steps.length - 1 && <i className={cx("h-0.5 flex-1 rounded-sm", done ? "bg-brand" : "bg-line")} />}
          </li>
        );
      })}
    </ol>
  );
}
