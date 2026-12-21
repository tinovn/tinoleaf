package tinoleaf

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	// DefaultMaxPeriodDays is the default upper bound on custom dashboard date ranges.
	DefaultMaxPeriodDays = 366
	// MaxAllowedPeriodDays is the hard schema upper bound on DashboardPeriod.MaxDays.
	MaxAllowedPeriodDays = 731
	maxPeriodPresets     = 6
)

type periodPresetEntry struct {
	value schema.PeriodPresetKind
	label string // empty resolves to localized default label for panel.locale
}

// DashboardPeriod configures the page-level period picker on the dashboard header (schema/v1 1.14).
type DashboardPeriod struct {
	presets        []periodPresetEntry
	defaultPeriod  schema.PeriodPresetKind
	allowCustom    bool
	allowCompare   bool
	defaultCompare bool
	maxDays        int
	maxDaysSet     bool
}

// NewDashboardPeriod starts an empty period picker builder. Call StandardPresets() or Preset(...)
// to declare selectable presets.
func NewDashboardPeriod() *DashboardPeriod {
	return &DashboardPeriod{
		defaultPeriod: schema.PeriodPreset30d,
		maxDays:       DefaultMaxPeriodDays,
	}
}

// StandardDashboardPeriod returns a period picker initialized with StandardPresets()
// (today, 7d, 30d, quarter), defaulting to 30d and MaxDays(366).
func StandardDashboardPeriod() *DashboardPeriod {
	return NewDashboardPeriod().StandardPresets()
}

// StandardPresets sets the standard 4 presets (today, 7d, 30d, quarter) whose labels localize
// automatically according to the panel's Locale.
func (d *DashboardPeriod) StandardPresets() *DashboardPeriod {
	d.presets = []periodPresetEntry{
		{value: schema.PeriodPresetToday},
		{value: schema.PeriodPreset7d},
		{value: schema.PeriodPreset30d},
		{value: schema.PeriodPresetQuarter},
	}
	return d
}

// Preset appends one selectable preset with an explicit display label.
func (d *DashboardPeriod) Preset(kind schema.PeriodPresetKind, label string) *DashboardPeriod {
	d.presets = append(d.presets, periodPresetEntry{value: kind, label: label})
	return d
}

// Default sets the preset selected when ?period= is omitted; must appear in presets.
func (d *DashboardPeriod) Default(kind schema.PeriodPresetKind) *DashboardPeriod {
	d.defaultPeriod = kind
	return d
}

// AllowCustom enables ?period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD ranges up to MaxDays.
func (d *DashboardPeriod) AllowCustom() *DashboardPeriod {
	d.allowCustom = true
	return d
}

// AllowCompare enables the "So với kỳ trước" comparison toggle (?compare=1).
func (d *DashboardPeriod) AllowCompare() *DashboardPeriod {
	d.allowCompare = true
	return d
}

// DefaultCompare turns period comparison on by default when ?compare= is omitted (requires AllowCompare).
func (d *DashboardPeriod) DefaultCompare() *DashboardPeriod {
	d.defaultCompare = true
	return d
}

// MaxDays sets the maximum inclusive number of days for custom ranges (1..731, default 366).
func (d *DashboardPeriod) MaxDays(days int) *DashboardPeriod {
	d.maxDays = days
	d.maxDaysSet = true
	return d
}

func (d *DashboardPeriod) effectiveMaxDays() int {
	if d.maxDaysSet {
		return d.maxDays
	}
	return DefaultMaxPeriodDays
}

// Check validates the period configuration (also run automatically when Panel boots).
func (d *DashboardPeriod) Check() error { return d.check() }

func (d *DashboardPeriod) check() error {
	if len(d.presets) == 0 || len(d.presets) > maxPeriodPresets {
		return fmt.Errorf("dashboard_period has %d presets; use 1 to %d.", len(d.presets), maxPeriodPresets)
	}
	seen := make(map[schema.PeriodPresetKind]bool, len(d.presets))
	for _, entry := range d.presets {
		if !isKnownPeriodPreset(entry.value) {
			return fmt.Errorf("dashboard_period: unknown preset `%s`.", entry.value)
		}
		if seen[entry.value] {
			return fmt.Errorf("dashboard_period: duplicate preset `%s`.", entry.value)
		}
		seen[entry.value] = true
	}
	if !seen[d.defaultPeriod] {
		return fmt.Errorf("dashboard_period: default_period `%s` is not listed in presets.", d.defaultPeriod)
	}
	maxDays := d.effectiveMaxDays()
	if maxDays < 1 || maxDays > MaxAllowedPeriodDays {
		return fmt.Errorf("dashboard_period: max_days(%d) must be between 1 and %d.", maxDays, MaxAllowedPeriodDays)
	}
	if d.defaultCompare && !d.allowCompare {
		return fmt.Errorf("dashboard_period: default_compare requires allow_compare.")
	}
	return nil
}

