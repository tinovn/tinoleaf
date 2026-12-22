package schema

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
)

// Widget is a dashboard widget node discriminated by its JSON "type" field.
type Widget interface {
	isWidget()
}

// Widgets is a slice of Widget nodes that dispatches on "type" when unmarshaled.
type Widgets []Widget

// UnmarshalJSONFrom decodes a JSON array of widget nodes by inspecting each node's "type".
func (ws *Widgets) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	items, err := unmarshalTaggedSlice(dec, "widget", unmarshalWidget)
	if err != nil {
		return err
	}
	*ws = items
	return nil
}

func unmarshalWidget(raw jsontext.Value, opts json.Options) (Widget, error) {
	typ, err := peekNodeType(raw, "widget")
	if err != nil {
		return nil, err
	}
	switch typ {
	case "stats":
		var v StatsWidget
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "table":
		var v TableWidget
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "chart":
		var v ChartWidget
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	default:
		return nil, fmt.Errorf("schema: unknown widget type %q", typ)
	}
}

// WidgetSpan controls where a dashboard widget is placed in the grid.
type WidgetSpan string

const (
	// WidgetSpanFull spans the full dashboard width.
	WidgetSpanFull WidgetSpan = "full"
	// WidgetSpanMain spans the primary dashboard column.
	WidgetSpanMain WidgetSpan = "main"
	// WidgetSpanSide spans the narrower side column.
	WidgetSpanSide WidgetSpan = "side"
)

// StatsWidget declares a KPI statistics widget whose data is loaded from GET {path}/_widgets/{id}.
type StatsWidget struct {
	ID    string     `json:"id"`
	Title string     `json:"title,omitempty"`
	Span  WidgetSpan `json:"span,omitempty"`
}

func (StatsWidget) isWidget() {}

// MarshalJSONTo encodes StatsWidget with "type": "stats".
func (w StatsWidget) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias StatsWidget
	return marshalTagged(enc, "stats", alias(w))
}

// UnmarshalJSONFrom decodes StatsWidget and checks that "type" is "stats".
func (w *StatsWidget) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias StatsWidget
	return unmarshalTagged(dec, "stats", (*alias)(w))
}

// TableWidget declares a compact table widget whose rows are loaded from GET {path}/_widgets/{id}.
type TableWidget struct {
	ID       string     `json:"id"`
	Title    string     `json:"title,omitempty"`
	Span     WidgetSpan `json:"span,omitempty"`
	Resource string     `json:"resource"`
	Columns  Columns    `json:"columns"`
}

func (TableWidget) isWidget() {}

// MarshalJSONTo encodes TableWidget with "type": "table".
func (w TableWidget) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias TableWidget
	return marshalTagged(enc, "table", alias(w))
}

// UnmarshalJSONFrom decodes TableWidget and checks that "type" is "table".
func (w *TableWidget) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias TableWidget
	return unmarshalTagged(dec, "table", (*alias)(w))
}

// ChartVariant selects the visual style of a ChartWidget.
type ChartVariant string

const (
	// ChartVariantBar renders a stacked vertical bar chart.
	ChartVariantBar ChartVariant = "bar"
	// ChartVariantGroupedBar renders a grouped vertical bar chart.
	ChartVariantGroupedBar ChartVariant = "grouped_bar"
	// ChartVariantLine renders a line chart.
	ChartVariantLine ChartVariant = "line"
	// ChartVariantAreaHero renders a hero-styled single-series area chart.
	ChartVariantAreaHero ChartVariant = "area_hero"
	// ChartVariantDonut renders a proportional ring chart (schema/v1 1.19).
	ChartVariantDonut ChartVariant = "donut"
)

// ChartValueFormat selects how a ChartWidget formats axis and tooltip values.
type ChartValueFormat string

const (
	// ChartValueFormatNumber formats values as plain numbers.
	ChartValueFormatNumber ChartValueFormat = "number"
	// ChartValueFormatMoney formats values as minor-unit currency amounts.
	ChartValueFormatMoney ChartValueFormat = "money"
	// ChartValueFormatPercent formats values as percentages.
	ChartValueFormatPercent ChartValueFormat = "percent"
)

// ChartRangeOption is one selectable time range option on a ChartWidget.
type ChartRangeOption struct {
	Key   string `json:"key"`
	Label string `json:"label"`
}

// ChartWidget declares a dashboard chart widget whose data is loaded from GET {path}/_widgets/{id}?range=<key>.
type ChartWidget struct {
	ID            string             `json:"id"`
	Title         string             `json:"title"`
	Subtitle      string             `json:"subtitle,omitempty"`
	Span          WidgetSpan         `json:"span,omitempty"`
	Variant       ChartVariant       `json:"variant"`
	Format        ChartValueFormat   `json:"format,omitempty"`
	Currency      string             `json:"currency,omitempty"`
	YAxis         bool               `json:"y_axis,omitzero"`
	HighlightLast bool               `json:"highlight_last,omitzero"`
	Every         int                `json:"every,omitzero"`
	Ranges        []ChartRangeOption `json:"ranges,omitempty"`
	DefaultRange  string             `json:"default_range,omitempty"`
	TableView     bool               `json:"table_view,omitzero"`
	CSVDownload   bool               `json:"csv_download,omitzero"`
}

func (ChartWidget) isWidget() {}

// MarshalJSONTo encodes ChartWidget with "type": "chart".
func (w ChartWidget) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias ChartWidget
	return marshalTagged(enc, "chart", alias(w))
}

