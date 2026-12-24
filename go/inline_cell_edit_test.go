package tinoleaf_test

// Boot-check and HTTP integration tests for inline cell editing (schema/v1 1.15):
//  1. Panel check rules on .Editable() and .EditableOptions(..).
//  2. _schema Column.editable enrichment (and stripping on inherited RelationManager tables).
//  3. _rows RowCan.editable_columns per-row evaluation (CanUpdate, !trashed, DisabledWhen, VisibleWhen).
//  4. PATCH {path}/_records/{resource}/{key}/_cell security ordering (401, CSRF 403, 403 before 400/422,
//     404 out-of-scope & trashed, 422 non-editable / condition-locked / form & input validation,
//     403 + transaction rollback when update leaves Query(user), and preservation of belongs_to_many & Repeater).

import (
	"context"
	stdjson "encoding/json"
	json "encoding/json/v2"
	"net/http"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/schema"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type CellTag struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

func (CellTag) TableName() string { return "cell_tags" }

type CellItem struct {
	ID         int64                        `json:"id"`
	CategoryID int64                        `json:"category_id"`
	Name       string                       `json:"name"`
	Branch     string                       `json:"branch"`
	Price      int64                        `json:"price"`
	Stock      int                          `json:"stock"`
	Status     string                       `json:"status"`
	OnSale     bool                         `json:"on_sale"`
	PromoNote  *string                      `json:"promo_note"`
	Items      *db.JSON[stdjson.RawMessage] `json:"items"`
	APIToken   *string                      `json:"api_token"`
	OwnerID    *int64                       `json:"owner_id"`
	DeletedAt  *time.Time                   `json:"deleted_at"`
	CreatedAt  time.Time                    `json:"created_at"`
	UpdatedAt  time.Time                    `json:"updated_at"`
	CellTags   []CellTag                    `json:"cell_tags,omitzero" model:"belongs_to_many"`
}

func (CellItem) TableName() string { return "cell_items" }

func createCellEditTables(ctx context.Context) error {
	if err := schema.Create(ctx, "cell_items", func(t *schema.Blueprint) {
		t.ID()
		t.BigInteger("category_id").Default(1)
		t.String("name")
		t.String("branch").Default("hn")
		t.BigInteger("price").Default(0)
		t.Integer("stock").Default(0)
		t.String("status").Default("new")
		t.Boolean("on_sale").Default(false)
		t.String("promo_note").Nullable()
		t.JSON("items").Nullable()
		t.String("api_token").Nullable()
		t.BigInteger("owner_id").Nullable()
		t.SoftDeletes()
		t.Timestamps()
	}); err != nil {
		return err
	}
	if err := schema.Create(ctx, "cell_tags", func(t *schema.Blueprint) {
		t.ID()
		t.String("name")
		t.Timestamps()
	}); err != nil {
		return err
	}
	return schema.Create(ctx, "cell_item_cell_tag", func(t *schema.Blueprint) {
		t.BigInteger("cell_item_id")
		t.BigInteger("cell_tag_id")
	})
}

type editCellTagInput struct {
	Name validation.Sometimes[string] `json:"name"`
}

func (in *editCellTagInput) Rules() validation.Rules {
	return validation.For(in, rule.Field(&in.Name, rule.Required))
}

type editCellItemInput struct {
	CategoryID validation.Sometimes[int64]              `json:"category_id"`
	Name       validation.Sometimes[string]             `json:"name"`
	Branch     validation.Sometimes[string]             `json:"branch"`
	Price      validation.Sometimes[int64]              `json:"price"`
	Stock      validation.Sometimes[int]                `json:"stock"`
	Status     validation.Sometimes[string]             `json:"status"`
	OnSale     validation.Sometimes[bool]               `json:"on_sale"`
	PromoNote  validation.Sometimes[*string]            `json:"promo_note"`
	Items      validation.Sometimes[stdjson.RawMessage] `json:"items"`
	TagIDs     validation.Sometimes[[]string]           `json:"tag_ids"`
}

func (in *editCellItemInput) Rules() validation.Rules {
	// Intentionally omits rule.Min(0) on Stock here to prove form NumberInput.Min(0) still blocks negatives.
	return validation.For(
		in,
		rule.Field(&in.Name, rule.Required, rule.Min(3).Message("Tên món tối thiểu 3 ký tự."), rule.Max(80)),
		rule.Field(&in.Branch, rule.Required, rule.In("hn", "hcm")),
		rule.Field(&in.Price, rule.Required, rule.Min(0)),
		rule.Field(&in.Status, rule.Required),
	)
}

const (
	cellAdminEmail    = "cell-admin@example.vn"
	cellStaffEmail    = "cell-staff@example.vn"
	cellViewerEmail   = "cell-viewer@example.vn"
	cellCustomerEmail = "cell-customer@example.vn"
)

func cellRole(u *User) string {
	switch u.Email {
	case cellAdminEmail:
		return "admin"
	case cellStaffEmail:
		return "staff"
	case cellViewerEmail:
		return "viewer"
	default:
		return "customer"
	}
}

func canUseCellPanel(_ context.Context, u *User) error {
	r := cellRole(u)
	return auth.Allow(r == "admin" || r == "staff" || r == "viewer")
}

func cellTagResource() *tinoleaf.Resource[CellTag, User] {
	isAdm := func(_ context.Context, u *User) error { return auth.Allow(cellRole(u) == "admin") }
	return &tinoleaf.Resource[CellTag, User]{
		Slug: "cell-tags", Icon: tinoschema.IconTag, Label: "nhãn", PluralLabel: "Nhãn",
		Table: func(t *CellTag) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&t.Name).Label("Tên"))
		},
		Form: func(t *CellTag) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&t.Name).Label("Tên").Required())
		},
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, rec *CellTag, in editCellTagInput) error {
			if v, ok := in.Name.Get(); ok {
				rec.Name = v
			}
			return model.Save(ctx, rec)
		}),
		Query:      func(context.Context, *User) *model.Builder[CellTag] { return model.Query[CellTag]() },
		CanViewAny: isAdm,
		CanView:    func(*CellTag) auth.Ability[User] { return isAdm },
		CanCreate:  isAdm,
		CanUpdate:  func(*CellTag) auth.Ability[User] { return isAdm },
		CanDelete: func(*CellTag) auth.Ability[User] {
			return func(context.Context, *User) error { return auth.Allow(false) }
		},
	}
}

