package tinoleaf

import (
	"fmt"
	"reflect"
	"strings"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/schema"
)

// RelationOf is a related-records manager declared on Resource[M, U].Relations and rendered below
// the resource's edit and view pages. Build one with NewHasMany or NewBelongsToMany.
//
// The HTTP side (_relations, ChildResource.Query(user) narrowed to the parent) is in http_relations.go.
type RelationOf[M any, U auth.Authenticatable] interface {
	compileRelation(parentWhere string) (*compiledRelationManager, error)
	relationMarker(M, U)
}

// compiledRelationManager is a checked, type-erased relation manager stored on resourceMeta.
// The coordinator reads these fields when serving _schema (filtering by child CanViewAny and
// computing RelationCan) and /_relations/{resource}/{key}/{relation}/... endpoints.
type compiledRelationManager struct {
	name             string
	kind             schema.RelationKind
	title            string
	icon             schema.Icon
	allowOnView      bool
	hiddenOnEdit     bool
	hasEmptyAction   bool
	emptyActionLabel string
	emptyActionURL   *recordURLFunc
	childSlug        string
	childModel       reflect.Type
	childMeta        schema.ResourceMeta
	foreignKey       *column   // non-nil for has_many
	relationName     string    // non-empty for belongs_to_many
	joinIndex        []int     // belongs_to_many: the relationship field of the parent model
	target           modelInfo // belongs_to_many: the child model, whose keys the parent's field holds
	titleColumn      *column   // non-nil for belongs_to_many
	table            *compiledTable
	form             *compiledForm // optional, has_many only
}

// schema builds the wire schema.RelationManager object with caller-computed permissions can.
func (r *compiledRelationManager) schema(can schema.RelationCan) schema.RelationManager {
	out := schema.RelationManager{
		Name:     r.name,
		Kind:     r.kind,
		Title:    r.title,
		Resource: r.childMeta,
		Icon:     r.icon,
		Can:      can,
		Table:    r.table.schema,
	}
	if r.form != nil {
		f := r.form.schema
		out.Form = &f
	}
	return out
}

// HasManyRelation declares a has_many relation manager linking parent model M to child records of C
// through a foreign-key column on C.
type HasManyRelation[M any, C any, U auth.Authenticatable] struct {
	name             string
	child            *Resource[C, U]
	foreignKey       func(c *C) any
	title            string
	hasTitle         bool
	icon             schema.Icon
	hasIcon          bool
	tableFn          func(c *C) *Table
	formFn           func(c *C) *Form
	allowOnView      bool
	hiddenOnEdit     bool
	hasEmptyAction   bool
	emptyActionLabel string
	emptyActionURL   *recordURLFunc
}

// NewHasMany declares a has_many relation manager named name (URL slug) targeting child, linked by
// foreignKey (returning a pointer to the foreign-key field on C, such as
// func(o *Order) any { return &o.CustomerID }).
//
// By default the heading is child.PluralLabel, the icon is child.Icon, the table falls back to
// child.Table, and the modal form is omitted until Form(..) is configured.
func NewHasMany[M any, C any, U auth.Authenticatable](
	name string,
	child *Resource[C, U],
	foreignKey func(c *C) any,
) *HasManyRelation[M, C, U] {
	return &HasManyRelation[M, C, U]{
		name:       name,
		child:      child,
		foreignKey: foreignKey,
	}
}

// Title sets the heading shown on the relation card or tab. Defaults to child.PluralLabel.
func (r *HasManyRelation[M, C, U]) Title(title string) *HasManyRelation[M, C, U] {
	r.title = title
	r.hasTitle = true
	return r
}

// Icon sets the two-tone icon beside the relation title. Defaults to child.Icon.
func (r *HasManyRelation[M, C, U]) Icon(icon schema.Icon) *HasManyRelation[M, C, U] {
	r.icon = icon
	r.hasIcon = true
	return r
}

// Table customizes the columns, filters, actions, sort, and page size shown inside this relation.
// When omitted, the child resource's own Table is used.
func (r *HasManyRelation[M, C, U]) Table(fn func(p *C) *Table) *HasManyRelation[M, C, U] {
	r.tableFn = fn
	return r
}

