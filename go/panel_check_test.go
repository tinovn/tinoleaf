package tinoleaf

import (
	"context"
	"strconv"
	"strings"
	"testing"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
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
	Allergens  db.JSON[[]string]
	Channels   db.JSON[[]string]
	Tier       string
	Options    db.JSON[[]string]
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

func (c *testColumn) categoryIDTitle() *testColumn {
	c.def.relation = belongsTo(func(x *checkCategory) *int64 { return &x.ID })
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
	relSorted := panel().Resource(categories()).Resource(products(func(p *checkProduct) *Table {
		return NewTable().
			Column(BelongsTo(NewTextColumn(&p.CategoryID), func(c *checkCategory) *string { return &c.Name }).Sortable().Searchable()).
			DefaultSort(&p.CategoryID, Asc)
	}))
	relRes, err := relSorted.check()
	if err != nil {
		t.Fatalf("BelongsTo sortable+searchable string relation must pass check: %v", err)
	}
	if ds := relRes[1].meta().table.schema.DefaultSort; ds == nil || ds.Column != "category.name" || ds.Direction != schema.SortAsc {
		t.Fatalf("DefaultSort on BelongsTo got %+v, want category.name asc", ds)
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
		"no access":         {NewPanel[checkUser]("admin"), "no Access(..)"},
		"bad path":          {panel().Path("/Admin"), "path `/Admin`"},
		"bad time zone":     {panel().Timezone("Saigon"), "time zone `Saigon`"},
		"bad slug":          {panel().Resource(func() *Resource[checkProduct, checkUser] { r := products(plainTable); r.Slug = "Products"; return r }()), "slug `Products`"},
		"same slug":         {panel().Resource(categories()).Resource(func() *Resource[checkProduct, checkUser] { r := products(plainTable); r.Slug = "categories"; return r }()), "two resources use the slug `categories`"},
		"profile slug":      {panel().Profile(NewProfile()).Resource(func() *Resource[checkProduct, checkUser] { r := products(plainTable); r.Slug = "profile"; return r }()), "the slug `profile` is the profile page's"},
		"empty entry text":  {panel().EmptyEntryText(" "), "EmptyEntryText must be 1 to 40 characters"},
		"environment label": {panel().EnvironmentLabel(strings.Repeat("a", 41)), "EnvironmentLabel must be 1 to 40 characters"},
		"short password":    {panel().Profile(NewProfile().PasswordMinLength(6)), "PasswordMinLength(6) must be 8 to 128"},
		"issuer colon":      {panel().Profile(NewProfile().TwoFactor("Tiệm: Lá")), "TwoFactor(issuer) needs 1 to 60 characters without `:`"},
		"reset ttl":         {panel().PasswordReset(NewPasswordReset[checkUser]().TTLMinutes(10)), "TTLMinutes(10) must be 15 to 120"},
		"reset length":      {panel().PasswordReset(NewPasswordReset[checkUser]().MinPasswordLength(6)), "MinPasswordLength(6) must be 8 to 128"},
		"reset weaker":      {panel().Profile(NewProfile().PasswordMinLength(14)).PasswordReset(NewPasswordReset[checkUser]().MinPasswordLength(10)), "below the profile's PasswordMinLength(14)"},
		"reset base url":    {panel().PasswordReset(NewPasswordReset[checkUser]().BaseURL("shop.example.com")), "must be an absolute http(s) URL"},
		"reset slug": {panel().PasswordReset(NewPasswordReset[checkUser]()).Resource(func() *Resource[checkProduct, checkUser] {
			r := products(plainTable)
			r.Slug = "reset-password"
			return r
		}()), "the slug `reset-password` is the password reset page's"},
		"same model":     {panel().Resource(products(plainTable)).Resource(func() *Resource[checkProduct, checkUser] { r := products(plainTable); r.Slug = "items"; return r }()), "a model has one resource in a panel"},
		"no query":       {panel().Resource(noQuery), "no Query"},
		"per page":       {panel().Resource(products(func(p *checkProduct) *Table { return plainTable(p).PerPage(30) })), "PerPage(30)"},
		"foreign field":  {panel().Resource(products(func(p *checkProduct) *Table { return NewTable().Column(col(&other.Name)) })), "is not a column field of tinoleaf.checkProduct"},
		"odd searchable": {panel().Resource(products(func(p *checkProduct) *Table { return NewTable().Column(col(&p.Odd).searchable()) })), "searchable column `odd-name`"},
		"non-string searchable relation": {panel().Resource(categories()).Resource(products(func(p *checkProduct) *Table {
			return NewTable().Column(col(&p.CategoryID).categoryIDTitle().searchable())
		})), "must target a string field"},
		"relation without resource": {panel().Resource(products(func(p *checkProduct) *Table {
			return NewTable().Column(col(&p.CategoryID).category())
		})), "no resource for `tinoleaf.checkCategory`"},
		"form columns": {panel().Resource(func() *Resource[checkProduct, checkUser] {
			r := products(plainTable)
			r.Form = func(p *checkProduct) *Form { return NewForm().Columns(5).Section(NewSection("").Field(input(&p.Name))) }
			return r
		}()), "Columns(5) must be 1, 2, 3 or 4"},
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
	for _, tc := range []struct {
		panels []AnyPanel
		want   string
	}{
		{[]AnyPanel{panel(), panel().Path("/staff")}, "two panels use the id `admin`"},
		{[]AnyPanel{panel(), NewPanel[checkUser]("stock").Access(allow).Path("/admin/stock")}, "the panels at `/admin` and `/admin/stock` are nested"},
		{[]AnyPanel{NewPanel[checkUser]("stock").Access(allow).Path("/admin/stock"), panel()}, "the panels at `/admin/stock` and `/admin` are nested"},
		{[]AnyPanel{NewPanel[checkUser]("assets").Access(allow).Path("/vendor/tinoleaf")}, "is under `/vendor`"},
		{[]AnyPanel{NewPanel[checkUser]("Admin").Access(allow).Path("/admin")}, "the id must use lowercase letters"},
		{[]AnyPanel{panel().BrandColor("1a40a0")}, "brand colour `1a40a0` must be `#` and six hex digits"},
		{[]AnyPanel{panel().NotificationsPollSeconds(60)}, "NotificationsPollSeconds without DatabaseNotifications()"},
		{[]AnyPanel{panel().DatabaseNotifications().NotificationsPollSeconds(5)}, "NotificationsPollSeconds(5) must be 30 to 300"},
	} {
		_, err = laravel.New(laravel.Options{Config: laraveltest.Config(), Env: config.NewEnv(nil), Packages: []laravel.Package{New(tc.panels...)}})
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("laravel.New: %v, want %q", err, tc.want)
		}
	}
	// Side by side, two panels of one user type start: /administration is not inside /admin.
	if _, err = laravel.New(laravel.Options{Config: laraveltest.Config(), Env: config.NewEnv(nil), Packages: []laravel.Package{
		New(panel(), NewPanel[checkUser]("administration").Access(allow)),
	}}); err != nil {
		t.Fatalf("laravel.New with two panels side by side: %v", err)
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

func TestMultiValueFieldBootChecksAndValueHelpers(t *testing.T) {
	checkForm := func(build func(*checkProduct) *Form) error {
		r := products(plainTable)
		r.Form = build
		_, err := panel().Resource(r).check()
		return err
	}

	cases := []struct {
		name string
		form func(*checkProduct) *Form
		want string
	}{
		{
			name: "multi_select without options or relation",
			form: func(p *checkProduct) *Form { return NewForm().Field(NewMultiSelect(&p.Allergens)) },
			want: "multi_select `allergens` needs static Options(..)",
		},
		{
			name: "multi_select min > max",
			form: func(p *checkProduct) *Form {
				return NewForm().Field(NewMultiSelect(&p.Allergens).Option("milk", "Sữa").MinItems(4).MaxItems(2))
			},
			want: "MinItems(4) cannot exceed MaxItems(2)",
		},
		{
			name: "multi_select through a relationship the model does not have",
			form: func(p *checkProduct) *Form {
				return NewForm().Field(NewMultiSelectRelation("tag_ids", "tags", func(c *checkCategory) *string { return &c.Name }))
			},
			want: `names the relationship "tags", but checkProduct has no belongs_to_many field of that name`,
		},
		{
			name: "checkbox_list empty options",
			form: func(p *checkProduct) *Form { return NewForm().Field(NewCheckboxList(&p.Channels)) },
			want: "checkbox_list `channels` needs at least one option",
		},
		{
			name: "checkbox_list columns out of range",
			form: func(p *checkProduct) *Form {
				return NewForm().Field(NewCheckboxList(&p.Channels).Option("web", "Web").Columns(4))
			},
			want: "Columns(4) must be 1, 2 or 3",
		},
		{
			name: "radio empty options",
			form: func(p *checkProduct) *Form { return NewForm().Field(NewRadio(&p.Tier)) },
			want: "radio `tier` needs at least one option",
		},
		{
			name: "tags max_items over 100",
			form: func(p *checkProduct) *Form { return NewForm().Field(NewTagsInput(&p.Options).MaxItems(101)) },
			want: "MaxItems(101) must be between 1 and 100",
		},
		{
			name: "tags zero max_tag_length",
			form: func(p *checkProduct) *Form { return NewForm().Field(NewTagsInput(&p.Options).MaxTagLength(0)) },
			want: "MaxTagLength(0) must be at least 1",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := checkForm(tc.form)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}

	// Pure string-list helpers and fieldValue reflect conversion.
	raw, err := SerializeStringListJSON([]string{"Ghi chữ", "Nến"})
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := ParseStringListJSON(raw)
	if err != nil || len(parsed) != 2 || parsed[0] != "Ghi chữ" || parsed[1] != "Nến" {
		t.Fatalf("ParseStringListJSON = %v, %v", parsed, err)
	}
	if err := ValidateStringList(parsed, 1, 2, 7); err != nil {
		t.Fatalf("ValidateStringList valid: %v", err)
	}
	if err := ValidateStringList(parsed, 3, 0, 0); err == nil {
		t.Fatal("expected minItems error")
	}
	if err := ValidateStringList(parsed, 0, 1, 0); err == nil {
		t.Fatal("expected maxItems error")
	}
	if err := ValidateStringList(parsed, 0, 0, 6); err == nil {
		t.Fatal("expected maxTagLength error on Unicode rune count")
	}
	tooMany := make([]string, MaxArrayItems+1)
	if _, err := ParseStringListJSON(`["` + strings.Join(tooMany, `","`) + `"]`); err == nil {
		t.Fatal("expected hard cap error above MaxArrayItems")
	}
}

func TestFormLayoutBootChecks(t *testing.T) {
	checkForm := func(build func(*checkProduct) *Form) error {
		r := products(plainTable)
		r.Form = build
		_, err := panel().Resource(r).check()
		return err
	}

	// Valid 4-column form, 3-column section, 4-column fieldset, numeric spans and tabs boot cleanly.
	if err := checkForm(func(p *checkProduct) *Form {
		return NewForm().Columns(4).Tabs(
			NewTab("thong-tin", "Thông tin").Icon(schema.IconCube).Section(
				NewSection("Chi tiết").Columns(3).
					Field(NewTextInput(&p.Name).ColumnSpan(2)).
					Fieldset(
						NewFieldset("Nhóm").Columns(4).
							Field(NewTextInput(&p.Tier).ColumnSpan(3)),
					),
			),
		)
	}); err != nil {
		t.Fatalf("valid tabbed form failed check: %v", err)
	}

	cases := []struct {
		name string
		form func(*checkProduct) *Form
		want string
	}{
		{
			name: "form columns 0",
			form: func(p *checkProduct) *Form { return NewForm().Columns(0).Field(NewTextInput(&p.Name)) },
			want: "Columns(0) must be 1, 2, 3 or 4",
		},
		{
			name: "form columns 5",
			form: func(p *checkProduct) *Form { return NewForm().Columns(5).Field(NewTextInput(&p.Name)) },
			want: "Columns(5) must be 1, 2, 3 or 4",
		},
		{
			name: "section columns 5",
			form: func(p *checkProduct) *Form {
				return NewForm().Section(NewSection("Main").Columns(5).Field(NewTextInput(&p.Name)))
			},
			want: `section 1 ("Main") Columns(5) must be 1, 2, 3 or 4`,
		},
		{
			name: "fieldset columns 0",
			form: func(p *checkProduct) *Form {
				return NewForm().Section(
					NewSection("Main").Fieldset(NewFieldset("Group").Columns(0).Field(NewTextInput(&p.Name))),
				)
			},
			want: "fieldset `Group` Columns(0) must be 1, 2, 3 or 4",
		},
		{
			name: "field span 0",
			form: func(p *checkProduct) *Form { return NewForm().Field(NewTextInput(&p.Name).ColumnSpan(0)) },
			want: "field `name` ColumnSpan(0) must be 1, 2, 3 or 4",
		},
		{
			name: "field span 5",
			form: func(p *checkProduct) *Form { return NewForm().Field(NewTextInput(&p.Name).ColumnSpan(5)) },
			want: "field `name` ColumnSpan(5) must be 1, 2, 3 or 4",
		},
		{
			name: "mix sections and tabs",
			form: func(p *checkProduct) *Form {
				return NewForm().
					Section(NewSection("Root").Field(NewTextInput(&p.Name))).
					Tabs(NewTab("info", "Info").Field(NewTextInput(&p.Tier)))
			},
			want: "cannot mix top-level sections/fields with Tabs(..)",
		},
		{
			name: "empty tab",
			form: func(p *checkProduct) *Form { return NewForm().Tabs(NewTab("info", "Info")) },
			want: "tab `info` has no section",
		},
		{
			name: "empty tab label",
			form: func(p *checkProduct) *Form {
				return NewForm().Tabs(NewTab("info", "  ").Field(NewTextInput(&p.Name)))
			},
			want: "tab `info` label cannot be empty",
		},
		{
			name: "bad tab slug",
			form: func(p *checkProduct) *Form {
				return NewForm().Tabs(NewTab("Tab_1", "Info").Field(NewTextInput(&p.Name)))
			},
			want: "tab id `Tab_1` must use lowercase letters, digits and `-`",
		},
		{
			name: "duplicate tab id",
			form: func(p *checkProduct) *Form {
				return NewForm().Tabs(
					NewTab("info", "A").Field(NewTextInput(&p.Name)),
					NewTab("info", "B").Field(NewTextInput(&p.Tier)),
				)
			},
			want: "two tabs use the id `info`",
		},
		{
			name: "empty fieldset",
			form: func(p *checkProduct) *Form {
				return NewForm().Section(NewSection("Main").Fieldset(NewFieldset("Empty")))
			},
			want: "fieldset `Empty` has no field",
		},
		{
			name: "empty fieldset title",
			form: func(p *checkProduct) *Form {
				return NewForm().Section(NewSection("Main").Fieldset(NewFieldset(" ").Field(NewTextInput(&p.Name))))
			},
			want: "fieldset 1 title cannot be empty",
		},
		{
			name: "duplicate field across tabs",
			form: func(p *checkProduct) *Form {
				return NewForm().Tabs(
					NewTab("first", "First").Section(
						NewSection("A").Fieldset(NewFieldset("Group").Field(NewTextInput(&p.Name))),
					),
					NewTab("second", "Second").Section(NewSection("B").Field(NewTextInput(&p.Name))),
				)
			},
			want: "duplicate field `name`",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := checkForm(tc.form)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}
}

func TestFileFieldsThatCouldRunScriptOrLeaveTheirFolderDoNotBoot(t *testing.T) {
	withForm := func(table func(p *checkProduct) *Table, field func(p *checkProduct) Field) *Panel[checkUser] {
		r := products(table)
		r.Form = func(p *checkProduct) *Form { return NewForm().Field(input(&p.Name)).Field(field(p)) }
		return panel().Resource(r)
	}
	for _, tc := range []struct {
		panel *Panel[checkUser]
		want  string
	}{
		{withForm(plainTable, func(p *checkProduct) Field { return NewFileUpload(&p.Tier).AcceptedTypes("image/svg+xml") }), "`image/svg+xml` can run script"},
		{withForm(plainTable, func(p *checkProduct) Field { return NewFileUpload(&p.Tier).AcceptedTypes("text/csv") }), "`text/csv` cannot be recognised"},
		{withForm(plainTable, func(p *checkProduct) Field { return NewFileUpload(&p.Tier) }), "accepts no type"},
		{withForm(plainTable, func(p *checkProduct) Field { return NewFileUpload(&p.Tier).Image().AcceptedTypes("application/pdf") }), "is Image() but accepts `application/pdf`"},
		{withForm(plainTable, func(p *checkProduct) Field { return NewFileUpload(&p.Tier).Image().Directory("../secrets") }), `Directory("../secrets")`},
		{withForm(plainTable, func(p *checkProduct) Field { return NewFileUpload(&p.Tier).Image().MaxKB(30_000) }), "MaxKB(30000) must be 1 to 20480"},
		{withForm(plainTable, func(p *checkProduct) Field { return NewFileUpload(&p.Options).Image().MaxFiles(3) }), "MaxFiles without Multiple()"},
		{withForm(plainTable, func(p *checkProduct) Field { return NewFileUpload(&p.Options).Image().Multiple().MaxFiles(30) }), "MaxFiles(30) must be 1 to 20"},
		{withForm(func(p *checkProduct) *Table { return plainTable(p).Column(NewImageColumn(&p.Odd)) },
			func(p *checkProduct) Field { return NewFileUpload(&p.Tier).Image() }), "has no `NewFileUpload` field `odd-name`"},
	} {
		if _, err := tc.panel.check(); err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("want %q, got %v", tc.want, err)
		}
	}
	ok := withForm(func(p *checkProduct) *Table { return plainTable(p).Column(NewImageColumn(&p.Tier).Circular()) },
		func(p *checkProduct) Field { return NewFileUpload(&p.Tier).Image().Directory("products/covers") })
	if _, err := ok.check(); err != nil {
		t.Fatal(err)
	}
}

func TestV113LoginHeroAndContextPickerCheckRules(t *testing.T) {
	url2049 := "/" + strings.Repeat("a", 2048)
	for _, tc := range []struct {
		name  string
		panel *Panel[checkUser]
		want  string
	}{
		{
			name:  "login_hero and login_scene together",
			panel: panel().LoginScene().LoginHero(NewLoginHero("/anh/dang-nhap.svg")),
			want:  "cannot combine LoginHero(..) with LoginScene()",
		},
		{
			name:  "nil login_hero",
			panel: panel().LoginHero(nil),
			want:  "LoginHero(..) requires non-nil",
		},
		{
			name:  "login_hero protocol-relative url",
			panel: panel().LoginHero(NewLoginHero("//evil.example/hero.svg")),
			want:  "LoginHero image_url",
		},
		{
			name:  "login_hero relative without leading slash",
			panel: panel().LoginHero(NewLoginHero("anh/hero.svg")),
			want:  "LoginHero image_url",
		},
		{
			name:  "login_hero backslash url",
			panel: panel().LoginHero(NewLoginHero(`/anh\hero.svg`)),
			want:  "LoginHero image_url",
		},
		{
			name:  "login_hero whitespace url",
			panel: panel().LoginHero(NewLoginHero("/anh/dang nhap.svg")),
			want:  "LoginHero image_url",
		},
		{
			name:  "login_hero oversized url",
			panel: panel().LoginHero(NewLoginHero(url2049)),
			want:  "LoginHero image_url",
		},
		{
			name:  "login_hero empty label",
			panel: panel().LoginHero(NewLoginHero("/anh/hero.svg").Label("   ")),
			want:  "LoginHero label must be 1 to 40 characters",
		},
		{
			name:  "login_hero label too long",
			panel: panel().LoginHero(NewLoginHero("/anh/hero.svg").Label(strings.Repeat("đ", 41))),
			want:  "LoginHero label must be 1 to 40 characters",
		},
		{
			name:  "login_hero empty title",
			panel: panel().LoginHero(NewLoginHero("/anh/hero.svg").Title("")),
			want:  "LoginHero title must be 1 to 120 characters",
		},
		{
			name:  "login_hero title too long",
			panel: panel().LoginHero(NewLoginHero("/anh/hero.svg").Title(strings.Repeat("đ", 121))),
			want:  "LoginHero title must be 1 to 120 characters",
		},
		{
			name:  "login_hero empty text",
			panel: panel().LoginHero(NewLoginHero("/anh/hero.svg").Text("\t")),
			want:  "LoginHero text must be 1 to 240 characters",
		},
		{
			name:  "login_hero text too long",
			panel: panel().LoginHero(NewLoginHero("/anh/hero.svg").Text(strings.Repeat("đ", 241))),
			want:  "LoginHero text must be 1 to 240 characters",
		},
		{
			name:  "nil context_picker",
			panel: panel().ContextPicker(nil),
			want:  "ContextPicker(..) requires non-nil",
		},
		{
			name:  "context_picker empty label",
			panel: panel().ContextPicker(NewContextPicker(" ", "/quan-ly/_don-vi")),
			want:  "ContextPicker label must be 1 to 40 characters",
		},
		{
			name:  "context_picker label too long",
			panel: panel().ContextPicker(NewContextPicker(strings.Repeat("đ", 41), "/quan-ly/_don-vi")),
			want:  "ContextPicker label must be 1 to 40 characters",
		},
		{
			name:  "context_picker unsafe endpoint",
			panel: panel().ContextPicker(NewContextPicker("Đơn vị làm việc", "https://evil.example/ctx")),
			want:  "ContextPicker endpoint",
		},
		{
			name:  "context_picker oversized endpoint",
			panel: panel().ContextPicker(NewContextPicker("Đơn vị làm việc", url2049)),
			want:  "ContextPicker endpoint",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := tc.panel.check(); err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}

	valid := panel().
		CompactTopbar().
		LoginHero(
			NewLoginHero("/anh/dang-nhap.svg").
				Label(strings.Repeat("đ", 40)).
				Title(strings.Repeat("đ", 120)).
				Text(strings.Repeat("đ", 240)),
		).
		ContextPicker(NewContextPicker(strings.Repeat("đ", 40), "/quan-ly/_don-vi-lam-viec"))
	if _, err := valid.check(); err != nil {
		t.Fatalf("valid v1.13 panel failed check: %v", err)
	}
}

func TestPasswordResetNeedsALongAppKey(t *testing.T) {
	short := laraveltest.Config()
	short.App.Key = "base64:short"
	_, err := laravel.New(laravel.Options{Config: short, Env: config.NewEnv(nil), Packages: []laravel.Package{
		New(panel().PasswordReset(NewPasswordReset[checkUser]())),
	}})
	if err == nil || !strings.Contains(err.Error(), "shorter than 32 characters") {
		t.Fatalf("laravel.New with a short APP_KEY: %v", err)
	}
	if _, err := laravel.New(laravel.Options{Config: laraveltest.Config(), Env: config.NewEnv(nil), Packages: []laravel.Package{
		New(panel().PasswordReset(NewPasswordReset[checkUser]())),
	}}); err != nil {
		t.Fatalf("laravel.New with the test APP_KEY: %v", err)
	}
	// A fresh install has no key yet: the app starts so that key:generate can run.
	missing := laraveltest.Config()
	missing.App.Key = ""
	if _, err := laravel.New(laravel.Options{Config: missing, Env: config.NewEnv(nil), Packages: []laravel.Package{
		New(panel().PasswordReset(NewPasswordReset[checkUser]())),
	}}); err != nil {
		t.Fatalf("laravel.New without APP_KEY: %v", err)
	}
}
