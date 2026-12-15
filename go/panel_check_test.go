package tinoleaf

import (
	"context"
	"strconv"
	"strings"
	"testing"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/schema"
)

type checkUser struct {
	ID       int64
	Email    string
	Password string
}

func (u checkUser) AuthIdentifier() string    { return strconv.FormatInt(u.ID, 10) }
func (u checkUser) AuthPassword() string      { return u.Password }
func (u checkUser) AuthRememberToken() string { return "" }

type checkCategory struct {
	ID   int64
	Name string
}

type checkProduct struct {
	ID         int64
	Name       string
	Odd        string `db:"odd-name"`
	CategoryID int64
}

// testColumn is a minimal column so the panel checks are tested without the real builders.
type testColumn struct{ def columnDef }

func (c *testColumn) columnDef() *columnDef { return &c.def }

func col(field any) *testColumn {
	c := &testColumn{def: columnDef{ref: refOf(field)}}
	c.def.build = func(n nodeName) schema.Column { return schema.TextColumn{Name: n.Name, Label: n.Label} }
	return c
}

// testField is a minimal form field, as testColumn.
type testField struct{ def fieldDef }

func (f *testField) fieldDef() *fieldDef { return &f.def }

func input(field any) *testField {
	f := &testField{def: fieldDef{ref: refOf(field)}}
	f.def.build = func(n nodeName) schema.Field { return schema.TextField{Name: n.Name, Label: n.Label} }
	return f
}

func (c *testColumn) sortable() *testColumn   { c.def.sortable = true; return c }
func (c *testColumn) searchable() *testColumn { c.def.searchable = true; return c }
func (c *testColumn) category() *testColumn {
	c.def.relation = belongsTo(func(x *checkCategory) *string { return &x.Name })
	return c
}

func allow(context.Context, *checkUser) error { return nil }

func allowRecord[M any](*M) auth.Ability[checkUser] { return allow }

func products(table func(p *checkProduct) *Table) *Resource[checkProduct, checkUser] {
	return &Resource[checkProduct, checkUser]{
		Slug:  "products",
		Query: func(context.Context, *checkUser) *model.Builder[checkProduct] { return model.Query[checkProduct]() },
		Table: table, CanViewAny: allow, CanCreate: allow,
		CanView: allowRecord[checkProduct], CanUpdate: allowRecord[checkProduct], CanDelete: allowRecord[checkProduct],
	}
}

func categories() *Resource[checkCategory, checkUser] {
	return &Resource[checkCategory, checkUser]{
		Slug:       "categories",
		Query:      func(context.Context, *checkUser) *model.Builder[checkCategory] { return model.Query[checkCategory]() },
		Table:      func(c *checkCategory) *Table { return NewTable().Column(col(&c.Name)) },
		CanViewAny: allow, CanCreate: allow,
		CanView: allowRecord[checkCategory], CanUpdate: allowRecord[checkCategory], CanDelete: allowRecord[checkCategory],
	}
}

func plainTable(p *checkProduct) *Table { return NewTable().Column(col(&p.Name)) }

func panel() *Panel[checkUser] { return NewPanel[checkUser]("admin").Access(allow) }

func TestAValidPanelResolvesItsColumns(t *testing.T) {
	p := panel().Resource(categories()).Resource(products(func(p *checkProduct) *Table {
		return NewTable().Column(col(&p.Name).searchable().sortable()).Column(col(&p.CategoryID).category()).
			DefaultSort(&p.Name, Desc).PerPage(50)
	}))
	for range 2 { // Register may run twice: the result is the same
		resources, err := p.check()
		if err != nil {
			t.Fatal(err)
		}
		m := resources[1].meta()
		if m.model.Table != "check_products" || m.model.Key.Name != "id" {
			t.Errorf("model %+v", m.model)
		}
		var names []string
		for _, c := range m.table.columns {
			names = append(names, c.name)
		}
		if got := strings.Join(names, ","); got != "name,category.name" {
			t.Errorf("row keys %s", got)
		}
		if l := m.table.columns[1].node.(schema.TextColumn).Label; l != "Category" {
			t.Errorf("default label %q", l)
		}
		if s := m.table.schema.DefaultSort; s == nil || s.Column != "name" || s.Direction != schema.SortDesc {
			t.Errorf("default sort %+v", s)
		}
		if len(m.table.schema.Columns) != 2 || len(resources) != 2 {
			t.Errorf("columns %d resources %d", len(m.table.schema.Columns), len(resources))
		}
	}
}