func cellItemResource() *tinoleaf.Resource[CellItem, User] {
	return &tinoleaf.Resource[CellItem, User]{
		Slug:        "cell-items",
		Icon:        tinoschema.IconCube,
		Label:       "mặt hàng",
		PluralLabel: "Mặt hàng",
		SoftDelete:  func(p *CellItem) **time.Time { return &p.DeletedAt },
		Table: func(p *CellItem) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên món").Sortable().Searchable().Editable()).
				Column(tinoleaf.NewTextColumn(&p.Branch).Label("Chi nhánh").Editable()).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá bán").VND().Sortable().Editable()).
				Column(tinoleaf.NewNumberColumn(&p.Stock).Label("Tồn kho").Suffix("cái").Editable()).
				Column(
					tinoleaf.NewBadgeColumn(&p.Status).
						Label("Trạng thái").
						Option("new", "Mới", tinoschema.ColorInfo).
						Option("ship", "Đang giao", tinoschema.ColorWarning).
						Option("paid", "Đã thanh toán", tinoschema.ColorSuccess).
						Option("cancel", "Đã huỷ", tinoschema.ColorNeutral).
						EditableOptions(
							tinoschema.Choice{Value: "new", Label: "Mới"},
							tinoschema.Choice{Value: "ship", Label: "Đang giao"},
							tinoschema.Choice{Value: "paid", Label: "Đã thanh toán"},
						),
				).
				Column(tinoleaf.NewTextColumn(&p.PromoNote).Label("Ghi chú KM").Editable()).
				Column(tinoleaf.NewToggleColumn(&p.OnSale).Label("Khuyến mãi").Editable()).
				EditAction().
				DeleteAction().
				RestoreAction().
				ForceDeleteAction()
		},
		Form: func(p *CellItem) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(
					tinoleaf.NewSelect(&p.CategoryID).
						Label("Danh mục").
						Relationship(func(c *Category) *string { return &c.Name }).
						Required(),
				).
				Field(tinoleaf.NewTextInput(&p.Name).Label("Tên món").Required().MaxLength(80)).
				Field(tinoleaf.NewTextInput(&p.Branch).Label("Chi nhánh").Required().MaxLength(16)).
				Field(
					tinoleaf.NewMoneyInput(&p.Price).
						Label("Giá bán").
						Min(0).
						Max(50_000_000).
						Required().
						DisabledWhen(tinoleaf.WhenEq(&p.Status, "cancel")),
				).
				Field(
					tinoleaf.NewNumberInput(&p.Stock).
						Label("Tồn kho").
						Min(0).
						Max(10_000).
						Step(1).
						Required(),
				).
				Field(
					tinoleaf.NewSelect(&p.Status).
						Label("Trạng thái").
						Option("new", "Mới").
						Option("ship", "Đang giao").
						Option("paid", "Đã thanh toán").
						Option("cancel", "Đã huỷ").
						Required(),
				).
				Field(tinoleaf.NewToggle(&p.OnSale).Label("Khuyến mãi").DisabledWhen(tinoleaf.WhenEq(&p.Status, "cancel"))).
				Field(
					tinoleaf.NewTextInput(&p.PromoNote).
						Label("Ghi chú KM").
						MaxLength(60).
						VisibleWhen(tinoleaf.WhenEq(&p.OnSale, true)),
				).
				Field(
					tinoleaf.NewRepeater(&p.Items).
						Label("Tuỳ chọn").
						Field(tinoleaf.NewInputText("label", "Nhãn").Required()),
				).
				Field(
					tinoleaf.NewMultiSelectRelation("tag_ids", "cell_tags", func(t *CellTag) *string { return &t.Name }).
						Label("Nhãn"),
				)
		},
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, rec *CellItem, in editCellItemInput) error {
			if v, ok := in.CategoryID.Get(); ok {
				rec.CategoryID = v
			}
			if v, ok := in.Name.Get(); ok {
				rec.Name = v
			}
			if v, ok := in.Branch.Get(); ok {
				rec.Branch = v
			}
			if v, ok := in.Price.Get(); ok {
				rec.Price = v
			}
			if v, ok := in.Stock.Get(); ok {
				rec.Stock = v
			}
			if v, ok := in.Status.Get(); ok {
				rec.Status = v
			}
			if v, ok := in.OnSale.Get(); ok {
				rec.OnSale = v
			}
			if v, ok := in.PromoNote.Get(); ok {
				rec.PromoNote = v
			}
			if v, ok := in.Items.Get(); ok {
				if len(v) == 0 || string(v) == "null" {
					rec.Items = nil
				} else {
					wrapped := db.NewJSON(v)
					rec.Items = &wrapped
				}
			}
			return model.Save(ctx, rec)
		}),
		Query: func(_ context.Context, u *User) *model.Builder[CellItem] {
			if cellRole(u) == "staff" {
				return model.Query[CellItem]().
					Where("cell_items.owner_id", "=", u.ID).
					Where("cell_items.branch", "=", "hn")
			}
			return model.Query[CellItem]()
		},
		CanViewAny: canUseCellPanel,
		CanView:    func(*CellItem) auth.Ability[User] { return canUseCellPanel },
		CanCreate: func(_ context.Context, u *User) error {
			r := cellRole(u)
			return auth.Allow(r == "admin" || r == "staff")
		},
		CanUpdate: func(rec *CellItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				switch cellRole(u) {
				case "admin":
					return auth.Allow(true)
				case "staff":
					return auth.Allow(rec.OwnerID != nil && *rec.OwnerID == u.ID && rec.Status != "paid")
				default:
					return auth.Allow(false)
				}
			}
		},
		CanDelete: func(*CellItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(cellRole(u) == "admin") }
		},
	}
}

