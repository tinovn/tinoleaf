package tinoleaf_test

import (
	"context"
	stdjson "encoding/json"
	json "encoding/json/v2"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type v120CatalogItem struct {
	ID          int64                       `json:"id"`
	Name        string                      `json:"name"`
	CategoryID  int64                       `json:"category_id"`
	DisplayMode string                      `json:"display_mode"`
	Description *string                     `json:"description"`
	Photos      db.JSON[[]string]           `json:"photos"`
	Price       int64                       `json:"price"`
	Stock       int                         `json:"stock"`
	Visible     bool                        `json:"visible"`
	AvailableOn *date.Date                  `json:"available_on"`
	PublishedAt *time.Time                  `json:"published_at"`
	Tags        db.JSON[[]string]           `json:"tags"`
	Channels    db.JSON[[]string]           `json:"channels"`
	Allergens   db.JSON[[]string]           `json:"allergens"`
	Specs       *string                     `json:"specs"`
	Groups      db.JSON[stdjson.RawMessage] `json:"groups"`
	Password    string                      `json:"password"`
	APIKey      string                      `json:"api_key"`
	CreatedAt   time.Time                   `json:"created_at"`
	UpdatedAt   time.Time                   `json:"updated_at"`
}

type v120Product struct {
	ID         int64     `json:"id" db:"id"`
	Name       string    `json:"name" db:"name"`
	SKU        string    `json:"sku" db:"sku"`
	CategoryID int64     `json:"category_id" db:"category_id"`
	Price      int64     `json:"price" db:"price"`
	Visible    bool      `json:"visible" db:"visible"`
	CreatedAt  time.Time `json:"created_at" db:"created_at"`
	UpdatedAt  time.Time `json:"updated_at" db:"updated_at"`
}

func (v120Product) TableName() string { return "products" }

// Intentionally omits rule.In on SKU to verify Tinoleaf's intrinsic Radio choice check on POST /_records.
type v120ProductCreateInput struct {
	Name       string                     `json:"name"`
	SKU        string                     `json:"sku"`
	CategoryID int64                      `json:"category_id"`
	Price      int64                      `json:"price"`
	Visible    validation.Sometimes[bool] `json:"visible"`
}

func (in *v120ProductCreateInput) Rules() validation.Rules {
	return validation.For(
		in,
		rule.Field(&in.Name, rule.Required, rule.Max(120)),
		rule.Field(&in.SKU, rule.Required),
		rule.Field(&in.CategoryID, rule.Required, model.Exists[Category]()),
		rule.Field(&in.Price, rule.Min(0)),
	)
}

type v120ProductUpdateInput struct {
	Name       validation.Sometimes[string] `json:"name"`
	SKU        validation.Sometimes[string] `json:"sku"`
	CategoryID validation.Sometimes[int64]  `json:"category_id"`
	Price      validation.Sometimes[int64]  `json:"price"`
	Visible    validation.Sometimes[bool]   `json:"visible"`
}

func (in *v120ProductUpdateInput) Rules() validation.Rules {
	return validation.For(
		in,
		rule.Field(&in.Name, rule.Required, rule.Max(120)),
		rule.Field(&in.SKU, rule.Required),
		rule.Field(&in.CategoryID, rule.Required, model.Exists[Category]()),
		rule.Field(&in.Price, rule.Min(0)),
	)
}

func TestV120FormDefaultsFixtureAndAll14KeepOnCreateAnother(t *testing.T) {
	allow := func(context.Context, *User) error { return auth.Allow(true) }

	defaultCat := &tinoleaf.Resource[Category, User]{
		Slug:        "categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table:       func(c *Category) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)) },
		Query:       func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny:  allow, CanCreate: allow,
		CanView:   func(*Category) auth.Ability[User] { return allow },
		CanUpdate: func(*Category) auth.Ability[User] { return allow },
		CanDelete: func(*Category) auth.Ability[User] { return allow },
	}

	// 1. Default builders emit zero v1.20 const-true flags (byte-compatible with 0.3.2).
	defaultItems := &tinoleaf.Resource[v120CatalogItem, User]{
		Slug:        "default-items",
		Icon:        tinoschema.IconCube,
		Label:       "mục",
		PluralLabel: "Mục",
		Table: func(m *v120CatalogItem) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Name))
		},
		Form: func(m *v120CatalogItem) *tinoleaf.Form {
			return tinoleaf.NewForm().
				UnsavedWarning(true).
				FloatingSaveBar(true).
				Field(tinoleaf.NewTextInput(&m.Name).Label("Tên").MaxLength(120).CharacterCount(true)).
				Field(tinoleaf.NewTextarea(&m.Description).Label("Mô tả").MaxLength(500).CharacterCount(true)).
				Field(tinoleaf.NewFileUpload(&m.Photos).Label("Ảnh").Image().Multiple().ConstraintsHint(true)).
				Field(tinoleaf.NewRadio(&m.DisplayMode).Label("Kiểu").Option("standard", "Thông thường"))
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, _ categoryInput) (*v120CatalogItem, error) {
			return &v120CatalogItem{}, nil
		}),
		Query:      func(context.Context, *User) *model.Builder[v120CatalogItem] { return model.Query[v120CatalogItem]() },
		CanViewAny: allow, CanCreate: allow,
		CanView:   func(*v120CatalogItem) auth.Ability[User] { return allow },
		CanUpdate: func(*v120CatalogItem) auth.Ability[User] { return allow },
		CanDelete: func(*v120CatalogItem) auth.Ability[User] { return allow },
	}

	// 2. Fixture form.v1-20.json matches Go builders.
	type fixtureItem struct{ v120CatalogItem }
	fixtureRes := &tinoleaf.Resource[fixtureItem, User]{
		Slug:          "fixture-items",
		Icon:          tinoschema.IconCube,
		Label:         "sản phẩm",
		PluralLabel:   "Sản phẩm",
		CreateAnother: true,
		Table: func(m *fixtureItem) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Name))
		},
		Form: func(m *fixtureItem) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Columns(2).
				UnsavedWarning(false).
				FloatingSaveBar(false).
				Section(
					tinoleaf.NewSection("Thông tin sản phẩm").
						Field(
							tinoleaf.NewTextInput(&m.Name).
								Label("Tên sản phẩm").
								Required().
								MaxLength(120).
								CharacterCount(false),
						).
						Field(
							tinoleaf.NewSelect(&m.CategoryID).
								Label("Danh mục").
								Relationship(func(c *Category) *string { return &c.Name }).
								Searchable().
								Required().
								KeepOnCreateAnother(),
						).
						Field(
							tinoleaf.NewRadio(&m.DisplayMode).
								Label("Kiểu hiển thị").
								Required().
								Default("featured").
								Buttons().
								KeepOnCreateAnother().
								OptionsWithDescription(
									tinoschema.ChoiceWithDescription{
										Value:       "featured",
										Label:       "Nổi bật",
										Description: "Ưu tiên đầu danh sách",
										Icon:        tinoschema.IconCrown,
										Color:       tinoschema.ColorWarning,
									},
									tinoschema.ChoiceWithDescription{
										Value: "standard",
										Label: "Thông thường",
										Icon:  tinoschema.IconCube,
										Color: tinoschema.ColorNeutral,
									},
									tinoschema.ChoiceWithDescription{
										Value: "hidden",
										Label: "Ẩn khỏi cửa hàng",
										Icon:  tinoschema.IconLock,
										Color: tinoschema.ColorDanger,
									},
								),
						).
						Field(
							tinoleaf.NewTextarea(&m.Description).
								Label("Mô tả").
								ColumnSpanFull().
								MaxLength(500).
								Rows(4).
								CharacterCount(false).
								KeepOnCreateAnother(),
						).
						Field(
							tinoleaf.NewFileUpload(&m.Photos).
								Label("Ảnh sản phẩm").
								ColumnSpanFull().
								Image().
								Multiple().
								MaxFiles(5).
								MaxKB(5120).
								AcceptedTypes("image/jpeg", "image/png", "image/webp").
								ConstraintsHint(false),
						),
				)
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, _ categoryInput) (*fixtureItem, error) {
			return &fixtureItem{}, nil
		}),
		Query:      func(context.Context, *User) *model.Builder[fixtureItem] { return model.Query[fixtureItem]() },
		CanViewAny: allow, CanCreate: allow,
		CanView:   func(*fixtureItem) auth.Ability[User] { return allow },
		CanUpdate: func(*fixtureItem) auth.Ability[User] { return allow },
		CanDelete: func(*fixtureItem) auth.Ability[User] { return allow },
	}

	// 3. All 14 non-upload field builders expose KeepOnCreateAnother().
	type all14Item struct{ v120CatalogItem }
	all14Res := &tinoleaf.Resource[all14Item, User]{
		Slug:        "all14-items",
		Icon:        tinoschema.IconCube,
		Label:       "mục",
		PluralLabel: "Mục",
		Table: func(m *all14Item) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Name))
		},
		Form: func(m *all14Item) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&m.Name).KeepOnCreateAnother()).
				Field(tinoleaf.NewTextarea(&m.Description).KeepOnCreateAnother()).
				Field(tinoleaf.NewSelect(&m.CategoryID).Option("1", "A").KeepOnCreateAnother()).
				Field(tinoleaf.NewToggle(&m.Visible).KeepOnCreateAnother()).
				Field(tinoleaf.NewNumberInput(&m.Stock).KeepOnCreateAnother()).
				Field(tinoleaf.NewMoneyInput(&m.Price).KeepOnCreateAnother()).
				Field(tinoleaf.NewDatePicker(&m.AvailableOn).KeepOnCreateAnother()).
				Field(tinoleaf.NewDateTimePicker(&m.PublishedAt).KeepOnCreateAnother()).
				Field(tinoleaf.NewMultiSelect(&m.Allergens).Option("milk", "Sữa").KeepOnCreateAnother()).
				Field(tinoleaf.NewCheckboxList(&m.Channels).Option("web", "Web").KeepOnCreateAnother()).
				Field(tinoleaf.NewRadio(&m.DisplayMode).Buttons().OptionButton("standard", "Chuẩn", tinoschema.IconCube, tinoschema.ColorNeutral).KeepOnCreateAnother()).
				Field(tinoleaf.NewTagsInput(&m.Tags).KeepOnCreateAnother()).
				Field(tinoleaf.NewJSONInput(&m.Specs).KeepOnCreateAnother()).
				Field(tinoleaf.NewRepeater(&m.Groups).Field(tinoleaf.NewInputText("title", "Tiêu đề")).KeepOnCreateAnother())
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, _ categoryInput) (*all14Item, error) {
			return &all14Item{}, nil
		}),
		Query:      func(context.Context, *User) *model.Builder[all14Item] { return model.Query[all14Item]() },
		CanViewAny: allow, CanCreate: allow,
		CanView:   func(*all14Item) auth.Ability[User] { return allow },
		CanUpdate: func(*all14Item) auth.Ability[User] { return allow },
		CanDelete: func(*all14Item) auth.Ability[User] { return allow },
	}

	c := newApp(t, adminPanel().Resource(defaultCat).Resource(defaultItems).Resource(fixtureRes).Resource(all14Res))
	admin := makeUser(t, c, "v120-admin@example.vn", true, false)
	a := c.ActingAs(admin)

	defPage := pageOf(t, a.Get("/admin/_schema?page=default-items/create").AssertOK().Body)
	defBytes, err := json.Marshal(defPage.Form)
	if err != nil {
		t.Fatal(err)
	}
	defStr := string(defBytes)
	for _, absent := range []string{
		"create_another",
		"no_unsaved_warning",
		"no_floating_save_bar",
		"no_character_count",
		"no_constraints_hint",
		"keep_on_create_another",
		"buttons",
	} {
		if strings.Contains(defStr, absent) {
			t.Fatalf("default 0.3.2 form JSON must not contain %q: %s", absent, defStr)
		}
	}

	fixPage := pageOf(t, a.Get("/admin/_schema?page=fixture-items/create").AssertOK().Body)
	fixGot, err := json.Marshal(fixPage.Form)
	if err != nil {
		t.Fatal(err)
	}
	fixWant, err := os.ReadFile(filepath.Join("..", "schema", "v1", "fixtures", "form.v1-20.json"))
	if err != nil {
		t.Fatal(err)
	}
	sameJSON(t, fixGot, fixWant)

	all14Page := pageOf(t, a.Get("/admin/_schema?page=all14-items/create").AssertOK().Body)
	all14Bytes, err := json.Marshal(all14Page.Form)
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Count(string(all14Bytes), `"keep_on_create_another":true`); got != 14 {
		t.Fatalf("expected 14 keep_on_create_another flags, got %d in %s", got, all14Bytes)
	}
}

