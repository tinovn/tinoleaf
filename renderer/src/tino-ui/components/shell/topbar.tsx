// tino-ui 2.24.1 (52c5a77). Không sửa tay: chạy sync
// Thanh trên 68, cùng màu thanh bên (token frame-*):
// trái: nút mở ngăn kéo (≤1024) · nút thu gọn (≥1025) · `left` (bộ chọn ngữ cảnh không phải tài khoản như website WAF, hoặc StaffBadge) · ô tìm ⌘K
// phải: `alert` (TopbarAlert) · `right` (LiveLink, QuotaChip gộp gói + hạn mức, EnvChip) · sáng/tối (`theme`) · `actions` · menu tài khoản (`AccountMenu`, kèm đổi tài khoản nếu nhiều tài khoản).
// 2.20.0: `compact` ẩn Segmented ngôn ngữ và nút sáng/tối khỏi thanh ở mọi độ rộng (đẩy vào AccountMenu); `env` hiện chip
// môi trường trong khối đầu AccountMenu và không vẽ gì lên thanh trên.
// Ô tìm dùng chung kiểu SearchBox (cao 36, bo 10, rộng tối đa 360): truyền `onSubmit` (+ `options` tuỳ chọn) thì Topbar
// tự mở khung tìm (2.15.0; từ 2.17.1: ≥ 1241 px đè trực tiếp lên ô gợi ý để chỉ còn một ô nhập, < 1241 px thả dưới thanh trên);
// chỉ có `onOpen` thì giữ hành vi cũ. ⌘K / Ctrl+K mở ô tìm. Dưới 1241 px co thành nút tròn.
import { Menu, PanelLeft, Search } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLabels } from "../../context/tino-ui-provider";
import { DuoIcon } from "../../icons/duo-icon";
import { IconButton } from "../button";
import { Segmented } from "../controls";
import { Kbd } from "../kbd";
import { SEARCH_BOX_HEIGHT, searchBoxFrame } from "../search-box-style";
import { cx, FOCUS_RING } from "../utils";
import {
  AccountMenu,
  type SignOut,
  type TopbarAccounts,
  type TopbarLocale,
  type TopbarTheme,
  type TopbarUser,
} from "./account-menu";
import { useFrame } from "./app-frame";
import { TopbarSearchPanel, type SearchOption, type TopbarSearch } from "./topbar-search";

export type { SearchOption, TopbarSearch };

export interface TopbarProps {
  left?: ReactNode;
  search?: TopbarSearch;
  alert?: ReactNode;
  right?: ReactNode;
  actions?: ReactNode;
  user: TopbarUser;
  /** Mục của menu tài khoản (role="menuitem", hoặc nhóm menuitemradio/menuitemcheckbox). */
  menu?: ReactNode;
  signOut: SignOut;
  /** (2.4.0) Nút đổi giao diện sáng/tối: nút tròn trên thanh từ 768 px; dưới đó (thanh hết chỗ) là dòng đầu
   *  của menu ảnh đại diện. Thay cho nút tự đặt trong `actions`. */
  theme?: TopbarTheme;
  /** (2.10.0) Danh sách đổi tài khoản trong AccountMenu (menuitemradio); chỉ có 1 tài khoản thì tự ẩn. */
  accounts?: TopbarAccounts;
  /** (2.12.0) Chọn ngôn ngữ: Segmented trên thanh từ 768 px; dưới đó là nhóm menuitemradio trong AccountMenu. */
  locale?: TopbarLocale;
  /** (2.20.0) Thanh trên gọn: ở mọi độ rộng không vẽ Segmented ngôn ngữ và nút sáng/tối trên thanh;
   *  đẩy cả hai vào AccountMenu. `left`, `search`, `alert`, `right`, `actions` giữ nguyên. */
  compact?: boolean;
  /** (2.20.0) Nhãn môi trường (VD "Bản thử"): hiện dạng chip trong khối đầu của AccountMenu, không vẽ trên thanh trên. */
  env?: ReactNode;
}

/** Từ 1241 px (mốc `wide` trong tino.css): thanh trên hiện ô gợi ý tìm dạng viên. */
const WIDE_SEARCH_QUERY = "(min-width: 1241px)";

