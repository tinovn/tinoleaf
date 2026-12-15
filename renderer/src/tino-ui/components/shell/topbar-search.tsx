// tino-ui 2.15.2 (e889fca). Không sửa tay: chạy sync
// Khung ô tìm thả xuống gắn với Topbar (2.15.0, bất đồng bộ 2.15.1): thay hộp thoại tìm giữa màn của app.
// - Canh trái theo ô gợi ý trên thanh trên (≥ 1241 px), rộng max(ô gợi ý, 440 px);
// - 768–1240 px canh phải theo nút icon tìm;
// - ≤ 767 px cố định rộng hết màn dưới thanh trên, đệm 16 px.
// - Bên trong là SearchBox cỡ md tự focus, role="combobox" + listbox + aria-activedescendant.
// - Gợi ý tải theo API qua onQueryChange (trễ delay ms, mặc định 250; 0 gọi ngay), loading ("Đang tìm…", aria-busy)
//   và emptyText (mặc định labels.searchEmpty); giữ mục đang chọn theo key khi danh sách đổi.
// - Mũi tên lên/xuống đổi mục đang chọn; Enter chọn mục (mặc định mục đầu) hoặc gọi onSubmit(query) khi không có mục nào;
//   Esc hoặc bấm ra ngoài thì đóng và trả focus về nút mở.
import { CornerDownLeft, Loader2 } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useLabels, useTinoLink } from "../../context/tino-ui-provider";
import { DUO, DuoIcon, type DuoIconName } from "../../icons/duo-icon";
import { SearchBox } from "../controls";
import { useLayer } from "../use-overlay";
import { cx } from "../utils";

export interface SearchOption {
  key: string;
  label: ReactNode;
  sub?: ReactNode;
  /** Tên DuoIcon hoặc phần tử icon tuỳ chọn. */
  icon?: DuoIconName | ReactNode;
  href?: string;
  onSelect?: () => void;
}

interface TopbarSearchCommon {
  /** Chữ mờ trong ô tìm trên thanh trên, VD "Tìm website, sự kiện, IP…". */
  hint: string;
  /** (2.15.0) Chữ gợi ý bên trong ô nhập của khung thả xuống; mặc định dùng `hint`. */
  placeholder?: string;
  /** (2.15.0) Danh sách gợi ý theo chuỗi đang gõ (VD "Tìm website: shop.vn"); gọi lại mỗi lần render. */
  options?: (query: string) => SearchOption[];
  /** (2.15.1) Gọi sau `delay` ms mỗi khi chữ trong ô đổi (kể cả khi xoá hết) để app tải gợi ý từ API. */
  onQueryChange?: (query: string) => void;
  /** (2.15.1) Mili giây chờ gõ trước khi gọi `onQueryChange`; mặc định 250 (`0` gọi ngay). */
  delay?: number;
  /** (2.15.1) Đang tải gợi ý từ API: hiện dòng "Đang tìm…" có biểu tượng xoay ở cuối danh sách và đặt `aria-busy` trên listbox. */
  loading?: boolean;
  /** (2.15.1) Dòng báo khi ô có chữ, không đang tải và `options` rỗng; mặc định dùng `labels.searchEmpty` ("Không tìm thấy kết quả"). */
  emptyText?: string;
}

export type TopbarSearch =
  | (TopbarSearchCommon & {
      /** Chế độ cũ: app tự mở bảng tìm riêng. Khi có `onSubmit`, Topbar tự mở ô tìm thả xuống. */
      onOpen: () => void;
      onSubmit?: (query: string) => void;
    })
  | (TopbarSearchCommon & {
      /** (2.15.0) Có prop này Topbar tự mở ô tìm thả xuống; gọi khi nhấn Enter mà không có mục gợi ý nào. */
      onSubmit: (query: string) => void;
      onOpen?: () => void;
    });

function renderOptionIcon(icon: DuoIconName | ReactNode, active: boolean) {
  if (icon == null) return null;
  if (typeof icon === "string" && icon in DUO) {
    return (
      <DuoIcon
        name={icon as DuoIconName}
        className={cx("size-[18px] shrink-0", active ? "text-brand-ink" : "text-ink-3")}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid size-[18px] shrink-0 place-items-center [&>svg]:size-[18px]",
        active ? "text-brand-ink" : "text-ink-3",
      )}
    >
      {icon}
    </span>
  );
}

export interface TopbarSearchPanelProps {
  panelId: string;
  hint: string;
  placeholder?: string;
  onSubmit: (query: string) => void;
  options?: (query: string) => SearchOption[];
  onQueryChange?: (query: string) => void;
  delay?: number;
  loading?: boolean;
  emptyText?: string;
  mini: boolean;
  headerRef: RefObject<HTMLElement | null>;
  desktopTriggerRef: RefObject<HTMLButtonElement | null>;
  mobileTriggerRef: RefObject<HTMLButtonElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  getVisibleTrigger: () => HTMLButtonElement | null;
  onClose: () => void;
}

