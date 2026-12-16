package resources

import (
	"context"
	stdjson "encoding/json"
	"time"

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
				Column(tinoleaf.NewImageColumn(&p.ImagePath).Label("Ảnh")).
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
				ViewAction().
				EditAction().
				DeleteAction().
				RestoreAction().
				ForceDeleteAction().
				BulkDeleteAction().
				BulkRestoreAction().
				BulkForceDeleteAction().
				ExportCSV(
					tinoleaf.NewCSVExport[models.User]().
						Filename("san-pham.csv").
						CanExport(policies.ProductViewAny),
				).
				ImportCSV(
					tinoleaf.NewCSVImport[models.Product, models.User]().
						CanImport(policies.ProductCreate).
						Column("name", "Tên", true).
						Column("sku", "SKU", true).
						Column("category_id", "ID danh mục", true).
						Column("price", "Giá bán (VND)", true).
						Column("stock", "Tồn kho", false),
				)
		},
		// docs:end
		// docs:start product-form
		Form: func(p *models.Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Tabs(
					tinoleaf.NewTab("thong-tin", "Thông tin & Giá").
						Icon(schema.IconCube).
						Section(
							tinoleaf.NewSection("Thông tin sản phẩm").
								Columns(3).
								Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").ColumnSpan(2).Required()).
								Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono().Required()).
								Field(
									tinoleaf.NewSelect(&p.CategoryID).
										Label("Danh mục").
										Relationship(func(c *models.Category) *string { return &c.Name }).
										ColumnSpanFull().
										Required(),
								).
								Fieldset(
									tinoleaf.NewFieldset("Giá & Tồn kho").
										Columns(3).
										Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá bán").Required()).
										Field(
											tinoleaf.NewMoneyInput(&p.ComparePrice).
												Label("Giá so sánh").
												Hint("Giá gạch ngang, để trống nếu không giảm giá."),
										).
										Field(tinoleaf.NewNumberInput(&p.Stock).Label("Tồn kho").Min(0).Suffix("cái")).
										// docs:start product-disabled-when
										Field(tinoleaf.NewToggle(&p.OnSale).Label("Đang khuyến mãi").Default(false)).
										Field(
											tinoleaf.NewMoneyInput(&p.SalePrice).
												Label("Giá khuyến mãi").
												Hint("Chỉ nhập khi bật Đang khuyến mãi.").
												DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false)),
										),
									// docs:end
								).
								Field(
									tinoleaf.NewFileUpload(&p.ImagePath).
										Label("Ảnh sản phẩm").
										Image().
										Directory("products").
										MaxKB(1024).
										ColumnSpanFull(),
								),
						),
					tinoleaf.NewTab("mo-ta", "Mô tả & Tuỳ chọn").
						Icon(schema.IconSliders).
						Section(
							tinoleaf.NewSection("Mô tả & tuỳ chọn").
								Field(tinoleaf.NewTextarea(&p.Description).Label("Mô tả")).
								// docs:start product-json-input
								Field(
									tinoleaf.NewJSONInput(&p.Specs).
										Label("Thuộc tính kỹ thuật").
										Hint("Định dạng JSON: khối lượng, đường kính, hướng dẫn bảo quản.").
										Rows(8).
										ColumnSpanFull(),
								).
								// docs:end
								Field(
									tinoleaf.NewTagsInput(&p.Options).
										Label("Tuỳ chọn kèm theo").
										Suggestions("Ghi chữ", "Nến", "Hộp quà", "Giao nhanh").
										MaxItems(6).
										MaxTagLength(32),
								).
								Field(
									tinoleaf.NewCheckboxList(&p.Channels).
										Label("Kênh mở bán").
										OptionWithDescription("web", "Website cửa hàng", "Đặt giao tận nơi trong ngày").
										OptionWithDescription("pos", "Quầy tại tiệm", "Bán trực tiếp tại quầy").
										Columns(2).
										BulkToggleable(),
								),
						).
						Section(
							tinoleaf.NewSection("Phân loại & hiển thị").
								Aside().
								Field(
									tinoleaf.NewMultiSelect(&p.Allergens).
										Label("Chất gây dị ứng").
										Option("milk", "Sữa").
										Option("egg", "Trứng").
										Option("nut", "Hạt").
										Option("gluten", "Lúa mì").
										Searchable().
										MaxItems(5),
								).
								Field(
									tinoleaf.NewMultiSelectRelation("tag_ids", "tags", func(t *models.Tag) *string { return &t.Name }).
										Label("Nhãn").
										Searchable().
										MaxItems(5),
								).
								Field(tinoleaf.NewToggle(&p.IsVisible).Label("Hiện trên cửa hàng")),
						),
				)
		},
		// docs:end
		Infolist: func(p *models.Product) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().
				Columns(2).
				Section(
					tinoleaf.NewInfolistSection("Thông tin sản phẩm").
						Columns(2).
						Entry(tinoleaf.NewImageEntry(&p.ImagePath).Label("Ảnh sản phẩm").ColumnSpanFull()).
						Entry(tinoleaf.NewTextEntry(&p.Name).Label("Tên")).
						Entry(tinoleaf.NewTextEntry(&p.SKU).Label("SKU").Mono().Copyable()).
						Entry(
							tinoleaf.NewTextEntry(&p.CategoryID).
								Label("Danh mục").
								Relationship(func(c *models.Category) *string { return &c.Name }),
						).
						Entry(
							tinoleaf.NewTextEntry(&p.Description).
								Label("Mô tả").
								Placeholder("Chưa có mô tả").
								ColumnSpanFull(),
						).
						// docs:start product-json-entry
						Entry(
							tinoleaf.NewJSONEntry(&p.Specs).
								Label("Thuộc tính kỹ thuật").
								Placeholder("Chưa có thuộc tính").
								ColumnSpanFull(),
						),
					// docs:end
				).
				Section(
					tinoleaf.NewInfolistSection("Giá & hiển thị").
						Aside().
						Entry(tinoleaf.NewMoneyEntry(&p.Price).Label("Giá bán")).
						Entry(tinoleaf.NewMoneyEntry(&p.ComparePrice).Label("Giá so sánh")).
						Entry(
							tinoleaf.NewBooleanEntry(&p.OnSale).
								Label("Đang khuyến mãi").
								TrueLabel("Có").
								FalseLabel("Không"),
						).
						Entry(tinoleaf.NewMoneyEntry(&p.SalePrice).Label("Giá khuyến mãi")).
						Entry(tinoleaf.NewNumberEntry(&p.Stock).Label("Tồn kho").Suffix("cái")).
						Entry(
							tinoleaf.NewBooleanEntry(&p.IsVisible).
								Label("Trên cửa hàng").
								TrueLabel("Đang hiện").
								FalseLabel("Đang ẩn"),
						),
				)
		},
		GlobalSearchColumns:  func(p *models.Product) []any { return []any{&p.Name, &p.SKU} },
		GlobalSearchSubtitle: func(p *models.Product) string { return "Mã " + p.SKU },
		// docs:start product-access
		Query: func(context.Context, *models.User) *model.Builder[models.Product] {
			return model.Query[models.Product]()
		},
		CanViewAny: policies.ProductViewAny,
		CanView:    policies.ProductView,
		CanCreate:  policies.ProductCreate,
		CanUpdate:  policies.ProductUpdate,
		CanDelete:  policies.ProductDelete,
		// The product's tags: attach or detach them on the edit page.
		Relations: []tinoleaf.RelationOf[models.Product, models.User]{
			tinoleaf.NewBelongsToMany[models.Product, models.Tag, models.User]("tags", "tags", Tags(), func(t *models.Tag) *string { return &t.Name }).
				Title("Nhãn"),
		},
		// Soft deletes: Delete moves a product to the trash; restore and force delete need their own permission.
		SoftDelete:     func(p *models.Product) **time.Time { return &p.DeletedAt },
		CanRestore:     policies.ProductRestore,
		CanForceDelete: policies.ProductForceDelete,
		// docs:end
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *models.User, in ProductCreateInput) (*models.Product, error) {
			// Product.IsVisible has no db:",default" tag so hidden products can be inserted; default to true when omitted.
			isVisible := true
			if v, ok := in.IsVisible.Get(); ok {
				isVisible = v
			}
			var onSale bool
			if v, ok := in.OnSale.Get(); ok {
				onSale = v
			}
			var stock int32
			if v, ok := in.Stock.Get(); ok {
				stock = v
			}
			options := []string{}
			if v, ok := in.Options.Get(); ok {
				options = v
			}
			allergens := []string{}
			if v, ok := in.Allergens.Get(); ok {
				allergens = v
			}
			channels := []string{}
			if v, ok := in.Channels.Get(); ok {
				channels = v
			}
			p := models.Product{
				CategoryID:   in.CategoryID,
				Name:         in.Name,
				SKU:          in.SKU,
				Price:        in.Price,
				ComparePrice: in.ComparePrice,
				OnSale:       onSale,
				SalePrice:    in.SalePrice,
				Stock:        stock,
				IsVisible:    isVisible,
				ImagePath:    in.ImagePath,
				Description:  in.Description,
				Specs:        toSpecsJSON(in.Specs),
				Options:      db.NewJSON(options),
				Allergens:    db.NewJSON(allergens),
				Channels:     db.NewJSON(channels),
			}
			return &p, model.Create(ctx, &p)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *models.User, p *models.Product, in ProductUpdateInput) error {
			// Only the fields the request sent: a column it left out keeps what is in the database now.
			vals := db.Values{
				"category_id":   in.CategoryID,
				"name":          in.Name,
				"sku":           in.SKU,
				"price":         in.Price,
				"compare_price": in.ComparePrice,
				"on_sale":       in.OnSale,
				"sale_price":    in.SalePrice,
				"stock":         in.Stock,
				"is_visible":    in.IsVisible,
				"image_path":    in.ImagePath,
				"description":   in.Description,
			}
			if v, ok := in.Specs.Get(); ok {
				if v == nil {
					vals["specs"] = nil
				} else {
					vals["specs"] = db.NewJSON(stdjson.RawMessage(*v))
				}
			}
			if v, ok := in.Options.Get(); ok {
				vals["options"] = db.NewJSON(v)
			}
			if v, ok := in.Allergens.Get(); ok {
				vals["allergens"] = db.NewJSON(v)
			}
			if v, ok := in.Channels.Get(); ok {
				vals["channels"] = db.NewJSON(v)
			}
			return model.Update(ctx, p, vals)
		}),
	}
}

