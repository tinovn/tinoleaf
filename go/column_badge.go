package tinoleaf

import (
	"slices"

	"github.com/tinovn/tinoleaf/go/schema"
)

// BadgeColumn renders enum values as colored badges:
// NewBadgeColumn(&o.Status).Option("paid", "Đã thanh toán", schema.ColorSuccess).
type BadgeColumn struct {
	columnBase
	options []schema.BadgeOption
	plain   bool
}

// NewBadgeColumn returns a badge column for a model field pointer of any type; its values are matched as
// text against the declared options. It panics when field is nil.
func NewBadgeColumn[T any](field *T) *BadgeColumn {
	c := &BadgeColumn{columnBase: newColumnBase(field)}
	c.def.build = func(n nodeName) schema.Column {
		options := make([]schema.BadgeOption, len(c.options))
		copy(options, c.options)
		var editable *schema.EditableCellSpec
		if c.def.editable {
			var edOpts []schema.Choice
			if len(c.def.editableOptions) > 0 {
				edOpts = slices.Clone(c.def.editableOptions)
			}
			editable = &schema.EditableCellSpec{
				Kind:    schema.EditableCellSelect,
				Options: edOpts,
			}
		}
		return schema.BadgeColumn{
			Name:      n.Name,
			Label:     c.resolvedLabel(n.Label),
			Sortable:  c.def.sortable,
			HideBelow: c.hideBelow,
			Options:   options,
			Editable:  editable,
			Plain:     c.plain,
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

// Editable enables inline cell editing via a controlled select popover backed by
// PATCH {path}/_records/{resource}/{key}/_cell, inheriting static choices, Required, and conditions
// from the matching Select or Radio field in Resource.Form.
func (c *BadgeColumn) Editable() *BadgeColumn {
	c.def.editable = true
	return c
}

// EditableOptions restricts inline cell editing choices to options (a non-empty subset of the
// matching form field's static choices, verified at boot by Panel.check). Also enables Editable().
func (c *BadgeColumn) EditableOptions(options ...schema.Choice) *BadgeColumn {
	c.def.editable = true
	c.def.editableOptionsSet = true
	c.def.editableOptions = slices.Clone(options)
	return c
}

// Plain shows the label as plain text, without the badge and its color (schema/v1 1.22): for kinds, groups
// and cycles, which are not a status. Filters, inline editing and CSV exports work as with a badge.
func (c *BadgeColumn) Plain() *BadgeColumn {
	c.plain = true
	return c
}
