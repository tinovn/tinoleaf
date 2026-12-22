package tinoleaf

import (
	"fmt"
	"slices"

	"github.com/tinovn/tinoleaf/go/internal/commands"
	"github.com/tinovn/tinoleaf/go/schema"
)

type advancedFilterDef struct {
	ref      fieldRef
	kind     schema.FilterFieldKind
	relation relation
	label    string
	hasLabel bool
	currency string
	options  []schema.Choice
}

type compiledAdvancedFilter struct {
	schema   schema.FilterFieldSpec
	source   column
	relation *compiledRelation
	isDate   bool
}

// FilterField declares an explicit field offered by a table's sentence-based advanced filter builder
// (?rules=, schema v1.15). Pass it to (*Table).AdvancedFilterField or (*Table).AdvancedFilterFields.
type FilterField struct {
	def advancedFilterDef
}

// NewTextFilterField declares a text advanced filter field supporting eq, neq, Vietnamese
// accent-insensitive contains, is_empty, and is_not_empty.
func NewTextFilterField[T TextValue](field *T) *FilterField {
	return &FilterField{
		def: advancedFilterDef{
			ref:  refOf(field),
			kind: schema.FilterFieldText,
		},
	}
}

// NewBelongsToFilterField declares a belongs_to text advanced filter field evaluated against the
// target resource's Query(ctx, user) on title (gated by TargetResource.CanViewAny).
func NewBelongsToFilterField[FK any, R any, V any](foreignKey *FK, title func(target *R) *V) *FilterField {
	return &FilterField{
		def: advancedFilterDef{
			ref:      refOf(foreignKey),
			kind:     schema.FilterFieldText,
			relation: belongsTo(title),
		},
	}
}

// NewNumberFilterField declares a numeric advanced filter field supporting eq, neq, gt, gte, lt, lte,
// between, is_empty, and is_not_empty.
func NewNumberFilterField[T NumberValue](field *T) *FilterField {
	return &FilterField{
		def: advancedFilterDef{
			ref:  refOf(field),
			kind: schema.FilterFieldNumber,
		},
	}
}

// NewMoneyFilterField declares a minor-unit integer money advanced filter field (default currency "VND").
func NewMoneyFilterField[T IntegerValue](field *T) *FilterField {
	return &FilterField{
		def: advancedFilterDef{
			ref:      refOf(field),
			kind:     schema.FilterFieldMoney,
			currency: "VND",
		},
	}
}

// NewDateFilterField declares a calendar date or timestamp advanced filter field; timestamp columns
// convert day boundaries in the panel's time zone.
func NewDateFilterField[T TemporalValue](field *T) *FilterField {
	return &FilterField{
		def: advancedFilterDef{
			ref:  refOf(field),
			kind: schema.FilterFieldDate,
		},
	}
}

// NewSelectFilterField declares a fixed-choice advanced filter field (eq, neq, is_empty, is_not_empty).
// Add choices via .Option or .Options.
func NewSelectFilterField[T any](field *T) *FilterField {
	return &FilterField{
		def: advancedFilterDef{
			ref:  refOf(field),
			kind: schema.FilterFieldSelect,
		},
	}
}

// NewBooleanFilterField declares a boolean advanced filter field (eq true / false).
func NewBooleanFilterField[T BoolValue](field *T) *FilterField {
	return &FilterField{
		def: advancedFilterDef{
			ref:  refOf(field),
			kind: schema.FilterFieldBoolean,
		},
	}
}

// Label sets the display label shown in the sentence filter builder and active filter chips.
func (f *FilterField) Label(label string) *FilterField {
	f.def.label = label
	f.def.hasLabel = true
	return f
}

// Currency sets the 3-letter uppercase ISO 4217 currency code (default "VND") on a money filter field.
func (f *FilterField) Currency(currency string) *FilterField {
	if f.def.kind == schema.FilterFieldMoney {
		f.def.currency = currency
	}
	return f
}

// Option appends one (value, label) choice to a select filter field.
func (f *FilterField) Option(value, label string) *FilterField {
	if f.def.kind == schema.FilterFieldSelect {
		f.def.options = append(f.def.options, schema.Choice{Value: value, Label: label})
	}
	return f
}

