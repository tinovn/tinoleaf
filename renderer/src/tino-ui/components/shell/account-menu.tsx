// tino-ui 2.24.0 (703b729). Không sửa tay: chạy sync
// Nút avatar + menu tài khoản ở cuối thanh trên. Esc hoặc bấm ra ngoài thì đóng, trả focus về nút.
// 2.4.0: bàn phím (mũi tên lên/xuống vòng, Home/End, focus mục đầu khi mở) đi qua mọi mục menuitem, menuitemradio,
// menuitemcheckbox đang hiện và không bị khoá; chọn menuitem/menuitemradio thì đóng. `theme`: dòng đổi giao diện sáng/tối
// mặc định chỉ hiện dưới 768 px (thanh trên điện thoại không còn chỗ cho nút tròn, xem Topbar).
// 2.20.0: `compact` hiện dòng sáng/tối và nhóm ngôn ngữ ở mọi độ rộng; `env` hiện chip môi trường có chấm tròn và
// nhãn đọc màn hình `labels.environment` trong khối đầu menu (dưới dòng vai trò).
import { Check, ChevronDown, LogOut } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useLabels, useTinoLink } from "../../context/tino-ui-provider";
import { DuoIcon } from "../../icons/duo-icon";
import { closeOnOutside, useLayer } from "../use-overlay";
import { cx, FOCUS_RING } from "../utils";

export interface TopbarUser {
  name: string;
  email: string;
  initials: string;
  /** Vai trò (khu nhân viên), hiện dưới tên và trong menu. */
  roles?: string;
  /** Dòng ghi chú trong menu, VD "Cần thêm quyền? Hỏi trưởng nhóm vận hành." */
  note?: ReactNode;
}

export type SignOut = { href: string } | { onClick: () => void };

/** Giao diện hiện tại và hàm đổi (2.4.0). */
export interface TopbarTheme {
  mode: "light" | "dark";
  onToggle: () => void;
}

export interface TopbarAccountOption {
  value: string;
  label: string;
  /** Dòng phụ trong danh sách đổi tài khoản, VD vai trò ("Chủ tài khoản", "Quản trị viên"). */
  note?: string;
  /** Mục bị khoá (VD tài khoản tạm khoá): không chọn được. */
  disabled?: boolean;
}

/** (2.10.0) Danh sách đổi tài khoản nằm trong AccountMenu bằng menuitemradio; chỉ hiện khi có từ 2 tài khoản trở lên. */
export interface TopbarAccounts {
  /** Nhãn nhóm cho trình đọc màn hình và tiêu đề nhỏ; mặc định dùng `labels.accountMenu`. */
  label?: string;
  value: string;
  options: TopbarAccountOption[];
  onChange: (value: string) => void;
}

/** (2.12.0) Chọn ngôn ngữ: Segmented trên thanh trên từ 768 px và nhóm menuitemradio trong AccountMenu dưới 768 px. */
export interface TopbarLocale {
  /** Nhãn nhóm cho trình đọc màn hình và tiêu đề nhỏ trong menu; mặc định dùng `labels.language`. */
  label?: string;
  value: string;
  options: Array<[string, string]>;
  onChange: (value: string) => void;
}

export interface AccountMenuProps {
  user: TopbarUser;
  /** Các mục menu: thẻ role="menuitem", hoặc nhóm role="menuitemradio"/"menuitemcheckbox" (VD chọn ngôn ngữ). */
  menu?: ReactNode;
  signOut: SignOut;
  /** (2.4.0) Có thì thêm dòng đổi giao diện ở đầu menu, chỉ dưới 768 px. */
  theme?: TopbarTheme;
  /** (2.10.0) Đổi tài khoản cho người thuộc nhiều tài khoản; chỉ có 1 tài khoản thì tự ẩn danh sách. */
  accounts?: TopbarAccounts;
  /** (2.12.0) Chọn ngôn ngữ bằng menuitemradio trong menu, chỉ hiện dưới 768 px (từ 768 px ở trên Topbar). */
  locale?: TopbarLocale;
  /** (2.20.0) Hiện dòng đổi sáng/tối và nhóm chọn ngôn ngữ ở mọi độ rộng (bỏ `md:hidden`). */
  compact?: boolean;
  /** (2.20.0) Nhãn môi trường (VD "Bản thử"): hiện dạng chip nhỏ có chấm tròn trong khối đầu menu, dưới dòng vai trò. */
  env?: ReactNode;
}

