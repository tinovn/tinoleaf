// tino-ui 2.24.2 (f5162ce). Không sửa tay: chạy sync
// Thanh bên 264 (thu gọn 84 từ 1025 px: icon trên, chữ 10.5 dưới; ≤1024 px là ngăn kéo).
// Không chứa logo hay tên tool cố định: app truyền `brand` (cấu hình 4 tool ở brand/products.ts).
// Không hiện thanh cuộn: menu dài thì có nút "Xem thêm / Lên đầu" ở đáy.
// 2.20.0: nhóm không `label` (và không `picker`) đứng ngay sau một nhóm có `label` mở đầu bằng vạch ngang 1 px
// (`frame-div`, `aria-hidden`) để tách mục đứng riêng khỏi nhóm trên, ở cả trạng thái mở rộng lẫn thu gọn (`mini`).
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { useLabels, useTinoLink } from "../../context/tino-ui-provider";
import { DuoIcon, type DuoIconName } from "../../icons/duo-icon";
import { useOverlay } from "../use-overlay";
import { cx, FOCUS_RING } from "../utils";
import { useFrame } from "./app-frame";
import { useFrameNavLeave } from "./frame-nav-leave";
import { SidebarPicker, type SidebarPickerProps } from "./sidebar-picker";

export interface NavItem {
  key: string;
  label: string;
  icon: DuoIconName;
  href: string;
  /** Số ở cuối mục. Chuỗi (2.3.0) cho số chưa đủ, VD "99+" hoặc "3+". */
  count?: number | string;
  /** (2.5.0) Câu đọc cho số đếm thay cho con số trần, VD "3 thành phần cần chú ý"; không có thì đọc số như cũ. */
  countLabel?: string;
  /** (2.3.0) Gói hiện tại chưa gồm tính năng này: icon khoá sau nhãn, tên đọc thêm nhãn `navLocked`.
   *  Mục vẫn bấm được (app dẫn tới trang nâng gói). */
  locked?: boolean;
}

export interface NavGroup {
  label?: string;
  /** Nhóm có ô chọn (VD "Dự án · …" của Feedback): tên nhóm thành nút mở danh sách. */
  picker?: Omit<SidebarPickerProps, "label">;
  items: NavItem[];
}

export interface SidebarBrand {
  /** Trang đầu của tool. */
  href: string;
  /** Tên tool hiện cạnh logo, VD "WAF". */
  name: string;
  /** Logo đầy đủ (app lo bản sáng/tối, VD `dark:hidden admin:hidden`). */
  logo: ReactNode;
  /** Icon vuông hiện khi thu gọn. */
  mark: ReactNode;
}

export interface SidebarProps {
  brand: SidebarBrand;
  groups: NavGroup[];
  /** key của mục đang mở. */
  current: string;
  /** Chân thanh bên, VD link "Khu khách hàng Tino" hoặc "1 sự cố đang mở". */
  footer?: ReactNode;
  /** (2.4.0) Môi trường (cùng chữ với EnvChip): hiện ở chân ngăn kéo dưới 768 px, nơi thanh trên không còn chỗ. */
  env?: ReactNode;
}

