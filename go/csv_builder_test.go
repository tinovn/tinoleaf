package tinoleaf

import (
	"context"
	"slices"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/auth"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/schema"
)

type checkCSVProduct struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	SKU        string `json:"sku"`
	CategoryID int64  `json:"category_id"`
	Price      int64  `json:"price"`
	Stock      int    `json:"stock"`
	OwnerID    int64  `json:"owner_id"`
}

type checkCSVProductInput struct {
	Name       string `json:"name"`
	SKU        string `json:"sku"`
	CategoryID int64  `json:"category_id"`
	Price      int64  `json:"price"`
	Stock      int    `json:"stock"`
}

type checkOtherUser struct {
	ID int64
}

func (u checkOtherUser) AuthIdentifier() string    { return strconv.FormatInt(u.ID, 10) }
func (u checkOtherUser) AuthPassword() string      { return "" }
func (u checkOtherUser) AuthRememberToken() string { return "" }

func denyAbility(context.Context, *checkUser) error { return auth.Deny("no") }

func csvProductResource(
	buildTable func(p *checkCSVProduct) *Table,
	withCreate bool,
) *Resource[checkCSVProduct, checkUser] {
	r := &Resource[checkCSVProduct, checkUser]{
		Slug:        "csv-products",
		Icon:        schema.IconCube,
		Label:       "sản phẩm",
		PluralLabel: "Sản phẩm",
		Table:       buildTable,
		Form: func(p *checkCSVProduct) *Form {
			return NewForm().
				Field(NewTextInput(&p.Name).Required()).
				Field(NewTextInput(&p.SKU).Required()).
				Field(NewNumberInput(&p.CategoryID).Required()).
				Field(NewMoneyInput(&p.Price).Required()).
				Field(NewNumberInput(&p.Stock)).
				Field(NewNumberInput(&p.OwnerID))
		},
		Query: func(context.Context, *checkUser) *model.Builder[checkCSVProduct] {
			return model.Query[checkCSVProduct]()
		},
		CanViewAny: allow,
		CanView:    allowRecord[checkCSVProduct],
		CanCreate:  allow,
		CanUpdate:  allowRecord[checkCSVProduct],
		CanDelete:  allowRecord[checkCSVProduct],
	}
	if withCreate {
		r.Create = CreateWith(func(context.Context, *checkUser, checkCSVProductInput) (*checkCSVProduct, error) {
			return &checkCSVProduct{}, nil
		})
	}
	return r
}

func TestCSVBuildersToSpecAndPolicy(t *testing.T) {
	exp := NewCSVExport[checkUser]().
		Filename("don-hang.csv").
		MaxRows(5_000).
		CanExport(allow)

	wantExp := schema.CSVExportSpec{Filename: "don-hang.csv", MaxRows: 5_000}
	if got := exp.ToSpec(); got != wantExp {
		t.Fatalf("CSVExport.ToSpec() = %+v, want %+v", got, wantExp)
	}

	defExp := exp.csvExportDef()
	if ok, err := defExp.canExport(context.Background(), &checkUser{ID: 1}); err != nil || !ok {
		t.Fatalf("canExport(allow) = (%v, %v), want (true, nil)", ok, err)
	}

	deniedExp := NewCSVExport[checkUser]().CanExport(denyAbility)
	if got := deniedExp.ToSpec(); got.MaxRows != DefaultCSVExportMaxRows || got.Filename != "" {
		t.Fatalf("default CSVExport.ToSpec() = %+v, want default MaxRows=%d", got, DefaultCSVExportMaxRows)
	}
	if ok, err := deniedExp.csvExportDef().canExport(context.Background(), &checkUser{ID: 1}); err != nil || ok {
		t.Fatalf("canExport(deny) = (%v, %v), want (false, nil)", ok, err)
	}

	imp := NewCSVImport[checkCSVProduct, checkUser]().
		MaxRows(1_000).
		MaxKB(2_048).
		CanImport(allow).
		Column("name", "Tên sản phẩm", true).
		Column("stock", "Tồn kho", false)

	gotImp := imp.ToSpec()
	wantCols := []schema.CSVImportColumn{
		{Name: "name", Label: "Tên sản phẩm", Required: true},
		{Name: "stock", Label: "Tồn kho", Required: false},
	}
	if gotImp.MaxRows != 1_000 || gotImp.MaxKB != 2_048 || !slices.Equal(gotImp.Columns, wantCols) {
		t.Fatalf("CSVImport.ToSpec() = %+v, want MaxRows=1000 MaxKB=2048 Columns=%+v", gotImp, wantCols)
	}

	defImp := imp.csvImportDef()
	if ok, err := defImp.canImport(context.Background(), &checkUser{ID: 1}); err != nil || !ok {
		t.Fatalf("canImport(allow) = (%v, %v), want (true, nil)", ok, err)
	}
}

