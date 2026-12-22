// tino-ui 2.22.1 (5dbf3c0). Không sửa tay: chạy sync
import { CalendarDays, Clock, X } from "lucide-react";
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { useLabels } from "../context/tino-ui-provider";
import { loadDateTimePanels } from "./datetime-panels-loader";
import { formatIsoForDisplay, isWithinRange, parseUserInput } from "./datetime-utils";
import { updateFloatingPosition, useFloating } from "./floating";
import type { FieldVariant } from "./search-box-style";
import { closeOnOutside, useLayer } from "./use-overlay";
import { cx, fieldBox, FOCUS_RING } from "./utils";

export type DateTimeInputType = "date" | "datetime-local" | "time";

export interface DateTimeDaySub {
  /** Dòng chữ ngắn hiển thị dưới số ngày trong lưới lịch (VD ngày âm lịch hoặc nhãn sự kiện). */
  text: string;
  /** Tô nổi bằng màu `brand-ink` (trên ngày thường) hoặc đậm (trên ngày đang chọn). */
  highlight?: boolean;
}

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
  /** (2.22.0) Dòng phụ nhỏ dưới số ngày trong lịch chọn (cỡ chữ ≥ 10 px, đọc kèm nhãn trợ năng của ô ngày). */
  daySub?: (date: Date) => DateTimeDaySub | undefined;
  ref?: Ref<HTMLInputElement>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "min" | "max">;

function createLazyDateTimePanel() {
  return lazy(() => loadDateTimePanels().then((m) => ({ default: m.DateTimePopoverContent })));
}

function createLazyDateRangePanel() {
  return lazy(() => loadDateTimePanels().then((m) => ({ default: m.DateRangePopoverContent })));
}

function assignRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref && typeof ref === "object") (ref as { current: T | null }).current = node;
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

interface CalendarErrorBoundaryProps {
  message: string;
  retryLabel: string;
  onError: () => void;
  onRetry: () => void;
  onReady: () => void;
  children: ReactNode;
}

interface CalendarErrorBoundaryState {
  hasError: boolean;
}

