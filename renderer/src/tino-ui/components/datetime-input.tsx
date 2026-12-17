// tino-ui 2.17.1 (c804d21). Không sửa tay: chạy sync
import { CalendarDays, Clock, X } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { DayPicker, type DateRange, type Matcher } from "react-day-picker";
import { useLabels } from "../context/tino-ui-provider";
import type { Labels } from "../labels/types";
import { CALENDAR_COMPONENTS, TimePickerPanel, useCalendarConfig } from "./datetime-calendar";
import {
  clampTimeToBounds,
  formatDateTimeToIso,
  formatDateToIso,
  formatIsoForDisplay,
  formatTimeToIso,
  getCalendarNavBounds,
  getNowIso,
  isWithinRange,
  makeLocalDate,
  parseIsoDate,
  parseIsoDatePart,
  parseIsoDateTime,
  parseIsoTime,
  parseUserInput,
} from "./datetime-utils";
import { useFloating } from "./floating";
import type { FieldVariant } from "./search-box-style";
import { closeOnOutside, useLayer } from "./use-overlay";
import { cx, fieldBox, FOCUS_RING } from "./utils";

export type DateTimeInputType = "date" | "datetime-local" | "time";

export type DateTimeInputProps = {
  type?: DateTimeInputType;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  min?: string;
  max?: string;
  invalid?: boolean;
  /** (2.12.0) "filter": viên bo tròn hết cao 38 px cùng dáng ô chọn trên hàng lọc (`FilterBar`). Mặc định "field" (42 px). */
  variant?: FieldVariant;
  ref?: Ref<HTMLInputElement>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "min" | "max">;

function assignRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref && typeof ref === "object") (ref as { current: T | null }).current = node;
}

