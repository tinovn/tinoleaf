package tinoleaf

import (
	"fmt"
	"math"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	maxChartLabels = 366
	maxChartSeries = 8
	maxChartRanges = 6
)

// ChartRange is one selectable time-range option on a ChartWidget.
type ChartRange struct {
	Key   string
	Label string
}

// ChartSeries is one named numeric series inside ChartData.
type ChartSeries struct {
	name   string
	color  schema.Color
	values []float64
}

// NewChartSeries creates a chart series with a display name and numeric values.
// Non-finite values (NaN or infinity) are rejected when the widget loads data.
func NewChartSeries(name string, values []float64) ChartSeries {
	copied := make([]float64, len(values))
	copy(copied, values)
	return ChartSeries{name: name, values: copied}
}

// Color sets the semantic color mapped by the renderer to a tino-ui design token.
func (s ChartSeries) Color(color schema.Color) ChartSeries {
	s.color = color
	return s
}

// ChartData is the payload returned by a ChartWidget's Load callback.
type ChartData struct {
	labels    []string
	series    []ChartSeries
	summary   string
	delta     string
	deltaTone schema.Color
}

// NewChartData creates chart data with x-axis labels (at most 366).
func NewChartData(labels []string) ChartData {
	copied := make([]string, len(labels))
	copy(copied, labels)
	return ChartData{labels: copied}
}

// Series appends one or more named numeric series (at most 8 total; at most 1 for area_hero).
func (d ChartData) Series(series ...ChartSeries) ChartData {
	d.series = append(d.series, series...)
	return d
}

// Summary sets the formatted headline figure shown on the chart card (e.g. "140.570.000 đ").
func (d ChartData) Summary(summary string) ChartData {
	d.summary = summary
	return d
}

// Delta sets a short period-over-period change chip (e.g. "+14,2%").
func (d ChartData) Delta(delta string) ChartData {
	d.delta = delta
	return d
}

// DeltaTone sets the semantic color of the delta chip.
func (d ChartData) DeltaTone(tone schema.Color) ChartData {
	d.deltaTone = tone
	return d
}

// ChartWidget is a dashboard chart widget backed by tino-ui's BarChart, LineChart, or AreaChart:
//
//	tinoleaf.NewChartWidget[models.User]("revenue-chart", "Doanh thu theo ngày").
//		Subtitle("Đơn đã thanh toán theo múi giờ cửa hàng").
//		Bar().
//		Span(schema.WidgetSpanMain).
//		Money("VND").
//		YAxis(true).
//		HighlightLast(true).
//		Every(2).
//		Ranges(
//			tinoleaf.ChartRange{Key: "7d", Label: "7 ngày"},
//			tinoleaf.ChartRange{Key: "14d", Label: "14 ngày"},
//			tinoleaf.ChartRange{Key: "30d", Label: "30 ngày"},
//		).
//		DefaultRange("14d").
//		CanView(orders.CanViewAny).
//		Load(loadRevenueByDay)
//
// Everyone who may use the panel sees it unless CanView says otherwise. Query through the
// resource's Query(ctx, ctx.User) and restrict visibility with CanView so users only see figures
// for records they may list.
type ChartWidget[U auth.Authenticatable] struct {
	b             widgetBase[U]
	subtitle      string
	variant       schema.ChartVariant
	format        schema.ChartValueFormat
	currency      string
	yAxis         bool
	highlightLast bool
	every         int
	everySet      bool
	ranges        []schema.ChartRangeOption
	defaultRange  string
	tableView     bool
	csvDownload   bool
	fetch         func(ctx WidgetContext[U]) (ChartData, error)
}

// NewChartWidget creates a chart widget named id in _widgets/{id} (lowercase letters, digits and '-'),
// defaulting to the stacked vertical bar variant.
func NewChartWidget[U auth.Authenticatable](id, title string) *ChartWidget[U] {
	return &ChartWidget[U]{
		b:       widgetBase[U]{id: id, title: title},
		variant: schema.ChartVariantBar,
	}
}

// Title sets the heading shown on the chart card.
func (w *ChartWidget[U]) Title(title string) *ChartWidget[U] {
	w.b.title = title
	return w
}

// Subtitle sets supporting text shown under the title.
func (w *ChartWidget[U]) Subtitle(subtitle string) *ChartWidget[U] {
	w.subtitle = subtitle
	return w
}

