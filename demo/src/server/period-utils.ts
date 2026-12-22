// Dashboard period query parser and validator matching `schema/v1/http-contract.md` §4–§5.
import type { DashboardPeriodSpec } from "@renderer/schema";
import { addDays, diffDays, parseDateOnlyMs } from "../data/dates";
import type { DemoPeriodWindow, DemoValidationErrors } from "../industries/types";

function resolvePresetWindow(preset: string, anchorDate: string): DemoPeriodWindow {
  switch (preset) {
    case "today":
      return { kind: "today", from: anchorDate, to: anchorDate, days: 1 };
    case "7d":
      return { kind: "7d", from: addDays(anchorDate, -6), to: anchorDate, days: 7 };
    case "30d":
      return { kind: "30d", from: addDays(anchorDate, -29), to: anchorDate, days: 30 };
    case "quarter":
      return { kind: "quarter", from: addDays(anchorDate, -89), to: anchorDate, days: 90 };
    case "year":
      return { kind: "year", from: addDays(anchorDate, -364), to: anchorDate, days: 365 };
    default:
      return { kind: "30d", from: addDays(anchorDate, -29), to: anchorDate, days: 30 };
  }
}

export function previousWindowOf(window: DemoPeriodWindow): DemoPeriodWindow {
  const prevTo = addDays(window.from, -1);
  const prevFrom = addDays(prevTo, -(window.days - 1));
  return { kind: `prev:${window.kind}`, from: prevFrom, to: prevTo, days: window.days };
}

export interface ParsedPeriodResult {
  readonly ok: true;
  readonly period: DemoPeriodWindow;
  readonly previousPeriod: DemoPeriodWindow;
  readonly compare: boolean;
}

export interface InvalidPeriodResult {
  readonly ok: false;
  readonly errors: DemoValidationErrors;
}

export function resolveWidgetPeriod(
  spec: DashboardPeriodSpec | undefined,
  searchParams: URLSearchParams,
  anchorDate: string,
): ParsedPeriodResult | InvalidPeriodResult {
  if (!spec) {
    const period = resolvePresetWindow("30d", anchorDate);
    return {
      ok: true,
      period,
      previousPeriod: previousWindowOf(period),
      compare: false,
    };
  }

  const rawPeriod = searchParams.get("period") ?? spec.default_period;
  const rawCompare = searchParams.get("compare");

  let compare = Boolean(spec.allow_compare && spec.default_compare);
  if (rawCompare !== null && rawCompare !== "") {
    if (rawCompare === "1" || rawCompare === "true") {
      if (!spec.allow_compare) {
        return { ok: false, errors: { compare: ["Bảng tổng quan này không bật so sánh kỳ trước."] } };
      }
      compare = true;
    } else if (rawCompare === "0" || rawCompare === "false") {
      compare = false;
    } else {
      return { ok: false, errors: { compare: ["Tham số so sánh kỳ không hợp lệ."] } };
    }
  }

  const allowedPresets = new Set<string>(spec.presets.map((p) => p.value));
  if (rawPeriod === "custom") {
    if (!spec.allow_custom) {
      return { ok: false, errors: { period: ["Không hỗ trợ chọn khoảng ngày tuỳ chỉnh."] } };
    }
    const from = searchParams.get("from") ?? "";
    const to = searchParams.get("to") ?? "";
    const fromMs = parseDateOnlyMs(from);
    const toMs = parseDateOnlyMs(to);
    if (fromMs === null) {
      return { ok: false, errors: { from: ["Ngày bắt đầu không hợp lệ (định dạng YYYY-MM-DD)."] } };
    }
    if (toMs === null) {
      return { ok: false, errors: { to: ["Ngày kết thúc không hợp lệ (định dạng YYYY-MM-DD)."] } };
    }
    if (fromMs > toMs) {
      return { ok: false, errors: { from: ["Ngày bắt đầu phải trước hoặc bằng ngày kết thúc."] } };
    }
    const days = diffDays(from, to) + 1;
    const maxDays = Math.min(spec.max_days ?? 366, 731);
    if (days > maxDays) {
      return { ok: false, errors: { to: [`Khoảng thời gian tối đa ${maxDays} ngày.`] } };
    }
    const period: DemoPeriodWindow = { kind: "custom", from, to, days };
    return { ok: true, period, previousPeriod: previousWindowOf(period), compare };
  }

  if (!allowedPresets.has(rawPeriod)) {
    return { ok: false, errors: { period: ["Kỳ thống kê không hợp lệ."] } };
  }

  const period = resolvePresetWindow(rawPeriod, anchorDate);
  return { ok: true, period, previousPeriod: previousWindowOf(period), compare };
}
