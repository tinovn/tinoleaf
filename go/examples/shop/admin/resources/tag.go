package resources

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/policies"
)

// Tags is the admin resource for product tags, joined to products through product_tag.
func Tags() *tinoleaf.Resource[models.Tag, models.User] {
	return &tinoleaf.Resource[models.Tag, models.User]{
		// docs:start tag-hidden-in-navigation
		Slug:               "tags",
		Icon:               schema.IconTag,
		HiddenInNavigation: true,
		// docs:end
		Label:       "nhãn",
		PluralLabel: "Nhãn",
		Table: func(t *models.Tag) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&t.Name).Label("Tên").Searchable().Sortable()).
				DefaultSort(&t.Name, tinoleaf.Asc).
				EditAction().
				DeleteAction().
				BulkDeleteAction()
		},
		Form: func(t *models.Tag) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&t.Name).Label("Tên").Required())
		},
		Query: func(context.Context, *models.User) *model.Builder[models.Tag] {
			return model.Query[models.Tag]()
		},
		CanViewAny: policies.TagViewAny,
		CanView:    policies.TagView,
		CanCreate:  policies.TagCreate,
		CanUpdate:  policies.TagUpdate,
		CanDelete:  policies.TagDelete,
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *models.User, in TagCreateInput) (*models.Tag, error) {
			t := models.Tag{Name: in.Name}
			return &t, model.Create(ctx, &t)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *models.User, t *models.Tag, in TagUpdateInput) error {
			return model.Update(ctx, t, db.Values{"name": in.Name})
		}),
		// Deleting a tag drops its product_tag rows (the foreign key cascades).
		Delete: func(ctx context.Context, _ *models.User, t *models.Tag) error {
			return model.Delete(ctx, t)
		},
	}
}

// TagCreateInput holds the fields accepted when creating a tag.
type TagCreateInput struct {
	Name string `json:"name"`
}

// Rules validates fields for creating a tag.
func (f *TagCreateInput) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Name, rule.Required, rule.Max(64), model.Unique[models.Tag]()))
}

// TagUpdateInput holds the fields accepted when partially updating a tag.
type TagUpdateInput struct {
	Name validation.Sometimes[string] `json:"name"`
}

// Rules validates fields for updating a tag, ignoring the edited record's own name.
func (f *TagUpdateInput) Rules(r *web.Request) (validation.Rules, error) {
	return validation.For(f, rule.Field(&f.Name, rule.Required, rule.Max(64), model.Unique[models.Tag]().Ignore(routeKey(r)))), nil
}
