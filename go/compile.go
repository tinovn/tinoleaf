package tinoleaf

import (
	"fmt"
	"reflect"
	"slices"
	"strings"

	"go.laravel.com/db"

	"github.com/tinovn/tinoleaf/go/schema"
)

// compiledRelation is a relationship resolved at Register: the foreign key on this model and the title
// column of the target model.
type compiledRelation struct {
	target modelInfo
	title  column
}

type compiledColumn struct {
	node               schema.Column
	name               string // row key
	source             column // model field shown (the foreign key for a relationship)
	desc               *column
	relation           *compiledRelation
	sortable           bool
	searchable         bool
	limit              int
	hasLimit           bool
	lines              int
	hasLines           bool
	minWidth           int
	hasMinWidth        bool
	url                *recordURLFunc
	download           bool
	external           linkScope
	editable           bool
	editableOptionsSet bool
	editableOptions    []schema.Choice
	summaries          []schema.SummaryKind
	copyable           bool
	mask               maskSpec
}

type compiledFilter struct {
	node        schema.Filter
	name        string
	source      column
	relation    *compiledRelation
	ternary     bool
	dateRange   bool
	choices     []string
	defaultVal  string
	hasDefault  bool
	defaultFrom string
	defaultTo   string
	rawMinDate  string
	rawMaxDate  string
	minDate     *civilDate
	maxDate     *civilDate
}

type compiledField struct {
	node                 schema.Field
	name                 string
	label                string
	source               column
	manyToMany           string
	joinIndex            []int // field path of the belongs_to_many relationship manyToMany names, on the form's model
	relation             *compiledRelation
	required             bool
	disabled             bool
	disabledWhen         *schema.FieldCondition
	conditionNonFinite   bool
	visibleWhen          *schema.FieldCondition
	visibleCondNonFinite bool
	jsonField            bool
	span                 schema.FieldSpan
	choices              []string
	optionsUsing         *optionsUsingDef
	dependsOn            []string
	validate             func(name string) error
	upload               *uploadSpec
	repeater             *compiledRepeater
	vnFormat             schema.VNTextFormat
	phoneE164            bool
	keepOnCreateAnother  bool
}

type compiledRepeater struct {
	fields      []compiledField
	itemKey     string
	itemLabel   string
	lockField   string
	minItems    *int
	maxItems    int
	hasMaxItems bool
	columns     int
	hasColumns  bool
}

type compiledTable struct {
	schema                schema.Table
	columns               []compiledColumn
	filters               []compiledFilter
	advancedFilters       []compiledAdvancedFilter
	explicitAdvancedNames []string
	customRowActions      []*compiledAction
	customBulkActions     []*compiledAction
	headerActions         []*compiledAction
	sort                  *column // default sort column, nil: newest key first
	sortDesc              bool
	reorder               *column           // integer position column when Reorderable is set
	beforeReorder         *beforeReorderDef // optional hook before saving new order
	emptyAction           *schema.EmptyStateAction
	csvExport             *compiledCSVExport
	csvImport             *compiledCSVImport
	customizable          bool
	defaultDensity        schema.TableDensity
	defaultHidden         []string
	lockedColumns         []string
	tabs                  []compiledTableTab
	defaultTabExplicit    bool
	savedViews            bool
}

func (ct *compiledTable) hasBadgeTabs() bool {
	return ct != nil && slices.ContainsFunc(ct.tabs, func(t compiledTableTab) bool { return t.schema.Badge })
}

func (ct *compiledTable) resolvedLockedColumns() []string {
	if len(ct.lockedColumns) > 0 {
		return slices.Clone(ct.lockedColumns)
	}
	for _, cc := range ct.columns {
		if _, isImage := cc.node.(schema.ImageColumn); !isImage {
			return []string{cc.name}
		}
	}
	if len(ct.columns) > 0 {
		return []string{ct.columns[0].name}
	}
	return nil
}

func (ct *compiledTable) declaredColumnNames() []string {
	names := make([]string, 0, len(ct.columns))
	for _, cc := range ct.columns {
		names = append(names, cc.name)
	}
	return names
}

