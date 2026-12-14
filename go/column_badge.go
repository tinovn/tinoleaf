package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// BadgeColumn renders enum values as colored badges:
// NewBadgeColumn(&o.Status).Option("paid", "Đã thanh toán", schema.ColorSuccess).
type BadgeColumn struct {
	columnBase
	options []schema.BadgeOption
}

// NewBadgeColumn returns a badge column for a model field pointer of any type; its values are matched as
// text against the declared options. It panics when field is nil.
func NewBadgeColumn[T any](field *T) *BadgeColumn {
	c := &BadgeColumn{columnBase: newColumnBase(field)}
	c.def.build = func(n nodeName) schema.Column {
		options := make([]schema.BadgeOption, len(c.options))
		copy(options, c.options)
		return schema.BadgeColumn{
			Name:      n.Name,
			Label:     c.resolvedLabel(n.Label),
			Sortable:  c.def.sortable,
			HideBelow: c.hideBelow,
			Options:   options,
		}
	}
	return c
}

// Label sets the column header label. Default: derived from the column name.
func (c *BadgeColumn) Label(label string) *BadgeColumn {
	c.setLabel(label)
	return c
}

// Sortable lets the user sort rows by this column.
func (c *BadgeColumn) Sortable() *BadgeColumn {
	c.setSortable()
	return c
}

// HideBelow hides the column on viewports narrower than breakpoint.
func (c *BadgeColumn) HideBelow(breakpoint schema.Breakpoint) *BadgeColumn {
	c.setHideBelow(breakpoint)
	return c
}

// Option adds a badge mapping showing value with text label in semantic color.
func (c *BadgeColumn) Option(value, label string, color schema.Color) *BadgeColumn {
	c.options = append(c.options, schema.BadgeOption{
		Value: value,
		Label: label,
		Color: color,
	})
	return c
}
