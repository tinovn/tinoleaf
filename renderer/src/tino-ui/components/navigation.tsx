// tino-ui 2.24.1 (52c5a77). Không sửa tay: chạy sync
import { Check, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useLabels, useTinoLink } from "../context/tino-ui-provider";
import { DuoIcon, type DuoIconName } from "../icons/duo-icon";
import { StatusBadge } from "./badge";
import { centerTabScrollLeft, fitTabRow, useScrollEdges, type FadeSurface } from "./page-tabs-scroll";
import { IconTile } from "./tile";
import { cx, FOCUS_RING, type Hue, type Tone } from "./utils";

export interface BreadcrumbsProps {
  items: Array<[string, string?]>;
  className?: string;
}

/** Đường dẫn cấp trang; mục cuối mang aria-current="page". */
export function Breadcrumbs({ items, className }: BreadcrumbsProps) {
  const labels = useLabels();
  const { Link } = useTinoLink();
  return (
    <nav
      aria-label={labels.breadcrumbs}
      className={cx("mb-3 flex flex-wrap items-center gap-1.5 text-[13.5px] text-ink-3", className)}
    >
      {items.map(([label, href], i) =>
        i < items.length - 1 ? (
          <span key={`${label}-${i}`} className="contents">
            {href ? (
              <Link href={href} className={cx("hover:text-ink", FOCUS_RING)}>
                {label}
              </Link>
            ) : (
              <span>{label}</span>
            )}
            <ChevronRight aria-hidden="true" className="size-3.5" strokeWidth={2} />
          </span>
        ) : (
          <span key={`${label}-${i}`} aria-current="page" className="text-ink">
            {label}
          </span>
        ),
      )}
    </nav>
  );
}

export interface PageHeaderProps {
  title: string;
  sub?: ReactNode;
  /** (2.10.0) Liên kết quay lại (VD `<BackLink>`) đặt phía trên tiêu đề, cách 8 px. */
  back?: ReactNode;
  /** (2.10.0) Hàng thông tin ngắn ngay dưới tiêu đề/mô tả (VD nhãn trạng thái + thời điểm), cách 8 px. */
  meta?: ReactNode;
  icon?: DuoIconName;
  hue?: Hue;
  badge?: [Tone, string];
  actions?: ReactNode;
  className?: string;
}

/** (2.19.2) Bề rộng (px) để tiêu đề 26/700 nằm trong 2 dòng: ước 14 px mỗi ký tự (chữ Việt Inter đậm 26 px đo được
 *  khoảng 13,3 px), nửa số ký tự cộng 4 ký tự dư cho chỗ ngắt từ, cộng icon 52 px và khe 16 px khi có icon. */
function pageTitleMinWidth(title: string, withIcon: boolean): number {
  return (Math.ceil(title.length / 2) + 4) * 14 + (withIcon ? 68 : 0);
}

/** Đầu trang gọn: BackLink 13 px (tuỳ chọn), tiêu đề 26/700, mô tả 14 px tối đa 72ch, hàng meta và nhóm nút căn theo dòng tiêu đề.
 *  (2.19.1) Cột chữ của tiêu đề luôn rộng ít nhất 20rem (khối tiêu đề 24rem khi có icon 52 px). Khi nhóm nút không còn đủ chỗ
 *  bên cạnh, cả nhóm xuống hàng riêng dưới tiêu đề và tự xuống dòng; nút không bao giờ đè lên tiêu đề.
 *  (2.19.2) Cột tiêu đề còn rộng ít nhất bằng chỗ để tiêu đề nằm trong 2 dòng (`pageTitleMinWidth`), nên tiêu đề dài không bị bẻ
 *  thành 3–4 dòng cạnh nhóm nút ở màn rộng; khi đó nhóm nút xuống hàng riêng. */