func (ct *compiledTable) buildCustomizableSpec(persisted bool) *schema.TableCustomizableSpec {
	if !ct.customizable {
		return nil
	}
	density := ct.defaultDensity
	if density == "" {
		density = schema.TableDensityDefault
	}
	return &schema.TableCustomizableSpec{
		Persisted:            persisted,
		LockedColumns:        ct.resolvedLockedColumns(),
		DefaultHiddenColumns: slices.Clone(ct.defaultHidden),
		DefaultDensity:       density,
	}
}

type compiledSectionMeta struct {
	hasColumns         bool
	fieldsetHasColumns []bool
}

type compiledForm struct {
	schema       schema.Form
	fields       []compiledField
	hasColumns   bool
	sectionsMeta []compiledSectionMeta
	tabsMeta     [][]compiledSectionMeta
}

type compiledEntry struct {
	node      schema.Entry
	name      string // infolist data key (customer.name through a relationship)
	source    column // model field shown (the foreign key for a relationship)
	relation  *compiledRelation
	jsonEntry bool
	url       *recordURLFunc
	download  bool
	external  linkScope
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

// joinField finds the belongs_to_many relationship named relation on the model of r (go.laravel.com/model
// names it db.ColumnName of the field): its field path, read after model.Load. It must hold the related
// model of the field.
func (r resolver) joinField(relation, name string, rel *compiledRelation) ([]int, error) {
	t := r.proto.Elem().Type()
	for _, sf := range reflect.VisibleFields(t) {
		kind, _, _ := strings.Cut(sf.Tag.Get("model"), ",")
		if kind != "belongs_to_many" || db.ColumnName(sf.Name) != relation {
			continue
		}
		elem := sf.Type
		if elem.Kind() == reflect.Slice {
			elem = elem.Elem()
		}
		if elem.Kind() == reflect.Pointer {
			elem = elem.Elem()
		}
		if rel == nil || elem != rel.target.Type {
			return nil, fmt.Errorf("%s: field `%s` reads the belongs_to_many relationship %s.%s, which holds %s, not the model of its title.", r.where, name, t.Name(), sf.Name, elem)
		}
		return sf.Index, nil
	}
	return nil, fmt.Errorf("%s: field `%s` names the relationship %q, but %s has no belongs_to_many field of that name. Tag one, such as Tags []Tag `model:\"belongs_to_many\"` for \"tags\".", r.where, name, relation, t.Name())
}

func compileTable(t *Table, r resolver) (*compiledTable, error) {
	var emptyState *schema.EmptyState
	if t.emptyState != nil {
		es := *t.emptyState
		if t.emptyAction != nil {
			ea := *t.emptyAction
			es.Action = &ea
		}
		emptyState = &es
	}
	var emptyAction *schema.EmptyStateAction
	if t.emptyAction != nil {
		ea := *t.emptyAction
		emptyAction = &ea
	}
	out := &compiledTable{
		schema: schema.Table{
			Columns:    []schema.Column{},
			PerPage:    t.perPage,
			EmptyState: emptyState,
			QuickView:  t.quickView,
		},
		emptyAction: emptyAction,
	}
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
		cc := compiledColumn{
			name:               n.Name,
			source:             source,
			relation:           rel,
			sortable:           def.sortable,
			searchable:         def.searchable,
			limit:              def.limit,
			hasLimit:           def.hasLimit,
			lines:              def.lines,
			hasLines:           def.hasLines,
			minWidth:           def.minWidth,
			hasMinWidth:        def.hasMinWidth,
			url:                def.url,
			download:           def.download,
			external:           def.external,
			editable:           def.editable,
			editableOptionsSet: def.editableOptionsSet,
			editableOptions:    slices.Clone(def.editableOptions),
			summaries:          slices.Clone(def.summaries),
			copyable:           def.copyable,
			mask:               def.mask,
		}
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
		var minBound, maxBound *civilDate
		if def.minDate != "" {
			if d, ok := parseISODateStrict(def.minDate); ok {
				minBound = &d
			}
		}
		if def.maxDate != "" {
			if d, ok := parseISODateStrict(def.maxDate); ok {
				maxBound = &d
			}
		}
		cf := compiledFilter{
			name:        n.Name,
			source:      source,
			relation:    rel,
			ternary:     def.ternary,
			dateRange:   def.dateRange,
			choices:     def.choices,
			defaultVal:  def.defaultVal,
			hasDefault:  def.hasDefault,
			defaultFrom: def.defaultFrom,
			defaultTo:   def.defaultTo,
			rawMinDate:  def.minDate,
			rawMaxDate:  def.maxDate,
			minDate:     minBound,
			maxDate:     maxBound,
			node:        def.build(n),
		}
		out.filters = append(out.filters, cf)
		out.schema.Filters = append(out.schema.Filters, cf.node)
	}
	advFilters, explicitAdvNames, err := compileAdvancedFilters(t, r, out.columns, out.filters)
	if err != nil {
		return nil, err
	}
	out.advancedFilters = advFilters
	out.explicitAdvancedNames = explicitAdvNames
	if len(advFilters) > 0 {
		specs := make([]schema.FilterFieldSpec, len(advFilters))
		for i, af := range advFilters {
			specs[i] = af.schema
		}
		out.schema.AdvancedFilters = specs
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
		sortColName := sort.Name
		for _, cc := range out.columns {
			if cc.relation != nil && cc.sortable && cc.source.Name == sort.Name {
				sortColName = cc.name
				break
			}
		}
		out.schema.DefaultSort = &schema.Sort{Column: sortColName, Direction: direction}
	}
	if t.reorderField.valid() {
		col, err := r.field(t.reorderField)
		if err != nil {
			return nil, err
		}
		out.reorder = &col
		out.schema.Reorderable = true
	}
	out.beforeReorder = t.beforeReorder
	out.customizable = t.customizable
	out.defaultDensity = t.defaultDensity
	if out.customizable && out.defaultDensity == "" {
		out.defaultDensity = schema.TableDensityDefault
	}
	out.defaultHidden = slices.Clone(t.defaultHidden)
	out.lockedColumns = slices.Clone(t.lockedColumns)
	out.schema.Customizable = out.buildCustomizableSpec(false)
	out.savedViews = t.savedViews
	if len(t.tabs) > 0 {
		out.tabs = make([]compiledTableTab, len(t.tabs))
		tabSpecs := make([]schema.TableTabSpec, len(t.tabs))
		for i, tab := range t.tabs {
			if tab == nil {
				out.tabs[i] = compiledTableTab{nilEntry: true}
				continue
			}
			ctab := tab.tableTabDef()
			out.tabs[i] = ctab
			tabSpecs[i] = ctab.schema
		}
		out.schema.Tabs = tabSpecs
	}
	if t.defaultTab != "" {
		out.defaultTabExplicit = true
		out.schema.DefaultTab = t.defaultTab
	} else if len(out.tabs) > 0 && !out.tabs[0].nilEntry {
		out.schema.DefaultTab = out.tabs[0].schema.Slug
	}
	if t.csvExport != nil {
		ce, err := compileCSVExport(t.csvExport, r)
		if err != nil {
			return nil, err
		}
		out.csvExport = ce
	}
	if t.csvImport != nil {
		ci, err := compileCSVImport(t.csvImport, r)
		if err != nil {
			return nil, err
		}
		out.csvImport = ci
	}
	return out, nil
}

