// Shared props of dashboard widgets. Each widget loads its own `_widgets/{id}` (queryKeys.widget) and draws its
// own loading, error and empty states, so one failing widget leaves the others working (http-contract.md §6).
import type { WidgetParams } from "../../api/client";
import type { Text } from "../../i18n";
import type { Locale } from "../../schema";

export type WidgetPeriodParams = Omit<WidgetParams, "range">;

export interface WidgetContext {
  locale: Locale;
  /** panel.timezone, for datetime cells. */
  timezone: string;
  text: Text;
  /** panel.path, for links such as "View all" of a table widget. */
  base: string;
  /** Normalized page-level dashboard period query params, present when Page.period is configured. */
  period?: WidgetPeriodParams;
}
