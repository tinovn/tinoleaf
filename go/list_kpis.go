package tinoleaf

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	maxListKPIItems  = 6
	maxListKPICharts = 2
)

// ListKPIValue is the computed value and optional short note for one KPI tile in ListKPIs.
type ListKPIValue struct {
	Value float64
	Note  string
}

// KPIVal constructs a ListKPIValue with numeric value v.
func KPIVal(v float64) ListKPIValue {
	return ListKPIValue{Value: v}
}

// WithNote attaches a short supporting note shown beside or below the KPI figure.
func (v ListKPIValue) WithNote(note string) ListKPIValue {
	v.Note = note
	return v
}

// ListKPI declares one static KPI tile (1..=6 per resource) and an optional per-tile loader.
type ListKPI[U any] struct {
	id        string
	label     string
	format    schema.StatFormat
	currency  string
	decimals  *int
	icon      schema.Icon
	color     schema.Color
	filterTab string
	load      func(ctx context.Context, w WidgetContext[U]) (ListKPIValue, error)
}

// NewNumberKPI declares a plain numeric KPI tile.
func NewNumberKPI[U any](id, label string) *ListKPI[U] {
	return &ListKPI[U]{id: id, label: label, format: schema.StatFormatNumber}
}

// NewMoneyKPI declares a minor-unit currency KPI tile with a 3-letter ISO 4217 currency code.
func NewMoneyKPI[U any](id, label, currency string) *ListKPI[U] {
	return &ListKPI[U]{id: id, label: label, format: schema.StatFormatMoney, currency: currency}
}

// NewPercentKPI declares a percentage KPI tile (12.5 formats as 12,5%).
func NewPercentKPI[U any](id, label string) *ListKPI[U] {
	return &ListKPI[U]{id: id, label: label, format: schema.StatFormatPercent}
}

// Decimals sets the number of digits after the decimal point (0 to 6).
func (k *ListKPI[U]) Decimals(d int) *ListKPI[U] {
	v := d
	k.decimals = &v
	return k
}

// Icon sets the two-tone icon shown inside the KPI tile.
func (k *ListKPI[U]) Icon(icon schema.Icon) *ListKPI[U] {
	k.icon = icon
	return k
}

// Color sets the semantic accent color of the KPI tile.
func (k *ListKPI[U]) Color(color schema.Color) *ListKPI[U] {
	k.color = color
	return k
}

// FilterTab links this KPI tile to a declared TableTab slug on the resource's table.
// Verified at startup to exist on the table and not be an is_all tab.
func (k *ListKPI[U]) FilterTab(tabSlug string) *ListKPI[U] {
	k.filterTab = tabSlug
	return k
}

// Load sets an isolated per-tile loader function.
func (k *ListKPI[U]) Load(fn func(ctx context.Context, w WidgetContext[U]) (ListKPIValue, error)) *ListKPI[U] {
	k.load = fn
	return k
}

// ListKPIResult is one entry returned by a ListKPIs.LoadBatch callback.
type ListKPIResult struct {
	ID    string
	Value ListKPIValue
	Err   error
}

// ListKPIs declares the fixed business KPI strip (1..=6 tiles) and optional collapsed detail
// ChartWidgets (0..=2) shown above a resource's list table (schema/v1 1.20).
type ListKPIs[U auth.Authenticatable] struct {
	items       []*ListKPI[U]
	loadBatch   func(ctx context.Context, w WidgetContext[U]) ([]ListKPIResult, error)
	charts      []*ChartWidget[U]
	chartsLabel string
	hasLabel    bool
}

// NewListKPIs creates an empty ListKPIs builder. Add 1 to 6 tiles with KPI(...).
func NewListKPIs[U auth.Authenticatable]() *ListKPIs[U] {
	return &ListKPIs[U]{}
}

// KPI appends one or more KPI tile definitions (1 to 6 total; verified at startup).
func (l *ListKPIs[U]) KPI(items ...*ListKPI[U]) *ListKPIs[U] {
	l.items = append(l.items, items...)
	return l
}

