// tino-ui 2.24.0 (703b729). Không sửa tay: chạy sync
import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { DUO, DuoIcon, type DuoIconName } from "../icons/duo-icon";
import { cx } from "./utils";

export interface NoteProps {
  /** Icon 16 px (mặc định icon thông tin mảnh; truyền tên DuoIcon hoặc phần tử tuỳ chọn). */
  icon?: DuoIconName | ReactNode;
  children: ReactNode;
  className?: string;
}

/** Ghi chú nhỏ hoặc gợi ý: icon 16 px + chữ 13 px ink-3, không nền, không viền. */
export function Note({ icon, children, className }: NoteProps) {
  const iconNode =
    icon === undefined ? (
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-3" strokeWidth={2} />
    ) : typeof icon === "string" && icon in DUO ? (
      <DuoIcon name={icon as DuoIconName} className="mt-0.5 size-4 shrink-0 text-ink-3" />
    ) : (
      <span className="mt-0.5 grid size-4 shrink-0 place-items-center text-ink-3 [&>svg]:size-4">{icon}</span>
    );

  return (
    <p className={cx("flex items-start gap-2 text-[13px] leading-normal text-ink-3", className)}>
      {iconNode}
      <span className="min-w-0 flex-1">{children}</span>
    </p>
  );
}
