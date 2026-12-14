package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// ToggleColumn displays a boolean model field as a read-only indicator: NewToggleColumn(&p.Visible).
type ToggleColumn struct {
	columnBase
}

// NewToggleColumn returns a toggle column for a bool or *bool model field pointer.
// It panics when field is nil.
func NewToggleColumn[T BoolValue](field *T) *ToggleColumn {
	c := &ToggleColumn{columnBase: newColumnBase(field)}
	c.def.build = func(n nodeName) schema.Column {
		return schema.ToggleColumn{
			Name:      n.Name,
			Label:     c.resolvedLabel(n.Label),
			Sortable:  c.def.sortable,
			HideBelow: c.hideBelow,
		}
	}
	return c
}

// Label sets the column header label. Default: derived from the column name.
func (c *ToggleColumn) Label(label string) *ToggleColumn {
	c.setLabel(label)
	return c
}

// Sortable lets the user sort rows by this column.
func (c *ToggleColumn) Sortable() *ToggleColumn {
	c.setSortable()
	return c
}

// HideBelow hides the column on viewports narrower than breakpoint.
func (c *ToggleColumn) HideBelow(breakpoint schema.Breakpoint) *ToggleColumn {
	c.setHideBelow(breakpoint)
	return c
}
