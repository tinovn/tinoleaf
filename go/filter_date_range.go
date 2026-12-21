package tinoleaf

import (
	"strconv"
	"time"

	"github.com/tinovn/tinoleaf/go/schema"
)

// DateRangeFilter filters rows by a calendar date range sent as filter[name]=YYYY-MM-DD..YYYY-MM-DD
// (also open-ended from.. or ..to):
//
//	NewDateRangeFilter(&o.PlacedAt).Label("Ngày đặt").Presets()
//
// Pure date.Date columns compare calendar dates inclusively; time.Time columns convert [from, to]
// into [from 00:00:00, (to + 1 day) 00:00:00) in the panel's time zone.
type DateRangeFilter struct {
	def         filterDef
	label       string
	hasLabel    bool
	defaultFrom string
	defaultTo   string
	minDate     string
	maxDate     string
	presets     bool
}

// NewDateRangeFilter returns a date-range filter for a date.Date, *date.Date, time.Time, or *time.Time
// model field pointer. It panics when field is nil.
func NewDateRangeFilter[T TemporalValue](field *T) *DateRangeFilter {
	f := &DateRangeFilter{
		def: filterDef{
			ref:       refOf(field),
			dateRange: true,
		},
	}
	f.def.build = func(n nodeName) schema.Filter {
		return schema.DateRangeFilter{
			Name:        n.Name,
			Label:       resolveLabel(f.label, f.hasLabel, n.Label),
			DefaultFrom: f.defaultFrom,
			DefaultTo:   f.defaultTo,
			MinDate:     f.minDate,
			MaxDate:     f.maxDate,
			Presets:     f.presets,
		}
	}
	return f
}

func (f *DateRangeFilter) filterDef() *filterDef { return &f.def }

// Label sets the display label shown on the filter control and active filter chip.
func (f *DateRangeFilter) Label(label string) *DateRangeFilter {
	f.label = label
	f.hasLabel = true
	return f
}

// DefaultFrom sets the default lower bound (YYYY-MM-DD) applied when the page URL has no filter[name].
func (f *DateRangeFilter) DefaultFrom(from string) *DateRangeFilter {
	f.defaultFrom = from
	f.def.defaultFrom = from
	return f
}

// DefaultTo sets the default upper bound (YYYY-MM-DD) applied when the page URL has no filter[name].
func (f *DateRangeFilter) DefaultTo(to string) *DateRangeFilter {
	f.defaultTo = to
	f.def.defaultTo = to
	return f
}

// DefaultRange sets both default bounds (from..to, each YYYY-MM-DD; checked at boot that from <= to).
func (f *DateRangeFilter) DefaultRange(from, to string) *DateRangeFilter {
	f.defaultFrom = from
	f.defaultTo = to
	f.def.defaultFrom = from
	f.def.defaultTo = to
	return f
}

// MinDate sets the earliest allowed date (YYYY-MM-DD), enforced by the picker and server validation.
func (f *DateRangeFilter) MinDate(min string) *DateRangeFilter {
	f.minDate = min
	f.def.minDate = min
	return f
}

// MaxDate sets the latest allowed date (YYYY-MM-DD), enforced by the picker and server validation.
func (f *DateRangeFilter) MaxDate(max string) *DateRangeFilter {
	f.maxDate = max
	f.def.maxDate = max
	return f
}

// Presets enables quick date-range presets (Today / 7 days / 30 days / This month) in the renderer.
func (f *DateRangeFilter) Presets() *DateRangeFilter {
	f.presets = true
	return f
}

// parseISODateStrict parses an exact 10-byte YYYY-MM-DD real calendar date (no leading/trailing whitespace;
// "2026-02-30" returns false).
func parseISODateStrict(raw string) (civilDate, bool) {
	if len(raw) != 10 || raw[4] != '-' || raw[7] != '-' {
		return civilDate{}, false
	}
	for _, i := range []int{0, 1, 2, 3, 5, 6, 8, 9} {
		if raw[i] < '0' || raw[i] > '9' {
			return civilDate{}, false
		}
	}
	year, err1 := strconv.Atoi(raw[0:4])
	month, err2 := strconv.Atoi(raw[5:7])
	day, err3 := strconv.Atoi(raw[8:10])
	if err1 != nil || err2 != nil || err3 != nil || year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 {
		return civilDate{}, false
	}
	t := time.Date(year, time.Month(month), day, 0, 0, 0, 0, time.UTC)
	if t.Year() != year || int(t.Month()) != month || t.Day() != day {
		return civilDate{}, false
	}
	return civilDate{year: year, month: month, day: day}, true
}
