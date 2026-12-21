package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// MoneyColumn displays an integer minor-unit amount of money: NewMoneyColumn(&p.Price), in VND unless
// Currency says otherwise.
type MoneyColumn struct {
	columnBase
	currency string
	decimals *int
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
		return schema.MoneyColumn{
			Name:      n.Name,
			Label:     c.resolvedLabel(n.Label),
			Sortable:  c.def.sortable,
			HideBelow: c.hideBelow,
			Currency:  c.currency,
			Decimals:  cloneIntPtr(c.decimals),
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
