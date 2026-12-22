package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/auth"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/internal/schematest"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type vnVectorSuite struct {
	TaxCode []struct {
		Name            string `json:"name"`
		Raw             string `json:"raw"`
		AllowPersonalID bool   `json:"allow_personal_id"`
		Valid           bool   `json:"valid"`
		Normalized      string `json:"normalized"`
	} `json:"tax_code"`
	IDCard []struct {
		Name       string `json:"name"`
		Raw        string `json:"raw"`
		Valid      bool   `json:"valid"`
		Normalized string `json:"normalized"`
	} `json:"id_card"`
	Phone []struct {
		Name          string `json:"name"`
		Raw           string `json:"raw"`
		AllowLandline bool   `json:"allow_landline"`
		E164          bool   `json:"e164"`
		Valid         bool   `json:"valid"`
		Normalized    string `json:"normalized"`
	} `json:"phone"`
	MaskVNID []struct {
		Name   string `json:"name"`
		Raw    string `json:"raw"`
		Masked string `json:"masked"`
	} `json:"mask_vn_id"`
	MaskVNPhone []struct {
		Name   string `json:"name"`
		Raw    string `json:"raw"`
		Masked string `json:"masked"`
	} `json:"mask_vn_phone"`
	Mask []struct {
		Name      string `json:"name"`
		Raw       string `json:"raw"`
		KeepStart int    `json:"keep_start"`
		KeepEnd   int    `json:"keep_end"`
		Masked    string `json:"masked"`
	} `json:"mask"`
}

func TestVNValidationVectorsMatchSharedFixture(t *testing.T) {
	path := filepath.Join(schematest.SchemaDir(), "fixtures", "vn-validation-vectors.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read vn-validation-vectors.json: %v", err)
	}
	var suite vnVectorSuite
	if err := json.Unmarshal(raw, &suite); err != nil {
		t.Fatalf("unmarshal vn-validation-vectors.json: %v", err)
	}
	total := len(suite.TaxCode) + len(suite.IDCard) + len(suite.Phone) + len(suite.MaskVNID) + len(suite.MaskVNPhone) + len(suite.Mask)
	if total < 50 {
		t.Fatalf("expected at least 50 vectors, got %d", total)
	}

	for _, v := range suite.TaxCode {
		got, err := tinoleaf.ValidateVNTaxCode(v.Raw, v.AllowPersonalID)
		if v.Valid {
			if err != nil || got != v.Normalized {
				t.Fatalf("tax_code %q: got (%q, %v), want (%q, nil)", v.Name, got, err, v.Normalized)
			}
		} else if err == nil {
			t.Fatalf("tax_code %q: expected error, got %q", v.Name, got)
		}
	}

	for _, v := range suite.IDCard {
		got, err := tinoleaf.ValidateVNIDCard(v.Raw)
		if v.Valid {
			if err != nil || got != v.Normalized {
				t.Fatalf("id_card %q: got (%q, %v), want (%q, nil)", v.Name, got, err, v.Normalized)
			}
		} else if err == nil {
			t.Fatalf("id_card %q: expected error, got %q", v.Name, got)
		}
	}

	for _, v := range suite.Phone {
		got, err := tinoleaf.ValidateVNPhone(v.Raw, v.AllowLandline, v.E164)
		if v.Valid {
			if err != nil || got != v.Normalized {
				t.Fatalf("phone %q: got (%q, %v), want (%q, nil)", v.Name, got, err, v.Normalized)
			}
		} else if err == nil {
			t.Fatalf("phone %q: expected error, got %q", v.Name, got)
		}
	}

	for _, v := range suite.MaskVNID {
		if got := tinoleaf.MaskVNID(v.Raw); got != v.Masked {
			t.Fatalf("mask_vn_id %q: got %q, want %q", v.Name, got, v.Masked)
		}
	}

	for _, v := range suite.MaskVNPhone {
		if got := tinoleaf.MaskVNPhone(v.Raw); got != v.Masked {
			t.Fatalf("mask_vn_phone %q: got %q, want %q", v.Name, got, v.Masked)
		}
	}

	for _, v := range suite.Mask {
		if got := tinoleaf.MaskText(v.Raw, v.KeepStart, v.KeepEnd); got != v.Masked {
			t.Fatalf("mask %q: got %q, want %q", v.Name, got, v.Masked)
		}
	}
}