func inheritedRelationCategoryResource(items *tinoleaf.Resource[CellItem, User]) *tinoleaf.Resource[Category, User] {
	isAdm := func(_ context.Context, u *User) error { return auth.Allow(cellRole(u) == "admin") }
	return &tinoleaf.Resource[Category, User]{
		Slug:        "cell-categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
		},
		Form: func(c *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		Infolist: func(c *Category) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
		},
		Relations: []tinoleaf.RelationOf[Category, User]{
			// Inherits CellItemResource.Table without custom .Table(..) -> editable metadata must be stripped.
			tinoleaf.NewHasMany[Category, CellItem, User]("items", items, func(i *CellItem) any { return &i.CategoryID }).
				Form(func(i *CellItem) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&i.Name).Label("Tên món").Required())
				}),
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: canUseCellPanel,
		CanView:    func(*Category) auth.Ability[User] { return canUseCellPanel },
		CanCreate:  isAdm,
		CanUpdate:  func(*Category) auth.Ability[User] { return isAdm },
		CanDelete:  func(*Category) auth.Ability[User] { return isAdm },
	}
}

func newCellPanel() *tinoleaf.Panel[User] {
	return newCellPanelWith(cellItemResource())
}

func newCellPanelWith(items *tinoleaf.Resource[CellItem, User]) *tinoleaf.Panel[User] {
	cats := inheritedRelationCategoryResource(items)
	tags := cellTagResource()
	return tinoleaf.NewPanel[User]("admin").
		Access(canUseCellPanel).
		LoginGuard(func(u *User) bool { return !u.IsLocked }).
		Resource(items).
		Resource(cats).
		Resource(tags)
}

func checkPanelError(t *testing.T, p *tinoleaf.Panel[User], substr string) {
	t.Helper()
	err := tinoleaf.New(p).Register(nil)
	if err == nil {
		t.Fatalf("expected boot error containing %q, got nil", substr)
	}
	if !strings.Contains(err.Error(), substr) {
		t.Fatalf("expected boot error containing %q, got: %v", substr, err)
	}
}

func badEditableResource(tableFn func(*CellItem) *tinoleaf.Table, formFn func(*CellItem) *tinoleaf.Form) *tinoleaf.Resource[CellItem, User] {
	allow := func(context.Context, *User) error { return nil }
	return &tinoleaf.Resource[CellItem, User]{
		Slug: "bad-items", Icon: tinoschema.IconCube, Label: "mục", PluralLabel: "Mục",
		Table: tableFn,
		Form:  formFn,
		Update: tinoleaf.UpdateWith(func(_ context.Context, _ *User, _ *CellItem, _ editCellItemInput) error {
			return nil
		}),
		Query:      func(context.Context, *User) *model.Builder[CellItem] { return model.Query[CellItem]() },
		CanViewAny: allow,
		CanView:    func(*CellItem) auth.Ability[User] { return allow },
		CanCreate:  allow,
		CanUpdate:  func(*CellItem) auth.Ability[User] { return allow },
		CanDelete:  func(*CellItem) auth.Ability[User] { return allow },
	}
}

