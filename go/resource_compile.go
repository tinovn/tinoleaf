package tinoleaf

import (
	"cmp"
	"context"
	"encoding/json/jsontext"
	"fmt"
	"reflect"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// resourceRuntime is a resource as the panel serves it, without its model type.
type resourceRuntime[U auth.Authenticatable] interface {
	meta() *resourceMeta
	canViewAny(ctx context.Context, user *U) (bool, error)
	canCreate(ctx context.Context, user *U) (bool, error)
	// badge is the menu number, nil for none.
	badge(ctx context.Context, user *U) (*int64, error)
	// viewable checks a record the user may view (CanViewAny, then Query, then CanView) and returns
	// what the user may do with it, its title, the edit/view page header actions allowed for it, and
	// the loaded record pointer (*M) for per-parent relation schema computation.
	viewable(ctx context.Context, user *U, key string) (schema.RowCan, string, []schema.CustomAction, any, error)
	// listHeaderActions returns the list-page header actions that user is allowed to run.
	listHeaderActions(ctx context.Context, user *U) ([]schema.CustomAction, error)
	// titles reads the title column of the records with keys, through Query(user).
	titles(ctx context.Context, user *U, title column, keys []string) (map[string]schema.Scalar, error)
	// scopedSearchIDs builds a subquery selecting _tl_rel.<pk> from Query(user) (live rows) where title matches text accent-insensitively.
	scopedSearchIDs(ctx context.Context, user *U, title column, text string) (*db.Query, error)
	// scopedLiveIDs builds a subquery selecting _tl_rel.<pk> from Query(user) (live rows).
	scopedLiveIDs(ctx context.Context, user *U) *db.Query
	// scopedTitleEqIDs builds a subquery selecting _tl_rel.<pk> from Query(user) (live rows) where title equals text.
	scopedTitleEqIDs(ctx context.Context, user *U, title column, text string) *db.Query
	// scopedSortSubqueries builds correlated (nullFlag, titleVal) scalar subqueries over Query(user) (live rows) for outerQualifiedFK.
	scopedSortSubqueries(ctx context.Context, user *U, title column, outerQualifiedFK string) (*db.Query, *db.Query)
	rows(r *web.Request, p *Panel[U], user *U) *web.Response
	record(r *web.Request, p *Panel[U], user *U, key string) *web.Response
	// infolistRecord answers GET _infolist: the declared entries of a record the user may view; 404 when
	// the resource has no infolist.
	infolistRecord(r *web.Request, p *Panel[U], user *U, key string) *web.Response
	store(r *web.Request, p *Panel[U], user *U) *web.Response
	update(r *web.Request, p *Panel[U], user *U, key string) *web.Response
	updateCell(r *web.Request, p *Panel[U], user *U, key string) *web.Response
	destroy(r *web.Request, user *U, key string) *web.Response
	reorder(r *web.Request, p *Panel[U], user *U) *web.Response
	bulkDelete(r *web.Request, p *Panel[U], user *U) *web.Response
	// customAction answers POST _action/{resource}/{action} for a custom action of the resource.
	customAction(r *web.Request, p *Panel[U], user *U, name string) *web.Response
	// actionFields returns the dialog fields of custom action name, or nil when name is not a custom action.
	actionFields(name string) []compiledField
	trashAction(r *web.Request, p *Panel[U], user *U, name string) *web.Response
	options(r *web.Request, p *Panel[U], user *U, name string) *web.Response
	optionsPost(r *web.Request, p *Panel[U], user *U, fieldPath string) *web.Response
	choices(r *web.Request, user *U, title column, q string) ([]schema.Choice, error)
	// globalSearch answers one resource's part of GET _search: its records matching q, as hits.
	globalSearch(r *web.Request, path string, user *U, q string) ([]schema.GlobalSearchHit, error)
	// relation answers one _relations request on the relation name of record key: the parent's checks,
	// then relationChild of the child resource.
	relation(r *web.Request, p *Panel[U], user *U, key, name string, op relationOp) *web.Response
	// relationChild answers the child side of a _relations request once the parent passed its checks.
	relationChild(r *web.Request, p *Panel[U], user *U, rel *compiledRelationManager, op relationOp) *web.Response
	// exportCSV, importTemplate and importCSV answer _export and _import (http_csv.go).
	exportCSV(r *web.Request, p *Panel[U], user *U) *web.Response
	importTemplate(r *web.Request, user *U) *web.Response
	importCSV(r *web.Request, p *Panel[U], user *U) *web.Response
	// csvOffers is the CSV export and import of the list page, each only when user may use it.
	csvOffers(ctx context.Context, user *U) (*schema.CSVExportSpec, *schema.CSVImportSpec, error)
	// mayUpload and storedFiles guard _uploads and _files (http_uploads.go).
	mayUpload(ctx context.Context, user *U, key *string) (bool, error)
	storedFiles(ctx context.Context, user *U, key string, f *compiledField) ([]string, error)
	// tabCounts and validateSavedViewState serve _tab-counts and _views (http_saved_views.go).
	tabCounts(ctx context.Context, user *U) (schema.TabCountsResponse, error)
	validateSavedViewState(ctx context.Context, p *Panel[U], user *U, rawState jsontext.Value) (schema.SavedViewState, error)
	// hasListKPIs, listKPIsCharts, checkListKPIs, listKPIsSpec and listKPIsData serve ListKPIs (list_kpis.go).
	hasListKPIs() bool
	listKPIsCharts() []*ChartWidget[U]
	checkListKPIs() error
	listKPIsSpec(ctx context.Context, p *Panel[U], user *U, table schema.Table) (*schema.ListKPIsSpec, error)
	listKPIsData(r *web.Request, p *Panel[U], user *U) *web.Response
}

// resourceMeta is what the panel knows of a resource without its model type.
type resourceMeta struct {
	slug, label, pluralLabel string
	icon                     schema.Icon
	hiddenInNavigation       bool
	conflictCheck            bool
	createAnother            bool
	model                    modelInfo
	userType                 reflect.Type
	table                    *compiledTable
	form                     *compiledForm     // nil: no create or edit page
	infolist                 *compiledInfolist // nil: no view page
	softDelete               *column           // nil: hard delete
	globalSearchColumns      []column
	pageHeaderActions        []*compiledAction
	relations                []*compiledRelationManager
	creates, updates         bool // the resource has a Create, an Update
}

// compiledResource is a resource checked and resolved at Register.
type compiledResource[M any, U auth.Authenticatable] struct {
	m        resourceMeta
	def      *Resource[M, U]
	listKPIs *ListKPIs[U]
}

func (c *compiledResource[M, U]) meta() *resourceMeta { return &c.m }

func (c *compiledResource[M, U]) hasListKPIs() bool { return c.listKPIs != nil }

func (c *compiledResource[M, U]) listKPIsCharts() []*ChartWidget[U] {
	if c.listKPIs == nil {
		return nil
	}
	return c.listKPIs.charts
}

func (c *compiledResource[M, U]) checkListKPIs() error {
	if c.listKPIs == nil {
		return nil
	}
	return c.listKPIs.check(c.m.slug, c.m.table)
}

func (c *compiledResource[M, U]) listKPIsSpec(ctx context.Context, p *Panel[U], user *U, table schema.Table) (*schema.ListKPIsSpec, error) {
	if c.listKPIs == nil {
		return nil, nil
	}
	return c.listKPIs.schemaForUser(ctx, p, user, table)
}

func (c *compiledResource[M, U]) listKPIsData(r *web.Request, p *Panel[U], user *U) *web.Response {
	if c.listKPIs == nil {
		return web.Fail(errNotFound)
	}
	return web.JSON(c.listKPIs.loadData(r, p, c.m.slug, user))
}

func (m *resourceMeta) globalSearchColumnNames() []string {
	if len(m.globalSearchColumns) == 0 {
		return nil
	}
	names := make([]string, len(m.globalSearchColumns))
	for i, c := range m.globalSearchColumns {
		names[i] = c.Name
	}
	return names
}

func (r *Resource[M, U]) compile(p *Panel[U]) (resourceRuntime[U], error) {
	where := fmt.Sprintf("resource `%s`", r.Slug)
	missing := func(what, fix string) error {
		return fmt.Errorf("%s: no %s. %s", where, what, fix)
	}
	switch {
	case r.Query == nil:
		return nil, missing("Query", "Set Query: it returns the records the user may see, e.g. func(ctx context.Context, u *User) *model.Builder[M] { return model.Query[M]() }.")
	case r.CanViewAny == nil:
		return nil, missing("CanViewAny policy", "Every policy is required and nothing is allowed by default.")
	case r.CanView == nil:
		return nil, missing("CanView policy", "Every policy is required and nothing is allowed by default.")
	case r.CanCreate == nil:
		return nil, missing("CanCreate policy", "Every policy is required and nothing is allowed by default.")
	case r.CanUpdate == nil:
		return nil, missing("CanUpdate policy", "Every policy is required and nothing is allowed by default.")
	case r.CanDelete == nil:
		return nil, missing("CanDelete policy", "Every policy is required and nothing is allowed by default.")
	case r.Table == nil:
		return nil, missing("Table", "Set Table: func(p *M) *tinoleaf.Table { return tinoleaf.NewTable().Column(...) }.")
	case (r.Create != nil || r.Update != nil) && r.Form == nil:
		return nil, missing("Form", "Create and Update need the Form their page shows.")
	}
	info, err := modelInfoOf(reflect.TypeFor[M]())
	if err != nil {
		return nil, fmt.Errorf("%s: %w", where, err)
	}
	c := &compiledResource[M, U]{def: r, m: resourceMeta{
		slug: r.Slug, label: r.Label, pluralLabel: r.PluralLabel, icon: r.Icon,
		hiddenInNavigation: r.HiddenInNavigation,
		conflictCheck:      r.ConflictCheck,
		createAnother:      r.CreateAnother,
		model:              info,
		userType:           reflect.TypeFor[U](),
		creates:            r.Create != nil, updates: r.Update != nil,
	}}
	proto := new(M)
	table := r.Table(proto)
	if table == nil {
		return nil, fmt.Errorf("%s: Table returned nil", where)
	}
	if c.m.table, err = compileTable(table, resolver{proto: reflect.ValueOf(proto), where: where + " table"}); err != nil {
		return nil, err
	}
	if r.SoftDelete != nil {
		ptr := r.SoftDelete(proto)
		if ptr == nil {
			return nil, fmt.Errorf("%s: SoftDelete returned nil; return a pointer to the model's *time.Time field such as &p.DeletedAt", where)
		}
		col, err := (fieldRef{ptr: reflect.ValueOf(ptr)}).resolve(reflect.ValueOf(proto))
		if err != nil {
			return nil, fmt.Errorf("%s soft delete: %w", where, err)
		}
		c.m.softDelete = &col
		c.m.table.schema.SoftDeletes = true
	}
	if len(r.HeaderActions) > 0 {
		actionResolver := resolver{proto: reflect.ValueOf(proto), where: where + " header actions"}
		for _, ha := range r.HeaderActions {
			if ha == nil {
				return nil, fmt.Errorf("%s: nil page header action", where)
			}
			ca, err := compileAction(ha.rowActionDef(), actionSlotPageHeader, actionResolver)
			if err != nil {
				return nil, err
			}
			c.m.pageHeaderActions = append(c.m.pageHeaderActions, ca)
		}
	}
	if r.Form != nil {
		form := r.Form(proto)
		if form == nil {
			return nil, fmt.Errorf("%s: Form returned nil", where)
		}
		if c.m.form, err = compileForm(form, resolver{proto: reflect.ValueOf(proto), where: where + " form"}); err != nil {
			return nil, err
		}
		if err := checkRelationInputs(where, c.m.form.fields, r.Create, r.Update); err != nil {
			return nil, err
		}
		c.m.table.resolveEditableColumns(c.m.form)
	}
	if r.Infolist != nil {
		infolist := r.Infolist(proto)
		if infolist == nil {
			return nil, fmt.Errorf("%s: Infolist returned nil", where)
		}
		if c.m.infolist, err = compileInfolist(infolist, resolver{proto: reflect.ValueOf(proto), where: where + " infolist"}); err != nil {
			return nil, err
		}
	}
	if r.GlobalSearchColumns != nil {
		cols, err := compileGlobalSearchColumns(where, reflect.ValueOf(proto), r.GlobalSearchColumns(proto))
		if err != nil {
			return nil, err
		}
		c.m.globalSearchColumns = cols
	}
	if len(r.Relations) > 0 {
		for _, rel := range r.Relations {
			if rel == nil {
				return nil, fmt.Errorf("%s: nil relation manager in Relations. Remove the nil entry or pass NewHasMany/NewBelongsToMany.", where)
			}
			compiled, err := rel.compileRelation(where)
			if err != nil {
				return nil, err
			}
			c.m.relations = append(c.m.relations, compiled)
		}
	}
	if r.ListKPIs != nil {
		c.listKPIs = r.ListKPIs()
	}
	return c, nil
}

func compileGlobalSearchColumns(where string, proto reflect.Value, ptrs []any) ([]column, error) {
	if len(ptrs) == 0 {
		return nil, nil
	}
	modelType := proto.Elem().Type()
	cols := make([]column, 0, len(ptrs))
	for i, ptr := range ptrs {
		if ptr == nil {
			return nil, fmt.Errorf("%s global search column %d: nil pointer. Pass a pointer to a string field of %s such as &p.Name, or remove it from GlobalSearchColumns.", where, i+1, modelType)
		}
		rv := reflect.ValueOf(ptr)
		if rv.Kind() != reflect.Pointer || rv.IsNil() {
			return nil, fmt.Errorf("%s global search column %d: expected a pointer to a string field of %s such as &p.Name, got %T. Fix GlobalSearchColumns.", where, i+1, modelType, ptr)
		}
		col, err := (fieldRef{ptr: rv}).resolve(proto)
		if err != nil {
			return nil, fmt.Errorf("%s global search: %w", where, err)
		}
		if !isStringColumnType(col.Type) {
			return nil, fmt.Errorf("%s global search: column `%s` (%s) must be a string column (string or *string). Remove it from GlobalSearchColumns.", where, col.Name, col.Type)
		}
		cols = append(cols, col)
	}
	return cols, nil
}

func isStringColumnType(t reflect.Type) bool {
	if t.Kind() == reflect.String {
		return true
	}
	return t.Kind() == reflect.Pointer && t.Elem().Kind() == reflect.String
}

// checkRelationInputs: a relationship's value is checked against the related resource under the form
// field's name (the column), so an input field for the same model field must take it under that JSON name;
// under another name the check would read a key the input never binds.
func checkRelationInputs[M, U any](where string, fields []compiledField, create Creator[M, U], update Updater[M, U]) error {
	var inputs []reflect.Type
	if create != nil {
		inputs = append(inputs, reflect.TypeOf(create.newInput()).Elem())
	}
	if update != nil {
		inputs = append(inputs, reflect.TypeOf(update.newInput()).Elem())
	}
	for _, f := range fields {
		if f.relation == nil || f.source.Field == "" {
			continue
		}
		for _, in := range inputs {
			if key, ok := jsonKeys(in)[f.source.Field]; ok && key != f.name {
				return fmt.Errorf("%s: input %s takes %s as `%s`, but the form sends the relationship as `%s` and checks it there. Tag the field json:\"%s\".",
					where, in, f.source.Field, key, f.name, f.name)
			}
		}
	}
	return nil
}

// jsonKeys maps each Go field name of struct t to the key encoding/json/v2 binds it from: the tag's name, else
// the field name; fields of embedded structs without a tag are promoted.
func jsonKeys(t reflect.Type) map[string]string {
	keys := map[string]string{}
	if t.Kind() != reflect.Struct {
		return keys
	}
	for _, sf := range reflect.VisibleFields(t) {
		if !sf.IsExported() || len(sf.Index) > 1 && !promoted(t, sf.Index) {
			continue
		}
		tag := sf.Tag.Get("json")
		if tag == "-" {
			continue
		}
		name, _, _ := strings.Cut(tag, ",")
		if sf.Anonymous && name == "" && sf.Type.Kind() == reflect.Struct {
			continue
		}
		keys[sf.Name] = cmp.Or(name, sf.Name)
	}
	return keys
}

// promoted: every struct on the path to the field at index is embedded without a json name.
func promoted(t reflect.Type, index []int) bool {
	for _, i := range index[:len(index)-1] {
		sf := t.Field(i)
		if name, _, _ := strings.Cut(sf.Tag.Get("json"), ","); !sf.Anonymous || name != "" {
			return false
		}
		t = sf.Type
	}
	return true
}
