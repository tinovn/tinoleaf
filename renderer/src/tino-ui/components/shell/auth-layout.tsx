// tino-ui 2.22.1 (5dbf3c0). Không sửa tay: chạy sync
// Trang đăng nhập (DESIGN-SYSTEM §8): một mẫu cho khách và nhân viên. Trái: logo + tên tool (+ nhãn NHÂN VIÊN),
// form ở giữa (tối đa 400), dòng chân. Phải (từ 1025 px): khối 3D nền xanh đêm bo 28.
// `hero` là slot: ở 2.0.0 app truyền <AuthHero canvas={canvas đang có của app} …/>; khối 3D chung có từ 2.1.0.
// Logic đăng nhập (phiên, 2FA, xác thực lại) ở app; trang này chỉ dựng giao diện.
import type { ReactNode } from "react";
import { cx } from "../utils";
import { StaffBadge } from "./staff-auth";

export interface AuthLayoutProps {
  /** Logo đầy đủ (app lo bản sáng/tối) và tên tool. */
  brand: { logo: ReactNode; name: string };
  area?: "khach" | "nhan-vien";
  hero: ReactNode;
  /** Góc phải trên, VD nút sáng/tối. */
  actions?: ReactNode;
  /** Dòng chân, VD bản quyền, liên kết điều khoản. */
  foot?: ReactNode;
  children: ReactNode;
}

export function AuthLayout({ brand, area = "khach", hero, actions, foot, children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-dvh grid-cols-(--cols-auth) overflow-x-clip bg-panel font-sans text-[15px] text-ink antialiased">
      <main className="flex min-h-dvh flex-col px-[clamp(20px,5vw,56px)] pt-[26px] pb-6">
        {/* Một dòng ở 390 px kể cả tên tool dài (Sendmail, Feedback): dưới 768 px khoảng cách 8 px và chip
            NHÂN VIÊN chỉ còn icon (chữ vẫn đọc cho trình đọc màn hình). flex-wrap giữ cho khổ hẹp hơn nữa. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-md:gap-x-2">
          {brand.logo}
          <i className="h-5 w-px shrink-0 bg-line-2" />
          <b className="text-base font-[650] tracking-[-0.01em] whitespace-nowrap">{brand.name}</b>
          {area === "nhan-vien" && <StaffBadge />}
          {/* Nút góc phải trên (VD đổi sáng/tối): canh tooltip bám mép phải để không bị cắt hay tràn ngang ở 390 px. */}
          {actions && (
            <div className="ml-auto flex items-center gap-2 [&_[role=tooltip]]:right-0 [&_[role=tooltip]]:left-auto [&_[role=tooltip]]:translate-x-0">
              {actions}
            </div>
          )}
        </div>
        <div className="m-auto w-full max-w-[400px] py-10">{children}</div>
        {foot && <div className="text-[13px] text-ink-3">{foot}</div>}
      </main>
      {hero}
    </div>
  );
}

export interface AuthHeroProps {
  /** Canvas 3D của app (VD shield của WAF, radar cho nhân viên). Nên có aria-hidden. */
  canvas: ReactNode;
  /** Tên khối cho trình đọc màn hình, VD "Lá chắn website". */
  label: string;
  /** Viên trên trái, VD "Biên Hà Nội · trực tiếp". */
  live?: ReactNode;
  /** Viên trên phải: tiêu đề + nội dung, VD "Môi trường · Sản xuất". */
  event?: { title: ReactNode; value: ReactNode; tone?: "ok" | "bad" };
  title?: ReactNode;
  text?: ReactNode;
  /** Chú giải: vạch màu (class nền, VD "bg-neon") + chữ. */
  legend?: Array<{ label: ReactNode; color: string }>;
  /** Số liệu mono ở cuối dòng chú giải. */
  stat?: ReactNode;
  className?: string;
}

const PILL =
  "inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs backdrop-blur-md";

export function AuthHero({ canvas, label, live, event, title, text, legend, stat, className }: AuthHeroProps) {
  return (
    <aside
      aria-label={label}
      className={cx(
        "relative m-4 touch-pan-y overflow-hidden rounded-[28px] bg-auth-hero text-auth-hero-ink max-desk:hidden",
        className,
      )}
    >
      <div className="absolute inset-0 [&>canvas]:size-full">{canvas}</div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-linear-to-b from-transparent from-52% to-black/85"
      />
      {(live || event) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-6 flex flex-wrap items-start justify-between gap-2.5"
        >
          {live && (
            <span className={cx(PILL, "font-semibold text-code-ink")}>
              <i className="size-1.5 rounded-full bg-neon ring-3 ring-neon/25" />
              {live}
            </span>
          )}
          {event && (
            <span
              className={cx(
                PILL,
                "max-w-[340px] whitespace-nowrap",
                event.tone === "bad" ? "border-bad-dot/40 bg-bad-dot/15 text-auth-hero-ink" : "text-code-ink",
              )}
            >
              <b className="font-[650]">{event.title}</b>
              <span>·</span>
              <span className="truncate">{event.value}</span>
            </span>
          )}
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-8 bottom-8 flex flex-col gap-3.5">
        {title && (
          <h2 className="max-w-[520px] text-[clamp(26px,2.6vw,34px)] leading-[1.12] font-extrabold tracking-[-0.03em] text-balance">
            {title}
          </h2>
        )}
        {text && <p className="max-w-[480px] text-[15px] leading-relaxed text-auth-hero-ink/70">{text}</p>}
        {(legend?.length || stat) && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5 text-[12.5px] text-auth-hero-ink/70">
            {legend?.map((l, i) => (
              <span key={i} className="inline-flex items-center gap-2">
                <i className={cx("h-[3px] w-4 rounded-full", l.color)} />
                {l.label}
              </span>
            ))}
            {stat && <span className="font-mono">{stat}</span>}
          </div>
        )}
      </div>
    </aside>
  );
}
