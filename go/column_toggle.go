package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// ToggleColumn displays a boolean model field as a switch, read-only unless
// Editable: NewToggleColumn(&p.Visible).
type ToggleColumn struct {
	columnBase
}

// NewToggleColumn returns a toggle column for a bool or *bool model field pointer.
// It panics when field is nil.
func NewToggleColumn[T BoolValue](field *T) *ToggleColumn {
	c := &ToggleColumn{columnBase: newColumnBase(field)}
	c.def.build = func(n nodeName) schema.Column {
		var editable *schema.EditableCellSpec
		if c.def.editable {
			editable = &schema.EditableCellSpec{Kind: schema.EditableCellToggle}
		}
		return schema.ToggleColumn{
			Name:      n.Name,
			Label:     c.resolvedLabel(n.Label),
			Sortable:  c.def.sortable,
			HideBelow: c.hideBelow,
			Editable:  editable,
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

// Editable lets the user press the switch in the table (schema/v1 1.22): saved at once through
// PATCH {path}/_records/{resource}/{key}/_cell, inheriting DisabledWhen and VisibleWhen from the matching
// Toggle field in Resource.Form. Rows the user may not update keep the read-only switch.
func (c *ToggleColumn) Editable() *ToggleColumn {
	c.def.editable = true
	return c
}
