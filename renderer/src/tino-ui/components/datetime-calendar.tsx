// tino-ui 2.22.0 (44093aa). Không sửa tay: chạy sync
// Thành phần lịch (react-day-picker 9.x) và hai cột chọn giờ/phút dùng chung cho DateTimeInput và DateRangeInput.
// Không nhập tệp CSS của react-day-picker; toàn bộ tô bằng token Tailwind trong tino.css.
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  DayButton as RdpDayButton,
  type ChevronProps,
  type ClassNames,
  type CustomComponents,
  type DayButtonProps,
  type DropdownProps,
  type Formatters,
  type Labels as RdpLabels,
} from "react-day-picker";
import { enUS, vi as rdpVi } from "react-day-picker/locale";
import type { Labels } from "../labels/types";
import type { DateTimeDaySub } from "./datetime-input";
import { getMinuteOptions, isHourDisabled, isMinuteDisabled, pad2 } from "./datetime-utils";
import { cx, FOCUS_RING } from "./utils";

const HOURS = Array.from({ length: 24 }, (_, i) => i);

/** Mũi tên điều hướng lịch dùng lucide-react (nét 2) thay cho SVG mặc định của react-day-picker. */
export function CalendarChevron({ orientation = "left", className }: ChevronProps) {
  const cls = cx("size-4 shrink-0", className);
  if (orientation === "right") return <ChevronRight aria-hidden="true" className={cls} strokeWidth={2} />;
  if (orientation === "up") return <ChevronUp aria-hidden="true" className={cls} strokeWidth={2} />;
  if (orientation === "down") return <ChevronDown aria-hidden="true" className={cls} strokeWidth={2} />;
  return <ChevronLeft aria-hidden="true" className={cls} strokeWidth={2} />;
}

