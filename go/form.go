package tinoleaf

// Form declares the create and edit pages of a resource: sections of fields in one or two columns. Build
// it with NewForm in the resource's Form function.
type Form struct {
	columns  int
	sections []*Section
}

// NewForm returns an empty form in one column.
func NewForm() *Form { return &Form{} }

// Columns lays the form out in 1 (the default) or 2 columns; Aside sections go to the narrow one.
func (f *Form) Columns(n int) *Form { f.columns = n; return f }

// Section adds a section, shown in the order added.
func (f *Form) Section(s *Section) *Form { f.sections = append(f.sections, s); return f }

// Field adds a field to the last section when it is untitled and not aside, otherwise to a new untitled
// section.
func (f *Form) Field(field Field) *Form {
	if n := len(f.sections); n > 0 && f.sections[n-1].title == "" && !f.sections[n-1].aside {
		f.sections[n-1].fields = append(f.sections[n-1].fields, field)
		return f
	}
	f.sections = append(f.sections, &Section{fields: []Field{field}})
	return f
}

// Section is a group of fields with an optional title.
type Section struct {
	title       string
	description string
	aside       bool
	fields      []Field
}

// NewSection returns a section with a title ("" for none).
func NewSection(title string) *Section { return &Section{title: title} }

// Description adds a line under the section title.
func (s *Section) Description(text string) *Section { s.description = text; return s }

// Aside draws the section in the narrow side column of a two-column form.
func (s *Section) Aside() *Section { s.aside = true; return s }

// Field adds a field, shown in the order added.
func (s *Section) Field(f Field) *Section { s.fields = append(s.fields, f); return s }
