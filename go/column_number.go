package tinoleaf

import (
	"slices"

	"github.com/tinovn/tinoleaf/go/schema"
)

// NumberColumn displays a numeric model field: NewNumberColumn(&p.Stock).Suffix("cái").
type NumberColumn struct {
	columnBase
	decimals *int
	suffix   string
}

// NewNumberColumn returns a number column for an integer or floating-point model field pointer.
// It panics when field is nil.
func NewNumberColumn[T NumberValue](field *T) *NumberColumn {
	c := &NumberColumn{columnBase: newColumnBase(field)}
	c.def.build = func(n nodeName) schema.Column {
		var editable *schema.EditableCellSpec
		if c.def.editable {
			editable = &schema.EditableCellSpec{Kind: schema.EditableCellNumber}
		}
		return schema.NumberColumn{
			Name:      n.Name,
			Label:     c.resolvedLabel(n.Label),
			Sortable:  c.def.sortable,
			HideBelow: c.hideBelow,
			Decimals:  cloneIntPtr(c.decimals),
			Suffix:    c.suffix,
			Editable:  editable,
			Summaries: slices.Clone(c.def.summaries),
		}
	}
	return c
}

// Label sets the column header label. Default: derived from the column name.
func (c *NumberColumn) Label(label string) *NumberColumn {
	c.setLabel(label)
	return c
}

// Sortable lets the user sort rows by this column.
func (c *NumberColumn) Sortable() *NumberColumn {
	c.setSortable()
	return c
}

// HideBelow hides the column on viewports narrower than breakpoint.
func (c *NumberColumn) HideBelow(breakpoint schema.Breakpoint) *NumberColumn {
	c.setHideBelow(breakpoint)
	return c
}

// Decimals sets the number of digits shown after the decimal separator.
func (c *NumberColumn) Decimals(decimals uint8) *NumberColumn {
	d := int(decimals)
	c.decimals = &d
	return c
}

// Suffix sets the unit shown after the number, such as "cái" or "kg".
func (c *NumberColumn) Suffix(suffix string) *NumberColumn {
	c.suffix = suffix
	return c
}

// Editable enables inline cell editing via a controlled popover backed by
// PATCH {path}/_records/{resource}/{key}/_cell, inheriting Min, Max, Step, Required, and conditions
// from the matching NumberInput in Resource.Form.
func (c *NumberColumn) Editable() *NumberColumn {
	c.def.editable = true
	return c
}

// Summarize adds one aggregate summary (sum, avg, min, or max) computed across all filtered records
// on the server and instantly over selected rows in the browser (schema/v1 1.17).
func (c *NumberColumn) Summarize(kind schema.SummaryKind) *NumberColumn {
	if !slices.Contains(c.def.summaries, kind) {
		c.def.summaries = append(c.def.summaries, kind)
	}
	return c
}

// Sum summarizes the sum across all filtered records (and selected rows).
func (c *NumberColumn) Sum() *NumberColumn {
	return c.Summarize(schema.SummarySum)
}

// Avg summarizes the arithmetic average across all filtered records (and selected rows).
func (c *NumberColumn) Avg() *NumberColumn {
	return c.Summarize(schema.SummaryAvg)
}

// Min summarizes the minimum value across all filtered records (and selected rows).
func (c *NumberColumn) Min() *NumberColumn {
	return c.Summarize(schema.SummaryMin)
}

// Max summarizes the maximum value across all filtered records (and selected rows).
func (c *NumberColumn) Max() *NumberColumn {
	return c.Summarize(schema.SummaryMax)
}