func TestPanelCheckRejectsInvalidEditableColumns(t *testing.T) {
	catRes := inheritedRelationCategoryResource(cellItemResource())
	base := func(res ...tinoleaf.ResourceOf[User]) *tinoleaf.Panel[User] {
		p := tinoleaf.NewPanel[User]("admin").Access(canUseCellPanel)
		for _, r := range res {
			p.Resource(r)
		}
		return p
	}

	// 1. Relationship belongs_to column cannot use .Editable().
	checkPanelError(t, base(
		badEditableResource(
			func(i *CellItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(
					tinoleaf.NewTextColumn(&i.CategoryID).BelongsTo(func(c *Category) *string { return &c.Name }).Editable(),
				)
			},
			func(i *CellItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewSelect(&i.CategoryID).Relationship(func(c *Category) *string { return &c.Name }))
			},
		),
		catRes,
		cellTagResource(),
	), "relationship column")

	// 2. Link column with .URL(..) cannot combine with .Editable().
	checkPanelError(t, base(
		badEditableResource(
			func(i *CellItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(
					tinoleaf.NewTextColumn(&i.Name).URL(func(m *CellItem) string { return "/x/" + strconv.FormatInt(m.ID, 10) }).Editable(),
				)
			},
			func(i *CellItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&i.Name))
			},
		),
	), "link column")

	// 3. Primary-key column cannot use .Editable().
	checkPanelError(t, base(
		badEditableResource(
			func(i *CellItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewNumberColumn(&i.ID).Editable())
			},
			func(i *CellItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewNumberInput(&i.ID))
			},
		),
	), "primary-key column")

	// 4. Foreign-key column (*_id) cannot use .Editable().
	checkPanelError(t, base(
		badEditableResource(
			func(i *CellItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewNumberColumn(&i.CategoryID).Editable())
			},
			func(i *CellItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewNumberInput(&i.CategoryID))
			},
		),
	), "foreign-key column")

	// 5. Sensitive column cannot use .Editable().
	checkPanelError(t, base(
		badEditableResource(
			func(i *CellItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&i.APIToken).Editable())
			},
			func(i *CellItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&i.APIToken))
			},
		),
	), "sensitive")

	// 6. Missing matching form field.
	checkPanelError(t, base(
		badEditableResource(
			func(i *CellItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&i.Name).Editable())
			},
			func(i *CellItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewMoneyInput(&i.Price))
			},
		),
	), "no matching field")

	// 7. Statically .Disabled() form field.
	checkPanelError(t, base(
		badEditableResource(
			func(i *CellItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&i.Name).Editable())
			},
			func(i *CellItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&i.Name).Disabled())
			},
		),
	), "Disabled")

	// 8. Incompatible column/field kinds (TextColumn vs NumberInput).
	checkPanelError(t, base(
		badEditableResource(
			func(i *CellItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&i.Stock).Editable())
			},
			func(i *CellItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewNumberInput(&i.Stock))
			},
		),
	), "incompatible")

	// 9. BadgeColumn.EditableOptions value not in form Select options.
	checkPanelError(t, base(
		badEditableResource(
			func(i *CellItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(
					tinoleaf.NewBadgeColumn(&i.Status).
						Option("new", "Mới", tinoschema.ColorInfo).
						EditableOptions(tinoschema.Choice{Value: "bogus", Label: "Lạ"}),
				)
			},
			func(i *CellItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewSelect(&i.Status).Option("new", "Mới"))
			},
		),
	), "bogus")

	// 10. TableWidget and CustomPage PageTable reject .Editable().
	items := cellItemResource()
	widgetPanel := newCellPanelWith(items).Widget(
		tinoleaf.NewTableWidget("recent-items", items, 5, func(i *CellItem) []tinoleaf.Column {
			return []tinoleaf.Column{tinoleaf.NewTextColumn(&i.Name).Editable()}
		}),
	)
	checkPanelError(t, widgetPanel, "Editable")

	items2 := cellItemResource()
	pagePanel := newCellPanelWith(items2).CustomPage(
		tinoleaf.NewCustomPage[User]("ops", "Vận hành").
			CanAccess(canUseCellPanel).
			Table(
				tinoleaf.NewPageTable[CellItem, User]("tbl", "Bảng", items2).
					Table(func(i *CellItem) *tinoleaf.Table {
						return tinoleaf.NewTable().Column(tinoleaf.NewMoneyColumn(&i.Price).Editable())
					}),
			),
	)
	checkPanelError(t, pagePanel, "Editable")

	// Valid panel with inherited RelationManager boots cleanly via newApp!
	_ = newApp(t, newCellPanel())
}

func makeCellUser(t *testing.T, c *laraveltest.Client, email string) *User {
	t.Helper()
	return makeUser(t, c, email, true, false)
}