export function TopbarSearchPanel({
  panelId,
  hint,
  placeholder,
  onSubmit,
  options,
  onQueryChange,
  delay = 250,
  loading = false,
  emptyText,
  mini,
  headerRef,
  desktopTriggerRef,
  mobileTriggerRef,
  inputRef,
  getVisibleTrigger,
  onClose,
}: TopbarSearchPanelProps) {
  const labels = useLabels();
  const { Link, navigate } = useTinoLink();
  const listId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const onQueryChangeRef = useRef(onQueryChange);
  const [query, setQuery] = useState("");
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [debouncing, setDebouncing] = useState(false);

  useEffect(() => {
    onQueryChangeRef.current = onQueryChange;
  }, [onQueryChange]);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const clearTimer = () => {
    window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
  };

  // Gọi lại options(query) mỗi lần render để app chỉ cần đổi state khi tải xong kết quả API.
  const items = options ? options(query) : [];
  const hasItems = items.length > 0;
  const matchedIndex = activeKey === null ? -1 : items.findIndex((item) => item.key === activeKey);
  const activeIndex = hasItems ? (matchedIndex >= 0 ? matchedIndex : 0) : -1;
  const resolvedKey = activeIndex >= 0 ? (items[activeIndex]?.key ?? null) : null;
  if (resolvedKey !== activeKey) {
    setActiveKey(resolvedKey);
  }
  const activeOptionId = activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined;
  const inputPlaceholder = placeholder ?? hint;
  const hasQuery = query.trim().length > 0;
  const resolvedEmptyText = emptyText ?? labels.searchEmpty;
  const showEmpty =
    hasQuery &&
    !loading &&
    !debouncing &&
    !hasItems &&
    resolvedEmptyText.length > 0 &&
    (options !== undefined || onQueryChange !== undefined || emptyText !== undefined);
  const showTray = hasItems || loading || showEmpty;

  useEffect(() => {
    inputRef.current?.focus();
  }, [inputRef]);

  useLayer(true, () => {
    onClose();
    getVisibleTrigger()?.focus();
  });

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (
        !panelRef.current?.contains(t) &&
        !desktopTriggerRef.current?.contains(t) &&
        !mobileTriggerRef.current?.contains(t)
      ) {
        const inside = Boolean(panelRef.current?.contains(document.activeElement));
        const returnTo = getVisibleTrigger();
        onClose();
        if (!inside || !returnTo) return;
        window.setTimeout(() => {
          const active = document.activeElement;
          // AppFrame đặt <main tabIndex={-1}>: bấm vùng nền trống trong <main> sẽ focus <main> thay vì <body>.
          if (!active || active === document.body || active.getAttribute("tabindex") === "-1") {
            returnTo.focus();
          }
        }, 0);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [desktopTriggerRef, mobileTriggerRef, getVisibleTrigger, onClose]);

  useLayoutEffect(() => {
    const update = () => {
      const panel = panelRef.current;
      const header = headerRef.current;
      if (!panel || !header) return;
      if (window.innerWidth <= 767) {
        panel.style.left = "";
        panel.style.width = "";
        const headerBottom = header.getBoundingClientRect().bottom;
        panel.style.top = headerBottom > 72 ? `${Math.round(headerBottom)}px` : "";
        return;
      }
      panel.style.top = "";
      const headerRect = header.getBoundingClientRect();
      if (headerRect.width === 0) return;
      const desktopRect = desktopTriggerRef.current?.getBoundingClientRect();
      if (desktopRect && desktopRect.width > 0) {
        const width = Math.min(Math.max(desktopRect.width, 440), Math.max(240, headerRect.width - 16));
        const left = Math.max(8, Math.min(desktopRect.left - headerRect.left, headerRect.width - width - 8));
        panel.style.width = `${Math.round(width)}px`;
        panel.style.left = `${Math.round(left)}px`;
      } else if (mobileTriggerRef.current) {
        const mobileRect = mobileTriggerRef.current.getBoundingClientRect();
        const width = Math.min(440, Math.max(240, headerRect.width - 16));
        const rawLeft = mobileRect.right - headerRect.left - width;
        const left = Math.max(8, Math.min(rawLeft, headerRect.width - width - 8));
        panel.style.width = `${Math.round(width)}px`;
        panel.style.left = `${Math.round(left)}px`;
      }
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [mini, headerRef, desktopTriggerRef, mobileTriggerRef]);

  const handleQueryChange = (next: string) => {
    setQuery(next);
    clearTimer();
    if (!onQueryChange) {
      setDebouncing(false);
      return;
    }
    if (delay <= 0) {
      setDebouncing(false);
      onQueryChange(next);
      return;
    }
    setDebouncing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = undefined;
      setDebouncing(false);
      onQueryChangeRef.current?.(next);
    }, delay);
  };

  const selectByKeyboard = (opt: SearchOption) => {
    clearTimer();
    opt.onSelect?.();
    if (opt.href) navigate(opt.href);
    onClose();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      if (!hasItems) return;
      e.preventDefault();
      const nextIdx = (activeIndex + 1) % items.length;
      setActiveKey(items[nextIdx]?.key ?? null);
    } else if (e.key === "ArrowUp") {
      if (!hasItems) return;
      e.preventDefault();
      const nextIdx = (activeIndex - 1 + items.length) % items.length;
      setActiveKey(items[nextIdx]?.key ?? null);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (hasItems) {
        const current = items[activeIndex];
        if (current) selectByKeyboard(current);
      } else {
        const trimmed = query.trim();
        if (trimmed) {
          clearTimer();
          onSubmit(trimmed);
          onClose();
        }
      }
    } else if (e.key === "Escape") {
      // Chặn hành vi mặc định xoá chữ của input[type="search"]; useLayer đóng khung và trả focus.
      e.preventDefault();
    }
  };

  return (
    <div
      ref={panelRef}
      id={panelId}
      data-topbar-search-panel=""
      // transition-none: tránh quy tắc reduced-motion (transition-duration: 0.01ms trên *) làm trễ áp `left`/`width` đo trong layout effect.
      className="absolute top-[calc(100%+6px)] z-50 w-[440px] max-w-[calc(100vw-16px)] rounded-2xl bg-panel p-3 text-ink shadow-pop transition-none [--color-focus:var(--color-ink)] max-md:fixed max-md:inset-x-0 max-md:top-[68px] max-md:w-auto max-md:max-w-none max-md:rounded-none max-md:rounded-b-2xl max-md:p-4"
    >
      <SearchBox
        size="md"
        value={query}
        onChange={handleQueryChange}
        placeholder={inputPlaceholder}
        inputRef={inputRef}
        inputProps={{
          role: "combobox",
          "aria-label": inputPlaceholder,
          "aria-expanded": showTray,
          "aria-controls": showTray ? listId : undefined,
          "aria-autocomplete": "list",
          "aria-activedescendant": activeOptionId,
          autoComplete: "off",
          onKeyDown: handleKeyDown,
        }}
      />
      {showTray && (
        <div className="mt-2 border-t border-line pt-2">
          <div
            role="listbox"
            id={listId}
            aria-label={labels.searchSuggestions}
            aria-busy={loading || undefined}
            className={cx(hasItems && "flex max-h-[min(60vh,360px)] flex-col gap-0.5 overflow-y-auto")}
          >
            {items.map((opt, i) => {
              const active = i === activeIndex;
              const optId = `${listId}-${i}`;
              const rowClass = cx(
                "flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-sm no-underline transition-colors",
                active ? "bg-panel-3 text-ink" : "text-ink hover:bg-panel-2",
              );
              const body = (
                <>
                  {renderOptionIcon(opt.icon, active)}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{opt.label}</span>
                    {opt.sub && <span className="block truncate text-xs text-ink-3">{opt.sub}</span>}
                  </span>
                  <CornerDownLeft
                    aria-hidden="true"
                    className={cx("size-3.5 shrink-0 text-ink-3", !active && "opacity-0")}
                    strokeWidth={2}
                  />
                </>
              );

              if (opt.href) {
                return (
                  <Link
                    key={opt.key}
                    id={optId}
                    href={opt.href}
                    role="option"
                    aria-selected={active}
                    tabIndex={-1}
                    onMouseEnter={() => setActiveKey(opt.key)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      clearTimer();
                      opt.onSelect?.();
                      onClose();
                    }}
                    className={rowClass}
                  >
                    {body}
                  </Link>
                );
              }

              return (
                <div
                  key={opt.key}
                  id={optId}
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveKey(opt.key)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    clearTimer();
                    opt.onSelect?.();
                    onClose();
                  }}
                  className={rowClass}
                >
                  {body}
                </div>
              );
            })}
          </div>
          {loading && (
            <p
              role="status"
              className={cx(
                "flex items-center gap-2 px-2.5 py-2 text-[13px] text-ink-3",
                hasItems && "mt-1 border-t border-line pt-2",
              )}
            >
              <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" strokeWidth={2} />
              <span>{labels.searchLoading}</span>
            </p>
          )}
          {showEmpty && (
            <p role="status" className="px-2.5 py-2 text-[13px] text-ink-3">
              {resolvedEmptyText}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