func TestPanelCheckEnforcesMaskAndVNFormatRules(t *testing.T) {
	allow := func(context.Context, *User) error { return nil }
	makeRes := func(
		tableFn func(*Product) *tinoleaf.Table,
		formFn func(*Product) *tinoleaf.Form,
		gsFn func(*Product) []any,
	) *tinoleaf.Resource[Product, User] {
		return &tinoleaf.Resource[Product, User]{
			Slug: "items", Icon: tinoschema.IconCube, Label: "mục", PluralLabel: "Mục",
			Table:               tableFn,
			Form:                formFn,
			GlobalSearchColumns: gsFn,
			Update: tinoleaf.UpdateWith(func(_ context.Context, _ *User, _ *Product, _ vnEditInput) error {
				return nil
			}),
			Query:      func(context.Context, *User) *model.Builder[Product] { return model.Query[Product]() },
			CanViewAny: allow,
			CanView:    func(*Product) auth.Ability[User] { return allow },
			CanCreate:  allow,
			CanUpdate:  func(*Product) auth.Ability[User] { return allow },
			CanDelete:  func(*Product) auth.Ability[User] { return allow },
		}
	}

	expectBootErr := func(p *tinoleaf.Panel[User], substr string) {
		t.Helper()
		err := tinoleaf.New(p).Register(nil)
		if err == nil || !strings.Contains(err.Error(), substr) {
			t.Fatalf("expected boot error containing %q, got: %v", substr, err)
		}
	}

	// 1. VNPhoneE164 without VNPhone / VNPhoneWithLandline.
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU)) },
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNPhoneE164())
			},
			nil,
		)),
		"VNPhoneE164",
	)

	// 2. MaskVNID blocks Searchable, Sortable, Editable, Copyable, DefaultSort, Filter, AdvancedFilterField.
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNID().Searchable())
			},
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNIDCard())
			},
			nil,
		)),
		"Searchable",
	)
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNID().Sortable())
			},
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNIDCard())
			},
			nil,
		)),
		"Sortable",
	)
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNID().Editable())
			},
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNIDCard())
			},
			nil,
		)),
		"Editable",
	)
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNID().Copyable())
			},
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNIDCard())
			},
			nil,
		)),
		"Copyable",
	)
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNID()).
					DefaultSort(&p.SKU, tinoleaf.Asc)
			},
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNIDCard())
			},
			nil,
		)),
		"DefaultSort",
	)
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNID()).
					Filter(tinoleaf.NewSelectFilter(&p.SKU).Option("a", "A"))
			},
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNIDCard())
			},
			nil,
		)),
		"filter",
	)
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNID()).
					AdvancedFilterField(tinoleaf.NewTextFilterField(&p.SKU))
			},
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNIDCard())
			},
			nil,
		)),
		"advanced filter",
	)

	// Auto-derived AdvancedFilters skips MaskVNID automatically and boots cleanly.
	okAutoRes := makeRes(
		func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Searchable()).
				Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNID()).
				AdvancedFilters()
		},
		func(p *Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Name)).
				Field(tinoleaf.NewTextInput(&p.SKU).VNIDCard())
		},
		nil,
	)
	autoClient := newApp(t, adminPanel().Resource(okAutoRes))
	autoAdmin := autoClient.ActingAs(makeUser(t, autoClient, "auto-admin@example.vn", true, false))
	autoPage := get(autoAdmin, "/admin/_schema?page=items").AssertOK()
	if strings.Contains(autoPage.Body, `"name":"sku","label":"Sku","kind":"text"`) {
		t.Fatalf("auto AdvancedFilters should skip MaskVNID column sku, got: %s", autoPage.Body)
	}

	// 3. GlobalSearchColumns blocks VNIDCard / MaskVNID.
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU)) },
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNIDCard())
			},
			func(p *Product) []any { return []any{&p.SKU} },
		)),
		"GlobalSearchColumns",
	)

	// 4. MaskVNPhone and Mask(2, 2): block Editable & Copyable, allow Searchable.
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNPhone().Editable())
			},
			func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNPhone())
			},
			nil,
		)),
		"Editable",
	)
	expectBootErr(
		adminPanel().Resource(makeRes(
			func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU).Mask(2, 2).Copyable())
			},
			func(p *Product) *tinoleaf.Form { return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU)) },
			nil,
		)),
		"Copyable",
	)

	okPhoneRes := makeRes(
		func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNPhone().Searchable())
		},
		func(p *Product) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.SKU).VNPhone().VNPhoneE164())
		},
		nil,
	)
	_ = newApp(t, adminPanel().Resource(okPhoneRes))

	// 5. TableWidget and CustomPage PageTable also block MaskVNID().Searchable().
	expectBootErr(
		adminPanel().
			Resource(okPhoneRes).
			Widget(tinoleaf.NewTableWidget("latest-items", okPhoneRes, 5, func(p *Product) []tinoleaf.Column {
				return []tinoleaf.Column{tinoleaf.NewTextColumn(&p.SKU).MaskVNID().Searchable()}
			})),
		"Searchable",
	)
	expectBootErr(
		adminPanel().
			Resource(okPhoneRes).
			CustomPage(
				tinoleaf.NewCustomPage[User]("audit", "Audit").
					CanAccess(allow).
					Table(
						tinoleaf.NewPageTable[Product, User]("tbl", "Bảng", okPhoneRes).
							Table(func(p *Product) *tinoleaf.Table {
								return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.SKU).MaskVNID().Searchable())
							}),
					),
			),
		"Searchable",
	)
}

