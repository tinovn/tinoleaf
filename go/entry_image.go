package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// ImageEntry shows the image of a NewFileUpload field of the form on the view page: NewImageEntry(&p.ImagePath).
type ImageEntry struct {
	entryBase
}

// NewImageEntry returns an image entry for the model field of a NewFileUpload field. It panics when field is nil.
func NewImageEntry[T FileValue](field *T) *ImageEntry {
	e := &ImageEntry{entryBase: newEntryBase(field)}
	e.def.build = func(n nodeName) schema.Entry {
		return schema.ImageEntry{Name: n.Name, Label: e.resolvedLabel(n.Label), Span: e.span}
	}
	return e
}

// Label sets the entry label. Default: derived from the column name.
func (e *ImageEntry) Label(label string) *ImageEntry {
	e.setLabel(label)
	return e
}

// ColumnSpanFull stretches the entry across the entire row of a multi-column infolist section.
func (e *ImageEntry) ColumnSpanFull() *ImageEntry {
	e.setColumnSpanFull()
	return e
}
