// Fixed business KPI strip above a resource list table (`Page.list_kpis`, schema/v1 1.20):
// renders `tino-ui`'s `KpiStrip` reserving all declared slots in loading state (CLS = 0), isolates per-tile
// and network errors without touching the table below, toggles preset TableTabs on click, and mounts optional
// detail ChartWidgets lazily inside a closed-by-default `Collapsible` (0 chart requests until expanded).
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Collapsible,
  KpiStrip,
  type DuoIconName,
  type Hue,
  type KpiStripItem,
  type Tone,
} from "../../tino-ui";
import { isDuoIconName } from "../../actions/run-custom-action";
import { queryKeys, useApi } from "../../api/queries";
import { useEmptyText } from "../../nodes/entries/entry-props";
import { formatMoneyCompact, formatNumber, formatPercent } from "../../format";
import { useText } from "../../i18n";
import { leavingPage } from "../../nodes/widgets/stats-widget";
import type { WidgetContext } from "../../nodes/widgets/widget-props";
import type {
  Color,
  ListKpiItemData,
  ListKpiSpec,
  ListKpisData,
  ListKpisSpec,
  Locale,
  Table,
} from "../../schema";
import { resolvedDefaultTab, selectPresetTab, type ListState } from "./use-list-params";
import { ListKpiHeaderCharts } from "./list-kpi-header-charts";

const HUE: Record<Color, Hue> = {
  success: "green",
  warning: "amber",
  danger: "red",
  info: "blue",
  neutral: "slate",
};

const TONE: Record<Color, Tone> = {
  success: "ok",
  warning: "warn",
  danger: "bad",
  info: "info",
  neutral: "off",
};

function formatKpiValue(value: number, spec: ListKpiSpec, locale: Locale): string {
  switch (spec.format) {
    case "money":
      return formatMoneyCompact(value, spec.currency ?? "VND", locale, spec.decimals ?? 0);
    case "percent":
      return formatPercent(value, locale, spec.decimals);
    default:
      return formatNumber(value, locale, spec.decimals);
  }
}

export interface ListKpiHeaderProps {
  spec: ListKpisSpec;
  resource: string;
  panelPath: string;
  timezone: string;
  locale: Locale;
  table: Table;
  state: ListState;
  setState: (next: ListState) => void;
}

export function ListKpiHeader({
  spec,
  resource,
  panelPath,
  timezone,
  locale,
  table,
  state,
  setState,
}: ListKpiHeaderProps) {
  const api = useApi();
  const t = useText();
  const emptyText = useEmptyText();
  const [chartsOpen, setChartsOpen] = useState(false);
  const [hasOpenedCharts, setHasOpenedCharts] = useState(false);

  const handleChartsOpenChange = (open: boolean) => {
    setChartsOpen(open);
    if (open) setHasOpenedCharts(true);
  };

  const query = useQuery({
    queryKey: queryKeys.listKpis(resource),
    queryFn: ({ signal }) => api.listKpis(resource, signal),
  });

  const visibleNonAllTabs = useMemo(() => {
    const slugs = new Set<string>();
    for (const tab of table.tabs ?? []) {
      if (!tab.is_all) slugs.add(tab.slug);
    }
    return slugs;
  }, [table.tabs]);

  const allTabSlug = useMemo(
    () => table.tabs?.find((tab) => tab.is_all)?.slug ?? resolvedDefaultTab(table) ?? "all",
    [table],
  );

  const dataById = useMemo(() => {
    const map = new Map<string, ListKpiItemData>();
    const payload = query.data as Partial<ListKpisData> | null | undefined;
    if (Array.isArray(payload?.items)) {
      for (const item of payload.items) {
        if (item && typeof item.id === "string") {
          map.set(item.id, item);
        }
      }
    }
    return map;
  }, [query.data]);

  const items: KpiStripItem[] = useMemo(
    () =>
      spec.items.map((tile) => {
        const icon: DuoIconName | undefined = tile.icon && isDuoIconName(tile.icon) ? tile.icon : undefined;
        const hue = tile.color ? HUE[tile.color] : undefined;
        const tone = tile.color ? TONE[tile.color] : undefined;
        const tabSlug = tile.filter_tab && visibleNonAllTabs.has(tile.filter_tab) ? tile.filter_tab : undefined;
        const active = tabSlug !== undefined && !state.view && state.tab === tabSlug;
        const onClick =
          tabSlug !== undefined
            ? () => {
                const target = active ? allTabSlug : tabSlug;
                setState(selectPresetTab(state, table, target));
              }
            : undefined;

        if (query.isPending) {
          return {
            id: tile.id,
            label: tile.label,
            value: emptyText,
            icon,
            hue,
            tone,
            active,
            onClick,
            state: "loading",
          };
        }

        const itemData = dataById.get(tile.id);
        const value = itemData?.value;
        const failed =
          query.isError ||
          !itemData ||
          itemData.error === true ||
          typeof value !== "number" ||
          !Number.isFinite(value);

        if (failed) {
          return {
            id: tile.id,
            label: tile.label,
            value: emptyText,
            icon,
            hue,
            tone,
            active,
            onClick,
            state: "error",
            errorText: t.listKpisTileError,
          };
        }

        return {
          id: tile.id,
          label: tile.label,
          value: formatKpiValue(value, tile, locale),
          note: itemData.note,
          icon,
          hue,
          tone,
          active,
          onClick,
          state: "ready",
        };
      }),
    [
      spec.items,
      visibleNonAllTabs,
      state,
      allTabSlug,
      setState,
      table,
      query.isPending,
      query.isError,
      dataById,
      locale,
      t.listKpisTileError,
    ],
  );

  const widgetCtx: WidgetContext = useMemo(
    () => ({
      locale,
      timezone,
      text: t,
      base: panelPath,
    }),
    [locale, timezone, t, panelPath],
  );

  if (query.isError && leavingPage(query.error)) return null;

  const charts = spec.charts ?? [];

  return (
    <div className="mb-3 space-y-2">
      <KpiStrip items={items} ariaLabel={t.listKpisLabel} />
      {charts.length > 0 && (
        <Collapsible
          open={chartsOpen}
          onOpenChange={handleChartsOpenChange}
          title={spec.charts_label ?? t.listKpisToggleCharts}
        >
          {hasOpenedCharts && <ListKpiHeaderCharts charts={charts} ctx={widgetCtx} />}
        </Collapsible>
      )}
    </div>
  );
}