/** Ranh giới lỗi nội bộ cho lớp chọn lịch: chặn sập cây React khi chunk tải thất bại và cho phép thử tải lại. */
class CalendarErrorBoundary extends Component<CalendarErrorBoundaryProps, CalendarErrorBoundaryState> {
  override state: CalendarErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): CalendarErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(): void {
    this.props.onError();
  }

  override componentDidUpdate(_prevProps: CalendarErrorBoundaryProps, prevState: CalendarErrorBoundaryState): void {
    if (!prevState.hasError && this.state.hasError) {
      this.props.onReady();
    }
  }

  private handleRetry = (): void => {
    this.props.onRetry();
    this.setState({ hasError: false });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex w-[280px] max-w-full flex-col items-start gap-3 p-1">
          <p role="alert" className="text-[13.5px] leading-relaxed text-ink">
            {this.props.message}
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className={cx(
              "inline-flex h-8 cursor-pointer items-center rounded-lg bg-brand-fill px-3 text-[13px] font-semibold text-on-brand transition-colors hover:bg-brand-fill-hover",
              FOCUS_RING,
            )}
          >
            {this.props.retryLabel}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function CalendarLoadingFallback({
  label,
  mode,
  months = 1,
}: {
  label: string;
  mode: DateTimeInputType | "range";
  months?: 1 | 2;
}) {
  const sizeCls =
    mode === "time"
      ? "h-[300px] w-[140px]"
      : mode === "datetime-local"
        ? "h-[300px] w-[280px] sm:w-[416px]"
        : mode === "range" && months === 2
          ? "h-[300px] w-[540px] max-w-full"
          : "h-[300px] w-[280px]";

  return (
    <div role="status" aria-busy="true" className={cx("relative flex flex-col gap-3", sizeCls)}>
      <span className="sr-only">{label}</span>
      <div className="flex flex-1 gap-4" aria-hidden="true">
        <div className="flex flex-1 flex-col gap-2">
          <div className="h-8 rounded-lg bg-panel-2" />
          <div className="flex-1 rounded-xl bg-panel-2" />
        </div>
        {mode === "datetime-local" && (
          <div className="hidden w-[124px] shrink-0 flex-col gap-2 border-l border-line pl-3 sm:flex">
            <div className="h-8 rounded-lg bg-panel-2" />
            <div className="flex-1 rounded-xl bg-panel-2" />
          </div>
        )}
        {mode === "range" && months === 2 && (
          <div className="flex flex-1 flex-col gap-2">
            <div className="h-8 rounded-lg bg-panel-2" />
            <div className="flex-1 rounded-xl bg-panel-2" />
          </div>
        )}
      </div>
      <div className="flex items-center border-t border-line pt-2.5" aria-hidden="true">
        <div className="h-8 w-16 rounded-lg bg-panel-2" />
      </div>
    </div>
  );
}

/** Ô chọn ngày/giờ dùng react-day-picker (gõ tay ngay; lịch tải khi mở), giữ nguyên chuỗi ISO vào/ra của input bản địa. */
export function DateTimeInput({
  type = "datetime-local",
  value,
  defaultValue,
  onChange,
  min,
  max,
  invalid,
  variant = "field",
  daySub,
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
  const [loadFailed, setLoadFailed] = useState(false);
  const [DateTimePanel, setDateTimePanel] = useState(createLazyDateTimePanel);

  const isControlled = value !== undefined;
  const currentIso = isControlled ? value : internalValue;
  const isOpen = open && !disabled && !readOnly;
  const panelRef = useFloating<HTMLDivElement>(isOpen, boxRef, "bottom-start");

  const reposition = useCallback(() => {
    updateFloatingPosition(boxRef.current, panelRef.current, "bottom-start");
  }, [panelRef]);

  const preloadPanels = () => {
    if (disabled || readOnly || loadFailed) return;
    void loadDateTimePanels().catch(() => {});
  };

  const openPicker = () => {
    if (loadFailed) {
      setLoadFailed(false);
      setDateTimePanel(() => createLazyDateTimePanel());
    }
    void loadDateTimePanels().catch(() => {});
    setOpen(true);
  };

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
        openPicker();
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
        onFocus={(e) => {
          preloadPanels();
          onFocus?.(e);
        }}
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
        onPointerEnter={preloadPanels}
        onClick={() => {
          if (disabled || readOnly) return;
          commitDraft();
          if (isOpen) setOpen(false);
          else openPicker();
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
            <CalendarErrorBoundary
              message={labels.calendarLoadFailed}
              retryLabel={labels.calendarRetry}
              onError={() => setLoadFailed(true)}
              onRetry={() => {
                setLoadFailed(false);
                setDateTimePanel(() => createLazyDateTimePanel());
              }}
              onReady={reposition}
            >
              <Suspense fallback={<CalendarLoadingFallback label={labels.calendarLoading} mode={type} />}>
                <DateTimePanel
                  type={type}
                  labels={labels}
                  currentIso={currentIso}
                  min={min}
                  max={max}
                  step={step}
                  daySub={daySub}
                  onEmit={emit}
                  onClose={closePicker}
                  onReady={reposition}
                />
              </Suspense>
            </CalendarErrorBoundary>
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

/** (2.12.0; 2.16.0 thêm lịch khoảng ngày; 2.19.0 lịch tải khi mở) Ô khoảng ngày (từ ngày – đến ngày) trong một khung điều khiển duy nhất. */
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
  const [loadFailed, setLoadFailed] = useState(false);
  const [DateRangePanel, setDateRangePanel] = useState(createLazyDateRangePanel);

  const isWide = useSyncExternalStore(subscribeWideViewport, getWideViewportSnapshot, () => true);
  const isOpen = open && !disabled;
  const panelRef = useFloating<HTMLDivElement>(isOpen, boxRef, "bottom-start");

  const reposition = useCallback(() => {
    updateFloatingPosition(boxRef.current, panelRef.current, "bottom-start");
  }, [panelRef]);

  const preloadPanels = () => {
    if (disabled || loadFailed) return;
    void loadDateTimePanels().catch(() => {});
  };

  const openPicker = () => {
    if (loadFailed) {
      setLoadFailed(false);
      setDateRangePanel(() => createLazyDateRangePanel());
    }
    void loadDateTimePanels().catch(() => {});
    setOpen(true);
  };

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
      openPicker();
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
        onFocus={preloadPanels}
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
        onFocus={preloadPanels}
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
        onPointerEnter={preloadPanels}
        onClick={() => {
          if (disabled) return;
          commitFrom();
          commitTo();
          if (isOpen) setOpen(false);
          else openPicker();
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
            <CalendarErrorBoundary
              message={labels.calendarLoadFailed}
              retryLabel={labels.calendarRetry}
              onError={() => setLoadFailed(true)}
              onRetry={() => {
                setLoadFailed(false);
                setDateRangePanel(() => createLazyDateRangePanel());
              }}
              onReady={reposition}
            >
              <Suspense
                fallback={
                  <CalendarLoadingFallback label={labels.calendarLoading} mode="range" months={isWide ? 2 : 1} />
                }
              >
                <DateRangePanel
                  labels={labels}
                  from={from}
                  to={to}
                  min={min}
                  max={max}
                  isWide={isWide}
                  onChange={onChange}
                  onClose={closePicker}
                  onReady={reposition}
                />
              </Suspense>
            </CalendarErrorBoundary>
          </div>,
          document.body,
        )}
    </div>
  );
}