type vnCreateInput struct {
	Name       string `json:"name"`
	SKU        string `json:"sku"`
	CategoryID int64  `json:"category_id"`
	Price      int64  `json:"price"`
	Visible    bool   `json:"visible"`
}

func (f *vnCreateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required),
		rule.Field(&f.SKU, rule.Required),
		rule.Field(&f.CategoryID, rule.Required),
	)
}

type vnEditInput struct {
	Name       validation.Sometimes[string] `json:"name"`
	SKU        validation.Sometimes[string] `json:"sku"`
	CategoryID validation.Sometimes[int64]  `json:"category_id"`
	Price      validation.Sometimes[int64]  `json:"price"`
	Visible    validation.Sometimes[bool]   `json:"visible"`
}

func (f *vnEditInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required),
		rule.Field(&f.SKU, rule.Required),
	)
}

func TestMaskingCoversAllReadAndExportPathsAndNormalizesWrites(t *testing.T) {
	canPanel := allowRoles("admin", "staff", "viewer")
	canWrite := allowRoles("admin", "staff")
	onlyAdmin := allowRoles("admin")

	customersRes := &tinoleaf.Resource[Product, User]{
		Slug: "customers", Icon: tinoschema.IconUsers, Label: "khách hàng", PluralLabel: "Khách hàng",
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Mã số thuế").Description(&p.SKU).Searchable().Editable()).
				Column(tinoleaf.NewTextColumn(&p.SKU).Label("Điện thoại").Mono().MaskVNPhone().Searchable()).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Hạn mức").InWords()).
				Column(tinoleaf.NewDateColumn(&p.CreatedAt).Label("Ngày tạo").Lunar()).
				EditAction().
				ExportCSV(
					tinoleaf.NewCSVExport[User]().
						Filename("khach-hang.csv").
						CanExport(canWrite).
						CanExportUnmasked(onlyAdmin),
				)
		},
		Form: func(p *Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Name).Label("Mã số thuế").VNTaxCode().Required()).
				Field(tinoleaf.NewTextInput(&p.SKU).Label("Điện thoại").VNPhone().Required()).
				Field(tinoleaf.NewSelect(&p.CategoryID).Label("Nhóm").Relationship(func(c *Category) *string { return &c.Name }).Required()).
				Field(tinoleaf.NewMoneyInput(&p.Price).Label("Hạn mức").InWords().Required()).
				Field(tinoleaf.NewToggle(&p.Visible).Label("Hiện"))
		},
		GlobalSearchColumns: func(p *Product) []any { return []any{&p.Name, &p.SKU} },
		GlobalSearchSubtitle: func(p *Product) string {
			return "ĐT: " + p.SKU
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in vnCreateInput) (*Product, error) {
			rec := Product{Name: in.Name, SKU: in.SKU, CategoryID: in.CategoryID, Price: in.Price, Visible: in.Visible}
			return &rec, model.Create(ctx, &rec)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, rec *Product, in vnEditInput) error {
			if v, ok := in.Name.Get(); ok {
				rec.Name = v
			}
			if v, ok := in.SKU.Get(); ok {
				rec.SKU = v
			}
			if v, ok := in.CategoryID.Get(); ok {
				rec.CategoryID = v
			}
			if v, ok := in.Price.Get(); ok {
				rec.Price = v
			}
			if v, ok := in.Visible.Get(); ok {
				rec.Visible = v
			}
			return model.Save(ctx, rec)
		}),
		Query:      func(context.Context, *User) *model.Builder[Product] { return model.Query[Product]() },
		CanViewAny: canPanel,
		CanView:    func(*Product) auth.Ability[User] { return canPanel },
		CanCreate:  canWrite,
		CanUpdate:  func(*Product) auth.Ability[User] { return canWrite },
		CanDelete:  func(*Product) auth.Ability[User] { return onlyAdmin },
	}

	categoriesRes := &tinoleaf.Resource[Category, User]{
		Slug: "categories", Icon: tinoschema.IconTag, Label: "nhóm", PluralLabel: "Nhóm",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Nhóm")).ViewAction()
		},
		Form: func(c *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Nhóm").Required())
		},
		Infolist: func(c *Category) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Nhóm"))
		},
		Relations: []tinoleaf.RelationOf[Category, User]{
			tinoleaf.NewHasMany[Category, Product, User]("customers", customersRes, func(p *Product) any { return &p.CategoryID }).
				Title("Khách trong nhóm").
				Table(func(p *Product) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&p.Name).Label("Mã số thuế")).
						Column(tinoleaf.NewTextColumn(&p.SKU).Label("Điện thoại").Mono().MaskVNPhone())
				}),
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: canPanel,
		CanView:    func(*Category) auth.Ability[User] { return canPanel },
		CanCreate:  canWrite,
		CanUpdate:  func(*Category) auth.Ability[User] { return canWrite },
		CanDelete:  func(*Category) auth.Ability[User] { return onlyAdmin },
	}

	panel := tinoleaf.NewPanel[User]("admin").
		Access(canPanel).
		Resource(customersRes).
		Resource(categoriesRes).
		Widget(
			tinoleaf.NewTableWidget("khach-moi", customersRes, 5, func(p *Product) []tinoleaf.Column {
				return []tinoleaf.Column{
					tinoleaf.NewTextColumn(&p.Name).Label("Mã số thuế"),
					tinoleaf.NewTextColumn(&p.SKU).Label("Điện thoại").MaskVNPhone(),
				}
			}).Title("Khách mới"),
		).
		CustomPage(
			tinoleaf.NewCustomPage[User]("bao-cao", "Báo cáo").
				CanAccess(canPanel).
				Table(
					tinoleaf.NewPageTable[Product, User]("ds-khach", "Danh sách khách", customersRes).
						Table(func(p *Product) *tinoleaf.Table {
							return tinoleaf.NewTable().
								Column(tinoleaf.NewTextColumn(&p.Name).Label("Mã số thuế")).
								Column(tinoleaf.NewTextColumn(&p.SKU).Label("Điện thoại").MaskVNPhone())
						}),
				),
		)

	c := newApp(t, panel)
	admin := c.ActingAs(makeUser(t, c, "admin@example.vn", true, false))
	staff := c.ActingAs(makeUser(t, c, staffEmail, true, false))

	cat := Category{Name: "Doanh nghiệp"}
	if err := model.Create(c.Context(), &cat); err != nil {
		t.Fatal(err)
	}

	// 1. Invalid MST on POST /_records -> 422 without echoing raw invalid input.
	badSecretInput := "0100109105"
	badResp := admin.WithHeader("Accept", "application/json").PostJSON("/admin/_records/customers", map[string]any{
		"name":        badSecretInput,
		"sku":         "+84 90 123 4567",
		"category_id": cat.ID,
		"price":       1500000,
		"visible":     true,
	})
	badResp.AssertStatus(http.StatusUnprocessableEntity)
	assertSchema(t, "ValidationError", badResp.Body)
	if strings.Contains(badResp.Body, badSecretInput) {
		t.Fatalf("error body must never echo raw invalid value: %s", badResp.Body)
	}
	if !strings.Contains(badResp.Body, "Trường Mã số thuế không phải mã số thuế Việt Nam hợp lệ.") {
		t.Fatalf("unexpected error message: %s", badResp.Body)
	}

	// Valid MST + `+84 90 123 4567` phone -> normalized in DB.
	createdResp := admin.WithHeader("Accept", "application/json").PostJSON("/admin/_records/customers", map[string]any{
		"name":        "  0100109106 - 001  ",
		"sku":         "+84 90 123 4567",
		"category_id": cat.ID,
		"price":       1500000,
		"visible":     true,
	})
	createdResp.AssertStatus(http.StatusCreated)
	var saved tinoschema.Saved
	if err := json.Unmarshal([]byte(createdResp.Body), &saved); err != nil {
		t.Fatal(err)
	}
	createdKey := saved.Key

	// Insert formula-like record directly in DB to verify CSV formula defusing on ?unmasked=1.
	formulaRec := Product{Name: "=CMD()", SKU: "0987654321", CategoryID: cat.ID, Price: 100000, Visible: true}
	if err := model.Create(c.Context(), &formulaRec); err != nil {
		t.Fatal(err)
	}

	// 2. Edit form GET /_records/customers/{key} receives FULL unmasked normalized values.
	recResp := get(admin, "/admin/_records/customers/"+createdKey)
	recResp.AssertStatus(http.StatusOK)
	assertSchema(t, "Record", recResp.Body)
	if !strings.Contains(recResp.Body, `"0100109106-001"`) || !strings.Contains(recResp.Body, `"0901234567"`) {
		t.Fatalf("expected unmasked normalized values in Record, got: %s", recResp.Body)
	}

	// 3. Inline cell edit PATCH /_records/customers/{key}/_cell validates & normalizes vn_tax_code.
	badCell := admin.WithHeader("Accept", "application/json").PatchJSON("/admin/_records/customers/"+createdKey+"/_cell", map[string]any{
		"column": "name",
		"value":  "0100000050",
	})
	badCell.AssertStatus(http.StatusUnprocessableEntity)
	if strings.Contains(badCell.Body, "0100000050") {
		t.Fatalf("cell error must never echo raw input: %s", badCell.Body)
	}
	admin.WithHeader("Accept", "application/json").PatchJSON("/admin/_records/customers/"+createdKey+"/_cell", map[string]any{
		"column": "name",
		"value":  "0101 248 141",
	}).AssertStatus(http.StatusOK)

	// 4. _schema emits can_export_unmasked: true for admin, omits for staff.
	adminPage := get(admin, "/admin/_schema?page=customers")
	adminPage.AssertStatus(http.StatusOK)
	assertSchema(t, "Page", adminPage.Body)
	if !strings.Contains(adminPage.Body, `"can_export_unmasked":true`) {
		t.Fatalf("expected can_export_unmasked:true for admin, got: %s", adminPage.Body)
	}

	staffPage := get(staff, "/admin/_schema?page=customers")
	staffPage.AssertStatus(http.StatusOK)
	assertSchema(t, "Page", staffPage.Body)
	if strings.Contains(staffPage.Body, "can_export_unmasked") {
		t.Fatalf("expected can_export_unmasked omitted for staff, got: %s", staffPage.Body)
	}

	// 5. Path A: Resource list _rows masks both column and Description(&p.SKU).
	rowsResp := get(admin, "/admin/_rows/customers")
	rowsResp.AssertStatus(http.StatusOK)
	assertSchema(t, "Rows", rowsResp.Body)
	if strings.Contains(rowsResp.Body, "0901234567") || !strings.Contains(rowsResp.Body, "090***4567") {
		t.Fatalf("expected masked phone in _rows: %s", rowsResp.Body)
	}

	// 6. Path B: Panel-wide search GET /_search?q=0901234567 masks subtitle/title.
	searchResp := get(admin, "/admin/_search?q=0901234567")
	searchResp.AssertStatus(http.StatusOK)
	assertSchema(t, "GlobalSearchResponse", searchResp.Body)
	if strings.Contains(searchResp.Body, "0901234567") || !strings.Contains(searchResp.Body, "ĐT: 090***4567") {
		t.Fatalf("expected masked phone in _search: %s", searchResp.Body)
	}

	// 7. Path C: Dashboard TableWidget GET /_widgets/khach-moi returns masked values.
	widgetResp := get(admin, "/admin/_widgets/khach-moi")
	widgetResp.AssertStatus(http.StatusOK)
	assertSchema(t, "TableWidgetData", widgetResp.Body)
	if strings.Contains(widgetResp.Body, "0901234567") || !strings.Contains(widgetResp.Body, "090***4567") {
		t.Fatalf("expected masked phone in _widgets: %s", widgetResp.Body)
	}

	// 8. Path D: CustomPage PageTable GET /_pages/bao-cao/_tables/ds-khach returns masked values.
	customTblResp := get(admin, "/admin/_pages/bao-cao/_tables/ds-khach")
	customTblResp.AssertStatus(http.StatusOK)
	assertSchema(t, "Rows", customTblResp.Body)
	if strings.Contains(customTblResp.Body, "0901234567") || !strings.Contains(customTblResp.Body, "090***4567") {
		t.Fatalf("expected masked phone in custom page table: %s", customTblResp.Body)
	}

	// 9. Path E: View-page RelationManager GET /_relations/categories/{id}/customers/_rows returns masked values.
	relRowsResp := get(admin, "/admin/_relations/categories/"+strconv.FormatInt(cat.ID, 10)+"/customers/_rows")
	relRowsResp.AssertStatus(http.StatusOK)
	assertSchema(t, "Rows", relRowsResp.Body)
	if strings.Contains(relRowsResp.Body, "0901234567") || !strings.Contains(relRowsResp.Body, "090***4567") {
		t.Fatalf("expected masked phone in relation _rows: %s", relRowsResp.Body)
	}

	// 10. Path F: Default CSV export AND Export selected rows (?ids[]=) return masked values.
	defaultCSVResp := get(admin, "/admin/_export/customers")
	defaultCSVResp.AssertStatus(http.StatusOK)
	defaultCSV, ok := strings.CutPrefix(defaultCSVResp.Body, "\uFEFF")
	if !ok {
		t.Fatalf("missing UTF-8 BOM in default CSV")
	}
	if !strings.Contains(defaultCSV, "090***4567") || strings.Contains(defaultCSV, "0901234567") {
		t.Fatalf("expected masked phone in default CSV: %s", defaultCSV)
	}

	selectedCSVResp := get(admin, "/admin/_export/customers?ids[]="+createdKey)
	selectedCSVResp.AssertStatus(http.StatusOK)
	selectedCSV, ok := strings.CutPrefix(selectedCSVResp.Body, "\uFEFF")
	if !ok {
		t.Fatalf("missing UTF-8 BOM in selected CSV")
	}
	if !strings.Contains(selectedCSV, "0101248141,090***4567") || strings.Contains(selectedCSV, "0901234567") || strings.Contains(selectedCSV, "098***4321") {
		t.Fatalf("unexpected selected CSV content: %s", selectedCSV)
	}

	// 11. Security ordering on ?unmasked=:
	// Staff without CanExportUnmasked gets 403 BEFORE 422 even when passing invalid unmasked=foo or sort=nonexistent.
	get(staff, "/admin/_export/customers?unmasked=1&sort=nonexistent").AssertStatus(http.StatusForbidden)
	get(staff, "/admin/_export/customers?unmasked=foo&sort=nonexistent").AssertStatus(http.StatusForbidden)

	// Admin with CanExportUnmasked gets 422 on invalid ?unmasked=foo.
	badUnmasked := get(admin, "/admin/_export/customers?unmasked=foo")
	badUnmasked.AssertStatus(http.StatusUnprocessableEntity)
	assertSchema(t, "ValidationError", badUnmasked.Body)
	if !strings.Contains(badUnmasked.Body, `"unmasked"`) {
		t.Fatalf("expected validation error on unmasked: %s", badUnmasked.Body)
	}

	// Admin with ?unmasked=1 gets unmasked phone numbers AND formula defusing is still enforced!
	unmaskedResp := get(admin, "/admin/_export/customers?unmasked=1&ids[]="+createdKey+"&ids[]="+strconv.FormatInt(formulaRec.ID, 10))
	unmaskedResp.AssertStatus(http.StatusOK)
	unmaskedCSV, ok := strings.CutPrefix(unmaskedResp.Body, "\uFEFF")
	if !ok {
		t.Fatalf("missing UTF-8 BOM in unmasked CSV")
	}
	if !strings.Contains(unmaskedCSV, "0101248141,0901234567") || !strings.Contains(unmaskedCSV, "'=CMD(),0987654321") {
		t.Fatalf("expected unmasked values with formula defusing: %s", unmaskedCSV)
	}
}