func compileForm(f *Form, r resolver) (*compiledForm, error) {
	out := &compiledForm{
		schema: schema.Form{
			Columns:           f.columns,
			Sections:          []schema.Section{},
			NoUnsavedWarning:  f.noUnsavedWarning,
			NoFloatingSaveBar: f.noFloatingSaveBar,
		},
		hasColumns: f.hasColumns,
	}
	for i, s := range f.sections {
		section, meta, err := compileFormSection(s, r, &out.fields)
		if err != nil {
			return nil, fmt.Errorf("%s section %d: %w", r.where, i+1, err)
		}
		out.schema.Sections = append(out.schema.Sections, section)
		out.sectionsMeta = append(out.sectionsMeta, meta)
	}
	for i, t := range f.tabs {
		if t == nil {
			return nil, fmt.Errorf("%s: nil tab at index %d", r.where, i+1)
		}
		tab := schema.FormTab{
			ID:       t.id,
			Label:    t.label,
			Icon:     t.icon,
			Sections: []schema.Section{},
		}
		var secMetas []compiledSectionMeta
		for j, s := range t.sections {
			section, meta, err := compileFormSection(s, r, &out.fields)
			if err != nil {
				return nil, fmt.Errorf("%s tab %q section %d: %w", r.where, t.id, j+1, err)
			}
			tab.Sections = append(tab.Sections, section)
			secMetas = append(secMetas, meta)
		}
		out.schema.Tabs = append(out.schema.Tabs, tab)
		out.tabsMeta = append(out.tabsMeta, secMetas)
	}
	return out, nil
}