func TestPanelCheckAcceptsValidCSVConfigAndLeavesSchemaEmissionToCoordinator(t *testing.T) {
	r := csvProductResource(func(p *checkCSVProduct) *Table {
		return NewTable().
			Column(NewTextColumn(&p.Name).Label("Sản phẩm")).
			Column(NewTextColumn(&p.SKU).Label("SKU")).
			ExportCSV(
				NewCSVExport[checkUser]().
					Filename("san-pham.csv").
					MaxRows(10_000).
					CanExport(allow),
			).
			ImportCSV(
				NewCSVImport[checkCSVProduct, checkUser]().
					MaxRows(1_000).
					MaxKB(2_048).
					CanImport(allow).
					Column("name", "Tên sản phẩm", true).
					Column("sku", "SKU", true).
					Column("category_id", "ID danh mục", true).
					Column("price", "Giá bán (VND)", true).
					Column("stock", "Tồn kho", false),
			)
	}, true)

	p := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(r)
	rts, err := p.check()
	if err != nil {
		t.Fatalf("panel.check() error = %v", err)
	}
	m := rts[0].meta()
	if m.table.csvExport == nil || m.table.csvImport == nil {
		t.Fatalf("expected compiled csvExport and csvImport on table")
	}
	// Static schema leaves CSVExport/CSVImport nil until the server gates them per user.
	if m.table.schema.CSVExport != nil || m.table.schema.CSVImport != nil {
		t.Fatalf("expected static schema CSVExport/CSVImport to stay nil, got %+v / %+v",
			m.table.schema.CSVExport, m.table.schema.CSVImport)
	}
}

