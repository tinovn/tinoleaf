package resources

import (
	"context"

	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/policies"
)

// docs:start product-resource

// Products is the admin resource for bakery products.
func Products() *tinoleaf.Resource[models.Product, models.User] {
	return &tinoleaf.Resource[models.Product, models.User]{
		Slug:        "products",
		Icon:        schema.IconCube,
		Label:       "sản phẩm",
		PluralLabel: "Sản phẩm",
		// docs:start product-table
		Table: func(p *models.Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(
					tinoleaf.NewTextColumn(&p.Name).
						Label("Sản phẩm").
						Searchable().
						Sortable(),
				).
				Column(
					tinoleaf.NewTextColumn(&p.SKU).
						Label("SKU").
						Mono().
						Searchable().
						Sortable().
						HideBelow(schema.BreakpointMd),
				).
				Column(
					tinoleaf.NewTextColumn(&p.CategoryID).
						Label("Danh mục").
						Relationship(func(c *models.Category) *string { return &c.Name }).
						HideBelow(schema.BreakpointMd),
				).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").Sortable()).
				Column(
					tinoleaf.NewNumberColumn(&p.Stock).
						Label("Tồn kho").
						Suffix("cái").
						Sortable(),
				).
				Column(tinoleaf.NewToggleColumn(&p.IsVisible).Label("Hiện")).
				Filter(
					tinoleaf.NewSelectFilter(&p.CategoryID).
						Label("Danh mục").
						Relationship(func(c *models.Category) *string { return &c.Name }),
				).
				Filter(
					tinoleaf.NewTernaryFilter(&p.IsVisible).
						Label("Trên cửa hàng").
						TrueLabel("Đang hiện").
						FalseLabel("Đang ẩn"),
				).
				DefaultSort(&p.Name, tinoleaf.Asc).
				EditAction().
				DeleteAction().
				BulkDeleteAction()
		},
		// docs:end
		// docs:start product-form
		Form: func(p *models.Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Section(
					tinoleaf.NewSection("Thông tin").
						Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
						Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono().Required()).
						Field(
							tinoleaf.NewSelect(&p.CategoryID).
								Label("Danh mục").
								Relationship(func(c *models.Category) *string { return &c.Name }).
								Required(),
						).
						Field(tinoleaf.NewTextarea(&p.Description).Label("Mô tả")),
				).
				Section(
					tinoleaf.NewSection("Giá và kho").
						Aside().
						Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá bán").Required()).
						Field(
							tinoleaf.NewMoneyInput(&p.ComparePrice).
								Label("Giá so sánh").
								Hint("Giá gạch ngang, để trống nếu không giảm giá."),
						).
						Field(tinoleaf.NewNumberInput(&p.Stock).Label("Tồn kho").Min(0).Suffix("cái")).
						Field(tinoleaf.NewToggle(&p.IsVisible).Label("Hiện trên cửa hàng")),
				)
		},
		// docs:end
		// docs:start product-access
		Query: func(context.Context, *models.User) *model.Builder[models.Product] {
			return model.Query[models.Product]()
		},
		CanViewAny: policies.ProductViewAny,
		CanView:    policies.ProductView,
		CanCreate:  policies.ProductCreate,
		CanUpdate:  policies.ProductUpdate,
		CanDelete:  policies.ProductDelete,
		// docs:end
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *models.User, in ProductCreateInput) (*models.Product, error) {
			// Product.IsVisible has no db:",default" tag so hidden products can be inserted; default to true when omitted.
			isVisible := true
			if v, ok := in.IsVisible.Get(); ok {
				isVisible = v
			}
			var stock int32
			if v, ok := in.Stock.Get(); ok {
				stock = v
			}
			p := models.Product{
				CategoryID:   in.CategoryID,
				Name:         in.Name,
				SKU:          in.SKU,
				Price:        in.Price,
				ComparePrice: in.ComparePrice,
				Stock:        stock,
				IsVisible:    isVisible,
				Description:  in.Description,
			}
			return &p, model.Create(ctx, &p)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *models.User, p *models.Product, in ProductUpdateInput) error {
			if v, ok := in.CategoryID.Get(); ok {
				p.CategoryID = v
			}
			if v, ok := in.Name.Get(); ok {
				p.Name = v
			}
			if v, ok := in.SKU.Get(); ok {
				p.SKU = v
			}
			if v, ok := in.Price.Get(); ok {
				p.Price = v
			}
			if v, ok := in.ComparePrice.Get(); ok {
				p.ComparePrice = v
			}
			if v, ok := in.Stock.Get(); ok {
				p.Stock = v
			}
			if v, ok := in.IsVisible.Get(); ok {
				p.IsVisible = v
			}
			if v, ok := in.Description.Get(); ok {
				p.Description = v
			}
			return model.Save(ctx, p)
		}),
	}
}

// docs:end

// docs:start product-input

// ProductCreateInput holds the fields accepted when creating a product.
type ProductCreateInput struct {
	CategoryID   int64                       `json:"category_id"`
	Name         string                      `json:"name"`
	SKU          string                      `json:"sku"`
	Price        int64                       `json:"price"`
	ComparePrice *int64                      `json:"compare_price"`
	Stock        validation.Sometimes[int32] `json:"stock"`
	IsVisible    validation.Sometimes[bool]  `json:"is_visible"`
	Description  *string                     `json:"description"`
}

// Rules validates fields for creating a product.
func (f *ProductCreateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.CategoryID, rule.Required, model.Exists[models.Category]()),
		rule.Field(&f.Name, rule.Required, rule.Max(255)),
		rule.Field(&f.SKU, rule.Required, rule.Max(255), model.Unique[models.Product]()),
		rule.Field(&f.Price, rule.Required, rule.Min(0)),
		rule.Field(&f.ComparePrice, rule.Min(0)),
		rule.Field(&f.Description, rule.Max(10_000)),
	)
}

// docs:end

// ProductUpdateInput holds the fields accepted when partially updating a product.
type ProductUpdateInput struct {
	CategoryID   validation.Sometimes[int64]   `json:"category_id"`
	Name         validation.Sometimes[string]  `json:"name"`
	SKU          validation.Sometimes[string]  `json:"sku"`
	Price        validation.Sometimes[int64]   `json:"price"`
	ComparePrice validation.Sometimes[*int64]  `json:"compare_price"`
	Stock        validation.Sometimes[int32]   `json:"stock"`
	IsVisible    validation.Sometimes[bool]    `json:"is_visible"`
	Description  validation.Sometimes[*string] `json:"description"`
}

// Rules validates fields for updating a product, ignoring the edited record's own SKU.
func (f *ProductUpdateInput) Rules(r *web.Request) (validation.Rules, error) {
	return validation.For(f,
		rule.Field(&f.CategoryID, rule.Required, model.Exists[models.Category]()),
		rule.Field(&f.Name, rule.Required, rule.Max(255)),
		rule.Field(&f.SKU, rule.Required, rule.Max(255), model.Unique[models.Product]().Ignore(routeKey(r))),
		rule.Field(&f.Price, rule.Required, rule.Min(0)),
		rule.Field(&f.ComparePrice, rule.Min(0)),
		rule.Field(&f.Description, rule.Max(10_000)),
	), nil
}
