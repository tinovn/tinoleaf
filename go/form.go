package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// Form declares the create and edit pages of a resource: sections or tabs of fields in 1 to 4 columns.
// Build it with NewForm in the resource's Form function.
type Form struct {
	columns           int
	hasColumns        bool
	sections          []*Section
	tabs              []*Tab
	noUnsavedWarning  bool
	noFloatingSaveBar bool
}

// NewForm returns an empty form in one column.
func NewForm() *Form { return &Form{} }

// Columns lays the form out in 1 (the default) to 4 columns; Aside sections go to the narrow side column.
func (f *Form) Columns(n int) *Form {
	f.columns = n
	f.hasColumns = true
	return f
}

// Section adds a section, shown in the order added. Do not mix top-level sections with Tabs.
func (f *Form) Section(s *Section) *Form {
	f.sections = append(f.sections, s)
	return f
}

// Tab adds one tab to a multi-tab form. Do not mix top-level sections/fields with tabs.
func (f *Form) Tab(t *Tab) *Form {
	f.tabs = append(f.tabs, t)
	return f
}

// Tabs adds one or more tabs to a multi-tab form. Do not mix top-level sections/fields with tabs.
func (f *Form) Tabs(tabs ...*Tab) *Form {
	f.tabs = append(f.tabs, tabs...)
	return f
}

// Field adds a field to the last section when it is untitled, not aside, and has no explicit column count;
// otherwise to a new untitled section.
func (f *Form) Field(field Field) *Form {
	appendField(&f.sections, field)
	return f
}

// UnsavedWarning enables or disables the unsaved-changes leave confirmation on this form. Default: true.
// Only false emits "no_unsaved_warning": true in JSON.
func (f *Form) UnsavedWarning(enabled bool) *Form {
	f.noUnsavedWarning = !enabled
	return f
}

// FloatingSaveBar enables or disables the floating save bar when the footer SaveBar scrolls out of view
// while the form is dirty. Default: true. Only false emits "no_floating_save_bar": true in JSON.
func (f *Form) FloatingSaveBar(enabled bool) *Form {
	f.noFloatingSaveBar = !enabled
	return f
}

// Tab groups one or more sections under a named tab in a multi-tab form.
type Tab struct {
	id       string
	label    string
	icon     schema.Icon
	sections []*Section
}

// NewTab returns a tab with a slug id and display label.
func NewTab(id, label string) *Tab {
	return &Tab{id: id, label: label}
}

// Icon sets an optional schema icon on the tab.
func (t *Tab) Icon(icon schema.Icon) *Tab {
	t.icon = icon
	return t
}

// Section adds a section to the tab, shown in the order added.
func (t *Tab) Section(s *Section) *Tab {
	t.sections = append(t.sections, s)
	return t
}

// Field adds a field outside any titled section inside this tab.
func (t *Tab) Field(field Field) *Tab {
	appendField(&t.sections, field)
	return t
}

type sectionItem struct {
	field    Field
	fieldset *Fieldset
}

// Section is a group of fields (and optional fieldsets) with an optional title.
type Section struct {
	title       string
	description string
	aside       bool
	columns     int
	hasColumns  bool
	items       []sectionItem
}

// NewSection returns a section with a title ("" for none).
func NewSection(title string) *Section { return &Section{title: title} }

// Description adds a line under the section title.
func (s *Section) Description(text string) *Section { s.description = text; return s }

// Aside draws the section in the narrow side column of a multi-column form.
func (s *Section) Aside() *Section { s.aside = true; return s }

// Columns lays out the fields inside this section in 1 to 4 columns. Default: inherits Form.Columns.
func (s *Section) Columns(n int) *Section {
	s.columns = n
	s.hasColumns = true
	return s
}

// Field adds a field, shown in the order added.
func (s *Section) Field(f Field) *Section {
	s.items = append(s.items, sectionItem{field: f})
	return s
}

// Fieldset adds a titled fieldset group inside this section, preserving declaration order with fields.
func (s *Section) Fieldset(fs *Fieldset) *Section {
	s.items = append(s.items, sectionItem{fieldset: fs})
	return s
}

// Fieldset is a lightweight titled group of fields inside a Section.
type Fieldset struct {
	title      string
	columns    int
	hasColumns bool
	fields     []Field
}

// NewFieldset returns a fieldset with a required title.
func NewFieldset(title string) *Fieldset { return &Fieldset{title: title} }

// Columns lays out the fields inside this fieldset in 1 to 4 columns. Default: inherits the section or form.
func (fs *Fieldset) Columns(n int) *Fieldset {
	fs.columns = n
	fs.hasColumns = true
	return fs
}

// Field adds a field to this fieldset, shown in the order added.
func (fs *Fieldset) Field(f Field) *Fieldset {
	fs.fields = append(fs.fields, f)
	return fs
}

func appendField(sections *[]*Section, field Field) {
	if n := len(*sections); n > 0 {
		last := (*sections)[n-1]
		if last != nil && last.title == "" && !last.aside && !last.hasColumns {
			last.items = append(last.items, sectionItem{field: field})
			return
		}
	}
	*sections = append(*sections, &Section{items: []sectionItem{{field: field}}})
}
