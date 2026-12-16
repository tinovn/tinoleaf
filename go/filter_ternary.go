package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// TernaryFilter is a yes/no/any filter on a boolean column, sent as filter[name]=true or false:
// NewTernaryFilter(&p.Visible).
type TernaryFilter struct {
	def        filterDef
	label      string
	hasLabel   bool
	trueLabel  string
	falseLabel string
	defaultVal *bool
}

// NewTernaryFilter returns a ternary filter for a bool or *bool model field pointer.
// It panics when field is nil.
func NewTernaryFilter[T BoolValue](field *T) *TernaryFilter {
	f := &TernaryFilter{
		def: filterDef{
			ref:     refOf(field),
			ternary: true,
		},
	}
	f.def.build = func(n nodeName) schema.Filter {
		var def *bool
		if f.defaultVal != nil {
			v := *f.defaultVal
			def = &v
		}
		return schema.TernaryFilter{
			Name:       n.Name,
			Label:      resolveLabel(f.label, f.hasLabel, n.Label),
			TrueLabel:  f.trueLabel,
			FalseLabel: f.falseLabel,
			Default:    def,
		}
	}
	return f
}

func (f *TernaryFilter) filterDef() *filterDef { return &f.def }

// Label sets the filter label. Default: derived from the column name (is_active -> "Is active").
func (f *TernaryFilter) Label(label string) *TernaryFilter {
	f.label = label
	f.hasLabel = true
	return f
}

// TrueLabel sets the label of the choice keeping rows where the column is true, such as "Đang hiện".
func (f *TernaryFilter) TrueLabel(label string) *TernaryFilter {
	f.trueLabel = label
	return f
}

// FalseLabel sets the label of the choice keeping rows where the column is false, such as "Đang ẩn".
func (f *TernaryFilter) FalseLabel(label string) *TernaryFilter {
	f.falseLabel = label
	return f
}

// Default sets the initial state applied by the renderer when the page URL has no filter[name].
func (f *TernaryFilter) Default(value bool) *TernaryFilter {
	v := value
	f.defaultVal = &v
	return f
}