func toSpecsJSON(raw *string) *db.JSON[stdjson.RawMessage] {
	if raw == nil {
		return nil
	}
	v := db.NewJSON(stdjson.RawMessage(*raw))
	return &v
}

// docs:end

// docs:start product-input

// ProductCreateInput holds the fields accepted when creating a product.
type ProductCreateInput struct {
	CategoryID   int64                          `json:"category_id"`
	Name         string                         `json:"name"`
	SKU          string                         `json:"sku"`
	Price        int64                          `json:"price"`
	ComparePrice *int64                         `json:"compare_price"`
	OnSale       validation.Sometimes[bool]     `json:"on_sale"`
	SalePrice    *int64                         `json:"sale_price"`
	Stock        validation.Sometimes[int32]    `json:"stock"`
	IsVisible    validation.Sometimes[bool]     `json:"is_visible"`
	ImagePath    *string                        `json:"image_path"`
	Description  *string                        `json:"description"`
	Specs        *string                        `json:"specs"`
	Options      validation.Sometimes[[]string] `json:"options"`
	Allergens    validation.Sometimes[[]string] `json:"allergens"`
	Channels     validation.Sometimes[[]string] `json:"channels"`
	// TagIDs are the keys of the product's tags; Tinoleaf saves them in the product_tag join table.
	TagIDs validation.Sometimes[[]string] `json:"tag_ids"`
}