// Span sets the dashboard column span: WidgetSpanFull, WidgetSpanMain, or WidgetSpanSide.
func (w *ChartWidget[U]) Span(span schema.WidgetSpan) *ChartWidget[U] {
	w.b.span = span
	return w
}

// Variant explicitly selects the chart presentation variant.
func (w *ChartWidget[U]) Variant(variant schema.ChartVariant) *ChartWidget[U] {
	w.variant = variant
	return w
}

// Bar selects the stacked vertical bar chart variant.
func (w *ChartWidget[U]) Bar() *ChartWidget[U] {
	w.variant = schema.ChartVariantBar
	return w
}

// GroupedBar selects the grouped vertical bar chart variant.
func (w *ChartWidget[U]) GroupedBar() *ChartWidget[U] {
	w.variant = schema.ChartVariantGroupedBar
	return w
}

// Line selects the multi-series line chart variant.
func (w *ChartWidget[U]) Line() *ChartWidget[U] {
	w.variant = schema.ChartVariantLine
	return w
}

// AreaHero selects the hero dark-surface single-series area chart variant.
func (w *ChartWidget[U]) AreaHero() *ChartWidget[U] {
	w.variant = schema.ChartVariantAreaHero
	return w
}

// Donut selects the proportional ring chart variant (single non-negative series).
func (w *ChartWidget[U]) Donut() *ChartWidget[U] {
	w.variant = schema.ChartVariantDonut
	return w
}

// TableView enables or disables the "Biểu đồ | Bảng số" toggle in the card header. Default: false.
func (w *ChartWidget[U]) TableView(on bool) *ChartWidget[U] {
	w.tableView = on
	return w
}

// CSVDownload enables or disables the client-side CSV download button in the card header. Default: false.
func (w *ChartWidget[U]) CSVDownload(on bool) *ChartWidget[U] {
	w.csvDownload = on
	return w
}

// Format sets how axis ticks and tooltips format numbers.
func (w *ChartWidget[U]) Format(format schema.ChartValueFormat) *ChartWidget[U] {
	w.format = format
	return w
}

// Number formats chart values as plain locale-grouped numbers.
func (w *ChartWidget[U]) Number() *ChartWidget[U] {
	w.format = schema.ChartValueFormatNumber
	w.currency = ""
	return w
}

// Money formats chart values as minor-unit currency amounts (e.g. "VND").
func (w *ChartWidget[U]) Money(currency string) *ChartWidget[U] {
	w.format = schema.ChartValueFormatMoney
	w.currency = currency
	return w
}

// Percent formats chart values as percentages.
func (w *ChartWidget[U]) Percent() *ChartWidget[U] {
	w.format = schema.ChartValueFormatPercent
	w.currency = ""
	return w
}

// Currency sets the ISO 4217 currency code (e.g. "VND", "USD").
func (w *ChartWidget[U]) Currency(code string) *ChartWidget[U] {
	w.currency = code
	return w
}

// YAxis enables or hides the compact y-axis tick column on bar charts.
func (w *ChartWidget[U]) YAxis(on bool) *ChartWidget[U] {
	w.yAxis = on
	return w
}

// HighlightLast emphasizes the last bar in brand color while muting earlier bars.
func (w *ChartWidget[U]) HighlightLast(on bool) *ChartWidget[U] {
	w.highlightLast = on
	return w
}

// Every displays an x-axis label every n points (1 to 31); the last label is always shown.
func (w *ChartWidget[U]) Every(n int) *ChartWidget[U] {
	w.every = n
	w.everySet = true
	return w
}

// Ranges declares up to 6 selectable time-range options.
func (w *ChartWidget[U]) Ranges(ranges ...ChartRange) *ChartWidget[U] {
	opts := make([]schema.ChartRangeOption, 0, len(ranges))
	for _, r := range ranges {
		opts = append(opts, schema.ChartRangeOption{Key: r.Key, Label: r.Label})
	}
	w.ranges = opts
	return w
}

// DefaultRange sets the default selected range key; it must appear in Ranges.
func (w *ChartWidget[U]) DefaultRange(key string) *ChartWidget[U] {
	w.defaultRange = key
	return w
}

// CanView limits who sees the widget besides the panel's Access rule.
func (w *ChartWidget[U]) CanView(ability auth.Ability[U]) *ChartWidget[U] {
	w.b.canView = ability
	return w
}

// Load registers the callback that computes chart data from the signed-in user, panel timezone,
// and validated range key.
func (w *ChartWidget[U]) Load(fn func(ctx WidgetContext[U]) (ChartData, error)) *ChartWidget[U] {
	w.fetch = fn
	return w
}