func TestV120PanelCheckRejectsInvalidRadioButtonsAndSensitiveKeep(t *testing.T) {
	allow := func(context.Context, *User) error { return auth.Allow(true) }
	makeBadPanel := func(buildForm func(*v120CatalogItem) *tinoleaf.Form) *tinoleaf.Panel[User] {
		res := &tinoleaf.Resource[v120CatalogItem, User]{
			Slug:        "items",
			Icon:        tinoschema.IconCube,
			Label:       "mục",
			PluralLabel: "Mục",
			Table: func(m *v120CatalogItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Name))
			},
			Form:       buildForm,
			Query:      func(context.Context, *User) *model.Builder[v120CatalogItem] { return model.Query[v120CatalogItem]() },
			CanViewAny: allow, CanCreate: allow,
			CanView:   func(*v120CatalogItem) auth.Ability[User] { return allow },
			CanUpdate: func(*v120CatalogItem) auth.Ability[User] { return allow },
			CanDelete: func(*v120CatalogItem) auth.Ability[User] { return allow },
		}
		return tinoleaf.NewPanel[User]("admin").Access(allow).Resource(res)
	}

	checkPanelError(t, makeBadPanel(func(m *v120CatalogItem) *tinoleaf.Form {
		return tinoleaf.NewForm().Field(tinoleaf.NewRadio(&m.DisplayMode).Option("a", "A").Cards().Buttons())
	}), "Radio `display_mode` cannot enable both cards() and buttons()")

	checkPanelError(t, makeBadPanel(func(m *v120CatalogItem) *tinoleaf.Form {
		return tinoleaf.NewForm().Field(
			tinoleaf.NewRadio(&m.DisplayMode).Buttons().
				Option("o1", "1").Option("o2", "2").Option("o3", "3").
				Option("o4", "4").Option("o5", "5").Option("o6", "6").Option("o7", "7"),
		)
	}), "Radio `display_mode` with buttons() supports 1 to 6 options (got 7)")

	checkPanelError(t, makeBadPanel(func(m *v120CatalogItem) *tinoleaf.Form {
		return tinoleaf.NewForm().Field(tinoleaf.NewRadio(&m.DisplayMode).Buttons())
	}), "Radio `display_mode` with buttons() supports 1 to 6 options (got 0)")

	checkPanelError(t, makeBadPanel(func(m *v120CatalogItem) *tinoleaf.Form {
		return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&m.Password).KeepOnCreateAnother())
	}), "Field `password` cannot use keep_on_create_another()")

	checkPanelError(t, makeBadPanel(func(m *v120CatalogItem) *tinoleaf.Form {
		return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&m.APIKey).KeepOnCreateAnother())
	}), "Field `api_key` cannot use keep_on_create_another()")

	for _, sensitiveName := range []string{"password_confirmation", "token", "secret", "recovery_code"} {
		cp := tinoleaf.NewCustomPage[User]("cfg", "Cấu hình").
			Icon(tinoschema.IconGear).
			CanAccess(allow).
			Form(
				tinoleaf.NewPageForm[struct{}, User]("main", "Chính").
					Form(func(f *tinoleaf.Form) *tinoleaf.Form {
						return f.Field(tinoleaf.NewInputText(sensitiveName, "Bí mật").KeepOnCreateAnother())
					}),
			)
		p := tinoleaf.NewPanel[User]("admin").Access(allow).CustomPage(cp)
		checkPanelError(t, p, "Field `"+sensitiveName+"` cannot use keep_on_create_another()")
	}
}