// Form configures the modal create/edit form for child records inside this relation.
// Must not include the parent foreign-key column: the server binds it to the parent record.
func (r *HasManyRelation[M, C, U]) Form(fn func(p *C) *Form) *HasManyRelation[M, C, U] {
	r.formFn = fn
	return r
}

// AllowOnView keeps create/edit/delete enabled when rendered on the parent resource's read-only
// view page. Off by default.
func (r *HasManyRelation[M, C, U]) AllowOnView() *HasManyRelation[M, C, U] {
	r.allowOnView = true
	return r
}

// HiddenOnEdit omits this relation from the parent resource's edit page while keeping it on the
// view page and keeping all _relations endpoints unchanged. Requires the parent resource to declare
// an Infolist.
func (r *HasManyRelation[M, C, U]) HiddenOnEdit() *HasManyRelation[M, C, U] {
	r.hiddenOnEdit = true
	return r
}

// EmptyAction attaches a primary link button to this relation table's empty state with a URL computed
// from the loaded parent record (returning "" omits the button, overriding any static Table.EmptyAction).
// Requires EmptyState(..) on the relation's table.
func (r *HasManyRelation[M, C, U]) EmptyAction(label string, fn func(*M) string) *HasManyRelation[M, C, U] {
	r.hasEmptyAction = true
	r.emptyActionLabel = label
	r.emptyActionURL = makeRecordURL(fn)
	return r
}

func (r *HasManyRelation[M, C, U]) relationMarker(M, U) {}

func (r *HasManyRelation[M, C, U]) compileRelation(parentWhere string) (*compiledRelationManager, error) {
	where := fmt.Sprintf("%s relation `%s`", parentWhere, r.name)
	if r.child == nil {
		return nil, fmt.Errorf("%s: child resource is nil. Pass the child resource pointer (for example &OrderResource) to NewHasMany.", where)
	}
	if r.foreignKey == nil {
		return nil, fmt.Errorf("%s: foreign key selector is nil. Pass func(c *Child) any { return &c.ParentID } to NewHasMany.", where)
	}
	proto := new(C)
	protoVal := reflect.ValueOf(proto)
	fkPtr := r.foreignKey(proto)
	fkVal := reflect.ValueOf(fkPtr)
	if !fkVal.IsValid() || fkVal.Kind() != reflect.Pointer || fkVal.IsNil() {
		return nil, fmt.Errorf("%s: foreign key selector must return a non-nil pointer to a field on %s (for example &c.ParentID), got %T.", where, reflect.TypeFor[C](), fkPtr)
	}
	fkCol, err := (fieldRef{ptr: fkVal}).resolve(protoVal)
	if err != nil {
		return nil, fmt.Errorf("%s foreign key: %w", where, err)
	}

	childResolver := resolver{proto: protoVal, where: where + " table"}
	table, err := resolveRelationTable(where, r.child, proto, r.tableFn, childResolver)
	if err != nil {
		return nil, err
	}

	var form *compiledForm
	if r.formFn != nil {
		rawForm := r.formFn(proto)
		if rawForm == nil {
			return nil, fmt.Errorf("%s: Form(..) returned nil. Return tinoleaf.NewForm().Field(..) or omit .Form(..).", where)
		}
		form, err = compileForm(rawForm, resolver{proto: protoVal, where: where + " form"})
		if err != nil {
			return nil, err
		}
	}

	title := defaultRelationTitle(r.child)
	if r.hasTitle {
		title = r.title
	}
	icon := r.child.Icon
	if r.hasIcon {
		icon = r.icon
	}

	return &compiledRelationManager{
		name:             r.name,
		kind:             schema.RelationKindHasMany,
		title:            title,
		icon:             icon,
		allowOnView:      r.allowOnView,
		hiddenOnEdit:     r.hiddenOnEdit,
		hasEmptyAction:   r.hasEmptyAction,
		emptyActionLabel: r.emptyActionLabel,
		emptyActionURL:   r.emptyActionURL,
		childSlug:        r.child.Slug,
		childModel:       reflect.TypeFor[C](),
		childMeta:        relationChildMeta(r.child),
		foreignKey:       &fkCol,
		table:            table,
		form:             form,
	}, nil
}

