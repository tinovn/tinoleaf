// tino-ui 2.22.1 (5dbf3c0). Không sửa tay: chạy sync
// Khối gắn vào slot của Topbar:
// - TopbarPicker: ô chọn ngữ cảnh không phải tài khoản (VD chọn website của WAF), slot `left`;
//   không dùng TopbarPicker để chọn tài khoản hay hiện gói (2.10.0: đổi tài khoản nằm trong AccountMenu, gói gộp vào QuotaChip);
// - QuotaChip: ô gói + hạn mức gộp một (WAF, Send, Uptime), LiveLink: "Lưu lượng trực tiếp" (WAF), slot `right`;
// - TopbarAlert: viên cảnh báo đỏ (VD "Đang bị tấn công" của WAF), slot `alert`;
// - EnvChip: chip môi trường của khu nhân viên (VD "Sản xuất"), slot `right`.
import { ChevronDown, ExternalLink, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLabels, useTinoLink } from "../../context/tino-ui-provider";
import { DuoIcon, type DuoIconName } from "../../icons/duo-icon";
import { Meter } from "../meter";
import { closeOnOutside, useLayer } from "../use-overlay";
import { cx, FOCUS_RING } from "../utils";
import { PickerList, type PickerOption } from "./picker-list";

export interface TopbarPickerProps {
  /** Nhãn của nút và danh sách cho trình đọc màn hình, VD "Chọn website". */
  label: string;
  /** Icon trong vòng tròn (ô chọn ngữ cảnh như website) hoặc chữ tắt. */
  icon?: DuoIconName;
  initials?: string;
  title: string;
  note?: string;
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  /** Dưới danh sách, VD nút "Thêm website". */
  footer?: ReactNode;
}

export function TopbarPicker({ label, icon, initials, title, note, value, options, onChange, footer }: TopbarPickerProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative min-w-[42px] flex-[0_4_auto] max-w-[240px] max-md:shrink-0 @max-[1050px]/top:max-w-[136px]">
      <button
        ref={button}
        type="button"
        title={note ? `${title} · ${note}` : title}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cx(
          // Dưới 768 px chữ và mũi tên ẩn: đệm đều 4 px quanh vòng ảnh đại diện (2.8.0; trước còn pr-2.5 thành đuôi lệch phải).
          // Không co dưới 42 px để hai bộ chọn đứng cạnh nhau ở dạng thu gọn không bị ép và chồng vòng icon.
          "flex h-[42px] w-full max-w-[240px] min-w-[42px] items-center gap-2 rounded-ctl bg-frame-ctl pr-2.5 pl-1 text-left text-frame-ink max-md:w-[42px] max-md:pr-1 @max-[1100px]/top:max-w-[200px]",
          FOCUS_RING,
        )}
      >
        <span className="sr-only">{label}: </span>
        <span aria-hidden="true" className="grid size-[34px] shrink-0 place-items-center rounded-full bg-brand-100 text-[12.5px] font-bold text-brand-ink">
          {icon ? <DuoIcon name={icon} className="size-[19px]" /> : initials}
        </span>
        <span className="min-w-0 flex-1 leading-tight max-md:sr-only">
          <b className="block truncate text-[13.5px] font-semibold">{title}</b>
          {note && <span className="block truncate text-[11.5px] text-frame-ink-3">{note}</span>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-frame-ink-3 max-md:hidden" strokeWidth={2} />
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
        className="left-0 w-[300px]"
      />
    </div>
  );
}

/** (2.12.0) Mức màu cho thanh và vòng hạn mức của QuotaChip. */
export type QuotaTone = "ok" | "warn" | "bad";

export interface QuotaRow {
  key: string;
  label: string;
  /** Chữ "đã dùng / giới hạn", VD "12 / 20" hoặc "3 / Không giới hạn" (app tự định dạng). */
  value: ReactNode;
  /** 0–100 (có thể vượt 100 sau khi hạ gói); null là không giới hạn: không vẽ thanh. */
  pct: number | null;
  /** (2.12.0) Vẽ gạch phân tách phía trên dòng (VD tách phần mua thêm). */
  divider?: boolean;
}