func TestV120CreateAnotherScopingEditableBadgeAndRadioButtonsRuntime(t *testing.T) {
	viewerEmail := "v120-viewer@example.vn"
	canPanel := func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
	onlyAdmin := func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin && u.Email != viewerEmail) }

	prodRes := &tinoleaf.Resource[v120Product, User]{
		Slug:          "products",
		Icon:          tinoschema.IconCube,
		Label:         "sản phẩm",
		PluralLabel:   "Sản phẩm",
		CreateAnother: true,
		Table: func(p *v120Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên sản phẩm")).
				Column(
					tinoleaf.NewBadgeColumn(&p.SKU).
						Label("Kiểu hiển thị").
						Editable().
						Option("featured", "Nổi bật", tinoschema.ColorWarning).
						Option("standard", "Thông thường", tinoschema.ColorNeutral).
						Option("hidden", "Ẩn khỏi cửa hàng", tinoschema.ColorDanger),
				).
				EditAction()
		},
		Form: func(p *v120Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Columns(2).
				UnsavedWarning(false).
				FloatingSaveBar(false).
				Field(tinoleaf.NewTextInput(&p.Name).Label("Tên sản phẩm").Required().MaxLength(120).CharacterCount(false)).
				Field(tinoleaf.NewSelect(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name }).Required().KeepOnCreateAnother()).
				Field(
					tinoleaf.NewRadio(&p.SKU).
						Label("Kiểu hiển thị").
						Required().
						Default("featured").
						Buttons().
						KeepOnCreateAnother().
						OptionButton("featured", "Nổi bật", tinoschema.IconCrown, tinoschema.ColorWarning).
						OptionButton("standard", "Thông thường", tinoschema.IconCube, tinoschema.ColorNeutral).
						OptionButton("hidden", "Ẩn khỏi cửa hàng", tinoschema.IconLock, tinoschema.ColorDanger),
				).
				Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá").KeepOnCreateAnother()).
				Field(tinoleaf.NewToggle(&p.Visible).Label("Hiện").Default(true))
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v120ProductCreateInput) (*v120Product, error) {
			vis := true
			if v, ok := in.Visible.Get(); ok {
				vis = v
			}
			rec := v120Product{
				Name:       in.Name,
				SKU:        in.SKU,
				CategoryID: in.CategoryID,
				Price:      in.Price,
				Visible:    vis,
			}
			return &rec, model.Create(ctx, &rec)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, rec *v120Product, in v120ProductUpdateInput) error {
			if v, ok := in.Name.Get(); ok {
				rec.Name = v
			}
			if v, ok := in.SKU.Get(); ok {
				rec.SKU = v
			}
			return model.Save(ctx, rec)
		}),
		Query:      func(context.Context, *User) *model.Builder[v120Product] { return model.Query[v120Product]() },
		CanViewAny: canPanel,
		CanView:    func(*v120Product) auth.Ability[User] { return canPanel },
		CanCreate:  onlyAdmin,
		CanUpdate:  func(*v120Product) auth.Ability[User] { return onlyAdmin },
		CanDelete:  func(*v120Product) auth.Ability[User] { return onlyAdmin },
	}

	settingsPage := tinoleaf.NewCustomPage[User]("settings", "Cài đặt").
		Icon(tinoschema.IconGear).
		CanAccess(canPanel).
		Form(
			tinoleaf.NewPageForm[struct{}, User]("general", "Cài đặt chung").
				Form(func(f *tinoleaf.Form) *tinoleaf.Form {
					return f.Field(tinoleaf.NewInputText("site_name", "Tên trang"))
				}),
		)

	p := tinoleaf.NewPanel[User]("admin").
		Access(canPanel).
		Resource(prodRes).
		Resource(categoriesResource(true)).
		CustomPage(settingsPage)

	c := newApp(t, p)
	admin := makeUser(t, c, "v120-boss@example.vn", true, false)
	viewer := makeUser(t, c, viewerEmail, true, false)

	cat := Category{Name: "Bánh kem"}
	if err := model.Create(c.Context(), &cat); err != nil {
		t.Fatal(err)
	}
	existing := v120Product{Name: "Bánh dâu", SKU: "featured", CategoryID: cat.ID, Price: 150_000, Visible: true}
	if err := model.Create(c.Context(), &existing); err != nil {
		t.Fatal(err)
	}
	existingID := strconv.FormatInt(existing.ID, 10)

	asAdmin := c.ActingAs(admin)
	asViewer := c.ActingAs(viewer)

	// 1. Create page emits create_another: true for admin; 403 for viewer without CanCreate.
	createPage := pageOf(t, asAdmin.Get("/admin/_schema?page=products/create").AssertOK().Body)
	if !createPage.Form.CreateAnother || !createPage.Form.NoUnsavedWarning || !createPage.Form.NoFloatingSaveBar {
		t.Fatalf("expected create_another/no_unsaved_warning/no_floating_save_bar on create form: %+v", createPage.Form)
	}
	asViewer.Get("/admin/_schema?page=products/create").AssertForbidden()

	// 2. Edit page, CustomPage form block, and CreateAnother:false resource never emit create_another.
	editPage := pageOf(t, asAdmin.Get("/admin/_schema?page=products/"+existingID+"/edit").AssertOK().Body)
	if editPage.Form.CreateAnother {
		t.Fatalf("edit page must not emit create_another")
	}
	customPage := pageOf(t, asAdmin.Get("/admin/_schema?page=settings").AssertOK().Body)
	customBytes, _ := json.Marshal(customPage.Blocks)
	if strings.Contains(string(customBytes), "create_another") {
		t.Fatalf("custom page form block must not emit create_another: %s", customBytes)
	}
	catCreate := pageOf(t, asAdmin.Get("/admin/_schema?page=categories/create").AssertOK().Body)
	if catCreate.Form.CreateAnother {
		t.Fatalf("categories (CreateAnother:false) must not emit create_another")
	}

	// 3. BadgeColumn.Editable() paired with Radio.Buttons() resolves EditableCellKindSelect.
	listPage := pageOf(t, asAdmin.Get("/admin/_schema?page=products").AssertOK().Body)
	badgeCol := listPage.Table.Columns[1].(tinoschema.BadgeColumn)
	if badgeCol.Editable == nil || badgeCol.Editable.Kind != tinoschema.EditableCellSelect || len(badgeCol.Editable.Options) != 3 {
		t.Fatalf("unexpected editable badge spec for Radio.Buttons(): %+v", badgeCol.Editable)
	}

	// 4. Runtime POST /admin/_records/products with Radio.Buttons():
	//    valid choice -> 201 (2 sequential create-another records keeping category_id),
	//    unknown string -> 422, boolean true -> 422.
	first := asAdmin.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh tiramisu 1",
		"sku":         "standard",
		"category_id": cat.ID,
		"price":       120_000,
		"visible":     true,
	}).AssertCreated()
	assertSchema(t, "Saved", first.Body)

	second := asAdmin.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh tiramisu 2",
		"sku":         "hidden",
		"category_id": cat.ID,
		"price":       120_000,
		"visible":     true,
	}).AssertCreated()
	assertSchema(t, "Saved", second.Body)
	if first.Body == second.Body {
		t.Fatalf("sequential create-another must create distinct records: %s", first.Body)
	}

	badStr := asAdmin.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh lỗi lựa chọn",
		"sku":         "unknown_choice",
		"category_id": cat.ID,
		"price":       120_000,
	}).AssertUnprocessable()
	if !strings.Contains(badStr.Body, `"sku"`) {
		t.Fatalf("expected 422 error on sku for unknown choice, got %s", badStr.Body)
	}

	badBool := asAdmin.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh lỗi boolean",
		"sku":         true,
		"category_id": cat.ID,
		"price":       120_000,
	}).AssertUnprocessable()
	if !strings.Contains(badBool.Body, `"sku"`) {
		t.Fatalf("expected 422 error on sku for boolean true, got %s", badBool.Body)
	}
}