func TestSchemaAndRowsEmitEditableSpecsAndPerRowEditableColumns(t *testing.T) {
	c := newApp(t, newCellPanel())
	ctx := c.Context()
	admin := makeCellUser(t, c, cellAdminEmail)
	viewer := makeCellUser(t, c, cellViewerEmail)

	cat := Category{Name: "Bánh"}
	if err := model.Create(ctx, &cat); err != nil {
		t.Fatal(err)
	}

	normal := CellItem{CategoryID: cat.ID, Name: "Bánh su", Branch: "hn", Price: 45_000, Stock: 10, Status: "new", OnSale: false}
	if err := model.Create(ctx, &normal); err != nil {
		t.Fatal(err)
	}
	note := "Giảm 10%"
	saleItem := CellItem{CategoryID: cat.ID, Name: "Bánh kem dâu", Branch: "hn", Price: 390_000, Stock: 5, Status: "ship", OnSale: true, PromoNote: &note}
	if err := model.Create(ctx, &saleItem); err != nil {
		t.Fatal(err)
	}
	cancelled := CellItem{CategoryID: cat.ID, Name: "Bánh huỷ", Branch: "hn", Price: 50_000, Stock: 0, Status: "cancel", OnSale: false}
	if err := model.Create(ctx, &cancelled); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	trashed := CellItem{CategoryID: cat.ID, Name: "Bánh xoá mềm", Branch: "hn", Price: 20_000, Stock: 1, Status: "new", OnSale: true, DeletedAt: &now}
	if err := model.Create(ctx, &trashed); err != nil {
		t.Fatal(err)
	}

	asAdmin := c.ActingAs(admin)
	asViewer := c.ActingAs(viewer)

	// 1. List _schema enriches editable from Form and passes $defs/Page.
	pageRes := asAdmin.Get("/admin/_schema?page=cell-items").AssertOK()
	assertSchema(t, "Page", pageRes.Body)
	var page tinoschema.Page
	if err := json.Unmarshal([]byte(pageRes.Body), &page); err != nil {
		t.Fatal(err)
	}
	var priceSpec, statusSpec *tinoschema.EditableCellSpec
	for _, col := range page.Table.Columns {
		switch tc := col.(type) {
		case tinoschema.MoneyColumn:
			if tc.Name == "price" {
				priceSpec = tc.Editable
			}
		case tinoschema.BadgeColumn:
			if tc.Name == "status" {
				statusSpec = tc.Editable
			}
		}
	}
	if priceSpec == nil || priceSpec.Kind != tinoschema.EditableCellMoney || !priceSpec.Required ||
		priceSpec.Min == nil || *priceSpec.Min != 0 || priceSpec.Max == nil || *priceSpec.Max != 50_000_000 {
		t.Fatalf("unexpected price editable spec: %+v", priceSpec)
	}
	if statusSpec == nil || statusSpec.Kind != tinoschema.EditableCellSelect || len(statusSpec.Options) != 3 {
		t.Fatalf("unexpected status editable spec: %+v", statusSpec)
	}

	// 2. Inherited RelationManager strips editable from its columns and omits editable_columns on _relations/.../_rows.
	catKey := strconv.FormatInt(cat.ID, 10)
	catViewRes := asAdmin.Get("/admin/_schema?page=cell-categories/" + catKey).AssertOK()
	assertSchema(t, "Page", catViewRes.Body)
	var catView tinoschema.Page
	if err := json.Unmarshal([]byte(catViewRes.Body), &catView); err != nil {
		t.Fatal(err)
	}
	for _, relCol := range catView.Relations[0].Table.Columns {
		if strings.Contains(mustMarshalString(t, relCol), `"editable"`) {
			t.Fatalf("relation column must strip editable: %+v", relCol)
		}
	}
	relRowsRes := asAdmin.Get("/admin/_relations/cell-categories/" + catKey + "/items/_rows").AssertOK()
	assertSchema(t, "Rows", relRowsRes.Body)
	if strings.Contains(relRowsRes.Body, `"editable_columns"`) {
		t.Fatalf("relation rows must omit editable_columns: %s", relRowsRes.Body)
	}

	// 3. _rows computes editable_columns per row for admin, and omits it for trashed rows and viewer.
	rowsRes := asAdmin.Get("/admin/_rows/cell-items?trashed=with").AssertOK()
	assertSchema(t, "Rows", rowsRes.Body)
	var rows tinoschema.Rows
	if err := json.Unmarshal([]byte(rowsRes.Body), &rows); err != nil {
		t.Fatal(err)
	}
	byID := func(id int64) tinoschema.Row {
		want := strconv.FormatInt(id, 10)
		for _, r := range rows.Data {
			if r.Key == want {
				return r
			}
		}
		t.Fatalf("missing row %s", want)
		return tinoschema.Row{}
	}
	if got, want := byID(normal.ID).Can.EditableColumns, []string{"name", "branch", "price", "stock", "status", "on_sale"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("normal row editable_columns = %v, want %v", got, want)
	}
	if got, want := byID(saleItem.ID).Can.EditableColumns, []string{"name", "branch", "price", "stock", "status", "promo_note", "on_sale"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("sale row editable_columns = %v, want %v", got, want)
	}
	if got, want := byID(cancelled.ID).Can.EditableColumns, []string{"name", "branch", "stock", "status"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("cancelled row editable_columns = %v, want %v", got, want)
	}
	if got := byID(trashed.ID).Can.EditableColumns; len(got) != 0 {
		t.Fatalf("trashed row editable_columns must be empty, got %v", got)
	}

	viewerRowsRes := asViewer.Get("/admin/_rows/cell-items").AssertOK()
	assertSchema(t, "Rows", viewerRowsRes.Body)
	if strings.Contains(viewerRowsRes.Body, `"editable_columns"`) {
		t.Fatalf("viewer rows must omit editable_columns: %s", viewerRowsRes.Body)
	}
}

