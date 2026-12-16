package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// SelectFilter keeps rows whose column matches a chosen value, sent as filter[name]=<value>:
// NewSelectFilter(&p.CategoryID).Relationship(func(c *Category) *string { return &c.Name }).
type SelectFilter struct {
	def        filterDef
	label      string
	hasLabel   bool
	options    []schema.Choice
	searchable bool
	display    schema.FilterDisplay
	defaultVal string
}

// NewSelectFilter returns a select filter for the model field pointer the rows are filtered on.
// It panics when field is nil.
func NewSelectFilter[T any](field *T) *SelectFilter {
	f := &SelectFilter{
		def: filterDef{ref: refOf(field)},
	}
	f.def.build = func(n nodeName) schema.Filter {
		var options []schema.Choice
		if len(f.options) > 0 {
			options = make([]schema.Choice, len(f.options))
			copy(options, f.options)
		}
		return schema.SelectFilter{
			Name:       n.Name,
			Label:      resolveLabel(f.label, f.hasLabel, n.Label),
			Options:    options,
			Searchable: f.searchable,
			Display:    f.display,
			Default:    f.defaultVal,
		}
	}
	return f
}

func (f *SelectFilter) filterDef() *filterDef { return &f.def }

// Label sets the filter label. Default: derived from the column name (category_id -> "Category").
func (f *SelectFilter) Label(label string) *SelectFilter {
	f.label = label
	f.hasLabel = true
	return f
}

// Option adds a static choice in declaration order and clears any earlier Relationship.
func (f *SelectFilter) Option(value, label string) *SelectFilter {
	f.def.relation = relation{}
	f.options = append(f.options, schema.Choice{Value: value, Label: label})
	f.def.choices = append(f.def.choices, value)
	return f
}

// Relationship loads choices from the related model's resource, shown by its title field.
// It clears any earlier static Option calls; the related model must have a resource in the panel.
func (f *SelectFilter) Relationship[R any, V any](title func(target *R) *V) *SelectFilter {
	f.def.relation = belongsTo(title)
	f.options = nil
	f.def.choices = nil
	return f
}

// Searchable adds a search box to the dropdown of choices.
func (f *SelectFilter) Searchable() *SelectFilter {
	f.searchable = true
	return f
}

// Chips renders the filter choices as selectable chips instead of a dropdown.
func (f *SelectFilter) Chips() *SelectFilter {
	f.display = schema.FilterDisplayChips
	return f
}

// Default sets the initial choice applied by the renderer when the page URL has no filter[name].
// When the filter has static options, value must match one of them (checked at boot).
func (f *SelectFilter) Default(value string) *SelectFilter {
	f.defaultVal = value
	f.def.defaultVal = value
	f.def.hasDefault = true
	return f
}