function useMoreButton(nav: RefObject<HTMLElement | null>) {
  const [more, setMore] = useState<"down" | "up" | null>(null);
  useEffect(() => {
    const n = nav.current;
    if (!n) return;
    const measure = () => {
      const over = n.scrollHeight - n.clientHeight > 4;
      const down = over && n.scrollTop + n.clientHeight < n.scrollHeight - 4;
      setMore(over ? (down ? "down" : "up") : null);
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(n);
    n.addEventListener("scroll", measure);
    return () => {
      ro?.disconnect();
      n.removeEventListener("scroll", measure);
    };
  }, [nav]);
  return more;
}

/** ≤1024 px thanh bên là ngăn kéo (cùng mốc 1025 px của `desk` và của AppFrame). */
const DRAWER_QUERY = "(max-width: 1024px)";

function subscribeDrawer(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(DRAWER_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useDrawerMode(): boolean {
  return useSyncExternalStore(
    subscribeDrawer,
    () => typeof window.matchMedia === "function" && window.matchMedia(DRAWER_QUERY).matches,
    () => false,
  );
}

/** Ẩn khỏi mắt mà vẫn là phần tử `display: inline` cạnh nhãn: tên truy cập ghép liền ("Dự án, 2 dự án…"). Phần tử
 *  không inline (`sr-only` = absolute, `inline-block`) bị tính tên chèn khoảng trắng hai bên ("Dự án , 2…").
 *  Cỡ chữ 0 thì không chiếm chỗ (nhãn cắt "…" như cũ); cây trợ năng của Chromium vẫn đọc chữ này (đã kiểm qua CDP). */
const INLINE_SR = "[font-size:0]";

/** Môi trường ở chân ngăn kéo thanh bên, chỉ dưới 768 px (Sidebar `env`). */
function EnvDrawerChip({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-9 items-center gap-2 rounded-full bg-frame-ctl px-3 text-[13px] font-semibold text-frame-ink md:hidden">
      <i aria-hidden="true" className="size-2 shrink-0 rounded-full bg-neon ring-4 ring-neon/20" />
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

export function Sidebar({ brand, groups, current, footer, env }: SidebarProps) {
  const labels = useLabels();
  const { Link } = useTinoLink();
  const { navOpen, closeNav, navId } = useFrame();
  const { returnFocus, leaveNav } = useFrameNavLeave();
  const drawer = useDrawerMode();
  const aside = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  const more = useMoreButton(nav);
  useOverlay(navOpen, aside, closeNav, { returnFocus });

  // Mở trang hoặc đổi trang: cuộn danh sách để mục đang chọn nằm trong vùng nhìn (2.8.0; menu dài ở 1440×900
  // để mục cuối khuất dưới nút "Xem thêm"). Chỉ cuộn danh sách, không cuộn trang. Chạy lại khi nút "Xem thêm"
  // hiện ra (danh sách ngắn đi 44 px), nhưng không khi nút chỉ đổi chiều: nút đổi chiều đúng lúc người dùng cuộn tới
  // cuối, chạy lại lúc đó là kéo danh sách giật ngược về mục đang chọn.
  const hasMore = more !== null;
  useEffect(() => {
    const n = nav.current;
    const cur = n?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!n || !cur) return;
    const box = n.getBoundingClientRect();
    const item = cur.getBoundingClientRect();
    if (item.top < box.top) n.scrollTop += item.top - box.top - 8;
    else if (item.bottom > box.bottom) n.scrollTop += item.bottom - box.bottom + 8;
  }, [current, hasMore]);

  return (
    <>
      {navOpen && (
        <div aria-hidden="true" onClick={closeNav} className="fixed inset-0 z-39 bg-scrim desk:hidden" />
      )}
      <aside
        ref={aside}
        id={navId}
        aria-label={labels.navigation}
        // ≤1024 px ngăn kéo đóng thì `inert`: ra khỏi thứ tự Tab và cây trợ năng, bỏ ngay khi mở (trước
        // effect của useOverlay) nên focus vào được mục đầu. Không ẩn bằng `visibility`: phần tử con có
        // `transition` (danh sách mặc định của Tailwind gồm visibility) còn `hidden` ở đầu transition.
        inert={drawer && !navOpen}
        className="fixed inset-y-0 left-0 z-40 flex w-(--side-el-w) [--color-focus:var(--color-frame-ink)] translate-x-(--side-tx) flex-col bg-frame-bg bg-frame-glow p-(--side-pad) shadow-(--side-shadow) transition-[width,translate] duration-300 ease-tino"
      >
        <Link
          href={brand.href}
          className={cx("mb-5 flex h-10 min-w-0 items-center gap-1.5 rounded-nav mini:justify-center mini:px-1", FOCUS_RING)}
        >
          <span className="hidden mini:block">{brand.mark}</span>
          {/* App tự đặt cỡ logo (cao tối thiểu 20 px) và khoảng trống quanh nó (VD lề trái 5 px để đủ 19 px).
              Tên ngắn (< 8 ký tự) giữ 14 px như cũ; tên dài (>= 8 ký tự) dùng 13 px để vẫn hiện trọn trong thanh bên 264 px. */}
          <span className="contents mini:hidden">{brand.logo}</span>
          <i className="h-5 w-px shrink-0 bg-frame-div mini:hidden" />
          <b
            className={cx(
              "min-w-0 truncate font-[650] tracking-[-0.02em] text-frame-ink mini:hidden",
              brand.name.length >= 8 ? "text-[13px]" : "text-sm",
            )}
          >
            {brand.name}
          </b>
        </Link>
        <nav
          ref={nav}
          aria-label={labels.mainMenu}
          className="-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-x-hidden overflow-y-auto overscroll-contain px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {groups.map((g, gi) => {
            const showDivider = !g.label && !g.picker && g.items.length > 0 && gi > 0 && Boolean(groups[gi - 1]?.label);
            return (
              <div key={g.label ?? gi} className="flex flex-col gap-0.5">
                {showDivider && (
                  <div
                    aria-hidden="true"
                    data-sidebar-divider=""
                    className="mx-3 mt-2.5 mb-1.5 h-px shrink-0 bg-frame-div mini:mx-2 mini:mt-1.5 mini:mb-1"
                  />
                )}
                {g.picker && g.label ? (
                  <SidebarPicker label={g.label} {...g.picker} />
                ) : (
                  g.label && (
                    <div className="mt-4 flex h-[26px] items-center px-3 text-xs font-semibold tracking-[.02em] text-frame-ink-3 mini:hidden">
                      {g.label}
                    </div>
                  )
                )}
                {g.items.map((it) => {
                  const on = it.key === current;
                  return (
                    <Link
                      key={it.key}
                      href={it.href}
                      title={it.locked ? `${it.label} (${labels.navLocked})` : it.label}
                      aria-current={on ? "page" : undefined}
                      // Sang trang khác: đóng mà không trả focus về nút Mở menu (focus đi theo trang mới).
                      onClick={on ? closeNav : leaveNav}
                      className={cx(
                        "relative flex min-h-10 items-center gap-3 rounded-nav px-3 text-sm transition-colors mini:min-h-[54px] mini:flex-col mini:justify-center mini:gap-[3px] mini:px-0.5 mini:py-1.5 mini:text-[10.5px]",
                        FOCUS_RING,
                        on
                          ? "bg-frame-cur-bg font-semibold text-frame-cur-fg shadow-frame-cur"
                          : "font-medium text-frame-ink-2 hover:bg-frame-hover hover:text-frame-ink",
                      )}
                    >
                      <DuoIcon
                        name={it.icon}
                        className={cx("size-5 shrink-0", on ? "text-frame-cur-ic [--duo-o:.5]" : "text-frame-ink-3")}
                      />
                      {/* Chữ đọc thêm (2.6.0): span inline cỡ chữ 0, không dùng `sr-only` (position:absolute): tên bị chèn
                        khoảng trắng trước dấu phẩy, "Dự án , 2 dự án…". Không dùng aria-label trên liên kết: tên sẽ
                        thiếu số đang hiện (axe label-content-name-mismatch). */}
                      <span className="max-w-full truncate mini:leading-tight">
                        {it.label}
                        {it.locked && <span className={INLINE_SR}>, {labels.navLocked}</span>}
                        {it.count != null && it.countLabel && <span className={INLINE_SR}>, {it.countLabel}</span>}
                      </span>
                      {it.locked && (
                        <DuoIcon
                          name="lock"
                          className={cx(
                            "size-4 shrink-0 mini:absolute mini:top-1.5 mini:right-2 mini:size-3.5",
                            on ? "text-frame-cur-ic [--duo-o:.5]" : "text-frame-ink-3 [--duo-o:.45]",
                          )}
                        />
                      )}
                      {it.count != null && (
                        <em
                          className={cx(
                            "ml-auto rounded-full px-2 py-px text-xs font-semibold not-italic tabular-nums mini:hidden",
                            on ? "bg-frame-cur-chip text-frame-cur-fg" : "bg-frame-n-bg text-frame-ink-2",
                          )}
                          aria-hidden={it.countLabel ? true : undefined}
                        >
                          {it.count}
                        </em>
                      )}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
        {more && (
          <button
            type="button"
            onClick={() =>
              more === "down"
                ? nav.current?.scrollBy({ top: nav.current.clientHeight * 0.75, behavior: "smooth" })
                : nav.current?.scrollTo({ top: 0, behavior: "smooth" })
            }
            className={cx(
              "mt-2 flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-nav bg-frame-ctl text-[12.5px] font-semibold text-frame-ink-2 hover:text-frame-ink",
              FOCUS_RING,
            )}
          >
            <ChevronDown className={cx("size-[17px] transition-transform", more === "up" && "rotate-180")} strokeWidth={2.2} />
            <span className="mini:hidden">{more === "down" ? labels.showMore : labels.backToTop}</span>
          </button>
        )}
        {env != null && (
          <div className="mt-2 shrink-0 md:hidden">
            <EnvDrawerChip>{env}</EnvDrawerChip>
          </div>
        )}
        {footer && <div className="mt-2 shrink-0 mini:hidden">{footer}</div>}
      </aside>
    </>
  );
}
