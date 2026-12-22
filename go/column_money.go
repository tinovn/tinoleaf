package tinoleaf

import (
	"slices"

	"github.com/tinovn/tinoleaf/go/schema"
)

// MoneyColumn displays an integer minor-unit amount of money: NewMoneyColumn(&p.Price), in VND unless
// Currency says otherwise.
type MoneyColumn struct {
	columnBase
	currency string
	decimals *int
	inWords  bool
}

// NewMoneyColumn returns a money column for an integer model field pointer (VND in dong, other currencies in
// their smallest unit). It defaults to currency "VND" and omits decimals (treated as 0 by the renderer).
// It panics when field is nil.
func NewMoneyColumn[T IntegerValue](field *T) *MoneyColumn {
	c := &MoneyColumn{
		columnBase: newColumnBase(field),
		currency:   "VND",
	}
	c.def.build = func(n nodeName) schema.Column {
		var editable *schema.EditableCellSpec
		if c.def.editable {
			editable = &schema.EditableCellSpec{Kind: schema.EditableCellMoney}
		}
		return schema.MoneyColumn{
			Name:      n.Name,
			Label:     c.resolvedLabel(n.Label),
			Sortable:  c.def.sortable,
			HideBelow: c.hideBelow,
			Currency:  c.currency,
			Decimals:  cloneIntPtr(c.decimals),
			Editable:  editable,
			Summaries: slices.Clone(c.def.summaries),
			InWords:   c.inWords,
		}
	}
	return c
}

// Label sets the column header label. Default: derived from the column name.
func (c *MoneyColumn) Label(label string) *MoneyColumn {
	c.setLabel(label)
	return c
}

// Sortable lets the user sort rows by this column.
func (c *MoneyColumn) Sortable() *MoneyColumn {
	c.setSortable()
	return c
}

// HideBelow hides the column on viewports narrower than breakpoint.
func (c *MoneyColumn) HideBelow(breakpoint schema.Breakpoint) *MoneyColumn {
	c.setHideBelow(breakpoint)
	return c
}

// Currency sets the ISO 4217 currency code, such as "USD". Default: "VND".
func (c *MoneyColumn) Currency(currency string) *MoneyColumn {
	c.currency = currency
	return c
}

// VND configures the column for Vietnamese dong ("VND" with 0 minor-unit decimals).
func (c *MoneyColumn) VND() *MoneyColumn {
	c.currency = "VND"
	c.decimals = nil
	return c
}

// Decimals sets the minor-unit digits of the currency, such as 2 when values count cents. Default: unset (0,
// as for VND).
func (c *MoneyColumn) Decimals(decimals uint8) *MoneyColumn {
	d := int(decimals)
	c.decimals = &d
	return c
}

// Editable enables inline cell editing via a controlled popover backed by
// PATCH {path}/_records/{resource}/{key}/_cell, inheriting Min, Max, Required, and conditions from
// the matching MoneyInput in Resource.Form.
func (c *MoneyColumn) Editable() *MoneyColumn {
	c.def.editable = true
	return c
}

// Summarize adds one aggregate summary (sum, avg, min, or max) computed across all filtered records
// on the server and instantly over selected rows in the browser (schema/v1 1.17).
func (c *MoneyColumn) Summarize(kind schema.SummaryKind) *MoneyColumn {
	if !slices.Contains(c.def.summaries, kind) {
		c.def.summaries = append(c.def.summaries, kind)
	}
	return c
}

// Sum summarizes the sum across all filtered records (and selected rows).
func (c *MoneyColumn) Sum() *MoneyColumn {
	return c.Summarize(schema.SummarySum)
}

// Avg summarizes the arithmetic average across all filtered records (and selected rows).
func (c *MoneyColumn) Avg() *MoneyColumn {
	return c.Summarize(schema.SummaryAvg)
}

// Min summarizes the minimum value across all filtered records (and selected rows).
func (c *MoneyColumn) Min() *MoneyColumn {
	return c.Summarize(schema.SummaryMin)
}

// Max summarizes the maximum value across all filtered records (and selected rows).
func (c *MoneyColumn) Max() *MoneyColumn {
	return c.Summarize(schema.SummaryMax)
}

// InWords displays the amount written out in words beneath the formatted number (or as a tooltip in compact density).
func (c *MoneyColumn) InWords() *MoneyColumn {
	c.inWords = true
	return c
}