// LoadBatch registers a single-query batch loader returning per-tile values or isolated errors.
// If the batch callback itself returns an error, it is reported once and every tile renders error: true.
func (l *ListKPIs[U]) LoadBatch(fn func(ctx context.Context, w WidgetContext[U]) ([]ListKPIResult, error)) *ListKPIs[U] {
	l.loadBatch = fn
	return l
}

// Chart appends one or more detail ChartWidgets placed inside the closed-by-default collapsible panel
// (at most 2 charts). GET {path}/_widgets/{id} automatically enforces the resource's CanViewAny.
func (l *ListKPIs[U]) Chart(charts ...*ChartWidget[U]) *ListKPIs[U] {
	l.charts = append(l.charts, charts...)
	return l
}

// ChartsLabel sets a custom label for the collapsible chart trigger.
func (l *ListKPIs[U]) ChartsLabel(label string) *ListKPIs[U] {
	l.chartsLabel = label
	l.hasLabel = true
	return l
}

func (l *ListKPIs[U]) check(resourceSlug string, table *compiledTable) error {
	if len(l.items) == 0 || len(l.items) > maxListKPIItems {
		return fmt.Errorf("ListKpis on resource `%s` must declare 1 to %d KPI items.", resourceSlug, maxListKPIItems)
	}
	seenIDs := make(map[string]bool, len(l.items))
	for _, item := range l.items {
		if item == nil {
			return fmt.Errorf("ListKpis on resource `%s`: nil KPI item.", resourceSlug)
		}
		if !validSlug(item.id) {
			return fmt.Errorf("ListKpis on resource `%s`: KPI id `%s` must use lowercase letters, digits and `-`.", resourceSlug, item.id)
		}
		if seenIDs[item.id] {
			return fmt.Errorf("ListKpis on resource `%s`: duplicate KPI id `%s`.", resourceSlug, item.id)
		}
		seenIDs[item.id] = true
		if strings.TrimSpace(item.label) == "" {
			return fmt.Errorf("ListKpis on resource `%s`: KPI `%s` needs a non-empty label.", resourceSlug, item.id)
		}
		if item.format == schema.StatFormatMoney && !isISOCurrency(item.currency) {
			return fmt.Errorf("ListKpis on resource `%s`: KPI `%s` currency `%s` must be a 3-letter uppercase ISO 4217 code.", resourceSlug, item.id, item.currency)
		}
		if item.decimals != nil && (*item.decimals < 0 || *item.decimals > 6) {
			return fmt.Errorf("ListKpis on resource `%s`: KPI `%s` decimals(%d) must be 0 to 6.", resourceSlug, item.id, *item.decimals)
		}
		if item.load == nil && l.loadBatch == nil {
			return fmt.Errorf("ListKpis on resource `%s`: KPI `%s` has no `.Load(..)` handler and no `ListKPIs.LoadBatch(..)` loader.", resourceSlug, item.id)
		}
		if item.filterTab != "" {
			var matched *compiledTableTab
			for i := range table.tabs {
				if table.tabs[i].schema.Slug == item.filterTab {
					matched = &table.tabs[i]
					break
				}
			}
			if matched == nil {
				return fmt.Errorf("ListKpis on resource `%s`: KPI `%s` references filter_tab `%s`, which is not declared on `%s` table tabs.", resourceSlug, item.id, item.filterTab, resourceSlug)
			}
			if matched.schema.IsAll {
				return fmt.Errorf("ListKpis on resource `%s`: KPI `%s` cannot use `is_all` tab `%s` as filter_tab.", resourceSlug, item.id, item.filterTab)
			}
		}
	}
	if len(l.charts) > maxListKPICharts {
		return fmt.Errorf("ListKpis on resource `%s` has %d detail charts; at most %d.", resourceSlug, len(l.charts), maxListKPICharts)
	}
	if l.hasLabel && strings.TrimSpace(l.chartsLabel) == "" {
		return fmt.Errorf("ListKpis on resource `%s`: ChartsLabel cannot be empty.", resourceSlug)
	}
	for _, ch := range l.charts {
		if ch == nil {
			return fmt.Errorf("ListKpis on resource `%s`: nil ChartWidget.", resourceSlug)
		}
	}
	return nil
}