type v120EntryCreateInput struct {
	Title        string                                   `json:"title"`
	Kind         string                                   `json:"kind"`
	OptionGroups validation.Sometimes[stdjson.RawMessage] `json:"option_groups"`
}

func (in *v120EntryCreateInput) Rules() validation.Rules {
	return validation.For(
		in,
		rule.Field(&in.Title, rule.Required, rule.Max(40)),
		rule.Field(&in.Kind, rule.Required),
	)
}

type v120EntryUpdateInput struct {
	Title        validation.Sometimes[string]             `json:"title"`
	Kind         validation.Sometimes[string]             `json:"kind"`
	OptionGroups validation.Sometimes[stdjson.RawMessage] `json:"option_groups"`
}

func (in *v120EntryUpdateInput) Rules() validation.Rules {
	return validation.For(
		in,
		rule.Field(&in.Title, rule.Required, rule.Max(40)),
		rule.Field(&in.Kind, rule.Required),
	)
}

func TestV120RadioValidationMergesWithSiblingAndRepeaterErrors(t *testing.T) {
	allow := func(context.Context, *User) error { return auth.Allow(true) }

	entryRes := &tinoleaf.Resource[V18Item, User]{
		Slug:        "entries",
		Icon:        tinoschema.IconList,
		Label:       "mục",
		PluralLabel: "Mục",
		Table: func(m *V18Item) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title).Label("Tên mục"))
		},
		Form: func(m *V18Item) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&m.Title).Label("Tên mục").Required().MaxLength(40)).
				Field(
					tinoleaf.NewRadio(&m.Kind).
						Label("Loại mục").
						Required().
						Buttons().
						OptionButton("single", "Một lựa chọn", tinoschema.IconCube, tinoschema.ColorInfo).
						OptionButton("multi", "Nhiều lựa chọn", tinoschema.IconList, tinoschema.ColorWarning),
				).
				Field(
					tinoleaf.NewRepeater(&m.OptionGroups).
						Label("Danh sách con").
						Field(tinoleaf.NewInputText("label", "Nhãn").Required().MaxLength(40)).
						Field(
							tinoleaf.NewInputRadio("display", "Kiểu hiển thị").
								Required().
								Buttons().
								OptionButton("buttons", "Nút chọn", tinoschema.IconBlocks, tinoschema.ColorInfo).
								OptionButton("swatch", "Ô màu", tinoschema.IconTag, tinoschema.ColorWarning),
						),
				)
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v120EntryCreateInput) (*V18Item, error) {
			rec := V18Item{Title: in.Title, Kind: in.Kind, Status: "active"}
			if v, ok := in.OptionGroups.Get(); ok && len(v) > 0 {
				j := db.NewJSON(v)
				rec.OptionGroups = &j
			}
			return &rec, model.Create(ctx, &rec)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, rec *V18Item, in v120EntryUpdateInput) error {
			if v, ok := in.Title.Get(); ok {
				rec.Title = v
			}
			if v, ok := in.Kind.Get(); ok {
				rec.Kind = v
			}
			if v, ok := in.OptionGroups.Get(); ok {
				j := db.NewJSON(v)
				rec.OptionGroups = &j
			}
			return model.Save(ctx, rec)
		}),
		Query:      func(context.Context, *User) *model.Builder[V18Item] { return model.Query[V18Item]() },
		CanViewAny: allow,
		CanCreate:  allow,
		CanView:    func(*V18Item) auth.Ability[User] { return allow },
		CanUpdate:  func(*V18Item) auth.Ability[User] { return allow },
		CanDelete:  func(*V18Item) auth.Ability[User] { return allow },
	}

	p := tinoleaf.NewPanel[User]("admin").Access(allow).Resource(entryRes)
	c := newApp(t, p)
	admin := makeUser(t, c, "v120-merge@example.vn", true, false)
	asAdmin := c.ActingAs(admin)

	assertErrors := func(body string, keys ...string) {
		t.Helper()
		var parsed struct {
			Errors map[string][]string `json:"errors"`
		}
		if err := json.Unmarshal([]byte(body), &parsed); err != nil {
			t.Fatalf("decode 422 body: %v (%s)", err, body)
		}
		for _, k := range keys {
			if len(parsed.Errors[k]) == 0 {
				t.Fatalf("expected 422 error on %q, got %v", k, parsed.Errors)
			}
		}
	}

	// Create: invalid sibling + invalid top-level Radio (both unknown string and boolean true).
	resCreateStr := asAdmin.PostJSON("/admin/_records/entries", map[string]any{
		"title": "",
		"kind":  "not_an_option",
	}).AssertUnprocessable()
	assertErrors(resCreateStr.Body, "title", "kind")

	resCreateBool := asAdmin.PostJSON("/admin/_records/entries", map[string]any{
		"title": "",
		"kind":  true,
	}).AssertUnprocessable()
	assertErrors(resCreateBool.Body, "title", "kind")

	// Create: invalid top-level sibling + invalid Repeater sibling + invalid Radio inside Repeater.
	resCreateRep := asAdmin.PostJSON("/admin/_records/entries", map[string]any{
		"title":         "",
		"kind":          "single",
		"option_groups": []map[string]any{{"label": "", "display": "bogus_display"}},
	}).AssertUnprocessable()
	assertErrors(resCreateRep.Body, "title", "option_groups.0.label", "option_groups.0.display")

	// Valid create -> Update: invalid sibling + invalid top-level Radio AND invalid Radio inside Repeater.
	created := asAdmin.PostJSON("/admin/_records/entries", map[string]any{
		"title":         "Mục hợp lệ",
		"kind":          "single",
		"option_groups": []map[string]any{{"label": "Cỡ bánh", "display": "buttons"}},
	}).AssertCreated()
	var saved tinoschema.Saved
	if err := json.Unmarshal([]byte(created.Body), &saved); err != nil {
		t.Fatal(err)
	}

	resUpdateStr := asAdmin.PatchJSON("/admin/_records/entries/"+saved.Key, map[string]any{
		"title": "",
		"kind":  "not_an_option",
	}).AssertUnprocessable()
	assertErrors(resUpdateStr.Body, "title", "kind")

	resUpdateRep := asAdmin.PatchJSON("/admin/_records/entries/"+saved.Key, map[string]any{
		"title":         "",
		"option_groups": []map[string]any{{"label": "", "display": "bogus_display"}},
	}).AssertUnprocessable()
	assertErrors(resUpdateRep.Body, "title", "option_groups.0.label", "option_groups.0.display")
}
