// tino-ui 2.22.0 (44093aa). Không sửa tay: chạy sync
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useTinoLink } from "../context/tino-ui-provider";
import { cx, FOCUS_RING } from "./utils";

export interface BackLinkProps {
  href: string;
  children: ReactNode;
  className?: string;
}

/** Liên kết quay lại dùng adapter Link của TinoUIProvider kèm mũi tên trái. */
export function BackLink({ href, children, className }: BackLinkProps) {
  const { Link } = useTinoLink();
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex min-h-8 items-center gap-1 rounded-tile text-[13px] font-semibold text-ink-3 transition-colors hover:text-ink",
        FOCUS_RING,
        className,
      )}
    >
      <ChevronLeft aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />
      {children}
    </Link>
  );
}
