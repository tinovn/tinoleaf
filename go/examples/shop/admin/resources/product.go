package resources

import (
	"context"
	stdjson "encoding/json"
	"encoding/json/jsontext"
	"fmt"
	"strconv"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/policies"
	"github.com/tinovn/tinoleaf/go/examples/shop/services"
)

// docs:start product-resource

// Products is the admin resource for bakery products.
func Products() *tinoleaf.Resource[models.Product, models.User] {
	return &tinoleaf.Resource[models.Product, models.User]{
		Slug:          "products",
		Icon:          schema.IconCube,
		Label:         "sản phẩm",
		PluralLabel:   "Sản phẩm",
		ConflictCheck: true,
		CreateAnother: true,
		// docs:start product-table
		Table: func(p *models.Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Customizable().
				SavedViews().
				Tab(tinoleaf.NewAllTableTab[models.Product, models.User]("Tất cả")).
				Tab(
					tinoleaf.NewTableTab[models.Product, models.User]("active", "Đang bán").
						Query(func(q *model.Builder[models.Product], _ *models.User) *model.Builder[models.Product] {
							return q.Where("products.is_visible", "=", true)
						}),
				).
				Tab(
					tinoleaf.NewTableTab[models.Product, models.User]("low-stock", "Sắp hết hàng").
						Query(func(q *model.Builder[models.Product], _ *models.User) *model.Builder[models.Product] {
							return q.Where("products.stock", "<=", 5)
						}).
						Badge().
						BadgeColor(schema.ColorDanger),
				).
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
					tinoleaf.BelongsTo(
						tinoleaf.NewTextColumn(&p.CategoryID).Label("Danh mục"),
						func(c *models.Category) *string { return &c.Name },
					).
						Sortable().
						Searchable().
						HideBelow(schema.BreakpointMd),
				).
				// docs:start product-inline-edit
				Column(
					tinoleaf.NewMoneyColumn(&p.Price).
						Label("Giá bán").
						Sortable().
						Editable().
						Avg(),
				).
				Column(
					tinoleaf.NewNumberColumn(&p.Stock).
						Label("Tồn kho").
						Suffix("cái").
						Sortable().
						Editable().
						Sum(),
				).
				// docs:end
				Column(tinoleaf.NewToggleColumn(&p.IsVisible).Label("Hiện")).
				Column(tinoleaf.NewDateColumn(&p.UpdatedAt).Label("Cập nhật").Sortable()).
				DefaultHidden("updated_at").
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
				AdvancedFilters().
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
								Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").MaxLength(120).ColumnSpan(2).Required()).
								Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono().Required()).
								Field(
									tinoleaf.NewSelect(&p.CategoryID).
										Label("Danh mục").
										Relationship(func(c *models.Category) *string { return &c.Name }).
										KeepOnCreateAnother().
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
								// docs:start product-option-groups
								Field(
									tinoleaf.NewRepeater(&p.OptionGroups).
										Label("Nhóm lựa chọn").
										Hint("Nhóm đã có đơn hàng được khoá bởi máy chủ và không thể xoá.").
										ColumnSpanFull().
										AddLabel("Thêm nhóm lựa chọn").
										ItemKey("code").
										ItemLabel("name").
										LockField("locked").
										Collapsible(true).
										Cloneable(true).
										MaxItems(10).
										Columns(2).
										Field(tinoleaf.NewInputText("name", "Tên nhóm").Required().MaxLength(80)).
										Field(
											tinoleaf.NewInputRadio("display", "Kiểu hiển thị").
												Required().
												DisabledWhen(tinoleaf.WhenUntypedEq("locked", true)).
												Default("buttons").
												Buttons().
												OptionButton("buttons", "Nút chọn", schema.IconBlocks, schema.ColorInfo).
												OptionButton("dropdown", "Danh sách thả", schema.IconList, schema.ColorNeutral).
												OptionButton("swatch", "Ô màu", schema.IconTag, schema.ColorWarning),
										).
										Field(
											tinoleaf.NewInputText("swatch_note", "Ghi chú ô màu").
												VisibleWhen(tinoleaf.WhenUntypedEq("display", "swatch")).
												ColumnSpanFull(),
										).
										// docs:start product-dependent-options
										Field(
											tinoleaf.NewInputSelect("show_if_group", "Hiện khi chọn nhóm").
												Hint("Chỉ liệt kê các nhóm đứng trước nhóm này trong cùng biểu mẫu.").
												Placeholder("Luôn hiện").
												OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[models.User]) ([]schema.Choice, error) {
													return precedingOptionGroups(oc), nil
												}),
										).
										Field(
											tinoleaf.NewInputSelect("show_if_value", "Hiện khi chọn giá trị").
												VisibleWhen(tinoleaf.WhenUntypedFilled("show_if_group")).
												Placeholder("Chọn giá trị của nhóm trên").
												Searchable().
												OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[models.User]) ([]schema.Choice, error) {
													return selectedGroupValues(oc), nil
												}).
												DependsOn("show_if_group"),
										).
										// docs:end
										Field(
											tinoleaf.NewUntypedRepeater("values").
												Label("Giá trị lựa chọn").
												VisibleWhen(tinoleaf.WhenUntypedIn("display", "buttons", "dropdown")).
												ColumnSpanFull().
												AddLabel("Thêm giá trị").
												ItemKey("code").
												ItemLabel("label").
												LockField("locked").
												MinItems(1).
												MaxItems(30).
												Field(tinoleaf.NewInputText("label", "Nhãn").Required().MaxLength(40)),
										),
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
								// docs:start product-hidden-reason
								Field(tinoleaf.NewToggle(&p.IsVisible).Label("Hiện trên cửa hàng").Default(true)).
								Field(
									tinoleaf.NewTextarea(&p.HiddenReason).
										Label("Lý do tạm ẩn").
										Hint("Chỉ hiện khi tắt Hiện trên cửa hàng.").
										Rows(3).
										MaxLength(500).
										VisibleWhen(tinoleaf.WhenEq(&p.IsVisible, false)),
								),
							// docs:end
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
						).
						// docs:end
						Entry(
							tinoleaf.NewJSONEntry(&p.OptionGroups).
								Label("Nhóm lựa chọn").
								Placeholder("Chưa có nhóm lựa chọn").
								ColumnSpanFull(),
						),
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
						).
						// docs:start product-download-entry
						Entry(
							tinoleaf.NewTextEntry(&p.ImagePath).
								Label("Tải ảnh gốc").
								Placeholder("Chưa có ảnh").
								URL(func(p *models.Product) string {
									if p.ImagePath == nil || *p.ImagePath == "" {
										return ""
									}
									return fmt.Sprintf("%s/_files/products/%d/image_path", services.AdminPathFromEnv(), p.ID)
								}).
								Download(),
						),
					// docs:end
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
		HeaderActions: []tinoleaf.RecordAction[models.Product, models.User]{
			draftDescriptionAction(),
			viewCategoryAction(),
		},
		// The product's tags: attach or detach them on the edit page.
		// docs:start product-tags-empty-action
		Relations: []tinoleaf.RelationOf[models.Product, models.User]{
			tinoleaf.NewBelongsToMany[models.Product, models.Tag, models.User]("tags", "tags", Tags(), func(t *models.Tag) *string { return &t.Name }).
				Title("Nhãn").
				Table(func(t *models.Tag) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&t.Name).Label("Tên").Searchable().Sortable()).
						DefaultSort(&t.Name, tinoleaf.Asc).
						EmptyState("Sản phẩm chưa có nhãn", "Gắn nhãn để lọc sản phẩm nhanh hơn.")
				}).
				EmptyAction("Xem danh sách nhãn", func(*models.Product) string {
					return services.AdminPathFromEnv() + "/tags"
				}),
		},
		// docs:end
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
				HiddenReason: in.HiddenReason,
				ImagePath:    in.ImagePath,
				Description:  in.Description,
				Specs:        toSpecsJSON(in.Specs),
				OptionGroups: assignOptionGroupCodes(in.OptionGroups),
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
				"hidden_reason": in.HiddenReason,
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
			if v, ok := in.OptionGroups.Get(); ok {
				if v == nil {
					vals["option_groups"] = nil
				} else {
					vals["option_groups"] = assignOptionGroupCodes(v)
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

// precedingOptionGroups returns choices for option_groups placed before the current repeater item.
func precedingOptionGroups(oc *tinoleaf.OptionsContext[models.User]) []schema.Choice {
	groups := parseOptionGroupsForm(oc.Form)
	limit := len(groups)
	if len(oc.ItemIndex) > 0 && oc.ItemIndex[0] < limit {
		limit = oc.ItemIndex[0]
	}
	out := make([]schema.Choice, 0, limit)
	for _, g := range groups[:limit] {
		code, _ := g["code"].(string)
		name, _ := g["name"].(string)
		if code != "" && name != "" {
			out = append(out, schema.Choice{Value: code, Label: name})
		}
	}
	return out
}

// selectedGroupValues returns the values of the preceding option group selected in item.show_if_group.
func selectedGroupValues(oc *tinoleaf.OptionsContext[models.User]) []schema.Choice {
	wanted := rawJSONString(oc.Item["show_if_group"])
	if wanted == "" {
		return nil
	}
	groups := parseOptionGroupsForm(oc.Form)
	limit := len(groups)
	if len(oc.ItemIndex) > 0 && oc.ItemIndex[0] < limit {
		limit = oc.ItemIndex[0]
	}
	for _, g := range groups[:limit] {
		if code, _ := g["code"].(string); code != wanted {
			continue
		}
		vals := optionGroupValues(g)
		out := make([]schema.Choice, 0, len(vals))
		for _, v := range vals {
			vc, _ := v["code"].(string)
			vl, _ := v["label"].(string)
			if vc != "" && vl != "" {
				out = append(out, schema.Choice{Value: vc, Label: vl})
			}
		}
		return out
	}
	return nil
}

func parseOptionGroupsForm(form map[string]jsontext.Value) []map[string]any {
	if form == nil {
		return nil
	}
	raw, ok := form["option_groups"]
	if !ok || len(raw) == 0 {
		return nil
	}
	var groups []map[string]any
	if err := stdjson.Unmarshal(raw, &groups); err != nil {
		return nil
	}
	return groups
}

func rawJSONString(raw jsontext.Value) string {
	if raw.Kind() != '"' {
		return ""
	}
	var s string
	_ = stdjson.Unmarshal(raw, &s)
	return s
}

// docs:start product-option-group-codes

// assignOptionGroupCodes stamps incremental g_<n> and v_<n> keys onto new Repeater items that arrived
// without a code; existing keys stay unchanged, and v_<n> increments across all groups.
func assignOptionGroupCodes(raw *stdjson.RawMessage) *db.JSON[stdjson.RawMessage] {
	if raw == nil || len(*raw) == 0 || string(*raw) == "null" {
		return nil
	}
	var groups []map[string]any
	if err := stdjson.Unmarshal(*raw, &groups); err != nil {
		v := db.NewJSON(*raw)
		return &v
	}
	if groups == nil {
		groups = []map[string]any{}
	}
	nextGroup := nextOptionCode(groups, "g_")
	nextVal := uint64(1)
	for _, g := range groups {
		if n := nextOptionCode(optionGroupValues(g), "v_"); n > nextVal {
			nextVal = n
		}
	}
	for _, g := range groups {
		if g == nil {
			continue
		}
		if code, _ := g["code"].(string); code == "" {
			g["code"] = fmt.Sprintf("g_%d", nextGroup)
			nextGroup++
		}
		for _, v := range optionGroupValues(g) {
			if code, _ := v["code"].(string); code == "" {
				v["code"] = fmt.Sprintf("v_%d", nextVal)
				nextVal++
			}
		}
	}
	encoded, err := stdjson.Marshal(groups)
	if err != nil {
		v := db.NewJSON(*raw)
		return &v
	}
	v := db.NewJSON(stdjson.RawMessage(encoded))
	return &v
}

func optionGroupValues(group map[string]any) []map[string]any {
	if group == nil {
		return nil
	}
	rawVals, ok := group["values"].([]any)
	if !ok {
		return nil
	}
	vals := make([]map[string]any, 0, len(rawVals))
	for _, item := range rawVals {
		if m, ok := item.(map[string]any); ok {
			vals = append(vals, m)
		}
	}
	return vals
}

func nextOptionCode(items []map[string]any, prefix string) uint64 {
	var maxN uint64
	for _, item := range items {
		code, _ := item["code"].(string)
		if rest, ok := strings.CutPrefix(code, prefix); ok {
			if n, err := strconv.ParseUint(rest, 10, 64); err == nil && n > maxN {
				maxN = n
			}
		}
	}
	return maxN + 1
}

// docs:end

// docs:start product-fill-description

// draftDescriptionAction fills the product's description input on the edit page from a fixed template
// without saving, letting the editor review or undo before clicking Save.
func draftDescriptionAction() *tinoleaf.Action[models.Product, models.User] {
	return tinoleaf.NewAction[models.Product, models.User]("draft-description", "Viết mô tả mẫu").
		Icon(schema.IconDoc).
		CanRun(policies.ProductUpdate).
		Handle(func(ctx tinoleaf.ActionContext[models.User], p *models.Product) (tinoleaf.ActionOutcome, error) {
			catName := "tiệm bánh"
			if cat, err := model.Find[models.Category](ctx, p.CategoryID); err == nil && cat.Name != "" {
				catName = cat.Name
			}
			draft := fmt.Sprintf(
				"%s thuộc danh mục %s — làm mới mỗi ngày từ nguyên liệu chọn lọc tại Tiệm bánh Lá.",
				p.Name,
				catName,
			)
			return tinoleaf.ActionSuccess("Đã điền mô tả mẫu").
				WithBody("Kiểm tra nội dung rồi bấm Lưu để áp dụng.").
				FillForm(map[string]any{
					"description": draft,
				}), nil
		})
}

// docs:end

// docs:start product-link-action

// viewCategoryAction links the product's edit and view page headers to its category edit page.
func viewCategoryAction() *tinoleaf.Action[models.Product, models.User] {
	return tinoleaf.NewAction[models.Product, models.User]("view-category", "Xem danh mục").
		Icon(schema.IconTag).
		CanRun(func(*models.Product) auth.Ability[models.User] { return policies.CategoryViewAny }).
		URL(func(p *models.Product) string {
			if p.CategoryID <= 0 {
				return ""
			}
			return fmt.Sprintf("%s/categories/%d/edit", services.AdminPathFromEnv(), p.CategoryID)
		})
}

// docs:end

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
	HiddenReason *string                        `json:"hidden_reason"`
	ImagePath    *string                        `json:"image_path"`
	Description  *string                        `json:"description"`
	Specs        *string                        `json:"specs"`
	OptionGroups *stdjson.RawMessage            `json:"option_groups"`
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
		rule.Field(&f.Name, rule.Required, rule.Max(120)),
		rule.Field(&f.SKU, rule.Required, rule.Max(255), model.Unique[models.Product]()),
		rule.Field(&f.Price, rule.Required, rule.Min(0)),
		rule.Field(&f.ComparePrice, rule.Min(0)),
		rule.Field(&f.SalePrice, rule.Min(0)),
		rule.Field(&f.Stock, rule.Min(0)),
		rule.Field(&f.HiddenReason, rule.Max(500)),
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
	CategoryID   validation.Sometimes[int64]               `json:"category_id"`
	Name         validation.Sometimes[string]              `json:"name"`
	SKU          validation.Sometimes[string]              `json:"sku"`
	Price        validation.Sometimes[int64]               `json:"price"`
	ComparePrice validation.Sometimes[*int64]              `json:"compare_price"`
	OnSale       validation.Sometimes[bool]                `json:"on_sale"`
	SalePrice    validation.Sometimes[*int64]              `json:"sale_price"`
	Stock        validation.Sometimes[int32]               `json:"stock"`
	IsVisible    validation.Sometimes[bool]                `json:"is_visible"`
	HiddenReason validation.Sometimes[*string]             `json:"hidden_reason"`
	ImagePath    validation.Sometimes[*string]             `json:"image_path"`
	Description  validation.Sometimes[*string]             `json:"description"`
	Specs        validation.Sometimes[*string]             `json:"specs"`
	OptionGroups validation.Sometimes[*stdjson.RawMessage] `json:"option_groups"`
	Options      validation.Sometimes[[]string]            `json:"options"`
	Allergens    validation.Sometimes[[]string]            `json:"allergens"`
	Channels     validation.Sometimes[[]string]            `json:"channels"`
	// TagIDs are the keys of the product's tags; Tinoleaf saves them in the product_tag join table.
	TagIDs validation.Sometimes[[]string] `json:"tag_ids"`
}

// Rules validates fields for updating a product, ignoring the edited record's own SKU.
func (f *ProductUpdateInput) Rules(r *web.Request) (validation.Rules, error) {
	return validation.For(f,
		rule.Field(&f.CategoryID, rule.Required, model.Exists[models.Category]()),
		rule.Field(&f.Name, rule.Required, rule.Max(120)),
		rule.Field(&f.SKU, rule.Required, rule.Max(255), model.Unique[models.Product]().Ignore(routeKey(r))),
		rule.Field(&f.Price, rule.Required, rule.Min(0)),
		rule.Field(&f.ComparePrice, rule.Min(0)),
		rule.Field(&f.SalePrice, rule.Min(0)),
		rule.Field(&f.Stock, rule.Min(0)),
		rule.Field(&f.HiddenReason, rule.Max(500)),
		rule.Field(&f.ImagePath, rule.Max(512)),
		rule.Field(&f.Description, rule.Max(10_000)),
		rule.Field(&f.Options, rule.Max(6), rule.Each(rule.Required, rule.Max(32))),
		rule.Field(&f.Allergens, rule.Max(5), rule.Each(rule.In("milk", "egg", "nut", "gluten"))),
		rule.Field(&f.Channels, rule.Max(2), rule.Each(rule.In("web", "pos"))),
		rule.Field(&f.TagIDs, rule.Max(5)),
	), nil
}

// docs:end
