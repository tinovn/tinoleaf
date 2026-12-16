package resources

import (
	"context"
	"net/http"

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

// Categories is the admin resource for product categories.
func Categories() *tinoleaf.Resource[models.Category, models.User] {
	return &tinoleaf.Resource[models.Category, models.User]{
		Slug:        "categories",
		Icon:        schema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		// docs:start category-reorderable
		Table: func(c *models.Category) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên").Searchable().Sortable()).
				Column(tinoleaf.NewTextColumn(&c.Slug).Label("Đường dẫn").Mono().Searchable()).
				Reorderable(&c.Position).
				EditAction().
				DeleteAction().
				BulkDeleteAction()
		},
		// docs:end
		Form: func(c *models.Category) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required()).
				Field(
					tinoleaf.NewTextInput(&c.Slug).
						Label("Đường dẫn").
						Mono().
						Hint("Chữ thường, số và dấu gạch ngang, ví dụ banh-kem.").
						Required(),
				)
		},
		Query: func(context.Context, *models.User) *model.Builder[models.Category] {
			return model.Query[models.Category]()
		},
		CanViewAny: policies.CategoryViewAny,
		CanView:    policies.CategoryView,
		CanCreate:  policies.CategoryCreate,
		CanUpdate:  policies.CategoryUpdate,
		CanDelete:  policies.CategoryDelete,
		// The category's products, shown on the category page with drag-and-drop ordering.
		// docs:start category-products-reorder
		Relations: []tinoleaf.RelationOf[models.Category, models.User]{
			tinoleaf.NewHasMany[models.Category, models.Product, models.User]("products", Products(), func(p *models.Product) any { return &p.CategoryID }).
				Title("Sản phẩm trong danh mục").
				Table(func(p *models.Product) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Searchable().Sortable()).
						Column(tinoleaf.NewTextColumn(&p.SKU).Label("SKU").Mono().Searchable()).
						Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").Sortable()).
						Column(tinoleaf.NewNumberColumn(&p.Stock).Label("Tồn kho").Suffix("cái").Sortable()).
						Column(tinoleaf.NewToggleColumn(&p.IsVisible).Label("Hiện")).
						Reorderable(&p.Position).
						BeforeReorder(func(_ context.Context, _ *models.User, records []*models.Product) error {
							seenHidden := false
							for _, p := range records {
								if !p.IsVisible {
									seenHidden = true
								} else if seenHidden {
									return &web.InputError{Fields: validation.Errors{{
										Field:    "keys",
										Messages: []string{"Sản phẩm đang ẩn phải đứng sau sản phẩm đang hiện."},
									}}}
								}
							}
							return nil
						}).
						EditAction()
				}),
		},
		// docs:end
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *models.User, in CategoryCreateInput) (*models.Category, error) {
			c := models.Category{
				Name: in.Name,
				Slug: in.Slug,
			}
			return &c, model.Create(ctx, &c)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *models.User, c *models.Category, in CategoryUpdateInput) error {
			// Only the fields the request sent: a column it left out keeps what is in the database now.
			return model.Update(ctx, c, db.Values{
				"name": in.Name,
				"slug": in.Slug,
			})
		}),
		// docs:start category-delete
		Delete: func(ctx context.Context, _ *models.User, c *models.Category) error {
			products, err := model.Query[models.Product]().WhereEq("category_id", c.ID).Count(ctx)
			if err != nil {
				return err
			}
			if products > 0 {
				return web.Errorf(
					http.StatusConflict,
					"Danh mục %s còn %d sản phẩm: chuyển sản phẩm sang danh mục khác trước khi xoá.",
					c.Name,
					products,
				)
			}
			return model.Delete(ctx, c)
		},
		// docs:end
	}
}

// CategoryCreateInput holds the fields accepted when creating a category.
type CategoryCreateInput struct {
	Name string `json:"name"`
	Slug string `json:"slug"`
}

// Rules validates fields for creating a category.
func (f *CategoryCreateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Max(255)),
		rule.Field(&f.Slug, rule.Required, rule.Max(255), rule.AlphaDash, rule.ASCII, rule.Lowercase, model.Unique[models.Category]()),
	)
}

// CategoryUpdateInput holds the fields accepted when partially updating a category.
type CategoryUpdateInput struct {
	Name validation.Sometimes[string] `json:"name"`
	Slug validation.Sometimes[string] `json:"slug"`
}

// Rules validates fields for updating a category, ignoring the edited record's own slug.
func (f *CategoryUpdateInput) Rules(r *web.Request) (validation.Rules, error) {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Max(255)),
		rule.Field(&f.Slug, rule.Required, rule.Max(255), rule.AlphaDash, rule.ASCII, rule.Lowercase, model.Unique[models.Category]().Ignore(routeKey(r))),
	), nil
}
