package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// ImageColumn shows the image of a NewFileUpload field of the form as a thumbnail: NewImageColumn(&p.ImagePath).
// The cell loads the file through the panel, so only users who may view the record see it.
type ImageColumn struct {
	columnBase
	rounded schema.ImageRounded
}

// NewImageColumn returns an image column for the model field of a NewFileUpload field (a list shows its
// first image). It panics when field is nil.
func NewImageColumn[T FileValue](field *T) *ImageColumn {
	c := &ImageColumn{columnBase: newColumnBase(field)}
	c.def.build = func(n nodeName) schema.Column {
		return schema.ImageColumn{
			Name:      n.Name,
			Label:     c.resolvedLabel(n.Label),
			HideBelow: c.hideBelow,
			Rounded:   c.rounded,
		}
	}
	return c
}

// Label sets the column header label. Default: derived from the column name.
func (c *ImageColumn) Label(label string) *ImageColumn {
	c.setLabel(label)
	return c
}

// HideBelow hides the column on viewports narrower than breakpoint.
func (c *ImageColumn) HideBelow(breakpoint schema.Breakpoint) *ImageColumn {
	c.setHideBelow(breakpoint)
	return c
}

// Circular shows a round thumbnail, as for an avatar.
func (c *ImageColumn) Circular() *ImageColumn {
	c.rounded = schema.ImageRoundedFull
	return c
}