// Options replaces the static choices of a select filter field.
func (f *FilterField) Options(choices ...schema.Choice) *FilterField {
	if f.def.kind == schema.FilterFieldSelect {
		f.def.options = slices.Clone(choices)
	}
	return f
}

func isBlockedAdvancedColumn(name string) bool {
	return name == "deleted_at" || commands.ForbiddenInGlobalSearch(name) != commands.ReasonNone
}

func compileAdvancedFilters(t *Table, r resolver, cols []compiledColumn, filters []compiledFilter) ([]compiledAdvancedFilter, []string, error) {
	var explicit []compiledAdvancedFilter
	var explicitNames []string
	for _, field := range t.advancedFields {
		if field == nil {
			return nil, nil, fmt.Errorf("%s: nil FilterField passed to AdvancedFilterField(..)", r.where)
		}
		source, err := r.field(field.def.ref)
		if err != nil {
			return nil, nil, err
		}
		rel, err := r.relation(field.def.relation, source)
		if err != nil {
			return nil, nil, err
		}
		var opts []schema.Choice
		if len(field.def.options) > 0 {
			opts = slices.Clone(field.def.options)
		}
		spec := schema.FilterFieldSpec{
			Name:     source.Name,
			Label:    resolveLabel(field.def.label, field.def.hasLabel, defaultLabel(source.Name)),
			Kind:     field.def.kind,
			Currency: field.def.currency,
			Options:  opts,
		}
		explicit = append(explicit, compiledAdvancedFilter{
			schema:   spec,
			source:   source,
			relation: rel,
			isDate:   isDate(source.Type),
		})
		explicitNames = append(explicitNames, spec.Name)
	}

	var out []compiledAdvancedFilter
	if t.autoAdvancedFilters {
		maskedVNID := map[string]bool{}
		for _, col := range cols {
			if col.mask.kind == maskVNID {
				maskedVNID[col.source.Name] = true
			}
		}
		for _, col := range cols {
			if isBlockedAdvancedColumn(col.source.Name) || maskedVNID[col.source.Name] {
				continue
			}
			if slices.ContainsFunc(out, func(item compiledAdvancedFilter) bool { return item.source.Name == col.source.Name }) {
				continue
			}
			if derived, ok := deriveAdvancedFromColumn(col, filters); ok {
				out = append(out, derived)
			}
		}
		for _, flt := range filters {
			if isBlockedAdvancedColumn(flt.source.Name) || maskedVNID[flt.source.Name] {
				continue
			}
			if slices.ContainsFunc(out, func(item compiledAdvancedFilter) bool { return item.source.Name == flt.source.Name }) {
				continue
			}
			if derived, ok := deriveAdvancedFromFilter(flt); ok {
				out = append(out, derived)
			}
		}
	}

	for _, exp := range explicit {
		if t.autoAdvancedFilters {
			if idx := slices.IndexFunc(out, func(item compiledAdvancedFilter) bool { return item.schema.Name == exp.schema.Name }); idx >= 0 {
				out[idx] = exp
				continue
			}
		}
		out = append(out, exp)
	}
	return out, explicitNames, nil
}

