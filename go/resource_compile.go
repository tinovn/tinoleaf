package tinoleaf

import (
	"context"
	"fmt"
	"reflect"

	"go.laravel.com/auth"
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
	// what the user may do with it and its title.
	viewable(ctx context.Context, user *U, key string) (schema.RowCan, string, error)
	// titles reads the title column of the records with keys, through Query(user).
	titles(ctx context.Context, user *U, title column, keys []string) (map[string]schema.Scalar, error)
	rows(r *web.Request, p *Panel[U], user *U) *web.Response
	record(r *web.Request, p *Panel[U], user *U, key string) *web.Response
	store(r *web.Request, p *Panel[U], user *U) *web.Response
	update(r *web.Request, p *Panel[U], user *U, key string) *web.Response
	destroy(r *web.Request, user *U, key string) *web.Response
	bulkDelete(r *web.Request, p *Panel[U], user *U) *web.Response
	options(r *web.Request, p *Panel[U], user *U, name string) *web.Response
	choices(r *web.Request, user *U, title column, q string) ([]schema.Choice, error)
}

// resourceMeta is what the panel knows of a resource without its model type.
type resourceMeta struct {
	slug, label, pluralLabel string
	icon                     schema.Icon
	model                    modelInfo
	table                    *compiledTable
	form                     *compiledForm // nil: no create or edit page
	creates, updates         bool          // the resource has a Create, an Update
}

// compiledResource is a resource checked and resolved at Register.
type compiledResource[M any, U auth.Authenticatable] struct {
	m   resourceMeta
	def *Resource[M, U]
}

func (c *compiledResource[M, U]) meta() *resourceMeta { return &c.m }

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
		slug: r.Slug, label: r.Label, pluralLabel: r.PluralLabel, icon: r.Icon, model: info,
		creates: r.Create != nil, updates: r.Update != nil,
	}}
	proto := new(M)
	table := r.Table(proto)
	if table == nil {
		return nil, fmt.Errorf("%s: Table returned nil", where)
	}
	if c.m.table, err = compileTable(table, resolver{proto: reflect.ValueOf(proto), where: where + " table"}); err != nil {
		return nil, err
	}
	if r.Form != nil {
		form := r.Form(proto)
		if form == nil {
			return nil, fmt.Errorf("%s: Form returned nil", where)
		}
		if c.m.form, err = compileForm(form, resolver{proto: reflect.ValueOf(proto), where: where + " form"}); err != nil {
			return nil, err
		}
	}
	return c, nil
}
