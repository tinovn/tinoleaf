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
	schema            schema.Table
	columns           []compiledColumn
	filters           []compiledFilter
	customRowActions  []*compiledAction
	customBulkActions []*compiledAction
	headerActions     []*compiledAction
	sort              *column // default sort column, nil: newest key first
	sortDesc          bool
}

type compiledForm struct {
	schema schema.Form
	fields []compiledField
}

type compiledEntry struct {
	node     schema.Entry
	name     string // infolist data key (customer.name through a relationship)
	source   column // model field shown (the foreign key for a relationship)
	relation *compiledRelation
}

type compiledInfolist struct {
	schema  schema.Infolist
	entries []compiledEntry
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
		Columns:    []schema.Column{},
		PerPage:    t.perPage,
		EmptyState: t.emptyState,
	}}
	for _, entry := range t.actions {
		if entry.custom == nil {
			out.schema.Actions = append(out.schema.Actions, schema.RowAction{Type: entry.builtin})
			continue
		}
		ca, err := compileAction(entry.custom.rowActionDef(), actionSlotRow, r)
		if err != nil {
			return nil, err
		}
		out.customRowActions = append(out.customRowActions, ca)
		s := ca.schema
		out.schema.Actions = append(out.schema.Actions, schema.RowAction{Type: schema.RowActionCustom, Custom: &s})
	}
	for _, entry := range t.bulkActions {
		if entry.custom == nil {
			out.schema.BulkActions = append(out.schema.BulkActions, schema.BulkAction{Type: entry.builtin})
			continue
		}
		ca, err := compileAction(entry.custom.bulkActionDef(), actionSlotBulk, r)
		if err != nil {
			return nil, err
		}
		out.customBulkActions = append(out.customBulkActions, ca)
		s := ca.schema
		out.schema.BulkActions = append(out.schema.BulkActions, schema.BulkAction{Type: schema.BulkActionCustom, Custom: &s})
	}
	for _, ha := range t.headerActions {
		if ha == nil {
			return nil, fmt.Errorf("%s: nil header action", r.where)
		}
		ca, err := compileAction(ha.headerActionDef(), actionSlotListHeader, resolver{where: r.where})
		if err != nil {
			return nil, err
		}
		out.headerActions = append(out.headerActions, ca)
		out.schema.HeaderActions = append(out.schema.HeaderActions, ca.schema)
	}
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

func compileInfolist(il *Infolist, r resolver) (*compiledInfolist, error) {
	out := &compiledInfolist{schema: schema.Infolist{Columns: il.columns, Sections: []schema.InfolistSection{}}}
	for _, s := range il.sections {
		section := schema.InfolistSection{
			Title:       s.title,
			Description: s.description,
			Aside:       s.aside,
			Columns:     s.columns,
			Entries:     schema.Entries{},
		}
		for _, e := range s.entries {
			def := e.entryDef()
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
			ce := compiledEntry{name: n.Name, source: source, relation: rel, node: def.build(n)}
			out.entries = append(out.entries, ce)
			section.Entries = append(section.Entries, ce.node)
		}
		out.schema.Sections = append(out.schema.Sections, section)
	}
	return out, nil
}