// UnmarshalJSONFrom decodes ChartWidget and checks that "type" is "chart".
func (w *ChartWidget) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias ChartWidget
	return unmarshalTagged(dec, "chart", (*alias)(w))
}

// StatFormat selects how the renderer formats a Stat's numeric value.
type StatFormat string

const (
	// StatFormatNumber formats the value as a plain number.
	StatFormatNumber StatFormat = "number"
	// StatFormatMoney formats the value as a minor-unit currency amount.
	StatFormatMoney StatFormat = "money"
	// StatFormatPercent formats the value as a percentage.
	StatFormatPercent StatFormat = "percent"
)

// StatBadge is a colored status chip shown on a Stat card.
type StatBadge struct {
	Label string `json:"label"`
	Color Color  `json:"color"`
}

// Stat is one KPI tile returned by a StatsWidget endpoint.
type Stat struct {
	Label         string     `json:"label"`
	Value         float64    `json:"value"`
	Format        StatFormat `json:"format"`
	Currency      string     `json:"currency,omitempty"`
	Decimals      *int       `json:"decimals,omitempty"`
	Description   string     `json:"description,omitempty"`
	Badge         *StatBadge `json:"badge,omitempty"`
	Icon          Icon       `json:"icon,omitempty"`
	Color         Color      `json:"color,omitempty"`
	PreviousValue string     `json:"previous_value,omitempty"`
	Sparkline     []float64  `json:"sparkline,omitempty"`
}

// PeriodPresetKind identifies a built-in dashboard period preset (schema/v1 1.14).
type PeriodPresetKind string

const (
	// PeriodPresetToday selects today in panel.timezone.
	PeriodPresetToday PeriodPresetKind = "today"
	// PeriodPreset7d selects the last 7 calendar days including today.
	PeriodPreset7d PeriodPresetKind = "7d"
	// PeriodPreset30d selects the last 30 calendar days including today.
	PeriodPreset30d PeriodPresetKind = "30d"
	// PeriodPresetQuarter selects quarter-to-date in panel.timezone.
	PeriodPresetQuarter PeriodPresetKind = "quarter"
	// PeriodPresetYear selects year-to-date in panel.timezone.
	PeriodPresetYear PeriodPresetKind = "year"
)

// PeriodPreset is one selectable period preset on the dashboard header.
type PeriodPreset struct {
	Value PeriodPresetKind `json:"value"`
	Label string           `json:"label"`
}

// DashboardPeriodSpec is the page-level period picker configuration emitted on Page.period.
type DashboardPeriodSpec struct {
	Presets        []PeriodPreset   `json:"presets"`
	DefaultPeriod  PeriodPresetKind `json:"default_period"`
	AllowCustom    bool             `json:"allow_custom,omitzero"`
	AllowCompare   bool             `json:"allow_compare,omitzero"`
	DefaultCompare bool             `json:"default_compare,omitzero"`
	MaxDays        int              `json:"max_days,omitzero"`
}

// StatsData is the response of GET {path}/_widgets/{id} for a StatsWidget.
type StatsData struct {
	Stats []Stat `json:"stats"`
}

// TableWidgetData is the response of GET {path}/_widgets/{id} for a TableWidget.
type TableWidgetData struct {
	Data []Row `json:"data"`
}

// ChartSeriesData is one named numeric series returned by a ChartWidget endpoint.
type ChartSeriesData struct {
	Name   string    `json:"name"`
	Color  Color     `json:"color,omitempty"`
	Values []float64 `json:"values"`
}

// ChartWidgetData is the response of GET {path}/_widgets/{id}?range=<key> for a ChartWidget.
type ChartWidgetData struct {
	Labels    []string          `json:"labels"`
	Series    []ChartSeriesData `json:"series"`
	Summary   string            `json:"summary,omitempty"`
	Delta     string            `json:"delta,omitempty"`
	DeltaTone Color             `json:"delta_tone,omitempty"`
}

// ListKPISpec is the static definition of one KPI tile in Page.list_kpis (schema/v1 1.20).
type ListKPISpec struct {
	ID        string     `json:"id"`
	Label     string     `json:"label"`
	Format    StatFormat `json:"format"`
	Currency  string     `json:"currency,omitempty"`
	Decimals  *int       `json:"decimals,omitempty"`
	Icon      Icon       `json:"icon,omitempty"`
	Color     Color      `json:"color,omitempty"`
	FilterTab string     `json:"filter_tab,omitempty"`
}

// ListKPIsSpec declares the fixed business KPI strip and optional collapsed detail charts on Page.list_kpis (schema/v1 1.20).
type ListKPIsSpec struct {
	Items       []ListKPISpec `json:"items"`
	Charts      []ChartWidget `json:"charts,omitempty"`
	ChartsLabel string        `json:"charts_label,omitempty"`
}

// ListKPIItemData holds either a computed KPI value or an isolated failure state for one tile in ListKPIsData (schema/v1 1.20).
type ListKPIItemData struct {
	ID    string   `json:"id"`
	Value *float64 `json:"value,omitempty"`
	Note  string   `json:"note,omitempty"`
	Error bool     `json:"error,omitzero"`
}

// ListKPIsData is the 200 JSON body of GET {path}/_list-kpis/{resource} (schema/v1 1.20).
type ListKPIsData struct {
	Items []ListKPIItemData `json:"items"`
}