func compileFormField(fl Field, r resolver) (compiledField, error) {
	if fl == nil {
		return compiledField{}, fmt.Errorf("nil form field")
	}
	def := fl.fieldDef()
	var source column
	var n nodeName
	if def.ref.valid() {
		if !r.proto.IsValid() {
			return compiledField{}, fmt.Errorf("%s: repeater sub-fields must use untyped constructors (e.g. NewInputText, NewUntypedRepeater), not model field pointers", r.where)
		}
		var err error
		source, err = r.field(def.ref)
		if err != nil {
			return compiledField{}, err
		}
		n = nodeName{Name: source.Name, Label: defaultLabel(source.Name)}
	} else {
		if r.proto.IsValid() && def.repeater != nil {
			return compiledField{}, fmt.Errorf("%s: top-level repeater `%s` must bind to a JSON model column via NewRepeater(&m.Field); use NewUntypedRepeater only inside a parent Repeater", r.where, def.name)
		}
		n = nodeName{Name: def.name, Label: defaultLabel(def.name)}
	}
	rel, err := r.relation(def.relation, column{Name: n.Name})
	if err != nil {
		return compiledField{}, err
	}
	var joinIndex []int
	if def.manyToMany != "" && r.proto.IsValid() {
		if joinIndex, err = r.joinField(def.manyToMany, n.Name, rel); err != nil {
			return compiledField{}, err
		}
	}
	if def.validateCol != nil && def.ref.valid() {
		if err := def.validateCol(n.Name, source); err != nil {
			return compiledField{}, fmt.Errorf("%s: %w", r.where, err)
		}
	}
	disabledWhen, conditionNonFinite, err := resolveCondition(def.disabledWhen, r, r.proto.IsValid())
	if err != nil {
		return compiledField{}, err
	}
	n.DisabledWhen = disabledWhen
	visibleWhen, visibleCondNonFinite, err := resolveCondition(def.visibleWhen, r, r.proto.IsValid())
	if err != nil {
		return compiledField{}, err
	}
	n.VisibleWhen = visibleWhen
	var compiledRep *compiledRepeater
	if def.repeater != nil {
		subRes := resolver{where: fmt.Sprintf("%s repeater `%s`", r.where, n.Name)}
		subFields := make([]compiledField, 0, len(def.repeater.fields))
		subNodes := make(schema.Fields, 0, len(def.repeater.fields))
		for _, sub := range def.repeater.fields {
			sf, err := compileFormField(sub, subRes)
			if err != nil {
				return compiledField{}, err
			}
			subFields = append(subFields, sf)
			subNodes = append(subNodes, sf.node)
		}
		n.SubFields = subNodes
		var minPtr *int
		if def.repeater.minItems != nil {
			v := *def.repeater.minItems
			minPtr = &v
		}
		compiledRep = &compiledRepeater{
			fields:      subFields,
			itemKey:     def.repeater.itemKey,
			itemLabel:   def.repeater.itemLabel,
			lockField:   def.repeater.lockField,
			minItems:    minPtr,
			maxItems:    def.repeater.maxItems,
			hasMaxItems: def.repeater.hasMaxItems,
			columns:     def.repeater.columns,
			hasColumns:  def.repeater.hasColumns,
		}
	}
	return compiledField{
		name:                 n.Name,
		label:                resolveLabel(def.label, def.hasLabel, n.Label),
		source:               source,
		manyToMany:           def.manyToMany,
		joinIndex:            joinIndex,
		relation:             rel,
		required:             def.required,
		disabled:             def.disabled,
		disabledWhen:         disabledWhen,
		conditionNonFinite:   conditionNonFinite,
		visibleWhen:          visibleWhen,
		visibleCondNonFinite: visibleCondNonFinite,
		jsonField:            def.jsonField,
		span:                 def.span,
		choices:              def.choices,
		optionsUsing:         def.optionsUsing,
		dependsOn:            def.dependsOn,
		validate:             def.validate,
		upload:               def.upload,
		repeater:             compiledRep,
		vnFormat:             def.vnFormat,
		phoneE164:            def.phoneE164,
		keepOnCreateAnother:  def.keepOnCreateAnother,
		node:                 def.build(n),
	}, nil
}