func TestCellPatchEnforcesSecurityOrderCSRFAndValidation(t *testing.T) {
	c := newApp(t, newCellPanel())
	ctx := c.Context()
	admin := makeCellUser(t, c, cellAdminEmail)
	staffUser := makeCellUser(t, c, cellStaffEmail)
	viewer := makeCellUser(t, c, cellViewerEmail)
	customer := makeCellUser(t, c, cellCustomerEmail)

	cat := Category{Name: "Bánh"}
	if err := model.Create(ctx, &cat); err != nil {
		t.Fatal(err)
	}

	adminItem := CellItem{CategoryID: cat.ID, Name: "Bánh của admin", Branch: "hn", Price: 100_000, Stock: 10, Status: "new", OnSale: false}
	if err := model.Create(ctx, &adminItem); err != nil {
		t.Fatal(err)
	}
	paidStaffItem := CellItem{CategoryID: cat.ID, Name: "Bánh đã thanh toán", Branch: "hn", Price: 120_000, Stock: 8, Status: "paid", OnSale: false, OwnerID: &staffUser.ID}
	if err := model.Create(ctx, &paidStaffItem); err != nil {
		t.Fatal(err)
	}
	cancelledItem := CellItem{CategoryID: cat.ID, Name: "Bánh đã hủy", Branch: "hn", Price: 90_000, Stock: 4, Status: "cancel", OnSale: false}
	if err := model.Create(ctx, &cancelledItem); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	trashedItem := CellItem{CategoryID: cat.ID, Name: "Bánh trong thùng rác", Branch: "hn", Price: 80_000, Stock: 2, Status: "new", OnSale: false, DeletedAt: &now}
	if err := model.Create(ctx, &trashedItem); err != nil {
		t.Fatal(err)
	}

	cellURL := func(id int64) string {
		return "/admin/_records/cell-items/" + strconv.FormatInt(id, 10) + "/_cell"
	}

	// 401 unauthenticated.
	c.WithHeader("Accept", "application/json").
		PatchJSON(cellURL(adminItem.ID), map[string]any{"column": "price", "value": 150_000}).
		AssertUnauthorized()

	// 403 CSRF token mismatch on cross-site write without token.
	c.ActingAs(admin).
		WithHeader("Sec-Fetch-Site", "cross-site").
		WithHeader("Accept", "application/json").
		PatchJSON(cellURL(adminItem.ID), map[string]any{"column": "price", "value": 150_000}).
		AssertForbidden().
		AssertHeader("X-CSRF-Error", "token-mismatch")

	// 403 no panel access.
	c.ActingAs(customer).
		PatchJSON(cellURL(adminItem.ID), map[string]any{"column": "price", "value": 150_000}).
		AssertForbidden()

	// 404 unknown resource.
	c.ActingAs(admin).
		PatchJSON("/admin/_records/unknown-res/1/_cell", map[string]any{"column": "price", "value": 150_000}).
		AssertNotFound()

	// 404 out of Query(user) for staff.
	c.ActingAs(staffUser).
		PatchJSON(cellURL(adminItem.ID), map[string]any{"column": "price", "value": -999}).
		AssertNotFound()

	// 404 soft-deleted record in trash (even for admin).
	c.ActingAs(admin).
		PatchJSON(cellURL(trashedItem.ID), map[string]any{"column": "price", "value": 150_000}).
		AssertNotFound()

	// 403 for the whole form too, on its own and among the children of a parent: restore the record first.
	trashedKey := strconv.FormatInt(trashedItem.ID, 10)
	for _, url := range []string{
		"/admin/_records/cell-items/" + trashedKey,
		"/admin/_relations/cell-categories/" + strconv.FormatInt(cat.ID, 10) + "/items/_records/" + trashedKey,
	} {
		c.ActingAs(admin).PatchJSON(url, map[string]any{
			"category_id": cat.ID, "name": "Sửa trong thùng rác", "branch": "hn", "price": 1,
			"stock": 1, "status": "new", "on_sale": false,
		}).AssertForbidden()
	}
	kept, err := model.Query[CellItem]().Find(ctx, trashedItem.ID)
	if err != nil || kept.Name != trashedItem.Name {
		t.Fatalf("a record in the trash was edited: %q, %v", kept.Name, err)
	}

	// 403 wins over 422 AND over 400 non-object JSON when CanUpdate is false!
	c.ActingAs(viewer).
		PatchJSON(cellURL(adminItem.ID), map[string]any{"column": "price", "value": -999}).
		AssertForbidden()
	c.ActingAs(viewer).
		PatchJSON(cellURL(adminItem.ID), []int{1, 2, 3}).
		AssertForbidden()
	c.ActingAs(staffUser).
		PatchJSON(cellURL(paidStaffItem.ID), map[string]any{"column": "price", "value": -999}).
		AssertForbidden()

	// 400 malformed JSON or non-object JSON when authorized (CanUpdate is true).
	sendRawCellPatch(t, c, admin, cellURL(adminItem.ID), "{malformed-json", 400)
	c.ActingAs(admin).
		PatchJSON(cellURL(adminItem.ID), []int{1, 2, 3}).
		AssertStatus(400)

	// 422 on non-editable column, unknown column, or unknown extra property.
	for _, badBody := range []map[string]any{
		{"column": "category_id", "value": 1},
		{"column": "api_token", "value": "x"},
		{"column": "unknown_col", "value": "x"},
		{"column": "price", "value": 100, "extra": 1},
	} {
		res := c.ActingAs(admin).PatchJSON(cellURL(adminItem.ID), badBody).AssertStatus(422)
		assertSchema(t, "ValidationError", res.Body)
		if !hasErrorField(t, res.Body, "column") {
			t.Fatalf("expected errors.column in %s", res.Body)
		}
	}

	// 422 when target field is locked by DisabledWhen (status == "cancel" locks price).
	lockedRes := c.ActingAs(admin).
		PatchJSON(cellURL(cancelledItem.ID), map[string]any{"column": "price", "value": 120_000}).
		AssertStatus(422)
	assertSchema(t, "ValidationError", lockedRes.Body)
	if !hasErrorField(t, lockedRes.Body, "price") {
		t.Fatalf("expected errors.price in %s", lockedRes.Body)
	}

	// 422 when target field is hidden by VisibleWhen (on_sale == false hides promo_note).
	hiddenRes := c.ActingAs(admin).
		PatchJSON(cellURL(adminItem.ID), map[string]any{"column": "promo_note", "value": "Lách luật"}).
		AssertStatus(422)
	assertSchema(t, "ValidationError", hiddenRes.Body)
	if !hasErrorField(t, hiddenRes.Body, "promo_note") {
		t.Fatalf("expected errors.promo_note in %s", hiddenRes.Body)
	}

	// 422 on form field rule (NumberInput.Min(0) on stock, MoneyInput.Min(0) on price,
	// BadgeColumn.EditableOptions subset on status, and editCellItemInput Min(3) on name).
	for _, tc := range []struct {
		col string
		val any
	}{
		{"stock", -5},
		{"price", -1000},
		{"status", "cancel"},
		{"name", "AB"},
	} {
		res := c.ActingAs(admin).
			PatchJSON(cellURL(adminItem.ID), map[string]any{"column": tc.col, "value": tc.val}).
			AssertStatus(422)
		assertSchema(t, "ValidationError", res.Body)
		if !hasErrorField(t, res.Body, tc.col) {
			t.Fatalf("missing errors.%s in %s", tc.col, res.Body)
		}
	}
}

