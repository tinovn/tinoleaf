package tinoleaf

import (
	"encoding/json/jsontext"
	"fmt"
	"math"
	"reflect"
	"strconv"
	"strings"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/schema"
)

const maxSparklinePoints = 60

// StatsWidget is a row of numbers on the dashboard:
//
//	tinoleaf.NewStatsWidget[User]("tong-quan").
//		CanView(orderResource.CanViewAny).
//		Stat(tinoleaf.StatMoney("Doanh thu tháng", revenue).Icon(schema.IconCoins)).
//		Stat(tinoleaf.StatNumber("Đơn hàng", func(ctx tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
//			n, err := orderResource.Query(ctx, ctx.User).Count(ctx)
//			return tinoleaf.Value(n), err
//		}))
//
// Everyone who may use the panel sees it unless CanView says otherwise, and the closures read
// what they like: count through the resource's Query(ctx, user) and limit the widget with
// CanView(r.CanViewAny), so that a user sees only numbers of records they may list.
type StatsWidget[U auth.Authenticatable] struct {
	b     widgetBase[U]
	stats []*Stat[U]
}

// NewStatsWidget returns a stats widget named id in _widgets/{id}: lowercase letters, digits and '-'.
func NewStatsWidget[U auth.Authenticatable](id string) *StatsWidget[U] {
	return &StatsWidget[U]{b: widgetBase[U]{id: id}}
}

// Title sets the heading shown above the widget.
func (w *StatsWidget[U]) Title(title string) *StatsWidget[U] {
	w.b.title = title
	return w
}

// Span sets the width on the dashboard: full, main (two thirds) or side (one third).
func (w *StatsWidget[U]) Span(span schema.WidgetSpan) *StatsWidget[U] {
	w.b.span = span
	return w
}

// CanView sets who may see the widget, besides the panel's Access. Default: everyone who may use
// the panel. Count through the resource's Query(user) and pass its CanViewAny here so that a user
// sees only numbers of records they may list.
func (w *StatsWidget[U]) CanView(ability auth.Ability[U]) *StatsWidget[U] {
	w.b.canView = ability
	return w
}

// Stat adds one number card to the widget, shown in the order added.
func (w *StatsWidget[U]) Stat(stat *Stat[U]) *StatsWidget[U] {
	w.stats = append(w.stats, stat)
	return w
}

func (w *StatsWidget[U]) base() *widgetBase[U] {
	return &w.b
}

func (w *StatsWidget[U]) node() schema.Widget {
	return schema.StatsWidget{
		ID:    w.b.id,
		Title: w.b.title,
		Span:  w.b.span,
	}
}

func (w *StatsWidget[U]) load(ctx WidgetContext[U], p *Panel[U]) (any, error) {
	locale := Vi
	if p != nil && p.locale != "" {
		locale = p.locale
	}
	stats := make([]schema.Stat, 0, len(w.stats))
	for _, s := range w.stats {
		val, err := s.fetch(ctx)
		if err != nil {
			return nil, err
		}
		item, err := s.schema(val, locale)
		if err != nil {
			return nil, err
		}
		stats = append(stats, item)
	}
	return schema.StatsData{Stats: stats}, nil
}

// Stat is one number of a StatsWidget. The closure computes the value on every load; the renderer
// formats it in the panel's language.
type Stat[U any] struct {
	label       string
	format      schema.StatFormat
	currency    string
	decimals    *int
	description string
	icon        schema.Icon
	color       schema.Color
	fetch       func(ctx WidgetContext[U]) (StatValue, error)
}

func newStat[U any](label string, format schema.StatFormat, fetch func(ctx WidgetContext[U]) (StatValue, error)) *Stat[U] {
	return &Stat[U]{
		label:  label,
		format: format,
		fetch:  fetch,
	}
}

// StatNumber returns a stat for a count or quantity.
func StatNumber[U any](label string, fetch func(ctx WidgetContext[U]) (StatValue, error)) *Stat[U] {
	return newStat(label, schema.StatFormatNumber, fetch)
}

// StatMoney returns a stat for an amount of money, in VND unless Currency says otherwise, in the
// stored unit (dong).
func StatMoney[U any](label string, fetch func(ctx WidgetContext[U]) (StatValue, error)) *Stat[U] {
	s := newStat(label, schema.StatFormatMoney, fetch)
	s.currency = "VND"
	return s
}