/** Các mục nhận phím của menu: đang hiện (bỏ dòng chỉ dành cho khổ khác) và không bị khoá. */
const ITEM_ROLES = '[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]';
function menuItems(panel: HTMLElement | null): HTMLElement[] {
  return Array.from(panel?.querySelectorAll<HTMLElement>(ITEM_ROLES) ?? []).filter(
    (el) =>
      !el.hasAttribute("disabled") &&
      el.getAttribute("aria-disabled") !== "true" &&
      isShown(el),
  );
}

/** Phần tử đang hiện. checkVisibility thiếu ở trình duyệt cũ (Safari < 17.4): khi đó coi là ẩn nếu chính nó
 *  `visibility: hidden` hoặc nó/cha có `display: none` (tương đương mặc định của checkVisibility). */
function isShown(el: HTMLElement): boolean {
  if (typeof el.checkVisibility === "function") return el.checkVisibility();
  if (getComputedStyle(el).visibility === "hidden") return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if (getComputedStyle(node).display === "none") return false;
  }
  return true;
}

const ROW = "flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm font-medium text-ink-2 hover:bg-panel-2 hover:text-ink";

const ITEM = "mt-1.5 flex h-[42px] w-full items-center gap-3 border-t border-line px-2.5 text-sm font-medium text-ink-2 hover:text-bad";