// BelongsToManyRelation declares a belongs_to_many relation manager linking parent model M to
// related records of C through a pivot relation, supporting attach and detach.
type BelongsToManyRelation[M any, C any, U auth.Authenticatable] struct {
	name             string
	relation         string
	child            *Resource[C, U]
	titleField       func(proto reflect.Value) fieldRef
	title            string
	hasTitle         bool
	icon             schema.Icon
	hasIcon          bool
	tableFn          func(c *C) *Table
	allowOnView      bool
	hiddenOnEdit     bool
	hasEmptyAction   bool
	emptyActionLabel string
	emptyActionURL   *recordURLFunc
}

// NewBelongsToMany declares a belongs_to_many relation manager named name (URL slug), backed by
// the pivot relation name on M (such as "tags"), targeting child and searching attach candidates
// by title (such as func(t *Tag) *string { return &t.Name }).
func NewBelongsToMany[M any, C any, U auth.Authenticatable, V any](
	name string,
	relation string,
	child *Resource[C, U],
	title func(c *C) *V,
) *BelongsToManyRelation[M, C, U] {
	var titleField func(proto reflect.Value) fieldRef
	if title != nil {
		titleField = func(proto reflect.Value) fieldRef {
			ptr := title(proto.Interface().(*C))
			if ptr == nil {
				return fieldRef{}
			}
			return refOf(ptr)
		}
	}
	return &BelongsToManyRelation[M, C, U]{
		name:       name,
		relation:   relation,
		child:      child,
		titleField: titleField,
	}
}

// Title sets the heading shown on the relation card or tab. Defaults to child.PluralLabel.
func (r *BelongsToManyRelation[M, C, U]) Title(title string) *BelongsToManyRelation[M, C, U] {
	r.title = title
	r.hasTitle = true
	return r
}

// Icon sets the two-tone icon beside the relation title. Defaults to child.Icon.
func (r *BelongsToManyRelation[M, C, U]) Icon(icon schema.Icon) *BelongsToManyRelation[M, C, U] {
	r.icon = icon
	r.hasIcon = true
	return r
}

// Table customizes the columns, filters, actions, sort, and page size shown inside this relation.
// When omitted, the child resource's own Table is used.
func (r *BelongsToManyRelation[M, C, U]) Table(fn func(p *C) *Table) *BelongsToManyRelation[M, C, U] {
	r.tableFn = fn
	return r
}

// AllowOnView keeps attach/detach enabled when rendered on the parent resource's read-only view
// page. Off by default.
func (r *BelongsToManyRelation[M, C, U]) AllowOnView() *BelongsToManyRelation[M, C, U] {
	r.allowOnView = true
	return r
}

// HiddenOnEdit omits this relation from the parent resource's edit page while keeping it on the
// view page and keeping all _relations endpoints unchanged. Requires the parent resource to declare
// an Infolist.
func (r *BelongsToManyRelation[M, C, U]) HiddenOnEdit() *BelongsToManyRelation[M, C, U] {
	r.hiddenOnEdit = true
	return r
}

// EmptyAction attaches a primary link button to this relation table's empty state with a URL computed
// from the loaded parent record (returning "" omits the button, overriding any static Table.EmptyAction).
// Requires EmptyState(..) on the relation's table.
func (r *BelongsToManyRelation[M, C, U]) EmptyAction(label string, fn func(*M) string) *BelongsToManyRelation[M, C, U] {
	r.hasEmptyAction = true
	r.emptyActionLabel = label
	r.emptyActionURL = makeRecordURL(fn)
	return r
}

func (r *BelongsToManyRelation[M, C, U]) relationMarker(M, U) {}