// StatPercent returns a stat for a percentage: 2.5 shows as 2,5%.
func StatPercent[U any](label string, fetch func(ctx WidgetContext[U]) (StatValue, error)) *Stat[U] {
	return newStat(label, schema.StatFormatPercent, fetch)
}

// Currency sets the ISO 4217 currency code, such as "USD". Default for StatMoney: "VND".
func (s *Stat[U]) Currency(code string) *Stat[U] {
	s.currency = code
	return s
}

// Decimals sets the number of digits shown after the decimal point.
func (s *Stat[U]) Decimals(n int) *Stat[U] {
	d := n
	s.decimals = &d
	return s
}

// Description sets a line under the number, such as "so với tháng trước". A StatValue's own
// description wins.
func (s *Stat[U]) Description(text string) *Stat[U] {
	s.description = text
	return s
}

// Icon sets the two-layer icon shown on the stat card.
func (s *Stat[U]) Icon(icon schema.Icon) *Stat[U] {
	s.icon = icon
	return s
}

// Color sets the semantic accent color of the stat card.
func (s *Stat[U]) Color(color schema.Color) *Stat[U] {
	s.color = color
	return s
}

func (s *Stat[U]) schema(val StatValue, locale Locale) (schema.Stat, error) {
	if !val.finite {
		return schema.Stat{}, fmt.Errorf("the stat %q is not a finite number", s.label)
	}
	var badge *schema.StatBadge
	if val.badge != nil {
		b := *val.badge
		badge = &b
	} else if val.trend != nil && !math.IsNaN(*val.trend) && !math.IsInf(*val.trend, 0) {
		b := trendBadge(*val.trend, locale)
		badge = &b
	}
	desc := s.description
	if val.description != "" {
		desc = val.description
	}
	prevVal := val.previousValue
	if prevVal == "" && val.previousRaw != nil && !math.IsNaN(*val.previousRaw) && !math.IsInf(*val.previousRaw, 0) {
		prevVal = formatStatValue(*val.previousRaw, s.format, s.currency, s.decimals, locale)
	}
	sparkline, err := validateSparkline(s.label, val.sparkline)
	if err != nil {
		return schema.Stat{}, err
	}
	return schema.Stat{
		Label:         s.label,
		Value:         val.value,
		Format:        s.format,
		Currency:      s.currency,
		Decimals:      cloneIntPtr(s.decimals),
		Description:   desc,
		Badge:         badge,
		Icon:          s.icon,
		Color:         s.color,
		PreviousValue: prevVal,
		Sparkline:     sparkline,
	}, nil
}

func validateSparkline(label string, raw []float64) ([]float64, error) {
	if len(raw) > maxSparklinePoints {
		return nil, fmt.Errorf("the stat %q has %d sparkline points; maximum is %d", label, len(raw), maxSparklinePoints)
	}
	out := make([]float64, len(raw))
	for i, pt := range raw {
		if math.IsNaN(pt) || math.IsInf(pt, 0) {
			return nil, fmt.Errorf("the stat %q has a non-finite sparkline value at index %d", label, i)
		}
		if pt == 0 {
			pt = 0
		}
		out[i] = pt
	}
	if len(out) < 2 {
		return nil, nil
	}
	return out, nil
}

// StatValue is the value a stat's closure returns: a number, and optionally a trend or a badge and
// a description:
//
//	return tinoleaf.Value(revenue).Trend(12.1), nil // badge "+12,1%", green
//	return tinoleaf.Value(cancelledRate), nil
type StatValue struct {
	value         float64
	finite        bool
	trend         *float64
	badge         *schema.StatBadge
	description   string
	previousValue string
	previousRaw   *float64
	sparkline     []float64
}

// Value constructs a StatValue from a numeric literal. A NaN or infinite number (such as 0.0/0.0 on
// an empty shop) is recorded as not finite and makes the widget answer 500; return Value(0) or a
// badge such as "Chưa có dữ liệu" instead.
func Value[N NumberLiteral](n N) StatValue {
	f := float64(n)
	if math.IsNaN(f) || math.IsInf(f, 0) {
		return StatValue{}
	}
	if reflect.TypeFor[N]().Kind() == reflect.Float32 {
		// Preserve float32's shortest decimal representation when widening to float64.
		if parsed, err := strconv.ParseFloat(string(jsontext.AppendFloat(nil, f, 32)), 64); err == nil {
			f = parsed
		}
	}
	if f == 0 {
		f = 0
	}
	return StatValue{value: f, finite: true}
}