/** Ô chọn tháng/năm thả xuống dạng select thật (chạy đúng ở tối và forced-colors, không dùng lớp opacity-0). */
export function CalendarDropdown({ options, className, classNames, components: _components, ...selectProps }: DropdownProps) {
  void _components;
  return (
    <span data-disabled={selectProps.disabled ? "true" : undefined} className={classNames.dropdown_root}>
      <select {...selectProps} className={cx(classNames.dropdown, className)}>
        {options?.map(({ value, label, disabled }) => (
          <option key={value} value={value} disabled={disabled}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-1.5 size-3.5 text-ink-2" strokeWidth={2} />
    </span>
  );
}

export type DaySubResolver = (date: Date) => DateTimeDaySub | undefined;

export const DaySubContext = createContext<DaySubResolver | undefined>(undefined);

/** Ô ngày có thêm dòng phụ ≥ 10 px bên dưới số ngày; đọc kèm nhãn trợ năng và đạt tương phản ở mọi trạng thái. */
function CalendarDaySubButton({ day, modifiers, children, ...buttonProps }: DayButtonProps) {
  const daySub = useContext(DaySubContext);
  const sub = daySub?.(day.date);
  const subText = sub?.text?.trim();
  const baseLabel = buttonProps["aria-label"];
  const srText = baseLabel ? (subText ? `${baseLabel}, ${subText}` : baseLabel) : undefined;

  const subTone = modifiers.selected
    ? cx("text-on-selected", sub?.highlight && "font-semibold")
    : modifiers.disabled || modifiers.outside
      ? "text-ink-3"
      : sub?.highlight
        ? "font-semibold text-brand-ink"
        : "text-ink-3";

  return (
    <RdpDayButton day={day} modifiers={modifiers} {...buttonProps} aria-label={undefined}>
      {srText && <span className="sr-only">{srText}</span>}
      <span aria-hidden={srText ? true : undefined} className="leading-none">
        {children}
      </span>
      {!srText && subText ? " " : null}
      {subText && (
        <span
          aria-hidden={srText ? true : undefined}
          data-day-sub="true"
          data-highlight={sub?.highlight ? "true" : undefined}
          className={cx("max-w-full truncate px-0.5 text-[10px] leading-none tabular-nums", subTone)}
        >
          {subText}
        </span>
      )}
    </RdpDayButton>
  );
}

export const CALENDAR_COMPONENTS: Partial<CustomComponents> = {
  Chevron: CalendarChevron,
  Dropdown: CalendarDropdown,
};

export const CALENDAR_COMPONENTS_WITH_SUB: Partial<CustomComponents> = {
  Chevron: CalendarChevron,
  Dropdown: CalendarDropdown,
  DayButton: CalendarDaySubButton,
};

export function useCalendarConfig(labels: Labels, isRange: boolean, hasDaySub = false) {
  return useMemo(() => {
    const locale = labels.dateLocale === "en" ? enUS : rdpVi;

    const formatters: Partial<Formatters> = {
      formatCaption: (month) => labels.dateMonthYear(month.getMonth() + 1, month.getFullYear()),
      formatMonthDropdown: (month) => labels.dateMonth(month.getMonth() + 1),
      formatYearDropdown: (year) => String(year.getFullYear()),
    };

    const rdpLabels: Partial<RdpLabels> = {
      labelGrid: (month) => labels.dateMonthYear(month.getMonth() + 1, month.getFullYear()),
    };

    // Dùng bg-selected + text-on-selected (bí danh của bg-brand-fill + text-on-brand, 5,04:1)
    // để đạt WCAG 2.2 AA và vượt qua tino-contrast.test.ts (chữ trắng trên bg-brand chỉ 2,36:1).
    const classNames: Partial<ClassNames> = {
      root: "select-none text-ink",
      months: "flex flex-col gap-4 md:flex-row",
      month: "relative flex flex-col gap-2",
      month_caption: "mx-9 flex h-8 items-center justify-center",
      dropdowns: "inline-flex items-center gap-1.5",
      dropdown_root: "relative inline-flex items-center",
      dropdown: cx(
        "h-8 cursor-pointer appearance-none rounded-lg bg-panel pr-6 pl-2 text-[13.5px] font-semibold text-ink ring-1 ring-line ring-inset transition-colors hover:bg-panel-2 hover:ring-line-2 disabled:cursor-not-allowed disabled:bg-panel-2 disabled:text-ink-3",
        FOCUS_RING,
      ),
      caption_label: "text-sm font-semibold text-ink",
      button_previous: cx(
        "absolute top-0 left-0 grid size-8 cursor-pointer place-items-center rounded-lg text-ink-2 ring-1 ring-line ring-inset transition-colors hover:bg-panel-2 hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:bg-panel-2 aria-disabled:text-ink-3 aria-disabled:hover:bg-panel-2 aria-disabled:hover:text-ink-3",
        FOCUS_RING,
      ),
      button_next: cx(
        "absolute top-0 right-0 grid size-8 cursor-pointer place-items-center rounded-lg text-ink-2 ring-1 ring-line ring-inset transition-colors hover:bg-panel-2 hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:bg-panel-2 aria-disabled:text-ink-3 aria-disabled:hover:bg-panel-2 aria-disabled:hover:text-ink-3",
        FOCUS_RING,
      ),
      month_grid: "border-collapse",
      weekdays: "",
      weekday: "h-8 w-9 pb-1 text-center text-[11.5px] font-medium whitespace-nowrap text-ink-3",
      weeks: "",
      week: "",
      day: isRange ? "p-0 text-center" : "p-0.5 text-center",
      day_button: hasDaySub
        ? cx(
            "flex h-10 w-9 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg text-[13px] leading-none font-medium text-ink tabular-nums transition-colors hover:bg-panel-2 disabled:cursor-not-allowed disabled:hover:bg-transparent",
            FOCUS_RING,
          )
        : cx(
            "grid size-9 cursor-pointer place-items-center rounded-lg text-[13.5px] font-medium text-ink tabular-nums transition-colors hover:bg-panel-2 disabled:cursor-not-allowed disabled:hover:bg-transparent",
            FOCUS_RING,
          ),
      today:
        "[&:not([data-selected])>button]:font-semibold [&:not([data-selected])>button]:text-brand-ink [&:not([data-selected])>button]:ring-1 [&:not([data-selected])>button]:ring-brand-ink [&:not([data-selected])>button]:ring-inset",
      outside: "[&:not([data-selected])>button]:font-normal [&:not([data-selected])>button]:text-ink-3",
      disabled: "[&>button]:cursor-not-allowed [&>button]:text-ink-3 [&>button]:line-through [&>button]:hover:bg-transparent",
      hidden: "invisible",
      selected:
        "[&>button]:bg-selected [&>button]:font-semibold [&>button]:text-on-selected [&>button]:ring-0 [&>button]:hover:bg-brand-fill-hover",
      range_start: "rounded-l-lg bg-brand-50 [&>button]:rounded-lg",
      range_end: "rounded-r-lg bg-brand-50 [&>button]:rounded-lg",
      range_middle:
        "bg-brand-50 [&>button]:rounded-none! [&>button]:bg-brand-50! [&>button]:font-medium! [&>button]:text-ink! [&>button]:hover:bg-brand-100!",
    };

    return { locale, formatters, rdpLabels, classNames };
  }, [labels, isRange, hasDaySub]);
}

interface TimeColumnProps {
  label: string;
  options: number[];
  selected: number | undefined;
  isDisabled: (value: number) => boolean;
  onSelect: (value: number) => void;
  autoFocus?: boolean;
  compact?: boolean;
}

function centerInList(list: HTMLElement | null, option: HTMLElement | null) {
  if (!list || !option) return;
  const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
  const raw = option.offsetTop - (list.clientHeight - option.offsetHeight) / 2;
  list.scrollTop = Math.max(0, Math.min(raw, maxScroll));
}

function ensureVisibleInList(list: HTMLElement | null, option: HTMLElement | null) {
  if (!list || !option) return;
  const first = list.firstElementChild as HTMLElement | null;
  const pad = first ? first.offsetTop : 0;
  const top = option.offsetTop;
  const bottom = top + option.offsetHeight;
  const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
  if (top - pad < list.scrollTop) {
    list.scrollTop = Math.max(0, top - pad);
  } else if (bottom + pad > list.scrollTop + list.clientHeight) {
    list.scrollTop = Math.min(maxScroll, bottom + pad - list.clientHeight);
  }
}

/** Một cột cuộn chọn giờ hoặc phút dạng role="listbox" có roving tabindex, điều hướng phím mũi tên/Home/End/Enter/Space. */
function TimeColumn({ label, options, selected, isDisabled, onSelect, autoFocus, compact }: TimeColumnProps) {
  const labelId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const didAutoFocus = useRef(false);
  const firstEnabled = options.find((v) => !isDisabled(v));
  const preferred = selected !== undefined && options.includes(selected) && !isDisabled(selected) ? selected : firstEnabled;
  const [focused, setFocused] = useState<number | undefined>(preferred);

  const activeValue = focused !== undefined && options.includes(focused) && !isDisabled(focused) ? focused : preferred;

  useLayoutEffect(() => {
    if (selected === undefined) return;
    centerInList(listRef.current, itemRefs.current.get(selected) ?? null);
  }, [selected, options]);

  useEffect(() => {
    if (!autoFocus || didAutoFocus.current || activeValue === undefined) return;
    didAutoFocus.current = true;
    const node = itemRefs.current.get(activeValue);
    if (node) node.focus({ preventScroll: true });
  }, [autoFocus, activeValue]);

  const moveFocus = (fromIndex: number, step: number) => {
    if (options.length === 0) return;
    const dir = step >= 0 ? 1 : -1;
    let idx = Math.max(0, Math.min(options.length - 1, fromIndex + step));
    while (idx >= 0 && idx < options.length) {
      const val = options[idx];
      if (val !== undefined && !isDisabled(val)) {
        setFocused(val);
        const node = itemRefs.current.get(val);
        if (node) {
          ensureVisibleInList(listRef.current, node);
          node.focus({ preventScroll: true });
        }
        return;
      }
      idx += dir;
    }
  };

  const jumpEdge = (toEnd: boolean) => {
    const ordered = toEnd ? [...options].reverse() : options;
    const target = ordered.find((v) => !isDisabled(v));
    if (target === undefined) return;
    setFocused(target);
    const node = itemRefs.current.get(target);
    if (node) {
      ensureVisibleInList(listRef.current, node);
      node.focus({ preventScroll: true });
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>, index: number, val: number, disabled: boolean) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveFocus(index, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveFocus(index, -1);
    } else if (e.key === "PageDown") {
      e.preventDefault();
      moveFocus(index, 5);
    } else if (e.key === "PageUp") {
      e.preventDefault();
      moveFocus(index, -5);
    } else if (e.key === "Home") {
      e.preventDefault();
      jumpEdge(false);
    } else if (e.key === "End") {
      e.preventDefault();
      jumpEdge(true);
    } else if ((e.key === "Enter" || e.key === " ") && !disabled) {
      e.preventDefault();
      onSelect(val);
    }
  };

  return (
    <div className="flex min-w-[58px] flex-col">
      <div
        id={labelId}
        className="flex h-8 shrink-0 items-center justify-center text-xs leading-none font-semibold whitespace-nowrap text-ink-3 select-none"
      >
        {label}
      </div>
      <div
        ref={listRef}
        role="listbox"
        aria-labelledby={labelId}
        className={cx(
          // Chiều cao khớp đúng số hàng lẻ (7 hàng = 240 px, 5 hàng = 172 px; mỗi hàng 32 px + khoảng cách 2 px + đệm trên/dưới 2 px)
          // để căn giữa luôn rơi vào bội số nguyên của 34 px và hai cột Giờ/Phút luôn thẳng hàng từ dòng đầu tiên.
          "relative flex flex-col gap-0.5 overflow-x-hidden overflow-y-auto px-1 py-0.5",
          compact ? "max-h-[10.75rem] sm:max-h-60" : "max-h-60",
        )}
      >
        {options.map((val, index) => {
          const disabled = isDisabled(val);
          const isSelected = selected === val;
          const isTabStop = activeValue === val;
          return (
            <div
              key={val}
              ref={(node) => {
                if (node) itemRefs.current.set(val, node);
                else itemRefs.current.delete(val);
              }}
              role="option"
              aria-selected={isSelected}
              aria-disabled={disabled || undefined}
              tabIndex={isTabStop ? 0 : -1}
              onClick={() => {
                if (disabled) return;
                setFocused(val);
                onSelect(val);
              }}
              onFocus={() => {
                if (!disabled) setFocused(val);
              }}
              onKeyDown={(e) => handleKeyDown(e, index, val, disabled)}
              className={cx(
                "flex h-8 shrink-0 items-center justify-center rounded-lg px-2 text-sm tabular-nums transition-colors select-none",
                FOCUS_RING,
                disabled
                  ? "cursor-not-allowed text-ink-3 line-through"
                  : isSelected
                    ? "cursor-pointer bg-selected font-semibold text-on-selected hover:bg-brand-fill-hover"
                    : "cursor-pointer font-medium text-ink hover:bg-panel-2",
              )}
            >
              {pad2(val)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface TimePickerPanelProps {
  type: "datetime-local" | "time";
  labels: Labels;
  dateIso: string | undefined;
  hour: number | undefined;
  minute: number | undefined;
  step?: number | string;
  min?: string;
  max?: string;
  autoFocus?: boolean;
  compact?: boolean;
  onSelectHour: (hour: number) => void;
  onSelectMinute: (minute: number) => void;
}

/** Hai cột Giờ (00–23) và Phút (theo prop step) đặt cạnh nhau. */
export function TimePickerPanel({
  type,
  labels,
  dateIso,
  hour,
  minute,
  step,
  min,
  max,
  autoFocus,
  compact,
  onSelectHour,
  onSelectMinute,
}: TimePickerPanelProps) {
  const minutes = useMemo(() => getMinuteOptions(step), [step]);
  const effectiveHour = hour ?? HOURS.find((h) => !isHourDisabled(type, dateIso, h, min, max)) ?? 0;

  return (
    <div
      className={cx(
        "grid grid-cols-2 gap-1.5",
        compact ? "border-t border-line pt-2.5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3" : "",
      )}
    >
      <TimeColumn
        label={labels.dateHour}
        options={HOURS}
        selected={hour}
        isDisabled={(h) => isHourDisabled(type, dateIso, h, min, max)}
        onSelect={onSelectHour}
        autoFocus={autoFocus}
        compact={compact}
      />
      <TimeColumn
        label={labels.dateMinute}
        options={minutes}
        selected={minute}
        isDisabled={(m) => isMinuteDisabled(type, dateIso, effectiveHour, m, min, max)}
        onSelect={onSelectMinute}
        compact={compact}
      />
    </div>
  );
}