// ID returns the widget identifier used in GET {path}/_widgets/{id}.
func (w *ChartWidget[U]) ID() string {
	return w.b.id
}

// RangeOptions returns a copy of the widget's declared time-range options.
func (w *ChartWidget[U]) RangeOptions() []schema.ChartRangeOption {
	if len(w.ranges) == 0 {
		return nil
	}
	out := make([]schema.ChartRangeOption, len(w.ranges))
	copy(out, w.ranges)
	return out
}

// DefaultRangeKey returns the configured default range key, or "" if none was set.
func (w *ChartWidget[U]) DefaultRangeKey() string {
	return w.defaultRange
}

// ValidRange reports whether key matches one of this widget's declared Ranges.
func (w *ChartWidget[U]) ValidRange(key string) bool {
	if key == "" || len(w.ranges) == 0 {
		return false
	}
	for _, opt := range w.ranges {
		if opt.Key == key {
			return true
		}
	}
	return false
}

// ResolveRange returns the effective range key for Load: requested rangeKey if non-empty,
// else DefaultRange, else the first declared range (or "" when no ranges exist).
func (w *ChartWidget[U]) ResolveRange(rangeKey string) string {
	if rangeKey != "" {
		return rangeKey
	}
	if w.defaultRange != "" {
		return w.defaultRange
	}
	if len(w.ranges) > 0 {
		return w.ranges[0].Key
	}
	return ""
}

// Schema returns the schema v1 ChartWidget definition emitted by _schema?page=.
func (w *ChartWidget[U]) Schema() schema.ChartWidget {
	var ranges []schema.ChartRangeOption
	if len(w.ranges) > 0 {
		ranges = make([]schema.ChartRangeOption, len(w.ranges))
		copy(ranges, w.ranges)
	}
	return schema.ChartWidget{
		ID:            w.b.id,
		Title:         w.b.title,
		Subtitle:      w.subtitle,
		Span:          w.b.span,
		Variant:       w.variant,
		Format:        w.format,
		Currency:      w.currency,
		YAxis:         w.yAxis,
		HighlightLast: w.highlightLast,
		Every:         w.every,
		Ranges:        ranges,
		DefaultRange:  w.defaultRange,
		TableView:     w.tableView,
		CSVDownload:   w.csvDownload,
	}
}

// Data invokes the widget's Load callback for ctx and optional rangeKey, validating the payload
// against schema v1 limits (<= 366 labels, <= 8 series, <= 1 series for area_hero, matching
// lengths, finite numbers only). Intended for the _widgets/{id} handler and direct tests.
func (w *ChartWidget[U]) Data(ctx WidgetContext[U], rangeKey string) (schema.ChartWidgetData, error) {
	if rangeKey != "" && !w.ValidRange(rangeKey) {
		return schema.ChartWidgetData{}, &web.Error{
			Status:  422,
			Message: fmt.Sprintf("chart widget `%s` does not accept range `%s`", w.b.id, rangeKey),
		}
	}
	if w.fetch == nil {
		return schema.ChartWidgetData{}, fmt.Errorf("chart widget `%s` has no Load handler", w.b.id)
	}
	if rangeKey != "" {
		ctx.Range = rangeKey
	} else if ctx.Period == nil {
		ctx.Range = w.ResolveRange("")
	} else {
		ctx.Range = ""
	}
	raw, err := w.fetch(ctx)
	if err != nil {
		return schema.ChartWidgetData{}, err
	}
	return validateChartData(w.b.id, w.variant, raw)
}

func (w *ChartWidget[U]) base() *widgetBase[U] {
	return &w.b
}

func (w *ChartWidget[U]) node() schema.Widget {
	return w.Schema()
}

func (w *ChartWidget[U]) load(ctx WidgetContext[U], _ *Panel[U]) (any, error) {
	return w.Data(ctx, ctx.Range)
}