export function PageHeader({ title, sub, back, meta, icon, hue, badge, actions, className }: PageHeaderProps) {
  return (
    <div className={cx("mb-5", className)}>
      {back && <div className="mb-2">{back}</div>}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 max-sm:flex-col">
        <div
          className={cx(
            "flex flex-1 items-start gap-4 max-sm:w-full",
            icon
              ? "min-w-[min(100%,max(24rem,var(--page-title-min)))]"
              : "min-w-[min(100%,max(20rem,var(--page-title-min)))]",
          )}
          style={{ "--page-title-min": `${pageTitleMinWidth(title, Boolean(icon))}px` } as CSSProperties}
        >
          {icon && <IconTile icon={icon} hue={hue} size={52} className="shrink-0" />}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[26px] leading-tight font-bold tracking-[-0.025em] text-ink">{title}</h1>
              {badge && <StatusBadge tone={badge[0]}>{badge[1]}</StatusBadge>}
            </div>
            {sub && <p className="mt-1 max-w-[72ch] text-sm text-ink-3">{sub}</p>}
            {meta && <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-3">{meta}</div>}
          </div>
        </div>
        {actions && (
          // Dưới 640 px nút có chữ giãn chia đều hàng; nút chỉ có icon (button có aria-label: Menu "…", Popover "?", Button
          // không chữ) giữ cỡ (2.11.1).
          <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2.5 max-sm:w-full max-sm:[&>*:not(button[aria-label])]:flex-1">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

/** Ẩn khỏi mắt mà vẫn là phần tử `display: inline` cạnh nhãn: tên truy cập ghép liền ("Mục, gói hiện tại chưa gồm").
 *  Phần tử `sr-only` (position: absolute) bị trình duyệt chèn khoảng trắng trước dấu phẩy. */
const INLINE_SR = "[font-size:0]";

/** Vòng focus nằm trong hộp của tab để không bị vùng cuộn ngang cắt mất ở mép trên/dưới. */
const TAB_FOCUS_RING = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

function isErrorCount(count: number | string | undefined): boolean {
  return typeof count === "string" && /(^|[\s,(])(lỗi|errors?)([\s,)]|$)/i.test(count.trim());
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function alignTab(row: HTMLDivElement, tab: HTMLElement | null, animate: boolean) {
  if (!tab) return;
  const left = centerTabScrollLeft({
    tabOffsetLeft: tab.offsetLeft,
    tabOffsetWidth: tab.offsetWidth,
    rowClientWidth: row.clientWidth,
    rowScrollWidth: row.scrollWidth,
  });
  if (left === null) return;
  if (animate && typeof row.scrollTo === "function") {
    row.scrollTo({ left, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  } else {
    row.scrollLeft = left;
  }
}

export type PageTabCountTone = "default" | "bad";

export type PageTabItem<V extends string = string> =
  | [value: V, label: string, href?: string, locked?: boolean]
  | {
      value: V;
      label: string;
      href?: string;
      locked?: boolean;
      /** (2.21.0) Biểu tượng đặt trước nhãn tab (tự bọc `aria-hidden="true"`). */
      icon?: ReactNode;
      /** (2.10.0) Viên số đếm hoặc nhãn ngắn sau tên tab (VD 12, "99+", "Lỗi"). */
      count?: number | string;
      /** (2.10.0) Tông màu cho `count`; chuỗi chứa "lỗi"/"error" tự dùng tông `bad`. */
      countTone?: PageTabCountTone;
    };

export interface PageTabsProps<V extends string = string> {
  value: V;
  tabs: Array<PageTabItem<V>>;
  onChange?: (v: V) => void;
  label: string;
  /** (2.10.0) Tiền tố sinh `id` (`${idPrefix}-tab-${value}`) và `aria-controls` (`${idPrefix}-panel-${value}`). */
  idPrefix?: string;
  /** (2.10.0) `auto` (mặc định): mũi tên đổi tab ngay; `manual`: mũi tên chỉ dời focus, Enter/Space mới chọn. */
  activation?: "auto" | "manual";
  /** Nơi đặt dải tab (2.24.0): `canvas` (mặc định) vẽ thanh trắng ôm vừa các tab; `panel` khi đặt trong thẻ hoặc khung nổi
   *  đã có nền trắng: chỉ còn viên chọn và vạch ngăn dưới hết bề ngang. */
  surface?: FadeSurface;
  /** (2.21.0) Khe cuối dải tab (VD nút "+ Lưu lối tắt" hoặc menu thao tác), nằm ngoài `role="tablist"`. */
  trailing?: ReactNode;
  className?: string;
}

/** (2.10.0) Thuộc tính ARIA gắn lên vùng nội dung tabpanel khớp với `PageTabs idPrefix`. */
export function pageTabPanelProps(
  idPrefix: string,
  value: string,
): {
  role: "tabpanel";
  id: string;
  "aria-labelledby": string;
} {
  return {
    role: "tabpanel",
    id: `${idPrefix}-panel-${value}`,
    "aria-labelledby": `${idPrefix}-tab-${value}`,
  };
}

/** Tab cấp trang (2.24.0): thanh trắng bo góc như thẻ, tab đang chọn là viên xanh nhạt chữ xanh trượt theo lựa chọn.
 *  (2.24.1) Dải không đủ chỗ thì tự ẩn icon và bớt khe để nhiều tab hơn nằm vừa một hàng.
 *  Hỗ trợ nút onChange hoặc liên kết href, icon (ẩn dưới 640 px), mục khoá theo gói, viên count, idPrefix, kích hoạt
 *  auto/manual, tự căn giữa và mép mờ hai bên khi tràn ngang. */
export function PageTabs<V extends string>({
  value,
  tabs,
  onChange,
  label,
  idPrefix,
  activation = "auto",
  surface = "canvas",
  trailing,
  className,
}: PageTabsProps<V>) {
  const labels = useLabels();
  const { Link, navigate } = useTinoLink();
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const prevValueRef = useRef(value);
  const items = tabs.map((t) =>
    Array.isArray(t)
      ? { value: t[0], label: t[1], href: t[2], locked: t[3], icon: undefined, count: undefined, countTone: undefined }
      : t,
  );
  const activeIdx = items.findIndex((t) => t.value === value);
  const focusIdx = activeIdx >= 0 ? activeIdx : 0;

  // Viên nền của tab đang chọn, đo từ chính tab đó để trượt khi đổi lựa chọn. Chưa đo được (HTML dựng sẵn, dải đang ẩn) thì
  // tab tự tô nền.
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const measurePill = useCallback(() => {
    const tab = listRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    const left = tab?.offsetLeft ?? 0;
    const width = tab?.offsetWidth ?? 0;
    setPill((prev) => (width === 0 ? null : prev?.left === left && prev.width === width ? prev : { left, width }));
  }, []);
  const rowKey = items
    .map((t) => `${t.label}|${t.count ?? ""}|${t.icon ? 1 : 0}|${t.locked ? 1 : 0}`)
    .join("\n");
  useLayoutEffect(() => {
    if (listRef.current) fitTabRow(listRef.current);
  }, [rowKey, value, surface]);
  // Chạy sau mỗi lần vẽ: nhãn, số đếm hoặc icon đổi cũng làm tab đổi chỗ.
  useLayoutEffect(measurePill);

  const realign = useCallback(() => {
    const row = listRef.current;
    if (!row) return;
    fitTabRow(row);
    const tab = row.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    alignTab(row, tab, false);
    measurePill();
  }, [measurePill]);

  const { edges, refresh } = useScrollEdges(listRef, items.length, realign, rootRef);

  // Căn tab đang chọn vào giữa hàng khi tràn ngang: lúc gắn đặt ngay, lúc đổi tab cuộn mượt (trừ reduced motion).
  // Không dùng scrollIntoView để trang không bị nhảy theo chiều dọc.
  useEffect(() => {
    const changed = prevValueRef.current !== value;
    prevValueRef.current = value;
    const row = listRef.current;
    if (!row || activeIdx < 0 || activeIdx >= items.length) return;
    const tab = row.querySelectorAll<HTMLElement>('[role="tab"]')[activeIdx] ?? null;
    alignTab(row, tab, changed);
    refresh();
  }, [value, activeIdx, items.length, refresh]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>, idx: number) => {
    const len = items.length;
    if (len === 0) return;
    if (activation === "manual" && (e.key === "Enter" || e.key === " ")) {
      const current = items[idx];
      if (!current) return;
      e.preventDefault();
      onChange?.(current.value);
      if (current.href) navigate(current.href);
      return;
    }
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % len;
    else if (e.key === "ArrowLeft") next = (idx - 1 + len) % len;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = len - 1;
    if (next < 0) return;
    const target = items[next];
    if (!target) return;
    e.preventDefault();
    const row = listRef.current;
    const targetEl = row?.querySelectorAll<HTMLElement>('[role="tab"]')[next] ?? null;
    targetEl?.focus({ preventScroll: true });
    if (activation === "manual") {
      if (row) {
        alignTab(row, targetEl, true);
        refresh();
      }
      return;
    }
    onChange?.(target.value);
    if (target.href) navigate(target.href);
  };

  const inPanel = surface === "panel";
  const hasTrailing = trailing !== undefined && trailing !== null && trailing !== false;

  const tabNodes = items.map((t, i) => {
    const selected = t.value === value;
    const tabIndex = i === focusIdx ? 0 : -1;
    const tabId = idPrefix ? `${idPrefix}-tab-${t.value}` : undefined;
    const panelId = idPrefix ? `${idPrefix}-panel-${t.value}` : undefined;
    const hasCount = t.count !== undefined && t.count !== null && t.count !== "";
    const badCount = hasCount && (t.countTone === "bad" || isErrorCount(t.count));
    const cls = cx(
      // transition-none: tránh quy tắc reduced-motion (transition-duration: 0.01ms trên *) làm trễ đổi font-weight khi đo căn giữa.
      "relative inline-flex shrink-0 items-center rounded-[calc(var(--radius-tile)-2px)] whitespace-nowrap transition-none",
      inPanel
        ? "h-9 gap-1.5 px-3 text-sm"
        : "h-10 gap-2 px-4 text-[14.5px] max-sm:px-2.5 max-sm:text-sm sm:in-data-[tabs-tight]:px-3 sm:in-data-[tabs-tight]:text-sm",
      TAB_FOCUS_RING,
      selected
        ? cx("font-semibold text-brand-ink forced-colors:underline", !pill && "bg-brand-100")
        : "font-medium text-ink-2 hover:bg-panel-2 hover:text-ink",
    );
    const title = t.locked ? `${t.label} (${labels.navLocked})` : undefined;
    const iconNode = t.icon !== undefined && t.icon !== null && t.icon !== false && (
      <span
        aria-hidden="true"
        className={cx(
          "inline-flex shrink-0 items-center max-sm:hidden sm:in-data-[tabs-tight]:hidden [&_svg]:size-[18px]",
          !selected && "text-ink-3",
        )}
      >
        {t.icon}
      </span>
    );
    const labelNode = t.locked ? (
      <span>
        {t.label}
        <span className={INLINE_SR}>, {labels.navLocked}</span>
      </span>
    ) : (
      t.label
    );
    const countNode = hasCount && (
      <>
        {" "}
        <span
          className={cx(
            "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums",
            badCount ? "bg-bad-bg text-bad" : selected ? "bg-panel text-brand-ink" : "bg-panel-3 text-ink-2",
          )}
        >
          {t.count}
        </span>
      </>
    );
    const lockNode = t.locked && (
      <DuoIcon
        name="lock"
        aria-hidden="true"
        className={cx("size-4 shrink-0", selected ? "text-brand-ink" : "text-ink-3")}
      />
    );
    const content = (
      <>
        {iconNode}
        {labelNode}
        {countNode}
        {lockNode}
      </>
    );
    const handleClick = () => onChange?.(t.value);
    const handleKey = (e: KeyboardEvent<HTMLElement>) => onKeyDown(e, i);
    return t.href ? (
      <Link
        key={t.value}
        id={tabId}
        href={t.href}
        role="tab"
        aria-selected={selected}
        aria-controls={panelId}
        tabIndex={tabIndex}
        title={title}
        onClick={handleClick}
        onKeyDown={handleKey}
        className={cls}
      >
        {content}
      </Link>
    ) : (
      <button
        key={t.value}
        id={tabId}
        type="button"
        role="tab"
        aria-selected={selected}
        aria-controls={panelId}
        tabIndex={tabIndex}
        title={title}
        onClick={handleClick}
        onKeyDown={handleKey}
        className={cls}
      >
        {content}
      </button>
    );
  });

  const fadeCls = cx(
    "pointer-events-none absolute w-7 from-panel to-transparent transition-opacity duration-150 motion-reduce:transition-none",
    inPanel ? "top-0 bottom-px" : "inset-y-1.5",
  );
  const tabList = (
    <>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        className={cx(
          "relative flex gap-1 overflow-x-auto [scrollbar-width:none]",
          inPanel ? cx("py-1", !hasTrailing && "border-b border-line") : "rounded-[calc(var(--radius-tile)-2px)]",
        )}
      >
        {pill && (
          <span
            aria-hidden="true"
            data-tab-pill=""
            className={cx(
              "pointer-events-none absolute left-0 rounded-[calc(var(--radius-tile)-2px)] bg-brand-100 transition-[translate,width] duration-200 ease-out motion-reduce:transition-none",
              inPanel ? "inset-y-1" : "inset-y-0",
            )}
            style={{ translate: `${pill.left}px 0`, width: pill.width }}
          />
        )}
        {tabNodes}
      </div>
      <span
        aria-hidden="true"
        data-scroll-fade="left"
        className={cx(fadeCls, "bg-linear-to-r", inPanel ? "left-0" : "left-1.5", edges.left ? "opacity-100" : "opacity-0")}
      />
      <span
        aria-hidden="true"
        data-scroll-fade="right"
        className={cx(fadeCls, "bg-linear-to-l", inPanel ? "right-0" : "right-1.5", edges.right ? "opacity-100" : "opacity-0")}
      />
    </>
  );

  // `[:where(&)]:mb-5` có độ ưu tiên 0 nên `className="mb-0"` của app thắng, không cần `mb-0!`.
  return (
    <div
      ref={rootRef}
      className={cx(
        "relative flex items-center gap-2 [:where(&)]:mb-5",
        inPanel && hasTrailing && "border-b border-line",
        className,
      )}
    >
      <div
        className={cx(
          "relative min-w-0",
          // Chưa có tab nào (chỉ còn `trailing`): không để lại thanh trắng rỗng.
          items.length === 0 && "hidden",
          inPanel ? "flex-1" : "rounded-[calc(var(--radius-tile)+4px)] bg-panel p-1.5 shadow-card",
        )}
      >
        {tabList}
      </div>
      {hasTrailing && <div className="ml-auto flex shrink-0 items-center gap-1.5">{trailing}</div>}
    </div>
  );
}

export interface StepperProps {
  steps: string[];
  current: number;
  done?: boolean[];
  disabled?: boolean[];
  captions?: string[];
  onStepClick?: (index: number) => void;
  className?: string;
}

/** Các bước của màn tạo mới: xong = nền brand + dấu tích, đang ở = nền ink. */
export function Stepper({ steps, current, done, disabled, captions, onStepClick, className }: StepperProps) {
  const labels = useLabels();
  return (
    <ol aria-label={labels.steps} className={cx("mb-6 flex items-center gap-3", className)}>
      {steps.map((s, i) => {
        const isDone = done ? Boolean(done[i]) : i < current;
        const isCurrent = i === current;
        const isDisabled = Boolean(disabled?.[i]);
        const interactive = Boolean(onStepClick);
        const canClick = interactive && !isDisabled;
        const caption = captions?.[i];
        const hideBelowMd = interactive ? "max-[767px]:sr-only" : "max-[767px]:hidden";

        const circle = (
          <span
            className={cx(
              "grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums",
              isDone ? "bg-brand-fill text-on-brand" : isCurrent ? "bg-ink text-panel" : "text-ink-3 ring-1 ring-line-2 ring-inset",
              canClick &&
                (isDone
                  ? "transition-colors group-hover:bg-brand-fill-hover"
                  : !isCurrent && "transition-colors group-hover:text-ink group-hover:ring-ink"),
            )}
          >
            {isDone ? <Check aria-hidden="true" className="size-4" strokeWidth={2.6} /> : i + 1}
          </span>
        );

        const nameCls = cx(
          "text-sm whitespace-nowrap",
          isCurrent ? "font-semibold text-ink" : "font-medium text-ink-3",
          canClick && !isCurrent && "transition-colors group-hover:text-ink",
        );

        const label = caption ? (
          <span className={cx("flex min-w-0 flex-col text-left", hideBelowMd)}>
            <span className={cx(nameCls, "leading-tight")}>{s}</span>{" "}
            <span className="text-xs whitespace-nowrap text-ink-3">{caption}</span>
          </span>
        ) : (
          <span className={cx(nameCls, hideBelowMd)}>{s}</span>
        );

        const connector = i < steps.length - 1 && (
          <i aria-hidden="true" className={cx("h-0.5 min-w-3 flex-1 rounded-full", isDone ? "bg-brand" : "bg-line")} />
        );

        return (
          <li
            key={`${s}-${i}`}
            aria-current={isCurrent ? "step" : undefined}
            className={cx("flex min-w-0 items-center gap-2.5", i < steps.length - 1 && "flex-1")}
          >
            {onStepClick ? (
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => onStepClick(i)}
                className={cx(
                  "relative flex min-w-0 items-center gap-2.5 rounded-ctl text-left",
                  FOCUS_RING,
                  isDisabled ? "disabled:cursor-not-allowed disabled:opacity-40" : "group cursor-pointer",
                )}
              >
                {circle} {label}
                {isDone && <span className="sr-only"> {labels.stepDone}</span>}
              </button>
            ) : (
              <>
                {circle}
                {label}
              </>
            )}
            {connector}
          </li>
        );
      })}
    </ol>
  );
}