// Rules validates fields for creating a product.
func (f *ProductCreateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.CategoryID, rule.Required, model.Exists[models.Category]()),
		rule.Field(&f.Name, rule.Required, rule.Max(255)),
		rule.Field(&f.SKU, rule.Required, rule.Max(255), model.Unique[models.Product]()),
		rule.Field(&f.Price, rule.Required, rule.Min(0)),
		rule.Field(&f.ComparePrice, rule.Min(0)),
		rule.Field(&f.SalePrice, rule.Min(0)),
		rule.Field(&f.ImagePath, rule.Max(512)),
		rule.Field(&f.Description, rule.Max(10_000)),
		rule.Field(&f.Options, rule.Max(6), rule.Each(rule.Required, rule.Max(32))),
		rule.Field(&f.Allergens, rule.Max(5), rule.Each(rule.In("milk", "egg", "nut", "gluten"))),
		rule.Field(&f.Channels, rule.Max(2), rule.Each(rule.In("web", "pos"))),
		rule.Field(&f.TagIDs, rule.Max(5)),
	)
}

// docs:end

// docs:start product-update-input

// ProductUpdateInput holds the fields accepted when partially updating a product.
type ProductUpdateInput struct {
	CategoryID   validation.Sometimes[int64]    `json:"category_id"`
	Name         validation.Sometimes[string]   `json:"name"`
	SKU          validation.Sometimes[string]   `json:"sku"`
	Price        validation.Sometimes[int64]    `json:"price"`
	ComparePrice validation.Sometimes[*int64]   `json:"compare_price"`
	OnSale       validation.Sometimes[bool]     `json:"on_sale"`
	SalePrice    validation.Sometimes[*int64]   `json:"sale_price"`
	Stock        validation.Sometimes[int32]    `json:"stock"`
	IsVisible    validation.Sometimes[bool]     `json:"is_visible"`
	ImagePath    validation.Sometimes[*string]  `json:"image_path"`
	Description  validation.Sometimes[*string]  `json:"description"`
	Specs        validation.Sometimes[*string]  `json:"specs"`
	Options      validation.Sometimes[[]string] `json:"options"`
	Allergens    validation.Sometimes[[]string] `json:"allergens"`
	Channels     validation.Sometimes[[]string] `json:"channels"`
	// TagIDs are the keys of the product's tags; Tinoleaf saves them in the product_tag join table.
	TagIDs validation.Sometimes[[]string] `json:"tag_ids"`
}

// Rules validates fields for updating a product, ignoring the edited record's own SKU.
func (f *ProductUpdateInput) Rules(r *web.Request) (validation.Rules, error) {
	return validation.For(f,
		rule.Field(&f.CategoryID, rule.Required, model.Exists[models.Category]()),
		rule.Field(&f.Name, rule.Required, rule.Max(255)),
		rule.Field(&f.SKU, rule.Required, rule.Max(255), model.Unique[models.Product]().Ignore(routeKey(r))),
		rule.Field(&f.Price, rule.Required, rule.Min(0)),
		rule.Field(&f.ComparePrice, rule.Min(0)),
		rule.Field(&f.SalePrice, rule.Min(0)),
		rule.Field(&f.ImagePath, rule.Max(512)),
		rule.Field(&f.Description, rule.Max(10_000)),
		rule.Field(&f.Options, rule.Max(6), rule.Each(rule.Required, rule.Max(32))),
		rule.Field(&f.Allergens, rule.Max(5), rule.Each(rule.In("milk", "egg", "nut", "gluten"))),
		rule.Field(&f.Channels, rule.Max(2), rule.Each(rule.In("web", "pos"))),
		rule.Field(&f.TagIDs, rule.Max(5)),
	), nil
}

// docs:end