func compileFormSection(s *Section, r resolver, flatFields *[]compiledField) (schema.Section, compiledSectionMeta, error) {
	if s == nil {
		return schema.Section{}, compiledSectionMeta{}, fmt.Errorf("nil section")
	}
	hasFieldset := false
	for _, item := range s.items {
		if item.fieldset != nil {
			hasFieldset = true
			break
		}
	}
	section := schema.Section{
		Title:       s.title,
		Description: s.description,
		Aside:       s.aside,
		Columns:     s.columns,
		Fields:      schema.Fields{},
	}
	meta := compiledSectionMeta{hasColumns: s.hasColumns}
	for _, item := range s.items {
		if item.fieldset != nil {
			fs := schema.Fieldset{
				Title:   item.fieldset.title,
				Columns: item.fieldset.columns,
				Fields:  schema.Fields{},
			}
			for _, fl := range item.fieldset.fields {
				cf, err := compileFormField(fl, r)
				if err != nil {
					return schema.Section{}, compiledSectionMeta{}, err
				}
				*flatFields = append(*flatFields, cf)
				fs.Fields = append(fs.Fields, cf.node)
			}
			section.Items = append(section.Items, fs)
			meta.fieldsetHasColumns = append(meta.fieldsetHasColumns, item.fieldset.hasColumns)
			continue
		}
		cf, err := compileFormField(item.field, r)
		if err != nil {
			return schema.Section{}, compiledSectionMeta{}, err
		}
		*flatFields = append(*flatFields, cf)
		if hasFieldset {
			section.Items = append(section.Items, cf.node)
		} else {
			section.Fields = append(section.Fields, cf.node)
		}
	}
	return section, meta, nil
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
			if def.validateCol != nil {
				if err := def.validateCol(source.Name, source); err != nil {
					return nil, fmt.Errorf("%s: %w", r.where, err)
				}
			}
			rel, err := r.relation(def.relation, source)
			if err != nil {
				return nil, err
			}
			n := nodeName{Name: source.Name, Label: defaultLabel(source.Name)}
			if rel != nil {
				n.Name = relationKey(source.Name, rel.title.Name)
			}
			ce := compiledEntry{name: n.Name, source: source, relation: rel, jsonEntry: def.jsonEntry, url: def.url, download: def.download, external: def.external, node: def.build(n)}
			out.entries = append(out.entries, ce)
			section.Entries = append(section.Entries, ce.node)
		}
		out.schema.Sections = append(out.schema.Sections, section)
	}
	return out, nil
}

// resolveEditableColumns enriches every .Editable() column's schema node with required, min, max,
// step, max_length, and static options derived from the matching field in cf.
func (ct *compiledTable) resolveEditableColumns(cf *compiledForm) {
	if ct == nil || cf == nil {
		return
	}
	for i := range ct.columns {
		cc := &ct.columns[i]
		if !cc.editable {
			continue
		}
		var field *compiledField
		for j := range cf.fields {
			if cf.fields[j].name == cc.name {
				field = &cf.fields[j]
				break
			}
		}
		if field == nil {
			continue
		}
		spec := buildEditableCellSpec(cc, field)
		if spec == nil {
			continue
		}
		cc.node = withColumnEditable(cc.node, spec)
		if i < len(ct.schema.Columns) {
			ct.schema.Columns[i] = withColumnEditable(ct.schema.Columns[i], cloneEditableCellSpec(spec))
		}
	}
}

// stripEditableColumns removes inline cell editing metadata when a resource table is inherited by a
// relation manager without a custom .Table(..).
func (ct *compiledTable) stripEditableColumns() {
	if ct == nil {
		return
	}
	for i := range ct.columns {
		ct.columns[i].editable = false
		ct.columns[i].editableOptionsSet = false
		ct.columns[i].editableOptions = nil
		ct.columns[i].node = withColumnEditable(ct.columns[i].node, nil)
	}
	for i := range ct.schema.Columns {
		ct.schema.Columns[i] = withColumnEditable(ct.schema.Columns[i], nil)
	}
}