// Trend sets the change in percent, with its sign: a badge "+12,1%" (green when up, red when down,
// neutral at 0). NaN or infinity (when the last period was 0) shows no badge.
func (v StatValue) Trend(percent float64) StatValue {
	v.trend = &percent
	return v
}

// Badge sets a chip next to the number, such as "Cần xem". Wins over Trend.
func (v StatValue) Badge(label string, color schema.Color) StatValue {
	v.badge = &schema.StatBadge{Label: label, Color: color}
	return v
}

// Description sets a line under the number for this value. Wins over Stat.Description.
func (v StatValue) Description(text string) StatValue {
	v.description = text
	return v
}

// PreviousValue sets the formatted value from the previous comparison period (e.g. "42.100.000 đ").
func (v StatValue) PreviousValue(text string) StatValue {
	v.previousValue = text
	return v
}

// ComparePrevious records the previous period's raw value, formatting PreviousValue in the stat's
// format and panel locale and setting the percent Trend chip when previous > 0.
func (v StatValue) ComparePrevious(current, previous float64) StatValue {
	if !math.IsNaN(previous) && !math.IsInf(previous, 0) {
		prev := previous
		v.previousRaw = &prev
		if !math.IsNaN(current) && !math.IsInf(current, 0) && previous > 0 {
			pct := (current - previous) / previous * 100
			v.trend = &pct
		}
	}
	return v
}

// Sparkline attaches 2..=60 finite trend points drawn as a compact sparkline inside the KPI card.
// Slices with fewer than 2 points are omitted; > 60 points or NaN/Inf fails the widget with 500.
func (v StatValue) Sparkline(points []float64) StatValue {
	if len(points) == 0 {
		v.sparkline = nil
		return v
	}
	copied := make([]float64, len(points))
	copy(copied, points)
	v.sparkline = copied
	return v
}

// trendBadge formats a finite trend percentage: "+12,1%" in Vietnamese, "+12.1%" in English; one
// decimal; green up, red down, neutral flat.
func trendBadge(percent float64, locale Locale) schema.StatBadge {
	rounded := math.Round(percent*10) / 10
	if rounded == 0 {
		// Turn -0.0 (which would format as "-0,0%") into 0.0.
		rounded = 0
	}
	sign := ""
	if rounded > 0 {
		sign = "+"
	}
	label := fmt.Sprintf("%s%.1f%%", sign, rounded)
	if locale == Vi {
		label = strings.ReplaceAll(label, ".", ",")
	}
	color := schema.ColorNeutral
	switch {
	case rounded > 0:
		color = schema.ColorSuccess
	case rounded < 0:
		color = schema.ColorDanger
	}
	return schema.StatBadge{Label: label, Color: color}
}

func formatStatValue(value float64, format schema.StatFormat, currency string, decimals *int, locale Locale) string {
	switch format {
	case schema.StatFormatMoney:
		code := currency
		if code == "" {
			code = "VND"
		}
		dec := 0
		if decimals != nil {
			dec = *decimals
		}
		scaled := value
		if dec > 0 {
			scaled = value / math.Pow10(dec)
		}
		formatted := formatGroupedNumber(scaled, dec, locale)
		if code == "VND" {
			if locale == Vi {
				return formatted + " đ"
			}
			return "₫" + formatted
		}
		return formatted + " " + code
	case schema.StatFormatPercent:
		dec := 1
		if decimals != nil {
			dec = *decimals
		}
		return formatGroupedNumber(value, dec, locale) + "%"
	default:
		dec := 0
		if decimals != nil {
			dec = *decimals
		}
		return formatGroupedNumber(value, dec, locale)
	}
}

func formatGroupedNumber(value float64, decimals int, locale Locale) string {
	if value == 0 {
		value = 0
	}
	negative := math.Signbit(value) && value != 0
	abs := math.Abs(value)
	raw := strconv.FormatFloat(abs, 'f', decimals, 64)
	intPart, fracPart, hasFrac := strings.Cut(raw, ".")
	thousandsSep := byte('.')
	decimalSep := byte(',')
	if locale == En {
		thousandsSep = ','
		decimalSep = '.'
	}
	var b strings.Builder
	if negative {
		b.WriteByte('-')
	}
	for i := range len(intPart) {
		if i > 0 && (len(intPart)-i)%3 == 0 {
			b.WriteByte(thousandsSep)
		}
		b.WriteByte(intPart[i])
	}
	if hasFrac && fracPart != "" {
		b.WriteByte(decimalSep)
		b.WriteString(fracPart)
	}
	return b.String()
}