// check runs boot-time validation via Panel.checkWidgets.
func (w *ChartWidget[U]) check(_ []resourceRuntime[U]) error {
	id := w.b.id
	if strings.TrimSpace(w.b.title) == "" {
		return fmt.Errorf("chart widget `%s` needs a non-empty title.", id)
	}
	if w.fetch == nil {
		return fmt.Errorf("chart widget `%s` has no Load(..) handler.", id)
	}
	if w.everySet && (w.every < 1 || w.every > 31) {
		return fmt.Errorf("chart widget `%s`: Every(%d) must be between 1 and 31.", id, w.every)
	}
	if w.currency != "" && !isISOCurrency(w.currency) {
		return fmt.Errorf("chart widget `%s`: currency `%s` must be a 3-letter uppercase ISO 4217 code.", id, w.currency)
	}
	if len(w.ranges) > maxChartRanges {
		return fmt.Errorf("chart widget `%s` has %d ranges; at most %d.", id, len(w.ranges), maxChartRanges)
	}
	keys := make(map[string]bool, len(w.ranges))
	for _, opt := range w.ranges {
		if !validSlug(opt.Key) {
			return fmt.Errorf("chart widget `%s`: range key `%s` must use lowercase letters, digits and `-`.", id, opt.Key)
		}
		if keys[opt.Key] {
			return fmt.Errorf("chart widget `%s`: duplicate range key `%s`.", id, opt.Key)
		}
		keys[opt.Key] = true
		if strings.TrimSpace(opt.Label) == "" {
			return fmt.Errorf("chart widget `%s`: range `%s` needs a non-empty label.", id, opt.Key)
		}
	}
	if w.defaultRange != "" {
		if !validSlug(w.defaultRange) {
			return fmt.Errorf("chart widget `%s`: default_range `%s` must use lowercase letters, digits and `-`.", id, w.defaultRange)
		}
		if !keys[w.defaultRange] {
			return fmt.Errorf("chart widget `%s`: default_range `%s` is not listed in Ranges.", id, w.defaultRange)
		}
	}
	return nil
}

func isISOCurrency(code string) bool {
	if len(code) != 3 {
		return false
	}
	for i := range 3 {
		if code[i] < 'A' || code[i] > 'Z' {
			return false
		}
	}
	return true
}

func validateChartData(id string, variant schema.ChartVariant, raw ChartData) (schema.ChartWidgetData, error) {
	if len(raw.labels) > maxChartLabels {
		return schema.ChartWidgetData{}, fmt.Errorf(
			"chart widget `%s` returned %d labels; maximum is %d", id, len(raw.labels), maxChartLabels,
		)
	}
	if len(raw.series) > maxChartSeries {
		return schema.ChartWidgetData{}, fmt.Errorf(
			"chart widget `%s` returned %d series; maximum is %d", id, len(raw.series), maxChartSeries,
		)
	}
	if variant == schema.ChartVariantAreaHero && len(raw.series) > 1 {
		return schema.ChartWidgetData{}, fmt.Errorf(
			"chart widget `%s` with variant `area_hero` returned %d series; at most 1 is allowed", id, len(raw.series),
		)
	}
	if variant == schema.ChartVariantDonut && len(raw.series) > 1 {
		return schema.ChartWidgetData{}, fmt.Errorf(
			"chart widget `%s` with variant `donut` returned %d series; at most 1 is allowed", id, len(raw.series),
		)
	}

	labels := make([]string, len(raw.labels))
	copy(labels, raw.labels)

	series := make([]schema.ChartSeriesData, 0, len(raw.series))
	for idx, entry := range raw.series {
		if strings.TrimSpace(entry.name) == "" {
			return schema.ChartWidgetData{}, fmt.Errorf("chart widget `%s` series #%d has an empty name", id, idx)
		}
		if len(entry.values) != len(labels) {
			return schema.ChartWidgetData{}, fmt.Errorf(
				"chart widget `%s` series %q has %d values, expected %d to match labels",
				id, entry.name, len(entry.values), len(labels),
			)
		}
		values := make([]float64, len(entry.values))
		for i, v := range entry.values {
			if math.IsNaN(v) || math.IsInf(v, 0) {
				return schema.ChartWidgetData{}, fmt.Errorf(
					"chart widget `%s` series %q has a non-finite number at index %d", id, entry.name, i,
				)
			}
			if v == 0 {
				v = 0
			}
			if variant == schema.ChartVariantDonut && v < 0 {
				return schema.ChartWidgetData{}, fmt.Errorf(
					"chart widget `%s` with variant `donut` series %q has a negative value at index %d", id, entry.name, i,
				)
			}
			values[i] = v
		}
		series = append(series, schema.ChartSeriesData{
			Name:   entry.name,
			Color:  entry.color,
			Values: values,
		})
	}

	return schema.ChartWidgetData{
		Labels:    labels,
		Series:    series,
		Summary:   raw.summary,
		Delta:     raw.delta,
		DeltaTone: raw.deltaTone,
	}, nil
}
