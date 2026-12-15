package tinoleaf

import (
	"fmt"
	"reflect"

	"github.com/tinovn/tinoleaf/go/schema"
)

// compiledRelation is a relationship resolved at Register: the foreign key on this model and the title
// column of the target model.
type compiledRelation struct {
	target modelInfo
	title  column
}

type compiledColumn struct {
	node       schema.Column
	name       string // row key
	source     column // model field shown (the foreign key for a relationship)
	desc       *column
	relation   *compiledRelation
	sortable   bool
	searchable bool
}

type compiledFilter struct {
	node     schema.Filter
	name     string
	source   column
	relation *compiledRelation
	ternary  bool
	choices  []string
}

type compiledField struct {
	node       schema.Field
	name       string
	source     column
	manyToMany string
	relation   *compiledRelation
	required   bool
	choices    []string
	validate   func(name string) error
}

type compiledTable struct {
	schema   schema.Table
	columns  []compiledColumn
	filters  []compiledFilter
	sort     *column // default sort column, nil: newest key first
	sortDesc bool
}

type compiledForm struct {
	schema schema.Form
	fields []compiledField
}

// resolver resolves field pointers of one prototype value, and relationship titles.
type resolver struct {
	proto reflect.Value
	where string // "`products` table", for messages
}

func (r resolver) field(ref fieldRef) (column, error) {
	c, err := ref.resolve(r.proto)
	if err != nil {
		return column{}, fmt.Errorf("%s: %w", r.where, err)
	}
	return c, nil
}

func (r resolver) relation(rel relation, fk column) (*compiledRelation, error) {
	if !rel.valid() {
		return nil, nil
	}
	target, err := modelInfoOf(rel.target)
	if err != nil {
		return nil, fmt.Errorf("%s: relationship through %s: %w", r.where, fk.Name, err)
	}
	proto := reflect.New(rel.target)
	title, err := rel.title(proto).resolve(proto)
	if err != nil {
		return nil, fmt.Errorf("%s: title of the relationship through %s: %w", r.where, fk.Name, err)
	}
	return &compiledRelation{target: target, title: title}, nil
}

func compileTable(t *Table, r resolver) (*compiledTable, error) {
	out := &compiledTable{schema: schema.Table{
		Columns:     []schema.Column{},
		Actions:     t.actions,
		BulkActions: t.bulkActions,
		PerPage:     t.perPage,
		EmptyState:  t.emptyState,
	}}
	for _, c := range t.columns {
		def := c.columnDef()
		source, err := r.field(def.ref)
		if err != nil {
			return nil, err
		}
		rel, err := r.relation(def.relation, source)
		if err != nil {
			return nil, err
		}
		n := nodeName{Name: source.Name, Label: defaultLabel(source.Name)}
		if rel != nil {
			n.Name = relationKey(source.Name, rel.title.Name)
		}
		cc := compiledColumn{name: n.Name, source: source, relation: rel, sortable: def.sortable, searchable: def.searchable}
		if def.description.valid() {
			desc, err := r.field(def.description)
			if err != nil {
				return nil, err
			}
			cc.desc, n.Description = &desc, desc.Name
		}
		cc.node = def.build(n)
		out.columns = append(out.columns, cc)
		out.schema.Columns = append(out.schema.Columns, cc.node)
	}
	for _, f := range t.filters {
		def := f.filterDef()
		source, err := r.field(def.ref)
		if err != nil {
			return nil, err
		}
		rel, err := r.relation(def.relation, source)
		if err != nil {
			return nil, err
		}
		n := nodeName{Name: source.Name, Label: defaultLabel(source.Name)}
		cf := compiledFilter{name: n.Name, source: source, relation: rel, ternary: def.ternary, choices: def.choices, node: def.build(n)}
		out.filters = append(out.filters, cf)
		out.schema.Filters = append(out.schema.Filters, cf.node)
	}
	if t.sortField.valid() {
		sort, err := r.field(t.sortField)
		if err != nil {
			return nil, err
		}
		out.sort, out.sortDesc = &sort, t.sortDesc
		direction := schema.SortAsc
		if t.sortDesc {
			direction = schema.SortDesc
		}
		out.schema.DefaultSort = &schema.Sort{Column: sort.Name, Direction: direction}
	}
	return out, nil
}

func compileForm(f *Form, r resolver) (*compiledForm, error) {
	out := &compiledForm{schema: schema.Form{Columns: f.columns, Sections: []schema.Section{}}}
	for _, s := range f.sections {
		section := schema.Section{Title: s.title, Description: s.description, Aside: s.aside, Fields: []schema.Field{}}
		for _, fl := range s.fields {
			def := fl.fieldDef()
			var source column
			var n nodeName
			if def.ref.valid() {
				var err error
				source, err = r.field(def.ref)
				if err != nil {
					return nil, err
				}
				n = nodeName{Name: source.Name, Label: defaultLabel(source.Name)}
			} else {
				n = nodeName{Name: def.name, Label: defaultLabel(def.name)}
			}
			rel, err := r.relation(def.relation, column{Name: n.Name})
			if err != nil {
				return nil, err
			}
			cf := compiledField{
				name:       n.Name,
				source:     source,
				manyToMany: def.manyToMany,
				relation:   rel,
				required:   def.required,
				choices:    def.choices,
				validate:   def.validate,
				node:       def.build(n),
			}
			out.fields = append(out.fields, cf)
			section.Fields = append(section.Fields, cf.node)
		}
		out.schema.Sections = append(out.schema.Sections, section)
	}
	return out, nil
}