func TestCellPatchUpdatesSingleColumnRollsBackOutOfScopeAndPreservesJoinsAndRepeater(t *testing.T) {
	c := newApp(t, newCellPanel())
	ctx := c.Context()
	staffUser := makeCellUser(t, c, cellStaffEmail)

	cat := Category{Name: "Bánh ngọt"}
	if err := model.Create(ctx, &cat); err != nil {
		t.Fatal(err)
	}
	tagA := CellTag{Name: "Mới"}
	if err := model.Create(ctx, &tagA); err != nil {
		t.Fatal(err)
	}
	tagB := CellTag{Name: "Bán chạy"}
	if err := model.Create(ctx, &tagB); err != nil {
		t.Fatal(err)
	}

	note := "KM mở bán"
	repVal := db.NewJSON(stdjson.RawMessage(`[{"label":"Size 20cm"}]`))
	item := CellItem{
		CategoryID: cat.ID,
		Name:       "Bánh tiramisu",
		Branch:     "hn",
		Price:      320_000,
		Stock:      15,
		Status:     "new",
		OnSale:     true,
		PromoNote:  &note,
		Items:      &repVal,
		OwnerID:    &staffUser.ID,
	}
	if err := model.Create(ctx, &item); err != nil {
		t.Fatal(err)
	}
	if err := model.Attach(ctx, &item, "cell_tags", tagA.ID, tagB.ID); err != nil {
		t.Fatal(err)
	}

	itemKey := strconv.FormatInt(item.ID, 10)
	url := "/admin/_records/cell-items/" + itemKey + "/_cell"
	asStaff := c.ActingAs(staffUser)

	// Valid inline edits of money, number, select, text, and clearing an optional text field with "".
	for _, edit := range []struct {
		col string
		val any
	}{
		{"price", 350_000},
		{"stock", 22},
		{"status", "ship"},
		{"name", "Bánh tiramisu hộp thiếc"},
		{"promo_note", ""},
	} {
		res := asStaff.PatchJSON(url, map[string]any{"column": edit.col, "value": edit.val}).AssertOK()
		assertSchema(t, "Saved", res.Body)
		var saved tinoschema.Saved
		if err := json.Unmarshal([]byte(res.Body), &saved); err != nil {
			t.Fatal(err)
		}
		if saved.Key != itemKey {
			t.Fatalf("saved.Key = %q, want %q", saved.Key, itemKey)
		}
	}

	reloaded, err := model.Query[CellItem]().Find(ctx, item.ID)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Price != 350_000 || reloaded.Stock != 22 || reloaded.Status != "ship" || reloaded.Name != "Bánh tiramisu hộp thiếc" || reloaded.PromoNote != nil {
		t.Fatalf("unexpected reloaded item: %+v", reloaded)
	}
	if reloaded.Items == nil {
		t.Fatal("expected repeater items preserved, got nil")
	}
	sameJSON(t, []byte(mustMarshalString(t, reloaded.Items)), []byte(`[{"label":"Size 20cm"}]`))
	if err := model.Load(ctx, &reloaded, "cell_tags"); err != nil {
		t.Fatal(err)
	}
	var keptTags []int64
	for _, tag := range reloaded.CellTags {
		keptTags = append(keptTags, tag.ID)
	}
	slices.Sort(keptTags)
	if !slices.Equal(keptTags, []int64{tagA.ID, tagB.ID}) {
		t.Fatalf("expected attached tags %v preserved, got %v", []int64{tagA.ID, tagB.ID}, keptTags)
	}

	// Updating branch to "hcm" moves the record outside CellItemResource.Query(staff) -> 403 + rollback!
	asStaff.PatchJSON(url, map[string]any{"column": "branch", "value": "hcm"}).AssertForbidden()
	afterRollback, err := model.Query[CellItem]().Find(ctx, item.ID)
	if err != nil {
		t.Fatal(err)
	}
	if afterRollback.Branch != "hn" {
		t.Fatalf("expected branch rollback to hn, got %q", afterRollback.Branch)
	}
}