function subscribeWideSearch(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(WIDE_SEARCH_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getWideSearchSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia === "function") return window.matchMedia(WIDE_SEARCH_QUERY).matches;
  return window.innerWidth >= 1241;
}

function useWideSearch(): boolean {
  return useSyncExternalStore(subscribeWideSearch, getWideSearchSnapshot, () => false);
}

function useSearchShortcut(onTrigger: (() => void) | undefined) {
  useEffect(() => {
    if (!onTrigger) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.defaultPrevented && (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onTrigger();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onTrigger]);
}

export function Topbar({
  left,
  search,
  alert,
  right,
  actions,
  user,
  menu,
  signOut,
  theme,
  accounts,
  locale,
  compact = false,
  env,
}: TopbarProps) {
  const labels = useLabels();
  const { mini, toggleMini, openNav, navOpen, navId } = useFrame();
  const wideSearch = useWideSearch();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchPanelId = useId();
  const headerRef = useRef<HTMLElement>(null);
  const rightGroupRef = useRef<HTMLDivElement>(null);
  const desktopSearchRef = useRef<HTMLButtonElement>(null);
  const mobileSearchRef = useRef<HTMLButtonElement>(null);
  const lastSearchTriggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const restoreSearchFocusRef = useRef(false);

  const dropdownSubmit = search?.onSubmit;
  const dropdownMode = Boolean(dropdownSubmit);
  const isDropdownOpen = dropdownMode && searchOpen;
  const isInlineSearchOpen = isDropdownOpen && wideSearch;

  const getVisibleSearchTrigger = useCallback(() => {
    const desktop = desktopSearchRef.current;
    const mobile = mobileSearchRef.current;
    if (desktop && desktop.getBoundingClientRect().width > 0) return desktop;
    if (mobile && mobile.getBoundingClientRect().width > 0) return mobile;
    return lastSearchTriggerRef.current ?? desktop ?? mobile;
  }, []);

  const closeSearch = useCallback((returnFocus = false) => {
    restoreSearchFocusRef.current = returnFocus;
    setSearchOpen(false);
  }, []);

  // Trả focus sau khi đóng để ô gợi ý trên desktop bỏ `wide:invisible`/`tabIndex=-1` trước khi nhận focus.
  useLayoutEffect(() => {
    if (isDropdownOpen || !restoreSearchFocusRef.current) return;
    restoreSearchFocusRef.current = false;
    getVisibleSearchTrigger()?.focus();
  }, [isDropdownOpen, getVisibleSearchTrigger]);

  const onShortcut = useCallback(() => {
    if (!search) return;
    if (dropdownSubmit) {
      if (searchOpen) {
        searchInputRef.current?.focus();
      } else {
        lastSearchTriggerRef.current = null;
        setSearchOpen(true);
      }
    } else {
      search.onOpen?.();
    }
  }, [search, dropdownSubmit, searchOpen]);

  useSearchShortcut(search ? onShortcut : undefined);

  const onDesktopSearchClick = () => {
    if (!search) return;
    if (dropdownSubmit) {
      lastSearchTriggerRef.current = desktopSearchRef.current;
      setSearchOpen((prev) => !prev);
    } else {
      search.onOpen?.();
    }
  };

  const onMobileSearchClick = () => {
    if (!search) return;
    if (dropdownSubmit) {
      lastSearchTriggerRef.current = mobileSearchRef.current;
      setSearchOpen((prev) => !prev);
    } else {
      search.onOpen?.();
    }
  };

  return (
    <header
      ref={headerRef}
      className="@container/top relative z-30 flex h-[68px] min-w-0 [--color-focus:var(--color-frame-ink)] shrink-0 items-center gap-2 bg-frame-bg p-(--top-pad) text-frame-ink max-md:gap-1.5"
    >
      <IconButton label={labels.openMenu} onClick={openNav} aria-expanded={navOpen} aria-controls={navId} className="desk:hidden">
        <Menu className="size-5" strokeWidth={2} />
      </IconButton>
      <button
        type="button"
        aria-label={labels.toggleMenu}
        aria-pressed={mini}
        onClick={toggleMini}
        className={cx(
          "grid size-[42px] shrink-0 place-items-center rounded-full text-frame-ink-3 hover:bg-frame-hover hover:text-frame-ink max-desk:hidden",
          FOCUS_RING,
        )}
      >
        <PanelLeft className="size-5 mini:rotate-180" strokeWidth={1.9} />
      </button>
      {left}
      {search && (
        <button
          ref={desktopSearchRef}
          type="button"
          aria-keyshortcuts="Meta+K Control+K"
          aria-expanded={dropdownMode ? isDropdownOpen : undefined}
          aria-controls={isDropdownOpen ? searchPanelId : undefined}
          aria-hidden={isInlineSearchOpen || undefined}
          tabIndex={isInlineSearchOpen ? -1 : undefined}
          onClick={onDesktopSearchClick}
          className={cx(
            "flex min-w-[92px] max-w-[360px] flex-[0_8_360px] items-center gap-2 pr-2 pl-3 text-left max-wide:hidden",
            SEARCH_BOX_HEIGHT.sm,
            searchBoxFrame(),
            "admin:bg-frame-ctl admin:text-frame-ink admin:ring-frame-ink-3 admin:hover:not-focus:not-disabled:ring-frame-ink-2 admin:focus:ring-neon",
            FOCUS_RING,
            isInlineSearchOpen && "wide:invisible wide:pointer-events-none",
          )}
        >
          <Search aria-hidden="true" className="size-4 shrink-0 text-ink-3 admin:text-frame-ink-3" strokeWidth={2} />
          <span className="sr-only">{labels.search}: </span>
          <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink-3 admin:text-frame-ink-3">{search.hint}</span>
          <Kbd
            aria-hidden="true"
            className="shrink-0 admin:bg-frame-kbd admin:text-frame-ink-2 admin:ring-frame-div"
          >
            {labels.searchShortcut}
          </Kbd>
        </button>
      )}
      <div ref={rightGroupRef} className="ml-auto flex min-w-0 shrink items-center gap-2 @max-[1200px]/top:gap-1.5 max-md:gap-1.5">
        {search && (
          <IconButton
            ref={mobileSearchRef}
            label={labels.search}
            aria-keyshortcuts="Meta+K Control+K"
            aria-expanded={dropdownMode ? isDropdownOpen : undefined}
            aria-controls={isDropdownOpen ? searchPanelId : undefined}
            onClick={onMobileSearchClick}
            className="wide:hidden"
          >
            <Search className="size-[19px]" strokeWidth={2} />
          </IconButton>
        )}
        {alert}
        {right}
        {!compact && locale && locale.options.length > 1 && (
          <Segmented
            label={locale.label ?? labels.language}
            value={locale.value}
            options={locale.options}
            onChange={locale.onChange}
            className="shrink-0 max-md:hidden admin:bg-frame-ctl admin:[&_button[aria-selected=false]]:text-frame-ink-2 admin:[&_button[aria-selected=false]]:hover:text-frame-ink"
          />
        )}
        {!compact && theme && (
          <IconButton
            label={theme.mode === "dark" ? labels.themeToLight : labels.themeToDark}
            onClick={theme.onToggle}
            className="max-md:hidden"
          >
            <DuoIcon name={theme.mode === "dark" ? "sun" : "moon"} className="size-5" />
          </IconButton>
        )}
        {actions}
        <AccountMenu
          user={user}
          menu={menu}
          signOut={signOut}
          theme={theme}
          accounts={accounts}
          locale={locale}
          compact={compact}
          env={env}
        />
      </div>
      {isDropdownOpen && dropdownSubmit && (
        <TopbarSearchPanel
          panelId={searchPanelId}
          hint={search.hint}
          placeholder={search.placeholder}
          onSubmit={dropdownSubmit}
          options={search.options}
          onQueryChange={search.onQueryChange}
          delay={search.delay}
          loading={search.loading}
          emptyText={search.emptyText}
          inline={wideSearch}
          mini={mini}
          headerRef={headerRef}
          rightGroupRef={rightGroupRef}
          desktopTriggerRef={desktopSearchRef}
          mobileTriggerRef={mobileSearchRef}
          inputRef={searchInputRef}
          getVisibleTrigger={getVisibleSearchTrigger}
          onClose={closeSearch}
        />
      )}
    </header>
  );
}
