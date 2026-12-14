// tino-ui 2.15.0 (5884dcc). Không sửa tay: chạy sync
// Khung ô tìm thả xuống gắn với Topbar (2.15.0): thay hộp thoại tìm giữa màn của app.
// - Canh trái theo ô gợi ý trên thanh trên (≥ 1241 px), rộng max(ô gợi ý, 440 px);
// - 768–1240 px canh phải theo nút icon tìm;
// - ≤ 767 px cố định rộng hết màn dưới thanh trên, đệm 16 px.
// - Bên trong là SearchBox cỡ md tự focus, role="combobox" + listbox + aria-activedescendant.
// - Mũi tên lên/xuống đổi mục đang chọn; Enter chọn mục (mặc định mục đầu) hoặc gọi onSubmit(query) khi không có mục nào;
//   Esc hoặc bấm ra ngoài thì đóng và trả focus về nút mở.
import { CornerDownLeft } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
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

export type TopbarSearch =
  | {
      /** Chữ mờ trong ô tìm trên thanh trên, VD "Tìm website, sự kiện, IP…". */
      hint: string;
      /** Chế độ cũ: app tự mở bảng tìm riêng. Khi có `onSubmit`, Topbar tự mở ô tìm thả xuống. */
      onOpen: () => void;
      placeholder?: string;
      onSubmit?: (query: string) => void;
      options?: (query: string) => SearchOption[];
    }
  | {
      /** Chữ mờ trong ô tìm trên thanh trên, VD "Tìm website, sự kiện, IP…". */
      hint: string;
      /** (2.15.0) Chữ gợi ý bên trong ô nhập của khung thả xuống; mặc định dùng `hint`. */
      placeholder?: string;
      /** (2.15.0) Có prop này Topbar tự mở ô tìm thả xuống; gọi khi nhấn Enter mà không có mục gợi ý nào. */
      onSubmit: (query: string) => void;
      /** (2.15.0) Danh sách gợi ý theo chuỗi đang gõ (VD "Tìm website: shop.vn"). */
      options?: (query: string) => SearchOption[];
      onOpen?: () => void;
    };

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
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const items = useMemo(() => (options ? options(query) : []), [options, query]);
  const hasItems = items.length > 0;
  const clampedActive = hasItems ? Math.min(activeIndex, items.length - 1) : 0;
  const activeOptionId = hasItems && items[clampedActive] ? `${listId}-${clampedActive}` : undefined;
  const inputPlaceholder = placeholder ?? hint;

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

  const selectByKeyboard = (opt: SearchOption) => {
    opt.onSelect?.();
    if (opt.href) navigate(opt.href);
    onClose();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      if (!hasItems) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      if (!hasItems) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (hasItems) {
        const current = items[clampedActive];
        if (current) selectByKeyboard(current);
      } else {
        const trimmed = query.trim();
        if (trimmed) {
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
        onChange={(next) => {
          setQuery(next);
          setActiveIndex(0);
        }}
        placeholder={inputPlaceholder}
        inputRef={inputRef}
        inputProps={{
          role: "combobox",
          "aria-label": inputPlaceholder,
          "aria-expanded": hasItems,
          "aria-controls": hasItems ? listId : undefined,
          "aria-autocomplete": "list",
          "aria-activedescendant": activeOptionId,
          autoComplete: "off",
          onKeyDown: handleKeyDown,
        }}
      />
      {hasItems && (
        <div
          role="listbox"
          id={listId}
          aria-label={labels.searchSuggestions}
          className="mt-2 flex max-h-[min(60vh,360px)] flex-col gap-0.5 overflow-y-auto border-t border-line pt-2"
        >
          {items.map((opt, i) => {
            const active = i === clampedActive;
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
                  onMouseEnter={() => setActiveIndex(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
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
                onMouseEnter={() => setActiveIndex(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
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
      )}
    </div>
  );
}