func TestMaskedColumnDropsLeakingURLs(t *testing.T) {
	canPanel := allowRoles("admin", "staff", "viewer")
	canWrite := allowRoles("admin", "staff")
	onlyAdmin := allowRoles("admin")

	leakRes := &tinoleaf.Resource[Product, User]{
		Slug: "leak-url-customers", Icon: tinoschema.IconUsers, Label: "khách", PluralLabel: "Khách",
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(
					tinoleaf.NewTextColumn(&p.Name).
						Label("Tên").
						URL(func(rec *Product) string {
							return "/admin/leak-url-customers/" + strconv.FormatInt(rec.ID, 10)
						}),
				).
				Column(
					tinoleaf.NewTextColumn(&p.SKU).
						Label("Điện thoại").
						MaskVNPhone().
						URL(func(rec *Product) string {
							switch rec.Price {
							case 1:
								return "tel:" + rec.SKU
							case 2:
								return "/admin/call?to=%2B84" + strings.TrimPrefix(rec.SKU, "0")
							case 3:
								return "/admin/lookup/" + rec.SKU
							default:
								return "/admin/leak-url-customers/" + strconv.FormatInt(rec.ID, 10)
							}
						}),
				)
		},
		Form: func(p *Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
				Field(tinoleaf.NewTextInput(&p.SKU).Label("Điện thoại").VNPhone().Required())
		},
		Query:      func(context.Context, *User) *model.Builder[Product] { return model.Query[Product]() },
		CanViewAny: canPanel,
		CanView:    func(*Product) auth.Ability[User] { return canPanel },
		CanCreate:  canWrite,
		CanUpdate:  func(*Product) auth.Ability[User] { return canWrite },
		CanDelete:  func(*Product) auth.Ability[User] { return onlyAdmin },
	}

	panel := tinoleaf.NewPanel[User]("admin").Access(canPanel).Resource(leakRes)
	c := newApp(t, panel)
	admin := c.ActingAs(makeUser(t, c, "url-admin@example.vn", true, false))

	cat := Category{Name: "N1"}
	if err := model.Create(c.Context(), &cat); err != nil {
		t.Fatal(err)
	}
	rTel := Product{CategoryID: cat.ID, Name: "Khách Tel", SKU: "0901234567", Price: 1, Visible: true}
	rEnc := Product{CategoryID: cat.ID, Name: "Khách Enc", SKU: "0912345678", Price: 2, Visible: true}
	rRaw := Product{CategoryID: cat.ID, Name: "Khách Raw", SKU: "0987654321", Price: 3, Visible: true}
	rSafe := Product{CategoryID: cat.ID, Name: "Khách Safe", SKU: "0934567890", Price: 4, Visible: true}
	for _, rec := range []*Product{&rTel, &rEnc, &rRaw, &rSafe} {
		if err := model.Create(c.Context(), rec); err != nil {
			t.Fatal(err)
		}
	}

	resp := get(admin, "/admin/_rows/leak-url-customers")
	resp.AssertStatus(http.StatusOK)
	assertSchema(t, "Rows", resp.Body)
	for _, secret := range []string{"0901234567", "912345678", "0987654321", "0934567890"} {
		if strings.Contains(resp.Body, secret) {
			t.Fatalf("raw phone %q leaked in _rows: %s", secret, resp.Body)
		}
	}

	var parsed tinoschema.Rows
	if err := json.Unmarshal([]byte(resp.Body), &parsed); err != nil {
		t.Fatal(err)
	}
	wantSKUURL := map[string]bool{
		strconv.FormatInt(rTel.ID, 10):  false,
		strconv.FormatInt(rEnc.ID, 10):  false,
		strconv.FormatInt(rRaw.ID, 10):  false,
		strconv.FormatInt(rSafe.ID, 10): true,
	}
	for _, row := range parsed.Data {
		wantSafe := "/admin/leak-url-customers/" + row.Key
		if row.URLs["name"] != wantSafe {
			t.Fatalf("row %s name URL = %q, want %q", row.Key, row.URLs["name"], wantSafe)
		}
		_, hasSKU := row.URLs["sku"]
		if wantSKUURL[row.Key] {
			if row.URLs["sku"] != wantSafe {
				t.Fatalf("row %s safe sku URL = %q, want %q", row.Key, row.URLs["sku"], wantSafe)
			}
		} else if hasSKU {
			t.Fatalf("row %s should have dropped leaking sku URL, got %q", row.Key, row.URLs["sku"])
		}
	}
}