func (d *DashboardPeriod) schema(locale Locale) *schema.DashboardPeriodSpec {
	presets := make([]schema.PeriodPreset, len(d.presets))
	for i, entry := range d.presets {
		label := entry.label
		if strings.TrimSpace(label) == "" {
			label = defaultPeriodPresetLabel(entry.value, locale)
		}
		presets[i] = schema.PeriodPreset{
			Value: entry.value,
			Label: label,
		}
	}
	return &schema.DashboardPeriodSpec{
		Presets:        presets,
		DefaultPeriod:  d.defaultPeriod,
		AllowCustom:    d.allowCustom,
		AllowCompare:   d.allowCompare,
		DefaultCompare: d.defaultCompare,
		MaxDays:        d.effectiveMaxDays(),
	}
}

// ResolvedPeriod is the normalized dashboard period passed to widgets on GET {path}/_widgets/{id}.
// Boundaries align with local midnight in the panel's timezone: [Start, End), and when Compare is
// active, [PrevStart, PrevEnd) is the immediately preceding window of the same length (PrevEnd == Start).
type ResolvedPeriod struct {
	Preset    string
	From      string
	To        string
	Days      int
	Start     time.Time
	End       time.Time
	PrevStart *time.Time
	PrevEnd   *time.Time
	Compare   bool
}

type periodContextKey struct{}

// WithPeriod attaches a resolved dashboard period to ctx so helpers reading context.Context can access it.
func WithPeriod(ctx context.Context, period *ResolvedPeriod) context.Context {
	if period == nil {
		return ctx
	}
	return context.WithValue(ctx, periodContextKey{}, period)
}

// PeriodFromContext returns the resolved dashboard period stored in ctx, or nil when absent.
func PeriodFromContext(ctx context.Context) *ResolvedPeriod {
	if ctx == nil {
		return nil
	}
	period, _ := ctx.Value(periodContextKey{}).(*ResolvedPeriod)
	return period
}

// PeriodQuery holds raw query parameters parsed from GET {path}/_widgets/{id}.
type PeriodQuery struct {
	Period  string
	From    string
	To      string
	Compare string
}

// ResolveAt validates query parameters and resolves [Start, End) (plus optional previous period)
// in loc at the explicit instant now.
func (d *DashboardPeriod) ResolveAt(now time.Time, loc *time.Location, locale Locale, q PeriodQuery) (*ResolvedPeriod, error) {
	return d.resolve(now, loc, locale, periodQueryParams{
		period:  q.Period,
		from:    q.From,
		to:      q.To,
		compare: q.Compare,
	})
}

type periodQueryParams struct {
	period  string
	from    string
	to      string
	compare string
}

func (d *DashboardPeriod) resolve(now time.Time, loc *time.Location, locale Locale, q periodQueryParams) (*ResolvedPeriod, error) {
	localNow := now.In(loc)
	today := civilDate{year: localNow.Year(), month: int(localNow.Month()), day: localNow.Day()}

	var compare bool
	switch strings.TrimSpace(q.compare) {
	case "":
		compare = d.defaultCompare && d.allowCompare
	case "1", "true":
		if !d.allowCompare {
			return nil, periodFieldError("compare", textCompareNotAllowed.in(locale))
		}
		compare = true
	case "0", "false":
		compare = false
	default:
		return nil, periodFieldError("compare", textCompareNotAllowed.in(locale))
	}

	rawPeriod := strings.TrimSpace(q.period)
	var (
		preset   string
		fromDate civilDate
		toDate   civilDate
	)

	switch rawPeriod {
	case "":
		preset = string(d.defaultPeriod)
		fromDate, toDate = presetDates(d.defaultPeriod, today)
	case "custom":
		if !d.allowCustom {
			return nil, periodFieldError("period", textCustomPeriodNotAllowed.in(locale))
		}
		var ok bool
		fromDate, ok = parseISODate(q.from)
		if !ok {
			return nil, periodFieldError("from", textPeriodDateRequired.in(locale))
		}
		toDate, ok = parseISODate(q.to)
		if !ok {
			return nil, periodFieldError("to", textPeriodDateRequired.in(locale))
		}
		if compareCivilDate(fromDate, toDate) > 0 {
			return nil, periodFieldError("to", textPeriodDateOrder.in(locale))
		}
		maxDays := d.effectiveMaxDays()
		if inclusiveDays(fromDate, toDate) > maxDays {
			return nil, periodFieldError("to", periodMaxDaysText(locale, maxDays))
		}
		preset = "custom"
	default:
		kind := schema.PeriodPresetKind(rawPeriod)
		if !isKnownPeriodPreset(kind) || !d.hasPreset(kind) {
			return nil, periodFieldError("period", textUnknownPeriod.in(locale))
		}
		preset = rawPeriod
		fromDate, toDate = presetDates(kind, today)
	}

	days := inclusiveDays(fromDate, toDate)
	start := time.Date(fromDate.year, time.Month(fromDate.month), fromDate.day, 0, 0, 0, 0, loc)
	end := time.Date(toDate.year, time.Month(toDate.month), toDate.day+1, 0, 0, 0, 0, loc)

	resolved := &ResolvedPeriod{
		Preset:  preset,
		From:    fromDate.format(),
		To:      toDate.format(),
		Days:    days,
		Start:   start.UTC(),
		End:     end.UTC(),
		Compare: compare,
	}
	if compare {
		prevStart := time.Date(fromDate.year, time.Month(fromDate.month), fromDate.day-days, 0, 0, 0, 0, loc).UTC()
		prevEnd := resolved.Start
		resolved.PrevStart = &prevStart
		resolved.PrevEnd = &prevEnd
	}
	return resolved, nil
}

