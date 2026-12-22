package tinoleaf

import (
	"reflect"

	"github.com/tinovn/tinoleaf/go/schema"
)

// DateColumn displays a calendar date (date.Date) or a date and time in the panel time zone (time.Time):
// NewDateColumn(&p.CreatedAt).
type DateColumn struct {
	columnBase
	format schema.DateFormat
	lunar  bool
}

// NewDateColumn returns a date column for a date.Date, *date.Date, time.Time or *time.Time model field
// pointer. Its type chooses the format: "date" for date.Date/*date.Date, "datetime" for time.Time/*time.Time.
// It panics when field is nil.
func NewDateColumn[T TemporalValue](field *T) *DateColumn {
	format := schema.DateFormatDatetime
	if isDate(reflect.TypeFor[T]()) {
		format = schema.DateFormatDate
	}
	c := &DateColumn{
		columnBase: newColumnBase(field),
		format:     format,
	}
	c.def.build = func(n nodeName) schema.Column {
		return schema.DateColumn{
			Name:      n.Name,
			Label:     c.resolvedLabel(n.Label),
			Sortable:  c.def.sortable,
			HideBelow: c.hideBelow,
			Format:    c.format,
			Lunar:     c.lunar,
		}
	}
	return c
}

// Label sets the column header label. Default: derived from the column name.
func (c *DateColumn) Label(label string) *DateColumn {
	c.setLabel(label)
	return c
}

// Sortable lets the user sort rows by this column.
func (c *DateColumn) Sortable() *DateColumn {
	c.setSortable()
	return c
}

// HideBelow hides the column on viewports narrower than breakpoint.
func (c *DateColumn) HideBelow(breakpoint schema.Breakpoint) *DateColumn {
	c.setHideBelow(breakpoint)
	return c
}

// Lunar appends the corresponding Vietnamese lunar date (UTC+7) beneath the Gregorian date.
func (c *DateColumn) Lunar() *DateColumn {
	c.lunar = true
	return c
}