func TestPanelCheckRejectsInvalidCSVConfigurations(t *testing.T) {
	otherAllow := auth.Ability[checkOtherUser](func(context.Context, *checkOtherUser) error {
		return nil
	})
	var typedNilExport *CSVExport[checkUser]
	var typedNilImport *CSVImport[checkCSVProduct, checkUser]

	cases := []struct {
		name       string
		withCreate bool
		build      func(p *checkCSVProduct) *Table
		want       []string
	}{
		{
			name:       "missing CanExport",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ExportCSV(NewCSVExport[checkUser]().Filename("a.csv"))
			},
			want: []string{"CanExport"},
		},
		{
			name:       "missing CanImport",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().Column("name", "Tên", true))
			},
			want: []string{"CanImport"},
		},
		{
			name:       "export MaxRows 0",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ExportCSV(NewCSVExport[checkUser]().MaxRows(0).CanExport(allow))
			},
			want: []string{"MaxRows(0)", "50000"},
		},
		{
			name:       "export MaxRows too high",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ExportCSV(NewCSVExport[checkUser]().MaxRows(50_001).CanExport(allow))
			},
			want: []string{"MaxRows(50001)", "50000"},
		},
		{
			name:       "export empty filename",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ExportCSV(NewCSVExport[checkUser]().Filename("").CanExport(allow))
			},
			want: []string{"Filename"},
		},
		{
			name:       "export traversal filename",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ExportCSV(NewCSVExport[checkUser]().Filename("../secret.csv").CanExport(allow))
			},
			want: []string{"Filename", "../secret.csv"},
		},
		{
			name:       "export wrong user type",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ExportCSV(NewCSVExport[checkOtherUser]().CanExport(otherAllow))
			},
			want: []string{"user type"},
		},
		{
			name:       "import MaxRows too high",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().MaxRows(50_001).CanImport(allow).Column("name", "Tên", true))
			},
			want: []string{"MaxRows(50001)", "50000"},
		},
		{
			name:       "import MaxKB 0",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().MaxKB(0).CanImport(allow).Column("name", "Tên", true))
			},
			want: []string{"MaxKB(0)", "10240"},
		},
		{
			name:       "import MaxKB too high",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().MaxKB(10_241).CanImport(allow).Column("name", "Tên", true))
			},
			want: []string{"MaxKB(10241)", "10240"},
		},
		{
			name:       "import without Create",
			withCreate: false,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().CanImport(allow).Column("name", "Tên", true))
			},
			want: []string{"Resource.Create"},
		},
		{
			name:       "import with no columns",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().CanImport(allow))
			},
			want: []string{"no columns"},
		},
		{
			name:       "import unknown create-form field",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().CanImport(allow).Column("ghost_field", "Ma", true))
			},
			want: []string{"ghost_field", "Resource.Form"},
		},
		{
			name:       "import sensitive field",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().CanImport(allow).Column("owner_id", "Chủ sở hữu", true))
			},
			want: []string{"owner_id", "sensitive"},
		},
		{
			name:       "import duplicate column name",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().CanImport(allow).
						Column("name", "Tên", true).
						Column("name", "Tên khác", false))
			},
			want: []string{"duplicate", "name"},
		},
		{
			name:       "import empty label",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkUser]().CanImport(allow).Column("name", "  ", true))
			},
			want: []string{"label cannot be empty"},
		},
		{
			name:       "import wrong model type",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCategory, checkUser]().CanImport(allow).Column("name", "Tên", true))
			},
			want: []string{"model type"},
		},
		{
			name:       "import wrong user type",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).
					ImportCSV(NewCSVImport[checkCSVProduct, checkOtherUser]().CanImport(otherAllow).Column("name", "Tên", true))
			},
			want: []string{"user type"},
		},
		{
			name:       "typed nil export",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).ExportCSV(typedNilExport)
			},
			want: []string{"nil CSV export"},
		},
		{
			name:       "typed nil import",
			withCreate: true,
			build: func(p *checkCSVProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).ImportCSV(typedNilImport)
			},
			want: []string{"nil CSV import"},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := csvProductResource(tc.build, tc.withCreate)
			_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(r).check()
			if err == nil {
				t.Fatalf("expected Panel.check() error for %s", tc.name)
			}
			msg := err.Error()
			for _, sub := range tc.want {
				if !strings.Contains(msg, sub) {
					t.Fatalf("error %q should contain %q", msg, sub)
				}
			}
		})
	}
}

func TestPanelCheckBlocksSensitiveFieldsOnUserModelCSVImport(t *testing.T) {
	type checkUserInput struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	userRes := &Resource[checkUser, checkUser]{
		Slug:        "users",
		Icon:        schema.IconUsers,
		Label:       "người dùng",
		PluralLabel: "Người dùng",
		Table: func(u *checkUser) *Table {
			return NewTable().
				Column(NewTextColumn(&u.Email)).
				ImportCSV(NewCSVImport[checkUser, checkUser]().CanImport(allow).Column("password", "Mật khẩu", true))
		},
		Form: func(u *checkUser) *Form {
			return NewForm().
				Field(NewTextInput(&u.Email).Required()).
				Field(NewTextInput(&u.Password).Required())
		},
		Query: func(context.Context, *checkUser) *model.Builder[checkUser] {
			return model.Query[checkUser]()
		},
		CanViewAny: allow,
		CanView:    allowRecord[checkUser],
		CanCreate:  allow,
		CanUpdate:  allowRecord[checkUser],
		CanDelete:  allowRecord[checkUser],
		Create: CreateWith(func(context.Context, *checkUser, checkUserInput) (*checkUser, error) {
			return &checkUser{}, nil
		}),
	}
	_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(userRes).check()
	if err == nil || !strings.Contains(err.Error(), "password") || !strings.Contains(err.Error(), "sensitive") {
		t.Fatalf("expected sensitive error for password on user model, got %v", err)
	}
}