func (r *BelongsToManyRelation[M, C, U]) compileRelation(parentWhere string) (*compiledRelationManager, error) {
	where := fmt.Sprintf("%s relation `%s`", parentWhere, r.name)
	if r.child == nil {
		return nil, fmt.Errorf("%s: child resource is nil. Pass the child resource pointer (for example &TagResource) to NewBelongsToMany.", where)
	}
	if strings.TrimSpace(r.relation) == "" {
		return nil, fmt.Errorf("%s: pivot relation name cannot be empty. Pass the model relation name (such as \"tags\") to NewBelongsToMany.", where)
	}
	if r.titleField == nil {
		return nil, fmt.Errorf("%s: title column selector is nil. Pass func(t *Child) *string { return &t.Name } to NewBelongsToMany.", where)
	}
	proto := new(C)
	protoVal := reflect.ValueOf(proto)
	titleCol, err := r.titleField(protoVal).resolve(protoVal)
	if err != nil {
		return nil, fmt.Errorf("%s title column: %w", where, err)
	}
	target, err := modelInfoOf(reflect.TypeFor[C]())
	if err != nil {
		return nil, fmt.Errorf("%s: %w", where, err)
	}
	joinIndex, err := resolver{proto: reflect.ValueOf(new(M)), where: where}.joinField(r.relation, r.name, &compiledRelation{target: target})
	if err != nil {
		return nil, err
	}

	childResolver := resolver{proto: protoVal, where: where + " table"}
	table, err := resolveRelationTable(where, r.child, proto, r.tableFn, childResolver)
	if err != nil {
		return nil, err
	}
	// belongs_to_many does not support _reorder; strip inherited reorder settings.
	table.reorder = nil
	table.beforeReorder = nil
	table.schema.Reorderable = false

	title := defaultRelationTitle(r.child)
	if r.hasTitle {
		title = r.title
	}
	icon := r.child.Icon
	if r.hasIcon {
		icon = r.icon
	}

	return &compiledRelationManager{
		name:             r.name,
		kind:             schema.RelationKindBelongsToMany,
		title:            title,
		icon:             icon,
		allowOnView:      r.allowOnView,
		hiddenOnEdit:     r.hiddenOnEdit,
		hasEmptyAction:   r.hasEmptyAction,
		emptyActionLabel: r.emptyActionLabel,
		emptyActionURL:   r.emptyActionURL,
		childSlug:        r.child.Slug,
		childModel:       reflect.TypeFor[C](),
		childMeta:        relationChildMeta(r.child),
		relationName:     r.relation,
		joinIndex:        joinIndex,
		target:           target,
		titleColumn:      &titleCol,
		table:            table,
	}, nil
}

func resolveRelationTable[C any, U auth.Authenticatable](
	where string,
	child *Resource[C, U],
	proto *C,
	override func(c *C) *Table,
	r resolver,
) (*compiledTable, error) {
	var rawTable *Table
	if override != nil {
		rawTable = override(proto)
		if rawTable == nil {
			return nil, fmt.Errorf("%s: Table(..) returned nil. Return tinoleaf.NewTable().Column(..) or omit .Table(..).", where)
		}
	} else {
		if child.Table == nil {
			return nil, fmt.Errorf("%s: child resource `%s` has no Table and relation has no .Table(..). Set Table on `%s` or on the relation.", where, child.Slug, child.Slug)
		}
		rawTable = child.Table(proto)
		if rawTable == nil {
			return nil, fmt.Errorf("%s: child resource `%s` Table returned nil.", where, child.Slug)
		}
	}
	compiled, err := compileTable(rawTable, r)
	if err != nil {
		return nil, err
	}
	if override == nil {
		compiled.stripEditableColumns()
		compiled.stripShortcuts()
	}
	compiled.schema.QuickView = false
	return compiled, nil
}

func defaultRelationTitle[C any, U auth.Authenticatable](child *Resource[C, U]) string {
	if strings.TrimSpace(child.PluralLabel) != "" {
		return child.PluralLabel
	}
	return child.Label
}

func relationChildMeta[C any, U auth.Authenticatable](child *Resource[C, U]) schema.ResourceMeta {
	return schema.ResourceMeta{
		Slug:          child.Slug,
		Label:         child.PluralLabel,
		SingularLabel: child.Label,
	}
}