func (d *DashboardPeriod) hasPreset(kind schema.PeriodPresetKind) bool {
	for _, entry := range d.presets {
		if entry.value == kind {
			return true
		}
	}
	return false
}

func isKnownPeriodPreset(kind schema.PeriodPresetKind) bool {
	switch kind {
	case schema.PeriodPresetToday,
		schema.PeriodPreset7d,
		schema.PeriodPreset30d,
		schema.PeriodPresetQuarter,
		schema.PeriodPresetYear:
		return true
	default:
		return false
	}
}

func defaultPeriodPresetLabel(kind schema.PeriodPresetKind, locale Locale) string {
	if locale == En {
		switch kind {
		case schema.PeriodPresetToday:
			return "Today"
		case schema.PeriodPreset7d:
			return "7 days"
		case schema.PeriodPreset30d:
			return "30 days"
		case schema.PeriodPresetQuarter:
			return "This quarter"
		case schema.PeriodPresetYear:
			return "This year"
		}
	}
	switch kind {
	case schema.PeriodPresetToday:
		return "Hôm nay"
	case schema.PeriodPreset7d:
		return "7 ngày"
	case schema.PeriodPreset30d:
		return "30 ngày"
	case schema.PeriodPresetQuarter:
		return "Quý này"
	case schema.PeriodPresetYear:
		return "Năm nay"
	default:
		return string(kind)
	}
}

type civilDate struct {
	year  int
	month int
	day   int
}

func (d civilDate) format() string {
	return fmt.Sprintf("%04d-%02d-%02d", d.year, d.month, d.day)
}

func (d civilDate) addDays(delta int) civilDate {
	t := time.Date(d.year, time.Month(d.month), d.day+delta, 0, 0, 0, 0, time.UTC)
	return civilDate{year: t.Year(), month: int(t.Month()), day: t.Day()}
}

func presetDates(kind schema.PeriodPresetKind, today civilDate) (civilDate, civilDate) {
	switch kind {
	case schema.PeriodPresetToday:
		return today, today
	case schema.PeriodPreset7d:
		return today.addDays(-6), today
	case schema.PeriodPreset30d:
		return today.addDays(-29), today
	case schema.PeriodPresetQuarter:
		qMonth := ((today.month-1)/3)*3 + 1
		return civilDate{year: today.year, month: qMonth, day: 1}, today
	case schema.PeriodPresetYear:
		return civilDate{year: today.year, month: 1, day: 1}, today
	default:
		return today, today
	}
}

func parseISODate(raw string) (civilDate, bool) {
	text := strings.TrimSpace(raw)
	if len(text) != 10 || text[4] != '-' || text[7] != '-' {
		return civilDate{}, false
	}
	for _, i := range []int{0, 1, 2, 3, 5, 6, 8, 9} {
		if text[i] < '0' || text[i] > '9' {
			return civilDate{}, false
		}
	}
	year, err1 := strconv.Atoi(text[0:4])
	month, err2 := strconv.Atoi(text[5:7])
	day, err3 := strconv.Atoi(text[8:10])
	if err1 != nil || err2 != nil || err3 != nil || year < 1 || month < 1 || month > 12 || day < 1 {
		return civilDate{}, false
	}
	t := time.Date(year, time.Month(month), day, 0, 0, 0, 0, time.UTC)
	if t.Year() != year || int(t.Month()) != month || t.Day() != day {
		return civilDate{}, false
	}
	return civilDate{year: year, month: month, day: day}, true
}

func compareCivilDate(a, b civilDate) int {
	if a.year != b.year {
		if a.year < b.year {
			return -1
		}
		return 1
	}
	if a.month != b.month {
		if a.month < b.month {
			return -1
		}
		return 1
	}
	if a.day != b.day {
		if a.day < b.day {
			return -1
		}
		return 1
	}
	return 0
}

func inclusiveDays(from, to civilDate) int {
	a := time.Date(from.year, time.Month(from.month), from.day, 0, 0, 0, 0, time.UTC)
	b := time.Date(to.year, time.Month(to.month), to.day, 0, 0, 0, 0, time.UTC)
	return int(b.Sub(a)/(24*time.Hour)) + 1
}

func periodFieldError(field, message string) error {
	return &web.InputError{
		Fields: validation.Errors{{Field: field, Messages: []string{message}}},
	}
}