/** (2.5.0) Bảng chi tiết của ô hạn mức: bấm ô thì mở. */
export interface QuotaDetail {
  /** Tiêu đề và tên khung cho trình đọc màn hình, VD "Hạn mức gói". */
  title: string;
  /** Dòng dưới tiêu đề, VD "Gói Pro · Tiệm Bánh Xinh". */
  plan?: ReactNode;
  rows: QuotaRow[];
  /** Chu kỳ hoặc ghi chú cuối, VD "Chu kỳ tháng 11 · đặt lại ngày 01/12". */
  period?: ReactNode;
  /** Nút cuối khung; mặc định `href` + `label` của ô. `external`: mở thẻ mới (trang khách hàng Tino). */
  action?: { label: ReactNode; href: string; external?: boolean };
}

export interface QuotaChipProps {
  /** Trang mua thêm hoặc xem mức dùng. */
  href: string;
  used: string;
  max: string;
  /** VD "thư tháng này" hoặc "yêu cầu tháng 11". */
  note: string;
  /** 0–100; (2.12.0) `null` là không giới hạn: không vẽ thanh, hiện chữ "Không giới hạn" (hoặc `pctLabel`). */
  pct: number | null;
  /** (2.12.0) Chuỗi phần trăm do app định dạng (VD "dưới 1%", "trên 99%"), thay cho `${Math.round(pct)}%`. */
  pctLabel?: string;
  /** (2.12.0) Ghi đè mức màu thanh/vòng theo ngưỡng riêng của app; mặc định >= 90 "bad", >= 80 "warn", còn lại "ok". */
  tone?: QuotaTone;
  /** (2.12.0) Giữ số `used / max` hiển thị khi thu gọn và ở điện thoại thay vì chỉ còn thanh + phần trăm. */
  keepNumbers?: boolean;
  /** Nhãn của liên kết, VD "Mua thêm yêu cầu". */
  label: string;
  /** (2.10.0) Tên gói gộp chung trong ô hạn mức (VD "Gói Cao nhất", "Gói Pro"); nhỏ ở trên, đi trước thanh Meter. */
  plan?: ReactNode;
  /** (2.5.0) Có thì ô là nút mở bảng chi tiết thay cho liên kết. */
  detail?: QuotaDetail;
}

const resolveQuotaTone = (pct: number | null, tone?: QuotaTone): QuotaTone =>
  tone ?? (pct === null ? "ok" : pct >= 90 ? "bad" : pct >= 80 ? "warn" : "ok");

const QUOTA_BAR: Record<QuotaTone, string> = {
  ok: "bg-brand",
  warn: "bg-warn-bar",
  bad: "bg-bad-dot",
};
const QUOTA_RING: Record<QuotaTone, string> = {
  ok: "stroke-brand",
  warn: "stroke-warn-bar",
  bad: "stroke-bad-dot",
};
const QUOTA_TEXT: Record<QuotaTone, string> = {
  ok: "text-frame-ink",
  warn: "text-warn",
  bad: "text-bad",
};
const QUOTA_PANEL_TEXT: Record<QuotaTone, string> = {
  ok: "text-brand-ink",
  warn: "text-warn",
  bad: "text-bad",
};

function QuotaRing({ pct, tone, label, size = 34 }: { pct: number; tone?: QuotaTone; label?: string; size?: number }) {
  const c = 2 * Math.PI * 14;
  const value = Math.max(0, Math.min(100, pct));
  const resolved = resolveQuotaTone(pct, tone);
  return (
    <span className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 36 36" aria-hidden="true" className="size-full -rotate-90">
        <circle cx="18" cy="18" r="14" className="fill-none stroke-line-2 stroke-4" />
        <circle
          cx="18"
          cy="18"
          r="14"
          className={cx("fill-none stroke-4 [stroke-linecap:round]", QUOTA_RING[resolved])}
          strokeDasharray={`${(value / 100) * c} ${c}`}
        />
      </svg>
      <b className={cx("absolute inset-0 grid place-items-center font-bold tracking-[-0.02em] tabular-nums", size > 40 ? "text-[12px]" : "text-[9.5px]")}>
        {label ?? `${Math.round(value)}%`}
      </b>
    </span>
  );
}

const CHIP =
  "flex h-[42px] max-w-full min-w-0 shrink items-center gap-2 rounded-ctl bg-frame-ctl pl-3 text-left text-frame-ink @max-[1050px]/top:gap-1.5 @max-[1050px]/top:pl-2.5 max-md:px-2.5";