export function AccountMenu({ user, menu, signOut, theme, accounts, locale, compact = false, env }: AccountMenuProps) {
  const labels = useLabels();
  const { Link } = useTinoLink();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useLayer(open, () => {
    setOpen(false);
    button.current?.focus();
  });
  useEffect(() => {
    if (!open) return;
    menuItems(panel.current)[0]?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) closeOnOutside(panel.current, button.current, () => setOpen(false));
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = menuItems(panel.current);
    if (list.length === 0) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => list[(i + list.length) % list.length]?.focus();
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at < 0 ? list.length - 1 : at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else return;
    e.preventDefault();
  };

  const accountGroup = accounts && accounts.options.length > 1 ? accounts : null;
  const localeGroup = locale && locale.options.length > 1 ? locale : null;
  const hasEnv = env != null && env !== false && env !== "";
  const triggerTitle = user.roles ? `${user.name} · ${user.roles}` : user.name;

  return (
    <div className="relative shrink-0">
      <button
        ref={button}
        type="button"
        title={triggerTitle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        className={cx("flex h-[42px] shrink-0 items-center gap-2 rounded-full bg-frame-ctl pr-2.5 pl-1 text-left text-frame-ink @max-[1100px]/top:gap-1.5 @max-[1100px]/top:pr-2 max-md:pr-1", FOCUS_RING)}
      >
        <span className="sr-only">{labels.accountMenu}: </span>
        <span aria-hidden="true" className="grid size-[34px] shrink-0 place-items-center rounded-full bg-frame-av-bg text-[13px] font-bold text-frame-av-fg">
          {user.initials}
        </span>
        <span className="max-w-[148px] min-w-0 leading-tight @max-[1050px]/top:max-w-[100px] @max-[900px]/top:sr-only">
          <b className="block truncate text-[13.5px] font-semibold">{user.name}</b>
          {user.roles && <span className="block truncate text-[11.5px] text-frame-ink-3">{user.roles}</span>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-frame-ink-3 max-md:hidden" strokeWidth={2} />
      </button>
      {open && (
        <div
          ref={panel}
          id={menuId}
          role="menu"
          aria-label={labels.accountMenu}
          onKeyDown={onKey}
          onClick={(e) => {
            // Chọn một mục (của app, một lựa chọn trong nhóm, hoặc Đăng xuất) thì đóng menu; ô đánh dấu giữ menu mở.
            const item = (e.target as HTMLElement).closest<HTMLElement>('[role="menuitem"],[role="menuitemradio"]');
            if (!item || item.hasAttribute("disabled") || item.getAttribute("aria-disabled") === "true") return;
            setOpen(false);
            // Trả focus về nút ảnh đại diện (2.5.1), trừ liên kết sang trang khác (trang mới tự đặt focus).
            if (!(item instanceof HTMLAnchorElement && item.getAttribute("href"))) button.current?.focus();
          }}
          className="absolute top-[calc(100%+8px)] right-0 z-50 w-[280px] rounded-2xl bg-panel p-2 text-ink [--color-focus:var(--color-ink)] shadow-pop"
        >
          <div className="mb-1.5 border-b border-line px-2.5 pt-2.5 pb-3.5">
            <b className="block break-words text-sm font-[650]">{user.name}</b>
            <span className="block truncate text-[12.5px] text-ink-3">{user.email}</span>
            {user.roles && (
              <p className="mt-2.5 text-[13px] text-ink-2">
                {labels.roles}: <b className="font-semibold text-ink">{user.roles}</b>
              </p>
            )}
            {hasEnv && (
              <p className="mt-2">
                <span className="relative inline-flex max-w-full items-center gap-2 rounded-full bg-panel-2 px-2.5 py-1 text-xs font-semibold text-ink ring-1 ring-line">
                  <i aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-brand ring-3 ring-brand-100" />
                  <span className="sr-only">{labels.environment}: </span>
                  <span className="min-w-0 truncate">{env}</span>
                </span>
              </p>
            )}
            {user.note && <p className={cx("text-[12.5px] text-ink-3", hasEnv ? "mt-2" : "mt-1")}>{user.note}</p>}
          </div>
          {theme && (
            <button type="button" role="menuitem" onClick={theme.onToggle} className={cx(ROW, !compact && "md:hidden", FOCUS_RING)}>
              <DuoIcon name={theme.mode === "dark" ? "sun" : "moon"} className="size-[18px]" />
              {theme.mode === "dark" ? labels.themeToLight : labels.themeToDark}
            </button>
          )}
          {accountGroup && (
            <div
              role="group"
              aria-label={accountGroup.label ?? labels.accountMenu}
              className={cx(
                "flex flex-col",
                theme &&
                  (compact
                    ? "mt-1.5 border-t border-line pt-1.5"
                    : "max-md:mt-1.5 max-md:border-t max-md:border-line max-md:pt-1.5"),
                menu || (localeGroup && compact)
                  ? "mb-1.5 border-b border-line pb-1.5"
                  : localeGroup
                    ? "max-md:mb-1.5 max-md:border-b max-md:border-line max-md:pb-1.5"
                    : undefined,
              )}
            >
              <span className="px-2.5 pt-1 pb-1 text-[11px] font-bold tracking-[0.07em] text-ink-3 uppercase">
                {accountGroup.label ?? labels.accountMenu}
              </span>
              {accountGroup.options.map((acc) => {
                const active = acc.value === accountGroup.value;
                return (
                  <button
                    key={acc.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    disabled={acc.disabled}
                    title={acc.note ? `${acc.label} · ${acc.note}` : acc.label}
                    onClick={() => {
                      if (acc.disabled) return;
                      accountGroup.onChange(acc.value);
                    }}
                    className={cx(
                      "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors",
                      active ? "bg-brand-50 font-semibold text-ink" : "font-medium text-ink-2 hover:bg-panel-2 hover:text-ink",
                      acc.disabled && "cursor-not-allowed text-ink-3 hover:bg-transparent hover:text-ink-3",
                      FOCUS_RING,
                    )}
                  >
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate">{acc.label}</span>
                      {acc.note && <span className="block truncate text-xs font-normal text-ink-3">{acc.note}</span>}
                    </span>
                    <Check aria-hidden="true" className={cx("size-4 shrink-0 text-brand-ink", !active && "opacity-0")} strokeWidth={2.2} />
                  </button>
                );
              })}
            </div>
          )}
          {localeGroup && (
            <div
              role="group"
              aria-label={localeGroup.label ?? labels.language}
              className={cx(
                "flex flex-col",
                !compact && "md:hidden",
                theme && !accountGroup && "mt-1.5 border-t border-line pt-1.5",
                Boolean(menu) && "mb-1.5 border-b border-line pb-1.5",
              )}
            >
              <span className="px-2.5 pt-1 pb-1 text-[11px] font-bold tracking-[0.07em] text-ink-3 uppercase">
                {localeGroup.label ?? labels.language}
              </span>
              {localeGroup.options.map(([v, name]) => {
                const active = v === localeGroup.value;
                return (
                  <button
                    key={v}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => localeGroup.onChange(v)}
                    className={cx(
                      "flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm transition-colors",
                      active ? "bg-brand-50 font-semibold text-ink" : "font-medium text-ink-2 hover:bg-panel-2 hover:text-ink",
                      FOCUS_RING,
                    )}
                  >
                    <span lang={v} className="min-w-0 flex-1 truncate">
                      {name}
                    </span>
                    <Check aria-hidden="true" className={cx("size-4 shrink-0 text-brand-ink", !active && "opacity-0")} strokeWidth={2.2} />
                  </button>
                );
              })}
            </div>
          )}
          {menu}
          {"href" in signOut ? (
            <Link role="menuitem" href={signOut.href} className={cx(ITEM, FOCUS_RING)}>
              <LogOut className="size-[18px]" strokeWidth={2} />
              {labels.signOut}
            </Link>
          ) : (
            <button type="button" role="menuitem" onClick={signOut.onClick} className={cx(ITEM, FOCUS_RING)}>
              <LogOut className="size-[18px]" strokeWidth={2} />
              {labels.signOut}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