function todayLocal(): Date {
  const now = new Date();
  return makeLocalDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function clampDateToBounds(target: Date, minDate: Date | undefined, maxDate: Date | undefined): Date {
  if (minDate && target < minDate) return minDate;
  if (maxDate && target > maxDate) return maxDate;
  return target;
}

function buildDisabledMatchers(minDate: Date | undefined, maxDate: Date | undefined): Matcher[] {
  const matchers: Matcher[] = [];
  if (minDate) matchers.push({ before: minDate });
  if (maxDate) matchers.push({ after: maxDate });
  return matchers;
}

function subscribeWideViewport(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia("(min-width: 768px)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getWideViewportSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  if (typeof window.matchMedia === "function") return window.matchMedia("(min-width: 768px)").matches;
  return window.innerWidth >= 768;
}

interface DateTimePopoverProps {
  type: DateTimeInputType;
  labels: Labels;
  currentIso: string;
  min?: string;
  max?: string;
  step?: number | string;
  onEmit: (iso: string) => void;
  onClose: (returnFocus: boolean) => void;
}

/** Nội dung lớp chọn ngày/giờ (chỉ gắn khi mở nên tháng hiển thị và focus khởi tạo mới đúng giá trị hiện tại). */
function DateTimePopoverContent({ type, labels, currentIso, min, max, step, onEmit, onClose }: DateTimePopoverProps) {
  const { locale, formatters, rdpLabels, classNames } = useCalendarConfig(labels, false);
  const now = new Date();
  const today = makeLocalDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const minDate = type === "time" ? undefined : parseIsoDatePart(min);
  const maxDate = type === "time" ? undefined : parseIsoDatePart(max);
  const disabledMatchers = useMemo(() => buildDisabledMatchers(minDate, maxDate), [minDate, maxDate]);

  const parsedDate = type === "date" ? parseIsoDate(currentIso) : type === "datetime-local" ? parseIsoDateTime(currentIso)?.date : undefined;
  const parsedTime =
    type === "time"
      ? parseIsoTime(currentIso)
      : type === "datetime-local"
        ? parseIsoDateTime(currentIso)
        : undefined;

  const [displayMonth, setDisplayMonth] = useState<Date>(() => parsedDate ?? clampDateToBounds(today, minDate, maxDate));
  const { startMonth, endMonth } = getCalendarNavBounds(minDate, maxDate, parsedDate ?? displayMonth, today);

  const fallbackDate = clampDateToBounds(today, minDate, maxDate);
  const effectiveDateIso = type === "datetime-local" ? formatDateToIso(parsedDate ?? fallbackDate) : undefined;
  const nowIso = getNowIso(type, now);
  const canPickNow = isWithinRange(type, nowIso, min, max);

  const handleSelectDate = (picked: Date) => {
    if (type === "date") {
      onEmit(formatDateToIso(picked));
      onClose(true);
      return;
    }
    const nextDateIso = formatDateToIso(picked);
    const clamped = clampTimeToBounds("datetime-local", nextDateIso, parsedTime?.hour ?? 0, parsedTime?.minute ?? 0, min, max);
    onEmit(formatDateTimeToIso(picked, clamped.hour, clamped.minute));
  };

  const handleSelectHour = (hour: number) => {
    if (type === "time") {
      const clamped = clampTimeToBounds("time", undefined, hour, parsedTime?.minute ?? 0, min, max);
      onEmit(formatTimeToIso(clamped.hour, clamped.minute));
      return;
    }
    const baseDate = parsedDate ?? fallbackDate;
    const baseIso = formatDateToIso(baseDate);
    const clamped = clampTimeToBounds("datetime-local", baseIso, hour, parsedTime?.minute ?? 0, min, max);
    onEmit(formatDateTimeToIso(baseDate, clamped.hour, clamped.minute));
  };

  const handleSelectMinute = (minute: number) => {
    if (type === "time") {
      const clamped = clampTimeToBounds("time", undefined, parsedTime?.hour ?? 0, minute, min, max);
      onEmit(formatTimeToIso(clamped.hour, clamped.minute));
      return;
    }
    const baseDate = parsedDate ?? fallbackDate;
    const baseIso = formatDateToIso(baseDate);
    const clamped = clampTimeToBounds("datetime-local", baseIso, parsedTime?.hour ?? 0, minute, min, max);
    onEmit(formatDateTimeToIso(baseDate, clamped.hour, clamped.minute));
  };

  const handlePickNow = () => {
    const freshNow = new Date();
    const freshIso = getNowIso(type, freshNow);
    if (!isWithinRange(type, freshIso, min, max)) return;
    onEmit(freshIso);
    if (type === "date") {
      onClose(true);
      return;
    }
    if (type === "datetime-local") {
      setDisplayMonth(makeLocalDate(freshNow.getFullYear(), freshNow.getMonth() + 1, freshNow.getDate()));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className={type === "datetime-local" ? "flex flex-col gap-3 sm:flex-row" : undefined}>
        {type !== "time" && (
          <DayPicker
            mode="single"
            required
            locale={locale}
            weekStartsOn={1}
            captionLayout="dropdown"
            navLayout="around"
            autoFocus
            selected={parsedDate}
            month={displayMonth}
            onMonthChange={setDisplayMonth}
            startMonth={startMonth}
            endMonth={endMonth}
            disabled={disabledMatchers}
            formatters={formatters}
            labels={rdpLabels}
            classNames={classNames}
            components={CALENDAR_COMPONENTS}
            onSelect={(_, triggerDate) => handleSelectDate(triggerDate)}
          />
        )}
        {type !== "date" && (
          <TimePickerPanel
            type={type}
            labels={labels}
            dateIso={effectiveDateIso}
            hour={parsedTime?.hour}
            minute={parsedTime?.minute}
            step={step}
            min={min}
            max={max}
            autoFocus={type === "time"}
            compact={type === "datetime-local"}
            onSelectHour={handleSelectHour}
            onSelectMinute={handleSelectMinute}
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
        <button
          type="button"
          onClick={() => {
            onEmit("");
            onClose(true);
          }}
          className={cx(
            "inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[13px] font-medium text-ink-2 transition-colors hover:bg-panel-2 hover:text-ink",
            FOCUS_RING,
          )}
        >
          {labels.dateClear}
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canPickNow}
            onClick={handlePickNow}
            className={cx(
              "inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[13px] font-medium text-brand-ink transition-colors hover:bg-brand-50 disabled:cursor-not-allowed disabled:text-ink-3 disabled:hover:bg-transparent",
              FOCUS_RING,
            )}
          >
            {type === "date" ? labels.dateToday : labels.dateNow}
          </button>

          {type !== "date" && (
            <button
              type="button"
              onClick={() => onClose(true)}
              className={cx(
                "inline-flex h-8 cursor-pointer items-center rounded-lg bg-brand-fill px-3 text-[13px] font-semibold text-on-brand transition-colors hover:bg-brand-fill-hover",
                FOCUS_RING,
              )}
            >
              {labels.dateDone}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Ô chọn ngày/giờ dùng react-day-picker (gõ tay hoặc mở lịch), giữ nguyên chuỗi ISO vào/ra của input bản địa. */
export function DateTimeInput({
  type = "datetime-local",
  value,
  defaultValue,
  onChange,
  min,
  max,
  invalid,
  variant = "field",
  className,
  name,
  disabled,
  readOnly,
  placeholder,
  step,
  autoComplete = "off",
  onBlur,
  onFocus,
  onKeyDown,
  "aria-invalid": ariaInvalid,
  ref,
  ...rest
}: DateTimeInputProps) {
  const labels = useLabels();
  const dialogId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [internalValue, setInternalValue] = useState(() => defaultValue ?? "");
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const isControlled = value !== undefined;
  const currentIso = isControlled ? value : internalValue;
  const isOpen = open && !disabled && !readOnly;
  const panelRef = useFloating<HTMLDivElement>(isOpen, boxRef, "bottom-start");

  const resolvedInvalid = ariaInvalid ?? (invalid ? true : undefined);
  const isInvalid = Boolean(invalid) || (ariaInvalid !== undefined && ariaInvalid !== false && ariaInvalid !== "false");

  const emit = (next: string) => {
    if (!isControlled) setInternalValue(next);
    if (next !== currentIso) onChange?.(next);
  };

  const closePicker = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) inputRef.current?.focus();
  };

  const commitDraft = () => {
    if (draft === null) return;
    const raw = draft.trim();
    setDraft(null);
    if (raw === "") {
      emit("");
      return;
    }
    const parsed = parseUserInput(type, raw);
    if (parsed !== null && isWithinRange(type, parsed, min, max)) {
      emit(parsed);
    }
  };

  useLayer(isOpen, () => closePicker(true));

  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!panelRef.current?.contains(target) && !boxRef.current?.contains(target)) {
        closeOnOutside(panelRef.current, inputRef.current, () => setOpen(false));
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [isOpen, panelRef]);

  const filter = variant === "filter";
  const frame = filter
    ? fieldBox({ within: true, invalid: isInvalid }).replace(/\brounded-tile\b/, "rounded-full")
    : fieldBox({ within: true, invalid: isInvalid });

  const defaultPlaceholder =
    type === "date" ? labels.datePlaceholder : type === "time" ? labels.timePlaceholder : labels.dateTimePlaceholder;
  const triggerLabel =
    type === "date" ? labels.openDatePicker : type === "time" ? labels.openTimePicker : labels.openDateTimePicker;
  const dialogLabel =
    type === "date" ? labels.datePickerDialog : type === "time" ? labels.timePickerDialog : labels.dateTimePickerDialog;
  const displayValue = draft ?? formatIsoForDisplay(type, currentIso);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (e.altKey && e.key === "ArrowDown") {
      if (!disabled && !readOnly) {
        e.preventDefault();
        commitDraft();
        setOpen(true);
      }
      return;
    }
    if (e.key === "Enter" && draft !== null) {
      e.preventDefault();
      commitDraft();
    }
  };

  return (
    <div
      ref={boxRef}
      className={cx(
        "relative flex min-w-0 items-center gap-1 pr-1",
        filter
          ? cx(
              "h-[38px] max-md:min-w-40 max-md:max-w-full max-md:flex-[1_1_auto]",
              type === "time" ? "w-[118px]" : type === "date" ? "w-[158px]" : "w-[206px]",
            )
          : "h-[42px] w-full",
        frame,
        className,
      )}
    >
      {name !== undefined && <input type="hidden" name={name} value={currentIso} disabled={disabled} />}
      <input
        {...rest}
        ref={(node) => {
          inputRef.current = node;
          assignRef(ref, node);
        }}
        type="text"
        inputMode="numeric"
        autoComplete={autoComplete}
        disabled={disabled}
        readOnly={readOnly}
        placeholder={placeholder ?? defaultPlaceholder}
        aria-invalid={resolvedInvalid}
        value={displayValue}
        onChange={(e) => {
          if (disabled || readOnly) return;
          setDraft(e.target.value);
        }}
        onFocus={onFocus}
        onBlur={(e) => {
          commitDraft();
          onBlur?.(e);
        }}
        onKeyDown={handleKeyDown}
        className={cx(
          // Ô nhập: giữ focus:outline-hidden (viền trong suốt ở chế độ màu cưỡng bức được hệ thống tô màu).
          "h-full min-w-0 flex-1 border-0 bg-transparent text-sm tabular-nums placeholder:text-ink-3 focus:outline-hidden disabled:cursor-not-allowed",
          filter ? "rounded-l-full pl-4 font-medium max-md:pl-3" : "rounded-l-tile pl-3.5",
        )}
      />
      <button
        type="button"
        disabled={disabled || readOnly}
        aria-label={triggerLabel}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? dialogId : undefined}
        onClick={() => {
          if (disabled || readOnly) return;
          commitDraft();
          setOpen((prev) => !prev);
        }}
        className={cx(
          "grid size-8 shrink-0 cursor-pointer place-items-center text-ink-2 transition-colors hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:text-ink-3 disabled:hover:bg-transparent",
          filter ? "rounded-full" : "rounded-lg",
          FOCUS_RING,
        )}
      >
        {type === "time" ? (
          <Clock aria-hidden="true" className="size-4" strokeWidth={2} />
        ) : (
          <CalendarDays aria-hidden="true" className="size-4" strokeWidth={2} />
        )}
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={panelRef}
            id={dialogId}
            role="dialog"
            aria-label={dialogLabel}
            className="z-90 max-h-[calc(100vh-16px)] w-max max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl bg-panel p-3 text-sm text-ink shadow-pop"
          >
            <DateTimePopoverContent
              type={type}
              labels={labels}
              currentIso={currentIso}
              min={min}
              max={max}
              step={step}
              onEmit={emit}
              onClose={closePicker}
            />
          </div>,
          document.body,
        )}
    </div>
  );
}

export interface DateRangeInputProps {
  /** Ngày bắt đầu (`YYYY-MM-DD`, chuỗi rỗng nếu chưa chọn). */
  from: string;
  /** Ngày kết thúc (`YYYY-MM-DD`, chuỗi rỗng nếu chưa chọn). */
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  /** Nhãn nhóm cho trình đọc màn hình (`role="group"`); mặc định `labels.dateRange`. */
  label?: string;
  /** Nhãn ô bắt đầu (`aria-label`); mặc định `labels.dateFrom`. */
  fromLabel?: string;
  /** Nhãn ô kết thúc (`aria-label`); mặc định `labels.dateTo`. */
  toLabel?: string;
  /** Giới hạn nhỏ nhất/lớn nhất (`YYYY-MM-DD`). Hai ô cũng tự chặn ngược ngày theo giá trị ô kia. */
  min?: string;
  max?: string;
  /** "filter" (mặc định): viên bo tròn hết cao 38 px cho hàng lọc. "field": khung 42 px bo tile cho biểu mẫu. */
  variant?: FieldVariant;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
}

interface DateRangePopoverProps {
  labels: Labels;
  from: string;
  to: string;
  min?: string;
  max?: string;
  isWide: boolean;
  onChange: (range: { from: string; to: string }) => void;
  onClose: (returnFocus: boolean) => void;
}

function DateRangePopoverContent({ labels, from, to, min, max, isWide, onChange, onClose }: DateRangePopoverProps) {
  const { locale, formatters, rdpLabels, classNames } = useCalendarConfig(labels, true);
  const today = todayLocal();
  const minDate = parseIsoDate(min);
  const maxDate = parseIsoDate(max);
  const disabledMatchers = useMemo(() => buildDisabledMatchers(minDate, maxDate), [minDate, maxDate]);

  const initialFrom = parseIsoDate(from);
  const initialTo = parseIsoDate(to);
  const [draftRange, setDraftRange] = useState<DateRange | undefined>(() =>
    initialFrom || initialTo ? { from: initialFrom, to: initialTo } : undefined,
  );
  const [pickingEnd, setPickingEnd] = useState<boolean>(() => Boolean(initialFrom && !initialTo));
  const [displayMonth, setDisplayMonth] = useState<Date>(() => initialFrom ?? initialTo ?? clampDateToBounds(today, minDate, maxDate));

  const { startMonth, endMonth } = getCalendarNavBounds(minDate, maxDate, initialFrom ?? initialTo ?? displayMonth, today);

  const handleSelectDay = (triggerDate: Date) => {
    if (!pickingEnd) {
      setDraftRange({ from: triggerDate, to: undefined });
      setPickingEnd(true);
      return;
    }
    const start = draftRange?.from ?? triggerDate;
    const [first, second] = triggerDate < start ? [triggerDate, start] : [start, triggerDate];
    onChange({ from: formatDateToIso(first), to: formatDateToIso(second) });
    onClose(true);
  };

  return (
    <div className="flex flex-col gap-3">
      <DayPicker
        mode="range"
        required
        locale={locale}
        weekStartsOn={1}
        numberOfMonths={isWide ? 2 : 1}
        captionLayout="dropdown"
        navLayout="around"
        autoFocus
        selected={draftRange}
        month={displayMonth}
        onMonthChange={setDisplayMonth}
        startMonth={startMonth}
        endMonth={endMonth}
        disabled={disabledMatchers}
        formatters={formatters}
        labels={rdpLabels}
        classNames={classNames}
        components={CALENDAR_COMPONENTS}
        onSelect={(_, triggerDate) => handleSelectDay(triggerDate)}
      />

      <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
        <button
          type="button"
          onClick={() => {
            onChange({ from: "", to: "" });
            onClose(true);
          }}
          className={cx(
            "inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[13px] font-medium text-ink-2 transition-colors hover:bg-panel-2 hover:text-ink",
            FOCUS_RING,
          )}
        >
          {labels.dateClear}
        </button>
      </div>
    </div>
  );
}

/** (2.12.0; 2.16.0 thêm lịch khoảng ngày) Ô khoảng ngày (từ ngày – đến ngày) trong một khung điều khiển duy nhất. */
export function DateRangeInput({
  from,
  to,
  onChange,
  label,
  fromLabel,
  toLabel,
  min,
  max,
  variant = "filter",
  invalid,
  disabled,
  className,
}: DateRangeInputProps) {
  const labels = useLabels();
  const dialogId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const [fromDraft, setFromDraft] = useState<string | null>(null);
  const [toDraft, setToDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const isWide = useSyncExternalStore(subscribeWideViewport, getWideViewportSnapshot, () => true);
  const isOpen = open && !disabled;
  const panelRef = useFloating<HTMLDivElement>(isOpen, boxRef, "bottom-start");

  const filter = variant === "filter";
  const hasValue = from !== "" || to !== "";
  const frame = filter
    ? fieldBox({ within: true, invalid }).replace(/\brounded-tile\b/, "rounded-full")
    : fieldBox({ within: true, invalid });
  const fromMax = to && (!max || to < max) ? to : max;
  const toMin = from && (!min || from > min) ? from : min;

  const closePicker = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) fromRef.current?.focus();
  };

  useLayer(isOpen, () => closePicker(true));

  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!panelRef.current?.contains(target) && !boxRef.current?.contains(target)) {
        closeOnOutside(panelRef.current, fromRef.current, () => setOpen(false));
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [isOpen, panelRef]);

  const commitFrom = () => {
    if (fromDraft === null) return;
    const raw = fromDraft.trim();
    setFromDraft(null);
    if (raw === "") {
      if (from !== "") onChange({ from: "", to });
      return;
    }
    const parsed = parseUserInput("date", raw);
    if (parsed !== null && isWithinRange("date", parsed, min, fromMax) && parsed !== from) {
      onChange({ from: parsed, to });
    }
  };

  const commitTo = () => {
    if (toDraft === null) return;
    const raw = toDraft.trim();
    setToDraft(null);
    if (raw === "") {
      if (to !== "") onChange({ from, to: "" });
      return;
    }
    const parsed = parseUserInput("date", raw);
    if (parsed !== null && isWithinRange("date", parsed, toMin, max) && parsed !== to) {
      onChange({ from, to: parsed });
    }
  };

  const handleFieldKeyDown = (side: "from" | "to") => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.altKey && e.key === "ArrowDown" && !disabled) {
      e.preventDefault();
      if (side === "from") commitFrom();
      else commitTo();
      setOpen(true);
      return;
    }
    if (e.key === "Enter") {
      if (side === "from" && fromDraft !== null) {
        e.preventDefault();
        commitFrom();
      } else if (side === "to" && toDraft !== null) {
        e.preventDefault();
        commitTo();
      }
    }
  };

  const inputCls = cx(
    "h-full min-w-0 border-0 bg-transparent text-sm tabular-nums placeholder:text-ink-3 focus:outline-hidden disabled:cursor-not-allowed max-md:flex-1 max-md:text-[13px]",
    filter ? "w-[92px] font-medium" : "flex-1",
  );

  return (
    <div
      ref={boxRef}
      role="group"
      aria-label={label ?? labels.dateRange}
      className={cx(
        "inline-flex max-w-full min-w-0 shrink-0 items-center",
        filter
          ? "h-[38px] gap-1.5 pr-1 pl-3.5 max-md:flex max-md:w-full max-md:gap-1 max-md:pr-1 max-md:pl-2.5"
          : "h-[42px] w-full gap-2 pr-1 pl-3.5",
        frame,
        className,
      )}
    >
      <input
        ref={fromRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={fromDraft ?? formatIsoForDisplay("date", from)}
        placeholder={labels.datePlaceholder}
        disabled={disabled}
        aria-label={fromLabel ?? labels.dateFrom}
        aria-invalid={invalid || undefined}
        onChange={(e) => setFromDraft(e.target.value)}
        onBlur={commitFrom}
        onKeyDown={handleFieldKeyDown("from")}
        className={inputCls}
      />
      <span aria-hidden="true" className="shrink-0 text-ink-3 select-none">
        –
      </span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={toDraft ?? formatIsoForDisplay("date", to)}
        placeholder={labels.datePlaceholder}
        disabled={disabled}
        aria-label={toLabel ?? labels.dateTo}
        aria-invalid={invalid || undefined}
        onChange={(e) => setToDraft(e.target.value)}
        onBlur={commitTo}
        onKeyDown={handleFieldKeyDown("to")}
        className={inputCls}
      />
      {hasValue && !disabled && (
        <button
          type="button"
          aria-label={labels.clearDateRange}
          onClick={() => {
            setFromDraft(null);
            setToDraft(null);
            setOpen(false);
            onChange({ from: "", to: "" });
            fromRef.current?.focus();
          }}
          className={cx(
            "grid size-8 shrink-0 cursor-pointer place-items-center text-ink-3 transition-colors hover:bg-panel-3 hover:text-ink",
            filter ? "rounded-full" : "rounded-lg",
            FOCUS_RING,
          )}
        >
          <X aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
        </button>
      )}
      <button
        type="button"
        disabled={disabled}
        aria-label={labels.openDateRangePicker}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? dialogId : undefined}
        onClick={() => {
          if (disabled) return;
          commitFrom();
          commitTo();
          setOpen((prev) => !prev);
        }}
        className={cx(
          "grid size-8 shrink-0 cursor-pointer place-items-center text-ink-2 transition-colors hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:text-ink-3 disabled:hover:bg-transparent",
          filter ? "rounded-full" : "rounded-lg",
          FOCUS_RING,
        )}
      >
        <CalendarDays aria-hidden="true" className="size-4" strokeWidth={2} />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={panelRef}
            id={dialogId}
            role="dialog"
            aria-label={labels.dateRangePickerDialog}
            className="z-90 max-h-[calc(100vh-16px)] w-max max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl bg-panel p-3 text-sm text-ink shadow-pop"
          >
            <DateRangePopoverContent
              labels={labels}
              from={from}
              to={to}
              min={min}
              max={max}
              isWide={isWide}
              onChange={onChange}
              onClose={closePicker}
            />
          </div>,
          document.body,
        )}
    </div>
  );
}