const COMPACT_SR = "max-xl:sr-only @max-[900px]/top:sr-only";
const COMPACT_HIDE = "max-xl:hidden @max-[900px]/top:hidden";

export function QuotaChip({ href, used, max, note, pct, pctLabel, tone, keepNumbers, label, plan, detail }: QuotaChipProps) {
  const labels = useLabels();
  const { Link } = useTinoLink();
  const unlimited = pct === null;
  const clamped = unlimited ? 0 : Math.min(100, Math.max(0, pct));
  const resolvedTone = resolveQuotaTone(pct, tone);
  const pctText = pctLabel ?? (unlimited ? labels.unlimited : `${Math.round(clamped)}%`);
  const fillWidth = clamped <= 0 ? 0 : Math.min(100, Math.max(4, clamped));
  const planText = typeof plan === "string" || typeof plan === "number" ? String(plan) : undefined;
  const usageBase = max ? `${used} / ${max}` : used;
  const usageLine = note ? `${usageBase} ${note}` : usageBase;
  const summaryTitle = [planText, usageLine, !usageLine.includes(pctText) ? pctText : undefined].filter(Boolean).join(" · ");

  // Dưới 1280 px (max-xl) hoặc vùng nội dung thanh trên < 900 px: mặc định chỉ hiện thanh + phần trăm (tên gói và số
  // đầy đủ giữ trong sr-only và title). Với `keepNumbers`, giữ số `used / max` hiển thị ở cả màn hẹp và điện thoại.
  // Thanh vẽ bằng span/i giống Meter (không đặt role="progressbar" lồng trong button/link).
  const body = keepNumbers ? (
    <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 overflow-hidden max-xl:flex-row max-xl:items-center max-xl:gap-2 @max-[900px]/top:flex-row @max-[900px]/top:items-center @max-[900px]/top:gap-2">
      <span
        className={cx(
          "flex min-w-0 items-center gap-1.5",
          unlimited ? "max-xl:contents @max-[900px]/top:contents" : "max-md:contents",
        )}
      >
        {plan && (
          <span className={cx("max-w-[116px] min-w-0 truncate text-[11px] leading-none font-semibold text-frame-ink-2", COMPACT_SR)}>
            {plan}
            {" "}
          </span>
        )}
        {!unlimited && (
          <span aria-hidden="true" className="h-1.5 w-10 shrink-0 overflow-hidden rounded-full bg-line-2 max-md:hidden">
            <i className={cx("block h-full rounded-[inherit]", QUOTA_BAR[resolvedTone])} style={{ width: `${fillWidth}%` }} />
          </span>
        )}
        <span className={cx("shrink-0 text-[11.5px] leading-none font-semibold tabular-nums", COMPACT_SR, QUOTA_TEXT[resolvedTone])}>
          {pctText}
        </span>
      </span>
      <span className="block max-w-[230px] min-w-0 truncate text-[12px] leading-tight tabular-nums @max-[1050px]/top:max-w-[180px] max-md:max-w-[164px]">
        {" "}
        <b className={cx("font-[650]", QUOTA_TEXT[resolvedTone])}>{used}</b>
        <span className="font-medium text-frame-ink-3">
          {max ? ` / ${max}` : unlimited ? ` · ${pctText}` : ""}
          {note && <span className={COMPACT_SR}>{` ${note}`}</span>}
        </span>
      </span>
    </span>
  ) : (
    <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 overflow-hidden max-xl:flex-initial max-xl:flex-row max-xl:items-center max-xl:gap-2 @max-[900px]/top:flex-initial @max-[900px]/top:flex-row @max-[900px]/top:items-center @max-[900px]/top:gap-2">
      <span className="flex min-w-0 items-center gap-1.5">
        {plan && (
          <span className={cx("max-w-[116px] min-w-0 truncate text-[11px] leading-none font-semibold text-frame-ink-2", COMPACT_SR)}>
            {plan}
            {" "}
          </span>
        )}
        {!unlimited && (
          <span aria-hidden="true" className="h-1.5 w-10 shrink-0 overflow-hidden rounded-full bg-line-2 max-md:w-8">
            <i className={cx("block h-full rounded-[inherit]", QUOTA_BAR[resolvedTone])} style={{ width: `${fillWidth}%` }} />
          </span>
        )}
        <span className={cx("shrink-0 text-[11.5px] leading-none font-semibold tabular-nums", QUOTA_TEXT[resolvedTone])}>
          {pctText}
        </span>
      </span>
      <span className={cx("block max-w-[230px] min-w-0 truncate text-[12px] leading-tight tabular-nums @max-[1050px]/top:max-w-[180px]", COMPACT_SR)}>
        {" "}
        <b className="font-[650] text-frame-ink">{used}</b>
        <span className="font-medium text-frame-ink-3">
          {max ? ` / ${max}` : ""}
          {note ? ` ${note}` : ""}
        </span>
      </span>
    </span>
  );

  if (detail) {
    return (
      <QuotaChipDetail
        detail={detail}
        plan={plan}
        href={href}
        label={label}
        pct={pct}
        pctLabel={pctLabel}
        pctText={pctText}
        tone={resolvedTone}
        fillWidth={fillWidth}
        title={summaryTitle}
        body={body}
      />
    );
  }
  return (
    <Link
      href={href}
      title={summaryTitle}
      className={cx(CHIP, "pr-1 max-xl:pr-2.5 @max-[900px]/top:pr-2.5", FOCUS_RING)}
    >
      <span className="sr-only">{label}: </span>
      {body}
      <span
        aria-hidden="true"
        className={cx("grid size-[34px] shrink-0 place-items-center rounded-full bg-brand-fill text-on-brand", COMPACT_HIDE)}
      >
        <Plus className="size-4" strokeWidth={2.4} />
      </span>
    </Link>
  );
}