func TestPanelMistakesStopTheApp(t *testing.T) {
	other := new(checkProduct)
	noQuery := products(plainTable)
	noQuery.Query = nil
	policies := map[string]func(r *Resource[checkProduct, checkUser]){
		"CanViewAny": func(r *Resource[checkProduct, checkUser]) { r.CanViewAny = nil },
		"CanView":    func(r *Resource[checkProduct, checkUser]) { r.CanView = nil },
		"CanCreate":  func(r *Resource[checkProduct, checkUser]) { r.CanCreate = nil },
		"CanUpdate":  func(r *Resource[checkProduct, checkUser]) { r.CanUpdate = nil },
		"CanDelete":  func(r *Resource[checkProduct, checkUser]) { r.CanDelete = nil },
	}
	cases := map[string]struct {
		panel *Panel[checkUser]
		want  string
	}{
		"no access":      {NewPanel[checkUser]("admin"), "no Access(..)"},
		"bad path":       {panel().Path("/Admin"), "path `/Admin`"},
		"bad time zone":  {panel().Timezone("Saigon"), "time zone `Saigon`"},
		"bad slug":       {panel().Resource(func() *Resource[checkProduct, checkUser] { r := products(plainTable); r.Slug = "Products"; return r }()), "slug `Products`"},
		"same slug":      {panel().Resource(categories()).Resource(func() *Resource[checkProduct, checkUser] { r := products(plainTable); r.Slug = "categories"; return r }()), "two resources use the slug `categories`"},
		"same model":     {panel().Resource(products(plainTable)).Resource(func() *Resource[checkProduct, checkUser] { r := products(plainTable); r.Slug = "items"; return r }()), "one resource per model"},
		"no query":       {panel().Resource(noQuery), "no Query"},
		"per page":       {panel().Resource(products(func(p *checkProduct) *Table { return plainTable(p).PerPage(30) })), "PerPage(30)"},
		"foreign field":  {panel().Resource(products(func(p *checkProduct) *Table { return NewTable().Column(col(&other.Name)) })), "is not a column field of tinoleaf.checkProduct"},
		"odd searchable": {panel().Resource(products(func(p *checkProduct) *Table { return NewTable().Column(col(&p.Odd).searchable()) })), "searchable column `odd-name`"},
		"sortable relation": {panel().Resource(categories()).Resource(products(func(p *checkProduct) *Table {
			return NewTable().Column(col(&p.CategoryID).category().sortable())
		})), "relationship column `category.name` cannot be sortable"},
		"relation without resource": {panel().Resource(products(func(p *checkProduct) *Table {
			return NewTable().Column(col(&p.CategoryID).category())
		})), "no resource for `tinoleaf.checkCategory`"},
		"form columns": {panel().Resource(func() *Resource[checkProduct, checkUser] {
			r := products(plainTable)
			r.Form = func(p *checkProduct) *Form { return NewForm().Columns(3).Section(NewSection("").Field(input(&p.Name))) }
			return r
		}()), "Columns(3) must be 1 or 2"},
		"no column": {panel().Resource(products(func(*checkProduct) *Table { return NewTable() })), "table has no column"},
		"no field": {panel().Resource(func() *Resource[checkProduct, checkUser] {
			r := products(plainTable)
			r.Form = func(*checkProduct) *Form { return NewForm() }
			return r
		}()), "form has no field"},
		"empty section": {panel().Resource(func() *Resource[checkProduct, checkUser] {
			r := products(plainTable)
			r.Form = func(p *checkProduct) *Form { return NewForm().Field(input(&p.Name)).Section(NewSection("Giá")) }
			return r
		}()), `section 2 ("Giá") has no field`},
	}
	for name, unset := range policies {
		r := products(plainTable)
		unset(r)
		cases["no "+name] = struct {
			panel *Panel[checkUser]
			want  string
		}{panel().Resource(r), "no " + name + " policy"}
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := c.panel.check()
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("got %v, want an error containing %q", err, c.want)
			}
		})
	}
}