// stripShortcuts removes preset tabs, saved_views, and quick_view when a resource table is inherited by a
// relation manager without a custom .Table(..).
func (ct *compiledTable) stripShortcuts() {
	if ct == nil {
		return
	}
	ct.tabs = nil
	ct.defaultTabExplicit = false
	ct.savedViews = false
	ct.schema.Tabs = nil
	ct.schema.DefaultTab = ""
	ct.schema.SavedViews = nil
	ct.schema.QuickView = false
}

func buildEditableCellSpec(cc *compiledColumn, field *compiledField) *schema.EditableCellSpec {
	switch cc.node.(type) {
	case schema.TextColumn:
		switch fn := field.node.(type) {
		case schema.TextField:
			return &schema.EditableCellSpec{
				Kind:      schema.EditableCellText,
				Required:  field.required,
				MaxLength: fn.MaxLength,
			}
		case schema.TextareaField:
			return &schema.EditableCellSpec{
				Kind:      schema.EditableCellText,
				Required:  field.required,
				MaxLength: fn.MaxLength,
			}
		}
	case schema.NumberColumn:
		if fn, ok := field.node.(schema.NumberField); ok {
			return &schema.EditableCellSpec{
				Kind:     schema.EditableCellNumber,
				Required: field.required,
				Min:      cloneFloat64Ptr(fn.Min),
				Max:      cloneFloat64Ptr(fn.Max),
				Step:     cloneFloat64Ptr(fn.Step),
			}
		}
	case schema.MoneyColumn:
		if fn, ok := field.node.(schema.MoneyField); ok {
			var minPtr, maxPtr *float64
			if fn.Min != nil {
				v := float64(*fn.Min)
				minPtr = &v
			}
			if fn.Max != nil {
				v := float64(*fn.Max)
				maxPtr = &v
			}
			return &schema.EditableCellSpec{
				Kind:     schema.EditableCellMoney,
				Required: field.required,
				Min:      minPtr,
				Max:      maxPtr,
			}
		}
	case schema.ToggleColumn:
		if _, ok := field.node.(schema.ToggleField); ok {
			return &schema.EditableCellSpec{Kind: schema.EditableCellToggle, Required: field.required}
		}
	case schema.BadgeColumn:
		switch fn := field.node.(type) {
		case schema.SelectField:
			var opts []schema.Choice
			if cc.editableOptionsSet {
				opts = slices.Clone(cc.editableOptions)
			} else {
				opts = slices.Clone(fn.Options)
			}
			return &schema.EditableCellSpec{
				Kind:     schema.EditableCellSelect,
				Required: field.required,
				Options:  opts,
			}
		case schema.RadioField:
			var opts []schema.Choice
			if cc.editableOptionsSet {
				opts = slices.Clone(cc.editableOptions)
			} else {
				opts = make([]schema.Choice, len(fn.Options))
				for i, opt := range fn.Options {
					opts[i] = schema.Choice{Value: opt.Value, Label: opt.Label}
				}
			}
			return &schema.EditableCellSpec{
				Kind:     schema.EditableCellSelect,
				Required: field.required,
				Options:  opts,
			}
		}
	}
	return nil
}

func withColumnEditable(col schema.Column, spec *schema.EditableCellSpec) schema.Column {
	switch c := col.(type) {
	case schema.TextColumn:
		c.Editable = spec
		return c
	case schema.NumberColumn:
		c.Editable = spec
		return c
	case schema.MoneyColumn:
		c.Editable = spec
		return c
	case schema.BadgeColumn:
		c.Editable = spec
		return c
	case schema.ToggleColumn:
		c.Editable = spec
		return c
	default:
		return col
	}
}

func cloneEditableCellSpec(spec *schema.EditableCellSpec) *schema.EditableCellSpec {
	if spec == nil {
		return nil
	}
	cp := *spec
	cp.Min = cloneFloat64Ptr(spec.Min)
	cp.Max = cloneFloat64Ptr(spec.Max)
	cp.Step = cloneFloat64Ptr(spec.Step)
	cp.Options = slices.Clone(spec.Options)
	return &cp
}

func columnEditableSpec(col schema.Column) *schema.EditableCellSpec {
	switch c := col.(type) {
	case schema.TextColumn:
		return c.Editable
	case schema.NumberColumn:
		return c.Editable
	case schema.MoneyColumn:
		return c.Editable
	case schema.BadgeColumn:
		return c.Editable
	case schema.ToggleColumn:
		return c.Editable
	default:
		return nil
	}
}