func mustMarshalString(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func hasErrorField(t *testing.T, body, field string) bool {
	t.Helper()
	var parsed tinoschema.ValidationError
	if err := json.Unmarshal([]byte(body), &parsed); err != nil {
		t.Fatalf("decode ValidationError: %v (%s)", err, body)
	}
	return len(parsed.Errors[field]) > 0
}

func sendRawCellPatch(t *testing.T, c *laraveltest.Client, u *User, path, rawBody string, wantStatus int) {
	t.Helper()
	req, err := http.NewRequest(http.MethodPatch, path, strings.NewReader(rawBody))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Sec-Fetch-Site", "same-origin")
	c.ActingAs(u).Do(req).AssertStatus(wantStatus)
}

func TestToggleCellTurnsOnAndOffAndKeepsTheRulesOfTheForm(t *testing.T) {
	c := newApp(t, newCellPanel())
	ctx := c.Context()
	staffUser := makeCellUser(t, c, cellStaffEmail)
	viewer := makeCellUser(t, c, cellViewerEmail)
	cat := Category{Name: "Bánh"}
	if err := model.Create(ctx, &cat); err != nil {
		t.Fatal(err)
	}
	add := func(status string, owner *int64) int64 {
		item := CellItem{CategoryID: cat.ID, Name: "Bánh su", Branch: "hn", Price: 45_000, Stock: 10, Status: status, OwnerID: owner}
		if err := model.Create(ctx, &item); err != nil {
			t.Fatal(err)
		}
		return item.ID
	}
	mine, paid := add("new", &staffUser.ID), add("paid", &staffUser.ID)
	cancelled, theirs := add("cancel", &staffUser.ID), add("new", nil)
	url := func(id int64) string { return "/admin/_records/cell-items/" + strconv.FormatInt(id, 10) + "/_cell" }
	body := func(value any) map[string]any { return map[string]any{"column": "on_sale", "value": value} }
	onSale := func(id int64) bool {
		item, err := model.Query[CellItem]().Find(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return item.OnSale
	}

	for _, on := range []bool{true, true, false} {
		assertSchema(t, "Saved", c.ActingAs(staffUser).PatchJSON(url(mine), body(on)).AssertOK().Body)
		if got := onSale(mine); got != on {
			t.Fatalf("on_sale = %v, want %v", got, on)
		}
	}
	// Only true and false are values of a switch.
	for _, value := range []any{nil, "true", 1} {
		res := c.ActingAs(staffUser).PatchJSON(url(mine), body(value)).AssertStatus(422)
		if !strings.Contains(res.Body, "Giá trị phải là đúng hoặc sai.") {
			t.Fatalf("value %v: %s", value, res.Body)
		}
	}
	// Not allowed: by the policy (403), outside the scope (404), and locked by the form on this record (422).
	c.ActingAs(viewer).PatchJSON(url(mine), body(true)).AssertForbidden()
	c.ActingAs(staffUser).PatchJSON(url(paid), body(true)).AssertForbidden()
	c.ActingAs(staffUser).PatchJSON(url(theirs), body(true)).AssertNotFound()
	locked := c.ActingAs(staffUser).PatchJSON(url(cancelled), body(true)).AssertStatus(422)
	if !hasErrorField(t, locked.Body, "on_sale") {
		t.Fatalf("expected errors.on_sale in %s", locked.Body)
	}
	for _, id := range []int64{mine, paid, theirs, cancelled} {
		if onSale(id) {
			t.Fatalf("record %d changed", id)
		}
	}
}
