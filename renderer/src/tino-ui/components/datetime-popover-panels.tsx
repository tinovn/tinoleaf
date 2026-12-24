// tino-ui 2.24.2 (f5162ce). Không sửa tay: chạy sync
// Nội dung lớp chọn ngày/giờ và khoảng ngày (tải lười qua datetime-panels-loader.ts khi người dùng mở lịch).
// Tách khỏi datetime-input.tsx để react-day-picker và date-fns không lọt vào chunk khởi tạo của trang.
import { useLayoutEffect, useMemo, useState } from "react";
import { DayPicker, type DateRange, type Matcher } from "react-day-picker";
import type { Labels } from "../labels/types";
import {
  CALENDAR_COMPONENTS,
  CALENDAR_COMPONENTS_WITH_SUB,
  DaySubContext,
  TimePickerPanel,
  useCalendarConfig,
  type DaySubResolver,
} from "./datetime-calendar";
import {
  clampTimeToBounds,
  formatDateTimeToIso,
  formatDateToIso,
  formatTimeToIso,
  getCalendarNavBounds,
  getNowIso,
  isWithinRange,
  makeLocalDate,
  parseIsoDate,
  parseIsoDatePart,
  parseIsoDateTime,
  parseIsoTime,
  type DateTimeMode,
} from "./datetime-utils";
import { cx, FOCUS_RING } from "./utils";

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

export interface DateTimePopoverProps {
  type: DateTimeMode;
  labels: Labels;
  currentIso: string;
  min?: string;
  max?: string;
  step?: number | string;
  daySub?: DaySubResolver;
  onEmit: (iso: string) => void;
  onClose: (returnFocus: boolean) => void;
  onReady?: () => void;
}

/** Nội dung lớp chọn ngày/giờ (chỉ gắn khi mở nên tháng hiển thị và focus khởi tạo mới đúng giá trị hiện tại). */
export function DateTimePopoverContent({
  type,
  labels,
  currentIso,
  min,
  max,
  step,
  daySub,
  onEmit,
  onClose,
  onReady,
}: DateTimePopoverProps) {
  useLayoutEffect(() => {
    onReady?.();
  }, [onReady]);

  const hasDaySub = Boolean(daySub);
  const { locale, formatters, rdpLabels, classNames } = useCalendarConfig(labels, false, hasDaySub);
  const now = new Date();
  const today = makeLocalDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const minDate = type === "time" ? undefined : parseIsoDatePart(min);
  const maxDate = type === "time" ? undefined : parseIsoDatePart(max);
  const disabledMatchers = useMemo(() => buildDisabledMatchers(minDate, maxDate), [minDate, maxDate]);

  const parsedDate =
    type === "date" ? parseIsoDate(currentIso) : type === "datetime-local" ? parseIsoDateTime(currentIso)?.date : undefined;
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
          <DaySubContext.Provider value={daySub}>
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
              components={hasDaySub ? CALENDAR_COMPONENTS_WITH_SUB : CALENDAR_COMPONENTS}
              onSelect={(_, triggerDate) => handleSelectDate(triggerDate)}
            />
          </DaySubContext.Provider>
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

export interface DateRangePopoverProps {
  labels: Labels;
  from: string;
  to: string;
  min?: string;
  max?: string;
  isWide: boolean;
  onChange: (range: { from: string; to: string }) => void;
  onClose: (returnFocus: boolean) => void;
  onReady?: () => void;
}

export function DateRangePopoverContent({
  labels,
  from,
  to,
  min,
  max,
  isWide,
  onChange,
  onClose,
  onReady,
}: DateRangePopoverProps) {
  useLayoutEffect(() => {
    onReady?.();
  }, [onReady]);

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