func deriveAdvancedFromColumn(col compiledColumn, filters []compiledFilter) (compiledAdvancedFilter, bool) {
	var matchingFilter *compiledFilter
	for i := range filters {
		if filters[i].source.Name == col.source.Name {
			matchingFilter = &filters[i]
			break
		}
	}

	switch node := col.node.(type) {
	case schema.ImageColumn:
		return compiledAdvancedFilter{}, false
	case schema.TextColumn:
		if col.relation != nil {
			if !isStringColumnType(col.relation.title.Type) {
				return compiledAdvancedFilter{}, false
			}
			return compiledAdvancedFilter{
				schema: schema.FilterFieldSpec{
					Name:  col.source.Name,
					Label: node.Label,
					Kind:  schema.FilterFieldText,
				},
				source:   col.source,
				relation: col.relation,
			}, true
		}
		if matchingFilter != nil {
			if sf, ok := matchingFilter.node.(schema.SelectFilter); ok && len(sf.Options) > 0 {
				return compiledAdvancedFilter{
					schema: schema.FilterFieldSpec{
						Name:    col.source.Name,
						Label:   node.Label,
						Kind:    schema.FilterFieldSelect,
						Options: slices.Clone(sf.Options),
					},
					source: col.source,
				}, true
			}
		}
		return compiledAdvancedFilter{
			schema: schema.FilterFieldSpec{
				Name:  col.source.Name,
				Label: node.Label,
				Kind:  schema.FilterFieldText,
			},
			source: col.source,
		}, true
	case schema.NumberColumn:
		return compiledAdvancedFilter{
			schema: schema.FilterFieldSpec{
				Name:  col.source.Name,
				Label: node.Label,
				Kind:  schema.FilterFieldNumber,
			},
			source: col.source,
		}, true
	case schema.MoneyColumn:
		return compiledAdvancedFilter{
			schema: schema.FilterFieldSpec{
				Name:     col.source.Name,
				Label:    node.Label,
				Kind:     schema.FilterFieldMoney,
				Currency: node.Currency,
			},
			source: col.source,
		}, true
	case schema.BadgeColumn:
		if len(node.Options) == 0 {
			return compiledAdvancedFilter{}, false
		}
		opts := make([]schema.Choice, len(node.Options))
		for i, opt := range node.Options {
			opts[i] = schema.Choice{Value: opt.Value, Label: opt.Label}
		}
		return compiledAdvancedFilter{
			schema: schema.FilterFieldSpec{
				Name:    col.source.Name,
				Label:   node.Label,
				Kind:    schema.FilterFieldSelect,
				Options: opts,
			},
			source: col.source,
		}, true
	case schema.ToggleColumn:
		return compiledAdvancedFilter{
			schema: schema.FilterFieldSpec{
				Name:  col.source.Name,
				Label: node.Label,
				Kind:  schema.FilterFieldBoolean,
			},
			source: col.source,
		}, true
	case schema.DateColumn:
		label := node.Label
		if matchingFilter != nil {
			if dr, ok := matchingFilter.node.(schema.DateRangeFilter); ok {
				label = dr.Label
			}
		}
		return compiledAdvancedFilter{
			schema: schema.FilterFieldSpec{
				Name:  col.source.Name,
				Label: label,
				Kind:  schema.FilterFieldDate,
			},
			source: col.source,
			isDate: node.Format == schema.DateFormatDate,
		}, true
	default:
		return compiledAdvancedFilter{}, false
	}
}

func deriveAdvancedFromFilter(flt compiledFilter) (compiledAdvancedFilter, bool) {
	switch node := flt.node.(type) {
	case schema.SelectFilter:
		if len(node.Options) > 0 {
			return compiledAdvancedFilter{
				schema: schema.FilterFieldSpec{
					Name:    flt.source.Name,
					Label:   node.Label,
					Kind:    schema.FilterFieldSelect,
					Options: slices.Clone(node.Options),
				},
				source: flt.source,
			}, true
		}
		if flt.relation != nil && isStringColumnType(flt.relation.title.Type) {
			return compiledAdvancedFilter{
				schema: schema.FilterFieldSpec{
					Name:  flt.source.Name,
					Label: node.Label,
					Kind:  schema.FilterFieldText,
				},
				source:   flt.source,
				relation: flt.relation,
			}, true
		}
		return compiledAdvancedFilter{}, false
	case schema.TernaryFilter:
		return compiledAdvancedFilter{
			schema: schema.FilterFieldSpec{
				Name:  flt.source.Name,
				Label: node.Label,
				Kind:  schema.FilterFieldBoolean,
			},
			source: flt.source,
		}, true
	case schema.DateRangeFilter:
		return compiledAdvancedFilter{
			schema: schema.FilterFieldSpec{
				Name:  flt.source.Name,
				Label: node.Label,
				Kind:  schema.FilterFieldDate,
			},
			source: flt.source,
			isDate: isDate(flt.source.Type),
		}, true
	default:
		return compiledAdvancedFilter{}, false
	}
}
