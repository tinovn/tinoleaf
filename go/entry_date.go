package tinoleaf

import (
	"reflect"

	"github.com/tinovn/tinoleaf/go/schema"
)

// DateEntry displays a read-only calendar date (date.Date) or date and time in the panel time zone (time.Time):
// NewDateEntry(&o.PlacedAt).
type DateEntry struct {
	entryBase
	format schema.DateFormat
	lunar  bool
}

// NewDateEntry returns a date entry for a date.Date, *date.Date, time.Time or *time.Time model field pointer.
// Its type chooses the format: "date" for date.Date/*date.Date, "datetime" for time.Time/*time.Time.
// It panics when field is nil.
func NewDateEntry[T TemporalValue](field *T) *DateEntry {
	format := schema.DateFormatDatetime
	if isDate(reflect.TypeFor[T]()) {
		format = schema.DateFormatDate
	}
	e := &DateEntry{
		entryBase: newEntryBase(field),
		format:    format,
	}
	e.def.build = func(n nodeName) schema.Entry {
		return schema.DateEntry{
			Name:   n.Name,
			Label:  e.resolvedLabel(n.Label),
			Format: e.format,
			Span:   e.span,
			Lunar:  e.lunar,
		}
	}
	return e
}

// Label sets the entry label. Default: derived from the column name.
func (e *DateEntry) Label(label string) *DateEntry {
	e.setLabel(label)
	return e
}

// ColumnSpanFull stretches the entry across the entire row of a multi-column infolist section.
func (e *DateEntry) ColumnSpanFull() *DateEntry {
	e.setColumnSpanFull()
	return e
}

// Lunar appends the corresponding Vietnamese lunar date (UTC+7) beneath the Gregorian date.
func (e *DateEntry) Lunar() *DateEntry {
	e.lunar = true
	return e
}