func (l *ListKPIs[U]) schemaForUser(ctx context.Context, p *Panel[U], user *U, table schema.Table) (*schema.ListKPIsSpec, error) {
	items := make([]schema.ListKPISpec, 0, len(l.items))
	for _, item := range l.items {
		filterTab := ""
		if item.filterTab != "" {
			for _, tab := range table.Tabs {
				if tab.Slug == item.filterTab && !tab.IsAll {
					filterTab = item.filterTab
					break
				}
			}
		}
		var decimals *int
		if item.decimals != nil {
			d := *item.decimals
			decimals = &d
		}
		items = append(items, schema.ListKPISpec{
			ID:        item.id,
			Label:     item.label,
			Format:    item.format,
			Currency:  item.currency,
			Decimals:  decimals,
			Icon:      item.icon,
			Color:     item.color,
			FilterTab: filterTab,
		})
	}
	var charts []schema.ChartWidget
	for _, ch := range l.charts {
		ok, err := p.widgetVisible(ctx, user, ch)
		if err != nil {
			return nil, err
		}
		if ok {
			if cw, ok := ch.node().(schema.ChartWidget); ok {
				charts = append(charts, cw)
			}
		}
	}
	chartsLabel := ""
	if len(charts) > 0 {
		chartsLabel = l.chartsLabel
	}
	return &schema.ListKPIsSpec{
		Items:       items,
		Charts:      charts,
		ChartsLabel: chartsLabel,
	}, nil
}

func (l *ListKPIs[U]) loadData(r *web.Request, p *Panel[U], resourceSlug string, user *U) schema.ListKPIsData {
	location, err := time.LoadLocation(p.timezone)
	if err != nil {
		laravel.Report(r, fmt.Errorf("Tinoleaf list KPIs `%s`: %w", resourceSlug, err))
		return allErrorKPIs(l.items)
	}
	wctx := WidgetContext[U]{
		Context:  r.Context(),
		User:     user,
		Timezone: location,
	}

	batchMap := make(map[string]ListKPIResult, len(l.items))
	if l.loadBatch != nil {
		entries, err := l.loadBatch(r.Context(), wctx)
		if err != nil {
			laravel.Report(r, fmt.Errorf("Tinoleaf list KPIs `%s` batch: %w", resourceSlug, err))
			return allErrorKPIs(l.items)
		}
		for _, entry := range entries {
			batchMap[entry.ID] = entry
		}
	}

	out := make([]schema.ListKPIItemData, 0, len(l.items))
	for _, item := range l.items {
		if entry, ok := batchMap[item.id]; ok {
			out = append(out, resolveKPITile(r, resourceSlug, item.id, entry.Value, entry.Err))
			continue
		}
		if item.load != nil {
			val, err := item.load(r.Context(), wctx)
			out = append(out, resolveKPITile(r, resourceSlug, item.id, val, err))
			continue
		}
		laravel.Report(r, fmt.Errorf("Tinoleaf list KPI `%s.%s` missing from LoadBatch result", resourceSlug, item.id))
		out = append(out, schema.ListKPIItemData{ID: item.id, Error: true})
	}
	return schema.ListKPIsData{Items: out}
}

func allErrorKPIs[U any](items []*ListKPI[U]) schema.ListKPIsData {
	out := make([]schema.ListKPIItemData, len(items))
	for i, item := range items {
		out[i] = schema.ListKPIItemData{ID: item.id, Error: true}
	}
	return schema.ListKPIsData{Items: out}
}

func resolveKPITile(r *web.Request, resourceSlug, id string, val ListKPIValue, err error) schema.ListKPIItemData {
	if err != nil {
		laravel.Report(r, fmt.Errorf("Tinoleaf list KPI `%s.%s`: %w", resourceSlug, id, err))
		return schema.ListKPIItemData{ID: id, Error: true}
	}
	if math.IsNaN(val.Value) || math.IsInf(val.Value, 0) {
		laravel.Report(r, fmt.Errorf("Tinoleaf list KPI `%s.%s` is not a finite number", resourceSlug, id))
		return schema.ListKPIItemData{ID: id, Error: true}
	}
	v := val.Value
	if v == 0 {
		v = 0 // normalize -0.0
	}
	return schema.ListKPIItemData{
		ID:    id,
		Value: &v,
		Note:  val.Note,
	}
}
