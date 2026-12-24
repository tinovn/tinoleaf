package tinoleaf

import (
	"reflect"

	"github.com/tinovn/tinoleaf/go/schema"
)

// Column is a table column: NewTextColumn, NewNumberColumn, NewMoneyColumn, NewBadgeColumn,
// NewToggleColumn or NewDateColumn.
type Column interface {
	columnDef() *columnDef
}

// Field is a form field: NewTextInput, NewTextarea, NewSelect, NewToggle, NewNumberInput, NewMoneyInput,
// NewDatePicker, NewDateTimePicker, NewMultiSelect, NewMultiSelectRelation, NewCheckboxList, NewRadio, or NewTagsInput.
type Field interface {
	fieldDef() *fieldDef
}

// Filter is a table filter: NewSelectFilter, NewTernaryFilter, or NewDateRangeFilter.
type Filter interface {
	filterDef() *filterDef
}

// Entry is a read-only infolist entry: NewTextEntry, NewNumberEntry, NewMoneyEntry, NewBadgeEntry,
// NewBooleanEntry or NewDateEntry.
type Entry interface {
	entryDef() *entryDef
}

// nodeName is what the panel resolved for a column, field or filter when it registered.
type nodeName struct {
	// Name is the key of the node: the row key of a column (category.name through a relationship), the
	// input key of a field, the query key of a filter (filter[name]).
	Name string
	// Label is the label to use when the builder was given none (defaultLabel of the column).
	Label string
	// Description is the row key of a text column's description field, "" for none.
	Description string
	// DisabledWhen is the resolved FieldCondition for a form field, nil for none.
	DisabledWhen *schema.FieldCondition
	// VisibleWhen is the resolved FieldCondition controlling field visibility, nil for none.
	VisibleWhen *schema.FieldCondition
	// SubFields are the compiled schema nodes of a Repeater's sub-fields.
	SubFields schema.Fields
}

// columnDef is what a column builder hands the panel. The builder sets ref (the field pointer it was made
// with), the flags it knows and build; the panel resolves the pointers when it registers and calls build.
type columnDef struct {
	ref                fieldRef
	description        fieldRef // text column only: second line of the cell
	relation           relation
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
	build              func(n nodeName) schema.Column
}

// fieldDef is what a form field builder hands the panel; see columnDef.
type fieldDef struct {
	ref          fieldRef
	name         string // untyped action dialog fields (NewInput*) and virtual fields (NewMultiSelectRelation)
	label        string
	hasLabel     bool
	manyToMany   string // model relation name for NewMultiSelectRelation
	relation     relation
	required     bool
	disabled     bool
	disabledWhen *Condition
	visibleWhen  *Condition
	jsonField    bool
	span         schema.FieldSpan
	// choices are the values of a field with static options, nil otherwise.
	choices []string
	// optionsUsing holds the server-side dynamic choice callback (Select / MultiSelect), nil otherwise.
	optionsUsing *optionsUsingDef
	// dependsOn lists sibling field names whose changes trigger re-fetching optionsUsing choices.
	dependsOn   []string
	validate    func(name string) error
	validateCol func(name string, col column) error
	build       func(n nodeName) schema.Field
	// upload is the disk and folder of a NewFileUpload field, nil for any other field.
	upload *uploadSpec
	// repeater holds the sub-field configuration of a Repeater field, nil for any other field.
	repeater            *repeaterDef
	vnFormat            schema.VNTextFormat
	phoneE164           bool
	keepOnCreateAnother bool
}

type repeaterDef struct {
	fields      []Field
	itemKey     string
	itemLabel   string
	lockField   string
	minItems    *int
	maxItems    int
	hasMaxItems bool
	columns     int
	hasColumns  bool
}

// filterDef is what a filter builder hands the panel; see columnDef.
type filterDef struct {
	ref      fieldRef
	relation relation
	// ternary is true for a yes/no filter on a bool column.
	ternary bool
	// dateRange is true for a YYYY-MM-DD..YYYY-MM-DD calendar date-range filter.
	dateRange bool
	// choices are the values of a select filter with static options, nil otherwise.
	choices     []string
	defaultVal  string
	hasDefault  bool
	defaultFrom string
	defaultTo   string
	minDate     string
	maxDate     string
	build       func(n nodeName) schema.Filter
}

// entryDef is what an infolist entry builder hands the panel; see columnDef.
type entryDef struct {
	ref         fieldRef
	relation    relation
	jsonEntry   bool
	url         *recordURLFunc
	download    bool
	external    linkScope
	validateCol func(name string, col column) error
	build       func(n nodeName) schema.Entry
}

// isDate reports whether a field type is a calendar date (date.Date or *date.Date) rather than an instant.
func isDate(t reflect.Type) bool {
	if t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	return t == dateType
}