func TestThePanelCheckStopsLaravelNew(t *testing.T) {
	_, err := laravel.New(laravel.Options{
		Config:   laraveltest.Config(),
		Env:      config.NewEnv(nil),
		Packages: []laravel.Package{New(NewPanel[checkUser]("admin"))},
	})
	if err == nil || !strings.Contains(err.Error(), "no Access(..)") {
		t.Fatalf("laravel.New: %v", err)
	}
	_, err = laravel.New(laravel.Options{
		Config:   laraveltest.Config(),
		Env:      config.NewEnv(nil),
		Packages: []laravel.Package{New(panel(), panel())},
	})
	if err == nil || !strings.Contains(err.Error(), "two panels use the path `/admin`") {
		t.Fatalf("laravel.New with two panels: %v", err)
	}
	_, err = laravel.New(laravel.Options{
		Config:   laraveltest.Config(),
		Env:      config.NewEnv(nil),
		Packages: []laravel.Package{New(panel().AssetPrefix("go/"))},
	})
	if err == nil || !strings.Contains(err.Error(), "asset prefix `go/`") {
		t.Fatalf("laravel.New with bad asset prefix: %v", err)
	}
}

func TestAssetPrefixValidation(t *testing.T) {
	for _, valid := range []string{"", "/go", "/app/go", "/v1.0/admin_ui"} {
		if _, err := panel().AssetPrefix(valid).check(); err != nil {
			t.Errorf("AssetPrefix(%q) returned unexpected error: %v", valid, err)
		}
	}
	for _, invalid := range []string{
		"/",
		"go",
		"/go/",
		"//evil.com",
		"/go//sub",
		`/\evil.com`,
		"/go?a=1",
		"/go#frag",
		`/go"x`,
		"/go admin",
		"/go\n",
		"https://example.com",
	} {
		_, err := panel().AssetPrefix(invalid).check()
		if err == nil || !strings.Contains(err.Error(), "asset prefix") {
			t.Errorf("AssetPrefix(%q): got %v, want error containing %q", invalid, err, "asset prefix")
		}
	}
}

func TestPrefixAssetURL(t *testing.T) {
	cases := []struct {
		prefix, raw, want string
	}{
		{"", "https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123", "https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123"},
		{"/go", "https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123", "/go/vendor/tinoleaf/tinoleaf.js?id=abc123"},
		{"/go", "http://127.0.0.1:8132/vendor/tinoleaf/tinoleaf.css?id=def456", "/go/vendor/tinoleaf/tinoleaf.css?id=def456"},
		{"/app/go", "/vendor/tinoleaf/tinoleaf.js?id=abc123", "/app/go/vendor/tinoleaf/tinoleaf.js?id=abc123"},
	}
	for _, c := range cases {
		if got := prefixAssetURL(c.prefix, c.raw); got != c.want {
			t.Errorf("prefixAssetURL(%q, %q) = %q, want %q", c.prefix, c.raw, got, c.want)
		}
	}
}

func TestDemoLoginValidation(t *testing.T) {
	if _, err := panel().DemoLogin("Quản trị", "a@example.com", "x").check(); err != nil {
		t.Fatalf("one demo login: %v", err)
	}
	six := panel()
	for i := range 6 {
		six.DemoLogin("Tài khoản "+strconv.Itoa(i), "u"+strconv.Itoa(i)+"@example.com", "x")
	}
	if _, err := six.check(); err == nil || !strings.Contains(err.Error(), "at most 5") {
		t.Errorf("six demo logins: got %v", err)
	}
	for _, c := range [][3]string{{"", "a@example.com", "x"}, {"Quản trị", "", "x"}, {"Quản trị", "a@example.com", ""}} {
		if _, err := panel().DemoLogin(c[0], c[1], c[2]).check(); err == nil || !strings.Contains(err.Error(), "demo login") {
			t.Errorf("DemoLogin(%q, %q, %q): got %v", c[0], c[1], c[2], err)
		}
	}
}