/** Ô hạn mức có bảng chi tiết. Khung nằm ngay sau nút (Tab đi thẳng vào), Esc hoặc bấm ra ngoài thì đóng.
 *  Dưới 1280 px nút chỉ còn thanh + phần trăm (hoặc giữ số `used / max` khi bật `keepNumbers`); dưới 768 px khung trải ngang màn hình. */
function QuotaChipDetail({
  detail,
  plan,
  href,
  label,
  pct,
  pctLabel,
  pctText,
  tone,
  fillWidth,
  title,
  body,
}: {
  detail: QuotaDetail;
  plan?: ReactNode;
  href: string;
  label: string;
  pct: number | null;
  pctLabel?: string;
  pctText: string;
  tone: QuotaTone;
  fillWidth: number;
  title: string;
  body: ReactNode;
}) {
  const labels = useLabels();
  const { Link } = useTinoLink();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayer(open, () => {
    setOpen(false);
    button.current?.focus();
  });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) closeOnOutside(panel.current, button.current, () => setOpen(false));
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const action = detail.action ?? { label, href };
  const detailPlan = detail.plan ?? plan;
  const longPctLabel = pct !== null && pctLabel !== undefined && pctLabel.length > 4;
  const actionCls = cx(
    "inline-flex h-10 w-full items-center justify-center gap-2 rounded-tile bg-brand-fill px-4 text-sm font-semibold text-on-brand hover:bg-brand-fill-hover",
    FOCUS_RING,
  );
  return (
    <div className="relative min-w-0 shrink">
      <button
        ref={button}
        type="button"
        title={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className={cx(CHIP, "pr-2.5 @max-[1050px]/top:pr-2", FOCUS_RING)}
      >
        <span className="sr-only">{detail.title}: </span>
        {body}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-frame-ink-3 max-md:hidden" strokeWidth={2} />
      </button>
      {open && (
        <div
          ref={panel}
          id={id}
          role="dialog"
          aria-label={detail.title}
          className="absolute top-[calc(100%+8px)] right-0 z-50 flex w-[320px] flex-col gap-4 rounded-2xl bg-panel p-4 text-ink shadow-pop [--color-focus:var(--color-ink)] max-md:fixed max-md:inset-x-3 max-md:top-[64px] max-md:w-auto"
        >
          {pct === null ? (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <b className="block text-sm font-[650]">{detail.title}</b>
                {detailPlan && <span className="block truncate text-[12.5px] text-ink-3">{detailPlan}</span>}
              </div>
              <span className="shrink-0 text-[12.5px] font-semibold text-brand-ink">{pctText}</span>
            </div>
          ) : longPctLabel ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <b className="block text-sm font-[650]">{detail.title}</b>
                  {detailPlan && <span className="block truncate text-[12.5px] text-ink-3">{detailPlan}</span>}
                </div>
                <span className={cx("shrink-0 text-[12.5px] font-semibold tabular-nums", QUOTA_PANEL_TEXT[tone])}>
                  {pctLabel}
                </span>
              </div>
              <span aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-panel-3">
                <i className={cx("block h-full rounded-[inherit]", QUOTA_BAR[tone])} style={{ width: `${fillWidth}%` }} />
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <QuotaRing pct={pct} tone={tone} label={pctLabel} size={46} />
              <div className="min-w-0">
                <b className="block text-sm font-[650]">{detail.title}</b>
                {detailPlan && <span className="block truncate text-[12.5px] text-ink-3">{detailPlan}</span>}
              </div>
            </div>
          )}
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {detail.rows.map((r) => (
              <li key={r.key} className={r.divider ? "border-t border-line pt-3" : undefined}>
                {r.pct === null ? (
                  <div className="flex items-center justify-between gap-3 text-[13.5px]">
                    <span className="text-ink-2">{r.label}</span>
                    <span className="font-semibold text-ink tabular-nums">{r.value}</span>
                  </div>
                ) : (
                  <Meter label={r.label} value={r.value} pct={r.pct} />
                )}
              </li>
            ))}
          </ul>
          {detail.period && <p className="m-0 border-t border-line pt-3 text-xs text-ink-3">{detail.period}</p>}
          {action.external ? (
            <a href={action.href} target="_blank" rel="noopener noreferrer" className={actionCls} onClick={() => setOpen(false)}>
              {action.label}
              <ExternalLink aria-hidden="true" className="size-4" strokeWidth={2} />
              <span className="sr-only">{labels.opensNewTab}</span>
            </a>
          ) : (
            <Link href={action.href} className={actionCls} onClick={() => setOpen(false)}>
              {action.label}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export function LiveLink({ href }: { href: string }) {
  const { Link } = useTinoLink();
  const labels = useLabels();
  return (
    <Link
      href={href}
      title={labels.liveTraffic}
      className={cx(
        "flex h-[42px] shrink-0 items-center gap-2 rounded-ctl bg-frame-ctl pr-3.5 pl-3 text-[13.5px] font-semibold whitespace-nowrap text-frame-ink hover:text-brand-ink @max-[1050px]/top:px-2.5 max-md:hidden",
        FOCUS_RING,
      )}
    >
      <i className="size-2 rounded-full bg-brand ring-4 ring-brand-100" />
      <span className="@max-[1600px]/top:sr-only">{labels.liveTraffic}</span>
      <DuoIcon name="radar" className="size-[19px] text-brand-ink" />
    </Link>
  );
}

export function TopbarAlert({ href, children }: { href: string; children: ReactNode }) {
  const { Link } = useTinoLink();
  return (
    <Link
      href={href}
      className={cx(
        "flex h-[42px] shrink-0 items-center gap-2 rounded-ctl bg-bad-bg pr-3.5 pl-3 text-[13.5px] font-semibold whitespace-nowrap text-bad @max-[1050px]/top:px-2 @max-[1050px]/top:text-xs",
        FOCUS_RING,
      )}
    >
      <i className="size-2 animate-pulse rounded-full bg-bad-dot" />
      <span className="@max-[800px]/top:sr-only">{children}</span>
    </Link>
  );
}

/** Môi trường của khu nhân viên (VD "Sản xuất"). Thanh trên từ 768 px; 768–1024 px hiện `short` nếu có (VD bỏ tên
 *  máy). Dưới 768 px thanh trên hết chỗ: truyền cùng chữ vào `Sidebar env` để hiện ở chân ngăn kéo (2.4.0). */
export function EnvChip({ children, short }: { children: ReactNode; short?: ReactNode }) {
  return (
    <span className="flex h-[42px] items-center gap-2 rounded-full bg-frame-ctl px-3.5 text-[13.5px] font-semibold whitespace-nowrap text-frame-ink max-md:hidden">
      <i aria-hidden="true" className="size-2 shrink-0 rounded-full bg-neon ring-4 ring-neon/20" />
      {short === undefined ? (
        children
      ) : (
        <>
          <span className="max-desk:hidden">{children}</span>
          <span className="desk:hidden">{short}</span>
        </>
      )}
    </span>
  );
}
