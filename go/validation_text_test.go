package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"strconv"
	"strings"
	"testing"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/cache"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/hash"
	"go.laravel.com/inertia"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/schema"
	"go.laravel.com/session"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/internal/schematest"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

// frameworkDefaultTemplates lists every unique default English validation template from:
//   - go.laravel.com@v0.3.0/validation/messages.go (var messages: 140 entries + fallback, 135 unique)
//   - laravel-rust-http-0.3.0/src/validation/messages.rs (fn default: 113 match arms, 112 unique)
//
// The two frameworks share 109 unique templates and together define 138 unique templates.
var frameworkDefaultTemplates = []string{
	"The :attribute failed to upload.",
	"The :attribute field and :other must be different.",
	"The :attribute field confirmation does not match.",
	"The :attribute field contains an unauthorized value.",
	"The :attribute field format is invalid.",
	"The :attribute field has a duplicate value.",
	"The :attribute field has invalid image dimensions.",
	"The :attribute field is invalid.",
	"The :attribute field is missing a required value.",
	"The :attribute field is prohibited unless :other is in :values.",
	"The :attribute field is prohibited when :other is :value.",
	"The :attribute field is prohibited when :other is accepted.",
	"The :attribute field is prohibited when :other is declined.",
	"The :attribute field is prohibited.",
	"The :attribute field is required unless :other is in :values.",
	"The :attribute field is required when :other is :value.",
	"The :attribute field is required when :other is accepted.",
	"The :attribute field is required when :other is declined.",
	"The :attribute field is required when :values are present.",
	"The :attribute field is required when :values is not present.",
	"The :attribute field is required when :values is present.",
	"The :attribute field is required when none of :values are present.",
	"The :attribute field is required.",
	"The :attribute field must be :digits digits.",
	"The :attribute field must be :size characters.",
	"The :attribute field must be :size kilobytes.",
	"The :attribute field must be :size.",
	"The :attribute field must be a date after :date.",
	"The :attribute field must be a date after or equal to :date.",
	"The :attribute field must be a date after or equal to today.",
	"The :attribute field must be a date after today.",
	"The :attribute field must be a date before :date.",
	"The :attribute field must be a date before or equal to :date.",
	"The :attribute field must be a date before or equal to today.",
	"The :attribute field must be a date before today.",
	"The :attribute field must be a date equal to :date.",
	"The :attribute field must be a file of type: :values.",
	"The :attribute field must be a file.",
	"The :attribute field must be a finite number.",
	"The :attribute field must be a list.",
	"The :attribute field must be a multiple of :value.",
	"The :attribute field must be a number.",
	"The :attribute field must be a single character.",
	"The :attribute field must be a string.",
	"The :attribute field must be a valid Base64 string.",
	"The :attribute field must be a valid IP address.",
	"The :attribute field must be a valid IPv4 address.",
	"The :attribute field must be a valid IPv6 address.",
	"The :attribute field must be a valid JSON string.",
	"The :attribute field must be a valid MAC address.",
	"The :attribute field must be a valid ULID.",
	"The :attribute field must be a valid URL.",
	"The :attribute field must be a valid UUID.",
	"The :attribute field must be a valid date.",
	"The :attribute field must be a valid email address.",
	"The :attribute field must be a valid hexadecimal color.",
	"The :attribute field must be a valid timezone.",
	"The :attribute field must be accepted when :other is :value.",
	"The :attribute field must be accepted.",
	"The :attribute field must be an array.",
	"The :attribute field must be an image.",
	"The :attribute field must be an integer.",
	"The :attribute field must be at least :min characters.",
	"The :attribute field must be at least :min kilobytes.",
	"The :attribute field must be at least :min.",
	"The :attribute field must be between :min and :max characters.",
	"The :attribute field must be between :min and :max digits.",
	"The :attribute field must be between :min and :max kilobytes.",
	"The :attribute field must be between :min and :max.",
	"The :attribute field must be declined when :other is :value.",
	"The :attribute field must be declined.",
	"The :attribute field must be encoded in :encoding.",
	"The :attribute field must be greater than :value characters.",
	"The :attribute field must be greater than :value kilobytes.",
	"The :attribute field must be greater than :value.",
	"The :attribute field must be greater than or equal to :value characters.",
	"The :attribute field must be greater than or equal to :value kilobytes.",
	"The :attribute field must be greater than or equal to :value.",
	"The :attribute field must be less than :value characters.",
	"The :attribute field must be less than :value kilobytes.",
	"The :attribute field must be less than :value.",
	"The :attribute field must be less than or equal to :value characters.",
	"The :attribute field must be less than or equal to :value kilobytes.",
	"The :attribute field must be less than or equal to :value.",
	"The :attribute field must be lowercase.",
	"The :attribute field must be missing unless :other is :value.",
	"The :attribute field must be missing when :other is :value.",
	"The :attribute field must be missing when :values are present.",
	"The :attribute field must be missing when :values is present.",
	"The :attribute field must be missing.",
	"The :attribute field must be present unless :other is :value.",
	"The :attribute field must be present when :other is :value.",
	"The :attribute field must be present when :values are present.",
	"The :attribute field must be present when :values is present.",
	"The :attribute field must be present.",
	"The :attribute field must be true or false.",
	"The :attribute field must be uppercase.",
	"The :attribute field must contain :size items.",
	"The :attribute field must contain at least one letter.",
	"The :attribute field must contain at least one number.",
	"The :attribute field must contain at least one of the following keys: :values.",
	"The :attribute field must contain at least one symbol.",
	"The :attribute field must contain at least one uppercase and one lowercase letter.",
	"The :attribute field must contain entries for: :values.",
	"The :attribute field must end with one of the following: :values.",
	"The :attribute field must exist in :other.",
	"The :attribute field must have :decimal decimal places.",
	"The :attribute field must have :value items or more.",
	"The :attribute field must have a value.",
	"The :attribute field must have at least :min digits.",
	"The :attribute field must have at least :min items.",
	"The :attribute field must have between :min and :max items.",
	"The :attribute field must have less than :value items.",
	"The :attribute field must have more than :value items.",
	"The :attribute field must have one of the following extensions: :values.",
	"The :attribute field must match :other.",
	"The :attribute field must match the format :format.",
	"The :attribute field must not be greater than :max bytes.",
	"The :attribute field must not be greater than :max characters.",
	"The :attribute field must not be greater than :max kilobytes.",
	"The :attribute field must not be greater than :max.",
	"The :attribute field must not contain any of the following: :values.",
	"The :attribute field must not end with one of the following: :values.",
	"The :attribute field must not have more than :max digits.",
	"The :attribute field must not have more than :max items.",
	"The :attribute field must not have more than :value items.",
	"The :attribute field must not start with one of the following: :values.",
	"The :attribute field must only contain letters and numbers.",
	"The :attribute field must only contain letters, numbers, dashes, and underscores.",
	"The :attribute field must only contain letters.",
	"The :attribute field must only contain single-byte alphanumeric characters and symbols.",
	"The :attribute field must only contain the following keys: :values.",
	"The :attribute field must start with one of the following: :values.",
	"The :attribute field prohibits :other from being present.",
	"The :attribute has already been taken.",
	"The given :attribute has appeared in a data leak. Please choose a different :attribute.",
	"The password is incorrect.",
	"The selected :attribute is invalid.",
}

func hasPlaceholder(template, token string) bool {
	rest := template
	for {
		idx := strings.Index(rest, token)
		if idx < 0 {
			return false
		}
		after := rest[idx+len(token):]
		if after == "" || !isASCIIIdent(after[0]) {
			return true
		}
		rest = after
	}
}

func renderValidationSample(template string) string {
	replacer := strings.NewReplacer(
		":attribute", "name",
		":min", "3",
		":max", "12",
		":size", "5",
		":values", "a, b",
		":value", "8",
		":other", "status",
		":date", "2026-01-01",
		":digits", "6",
		":decimal", "2",
		":format", "Y-m-d",
		":encoding", "utf-8",
	)
	return replacer.Replace(template)
}

func TestEveryFrameworkDefaultTemplateHasVietnameseTranslation(t *testing.T) {
	if len(frameworkDefaultTemplates) != 138 {
		t.Fatalf("expected 138 unique templates, got %d", len(frameworkDefaultTemplates))
	}
	placeholders := []string{
		":attribute", ":Attribute", ":min", ":max", ":size", ":values", ":value",
		":other", ":date", ":digits", ":decimal", ":format", ":encoding",
	}
	substitutions := [][2]string{
		{":min", "3"},
		{":max", "12"},
		{":size", "5"},
		{":values", "a, b"},
		{":value", "8"},
		{":other", "status"},
		{":date", "2026-01-01"},
		{":digits", "6"},
		{":decimal", "2"},
		{":format", "Y-m-d"},
		{":encoding", "utf-8"},
	}

	for _, tmpl := range frameworkDefaultTemplates {
		sample := renderValidationSample(tmpl)
		if got := validationMessage(En, "Tiêu đề", sample); got != sample {
			t.Errorf("En changed %q to %q", sample, got)
		}
		got := validationMessage(Vi, "Tiêu đề", sample)
		if got == sample {
			t.Errorf("untranslated template: %s (sample %q)", tmpl, sample)
		}
		for _, ph := range placeholders {
			if strings.Contains(got, ph) {
				t.Errorf("unresolved placeholder %s in %q for %s", ph, got, tmpl)
			}
		}
		if strings.Contains(tmpl, ":attribute") && !strings.Contains(got, "Tiêu đề") && !strings.Contains(got, "tiêu đề") {
			t.Errorf("missing label in %q for %s", got, tmpl)
		}
		for _, pair := range substitutions {
			if hasPlaceholder(tmpl, pair[0]) && !strings.Contains(got, pair[1]) {
				t.Errorf("missing substituted %s=%s in %q for %s", pair[0], pair[1], got, tmpl)
			}
		}
	}
}

func TestValidationMessageEdgeCases(t *testing.T) {
	cases := []struct {
		locale Locale
		label  string
		in     string
		want   string
	}{
		{Vi, "Tên sản phẩm", "The name field is required.", "Nhập tên sản phẩm."},
		{Vi, "SKU", "The sku field is required.", "Nhập SKU."},
		{Vi, "SKU", "The sku has already been taken.", "SKU đã có, hãy dùng giá trị khác."},
		{Vi, "Đường dẫn", "The slug field is required.", "Nhập đường dẫn."},
		{Vi, "Đường dẫn", "The slug has already been taken.", "Đường dẫn đã có, hãy dùng giá trị khác."},
		{Vi, "", "The sku has already been taken.", "Sku đã có, hãy dùng giá trị khác."},
		{Vi, "Lý do huỷ", "The reason field must be at least 10 characters.", "Lý do huỷ cần ít nhất 10 ký tự."},
		{Vi, "Lý do huỷ", "The reason field must not be greater than 500 characters.", "Lý do huỷ dài tối đa 500 ký tự."},
		{Vi, "Email", "The email field must be a valid email address.", "Email chưa đúng dạng email."},
		{Vi, "Giá bán", "The price field must be a number.", "Giá bán phải là số."},
		{Vi, "Tuỳ chọn", "The options field must not have more than limit items.", "Tuỳ chọn có tối đa limit mục."},
		{Vi, "Ghi chú", "The ghi chú field must start with one of the following: Bánh, :attribute.", "Ghi chú phải bắt đầu bằng một trong các giá trị: Bánh, :attribute."},
		{Vi, "Mật khẩu", "The given password has appeared in a data leak. Please choose a different password.", "Mật khẩu này từng xuất hiện trong vụ lộ dữ liệu, hãy chọn mật khẩu khác."},
		// Custom messages and Tinoleaf own messages pass through unchanged.
		{Vi, "SKU", "Mã sản phẩm đã có.", "Mã sản phẩm đã có."},
		{Vi, "Danh mục", "Lựa chọn này không có trong danh sách.", "Lựa chọn này không có trong danh sách."},
		{Vi, "SKU", "The sku field must be a slug.", "The sku field must be a slug."},
		{Vi, "Mật khẩu", "The password is too common.", "The password is too common."},
		{Vi, "Màu", "The color field must be between red and blue.", "The color field must be between red and blue."},
		{En, "SKU", "The sku has already been taken.", "The sku has already been taken."},
	}
	for _, tc := range cases {
		if got := validationMessage(tc.locale, tc.label, tc.in); got != tc.want {
			t.Errorf("validationMessage(%q, %q, %q) = %q, want %q", tc.locale, tc.label, tc.in, got, tc.want)
		}
	}
}

type vtUser struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"-"`
	Role     string `json:"role"`
}

func (vtUser) TableName() string           { return "vt_users" }
func (u vtUser) AuthIdentifier() string    { return strconv.FormatInt(u.ID, 10) }
func (u vtUser) AuthPassword() string      { return u.Password }
func (u vtUser) AuthRememberToken() string { return "" }

type vtCategory struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

func (vtCategory) TableName() string { return "vt_categories" }

type vtProduct struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	SKU        string    `json:"sku"`
	CategoryID int64     `json:"category_id"`
	Price      int64     `json:"price"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

func (vtProduct) TableName() string { return "vt_products" }

type vtProductCreate struct {
	Name       string                         `json:"name"`
	SKU        string                         `json:"sku"`
	CategoryID int64                          `json:"category_id"`
	Price      int64                          `json:"price"`
	Note       string                         `json:"note"`
	Options    validation.Sometimes[[]string] `json:"options"`
}

func (f *vtProductCreate) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Min(3), rule.Max(12)),
		rule.Field(&f.SKU, rule.Required, model.Unique[vtProduct]()),
		rule.Field(&f.CategoryID, rule.Required, model.Exists[vtCategory]()),
		rule.Field(&f.Price, rule.Required, rule.Min(0), rule.Max(1000)),
		rule.Field(&f.Note, rule.Max(5).Message("Ghi chú riêng của app tối đa 5 ký tự.")),
		rule.Field(&f.Options, rule.Each(rule.Max(5))),
	)
}

type vtProductUpdate struct {
	Name validation.Sometimes[string] `json:"name"`
	SKU  validation.Sometimes[string] `json:"sku"`
}

func (f *vtProductUpdate) Rules(r *web.Request) (validation.Rules, error) {
	id, _ := strconv.ParseInt(r.PathValue("key"), 10, 64)
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Min(3), rule.Max(12)),
		rule.Field(&f.SKU, rule.Required, model.Unique[vtProduct]().Ignore(id)),
	), nil
}

type vtCancelInput struct {
	Reason string `json:"reason"`
}

func (f *vtCancelInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Reason, rule.Required, rule.Min(10), rule.Max(50)),
	)
}

func vtApp(t *testing.T, locale Locale) (*laraveltest.Client, *laraveltest.Client, *laraveltest.Client) {
	t.Helper()
	allowPanel := func(_ context.Context, u *vtUser) error { return auth.Allow(u.Role == "admin" || u.Role == "staff") }
	allowAdmin := func(_ context.Context, u *vtUser) error { return auth.Allow(u.Role == "admin") }

	cancelAction := NewActionWithInput[vtCancelInput, vtProduct, vtUser]("cancel-item", "Huỷ sản phẩm").
		Field(NewInputTextarea("reason", "Lý do huỷ").Required()).
		CanRun(func(*vtProduct) auth.Ability[vtUser] { return allowAdmin }).
		Handle(func(_ ActionContext[vtUser], p *vtProduct, _ vtCancelInput) (ActionOutcome, error) {
			return ActionSuccess("Đã huỷ " + p.Name), nil
		})

	nestedAction := NewHeaderAction[vtUser]("check-nested", "Kiểm tra trường con").
		Field(NewInputText("items", "Danh sách món")).
		CanRun(allowAdmin).
		Handle(func(ActionContext[vtUser]) (ActionOutcome, error) {
			return ActionOutcome{}, &web.InputError{
				Fields: validation.Errors{
					{Field: "items.0.name", Messages: []string{"The items.0.name field is required."}},
					{Field: "data.items.1.price", Messages: []string{"The data.items.1.price field must be at least 5."}},
				},
			}
		})

	categories := &Resource[vtCategory, vtUser]{
		Slug:        "categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(c *vtCategory) *Table {
			return NewTable().Column(NewTextColumn(&c.Name).Label("Tên"))
		},
		Query: func(_ context.Context, u *vtUser) *model.Builder[vtCategory] {
			if u.Role == "staff" {
				return model.Query[vtCategory]().Where("name", "!=", "Nội bộ")
			}
			return model.Query[vtCategory]()
		},
		CanViewAny: allowPanel,
		CanView:    func(*vtCategory) auth.Ability[vtUser] { return allowAdmin },
		CanCreate:  allowAdmin,
		CanUpdate:  func(*vtCategory) auth.Ability[vtUser] { return allowAdmin },
		CanDelete:  func(*vtCategory) auth.Ability[vtUser] { return allowAdmin },
	}

	products := &Resource[vtProduct, vtUser]{
		Slug:        "products",
		Icon:        tinoschema.IconCube,
		Label:       "sản phẩm",
		PluralLabel: "Sản phẩm",
		Table: func(p *vtProduct) *Table {
			return NewTable().
				Column(NewTextColumn(&p.Name).Label("Tên sản phẩm")).
				Column(NewTextColumn(&p.SKU).Label("SKU")).
				HeaderAction(nestedAction).
				Action(cancelAction).
				EditAction()
		},
		Form: func(p *vtProduct) *Form {
			return NewForm().
				Field(NewTextInput(&p.Name).Label("Tên sản phẩm").Required()).
				Field(NewTextInput(&p.SKU).Label("SKU").Required()).
				Field(NewSelect(&p.CategoryID).Label("Danh mục").Relationship(func(c *vtCategory) *string { return &c.Name }).Required()).
				Field(NewMoneyInput(&p.Price).Label("Giá bán").Required()).
				Field(NewInputText("options", "Tuỳ chọn"))
		},
		Query:      func(context.Context, *vtUser) *model.Builder[vtProduct] { return model.Query[vtProduct]() },
		CanViewAny: allowPanel,
		CanView:    func(*vtProduct) auth.Ability[vtUser] { return allowPanel },
		CanCreate:  allowPanel,
		CanUpdate:  func(*vtProduct) auth.Ability[vtUser] { return allowAdmin },
		CanDelete:  func(*vtProduct) auth.Ability[vtUser] { return allowAdmin },
		Create: CreateWith(func(ctx context.Context, _ *vtUser, in vtProductCreate) (*vtProduct, error) {
			p := vtProduct{Name: in.Name, SKU: in.SKU, CategoryID: in.CategoryID, Price: in.Price}
			return &p, model.Create(ctx, &p)
		}),
		Update: UpdateWith(func(ctx context.Context, _ *vtUser, p *vtProduct, in vtProductUpdate) error {
			return model.Update(ctx, p, db.Values{"name": in.Name, "sku": in.SKU})
		}),
	}

	panel := NewPanel[vtUser]("admin").
		Brand("Tiệm bánh Lá").
		Locale(locale).
		Access(allowPanel).
		Resource(products).
		Resource(categories)

	migs := []db.Migration{
		{Name: "0001_vt_users", Run: func(ctx context.Context) error {
			return schema.Create(ctx, "vt_users", func(b *schema.Blueprint) {
				b.ID()
				b.String("name")
				b.String("email").Unique()
				b.String("password")
				b.String("role")
			})
		}},
		{Name: "0002_sessions", Run: session.CreateTable},
		{Name: "0003_cache", Run: cache.CreateTables},
		{Name: "0004_vt_categories", Run: func(ctx context.Context) error {
			return schema.Create(ctx, "vt_categories", func(b *schema.Blueprint) {
				b.ID()
				b.String("name")
				b.Timestamps()
			})
		}},
		{Name: "0005_vt_products", Run: func(ctx context.Context) error {
			return schema.Create(ctx, "vt_products", func(b *schema.Blueprint) {
				b.ID()
				b.String("name")
				b.String("sku").Unique()
				b.ForeignID("category_id")
				b.BigInteger("price")
				b.Timestamps()
			})
		}},
	}

	c := laraveltest.New(t, laravel.Options{
		Drivers:    []db.Driver{sqlite.Driver},
		Migrations: migs,
		Packages:   []laravel.Package{New(panel)},
		Middleware: func(m *laravel.Middleware, _ *config.Config) {
			m.Web.Append(auth.Session[vtUser]{}, inertia.Middleware{})
		},
	}, laraveltest.Env(map[string]string{
		"DATABASE_URL": "sqlite::memory:", "BCRYPT_ROUNDS": "4", "CACHE_STORE": "database",
	}), laraveltest.RefreshDatabase)

	ctx := c.Context()
	hashed, err := hash.Make(ctx, "secret123")
	if err != nil {
		t.Fatal(err)
	}
	admin := vtUser{Name: "Admin", Email: "admin@example.vn", Password: hashed, Role: "admin"}
	staff := vtUser{Name: "Staff", Email: "staff@example.vn", Password: hashed, Role: "staff"}
	for _, u := range []*vtUser{&admin, &staff} {
		if err := model.Create(ctx, u); err != nil {
			t.Fatal(err)
		}
	}
	cakes := vtCategory{Name: "Bánh kem"}
	internal := vtCategory{Name: "Nội bộ"}
	for _, cat := range []*vtCategory{&cakes, &internal} {
		if err := model.Create(ctx, cat); err != nil {
			t.Fatal(err)
		}
	}
	for _, p := range []*vtProduct{
		{Name: "Bánh kem dâu", SKU: "BK-01", CategoryID: cakes.ID, Price: 100},
		{Name: "Bánh mì", SKU: "BM-01", CategoryID: cakes.ID, Price: 50},
	} {
		if err := model.Create(ctx, p); err != nil {
			t.Fatal(err)
		}
	}
	return c, c.ActingAs(&admin), c.ActingAs(&staff)
}

func decodeValidationErrors(t *testing.T, body string) map[string][]string {
	t.Helper()
	schematest.Assert(t, "ValidationError", []byte(body))
	var payload struct {
		Message string              `json:"message"`
		Errors  map[string][]string `json:"errors"`
	}
	if err := json.Unmarshal([]byte(body), &payload); err != nil {
		t.Fatalf("decode 422 body %s: %v", body, err)
	}
	return payload.Errors
}

func assertFieldError(t *testing.T, errs map[string][]string, field, want string) {
	t.Helper()
	got := errs[field]
	if len(got) == 0 || got[0] != want {
		t.Errorf("errors[%q] = %v, want [%q]", field, got, want)
	}
}

func TestPanelValidationLocaleVi(t *testing.T) {
	_, admin, staff := vtApp(t, Vi)

	// Missing required fields use form field labels.
	missing := admin.PostJSON("/admin/_records/products", map[string]any{
		"category_id": 1, "price": 100,
	}).AssertStatus(422)
	errs := decodeValidationErrors(t, missing.Body)
	assertFieldError(t, errs, "name", "Nhập tên sản phẩm.")
	assertFieldError(t, errs, "sku", "Nhập SKU.")

	// Duplicate unique SKU.
	taken := admin.PostJSON("/admin/_records/products", map[string]any{
		"name": "Bánh mới", "sku": "BK-01", "category_id": 1, "price": 100,
	}).AssertStatus(422)
	assertFieldError(t, decodeValidationErrors(t, taken.Body), "sku", "SKU đã có, hãy dùng giá trị khác.")

	// :min and :max on strings, numbers, nested each rule, plus custom .Message preserved.
	bounds := admin.PostJSON("/admin/_records/products", map[string]any{
		"name": "ab", "sku": "BK-02", "category_id": 1, "price": -5,
		"note":    "quá dài rồi",
		"options": []string{"123456"},
	}).AssertStatus(422)
	errs = decodeValidationErrors(t, bounds.Body)
	assertFieldError(t, errs, "name", "Tên sản phẩm cần ít nhất 3 ký tự.")
	assertFieldError(t, errs, "price", "Giá bán phải lớn hơn hoặc bằng 0.")
	assertFieldError(t, errs, "note", "Ghi chú riêng của app tối đa 5 ký tự.")
	assertFieldError(t, errs, "options.0", "Tuỳ chọn dài tối đa 5 ký tự.")

	upper := admin.PostJSON("/admin/_records/products", map[string]any{
		"name": "Bánh kem rất dài", "sku": "BK-03", "category_id": 1, "price": 2000,
	}).AssertStatus(422)
	errs = decodeValidationErrors(t, upper.Body)
	assertFieldError(t, errs, "name", "Tên sản phẩm dài tối đa 12 ký tự.")
	assertFieldError(t, errs, "price", "Giá bán không được lớn hơn 1000.")

	// PATCH _records also translates unique.
	patchDup := admin.PatchJSON("/admin/_records/products/2", map[string]any{
		"sku": "BK-01",
	}).AssertStatus(422)
	assertFieldError(t, decodeValidationErrors(t, patchDup.Body), "sku", "SKU đã có, hãy dùng giá trị khác.")

	// Tinoleaf's own checkFieldRelations message is preserved.
	choice := staff.PostJSON("/admin/_records/products", map[string]any{
		"name": "Bánh mới", "sku": "ST-01", "category_id": 2, "price": 100,
	}).AssertStatus(422)
	assertFieldError(t, decodeValidationErrors(t, choice.Body), "category_id", "Lựa chọn này không có trong danh sách.")

	// Custom action dialog fields translate with dialog labels (stripping Go's data. prefix for lookup).
	actionMissing := admin.PostJSON("/admin/_action/products/cancel-item", map[string]any{
		"key": "1", "data": map[string]any{},
	}).AssertStatus(422)
	assertFieldError(t, decodeValidationErrors(t, actionMissing.Body), "data.reason", "Nhập lý do huỷ.")

	actionShort := admin.PostJSON("/admin/_action/products/cancel-item", map[string]any{
		"key": "1", "data": map[string]any{"reason": "ngắn"},
	}).AssertStatus(422)
	assertFieldError(t, decodeValidationErrors(t, actionShort.Body), "data.reason", "Lý do huỷ cần ít nhất 10 ký tự.")

	// Nested keys (items.0.name, data.items.1.price) resolve root field label.
	nested := admin.PostJSON("/admin/_action/products/check-nested", map[string]any{}).AssertStatus(422)
	errs = decodeValidationErrors(t, nested.Body)
	assertFieldError(t, errs, "items.0.name", "Nhập danh sách món.")
	assertFieldError(t, errs, "data.items.1.price", "Danh sách món phải lớn hơn hoặc bằng 5.")
}

func TestPanelValidationLocaleEn(t *testing.T) {
	_, admin, staff := vtApp(t, En)

	missing := admin.PostJSON("/admin/_records/products", map[string]any{
		"category_id": 1, "price": 100,
	}).AssertStatus(422)
	errs := decodeValidationErrors(t, missing.Body)
	assertFieldError(t, errs, "name", "The name field is required.")
	assertFieldError(t, errs, "sku", "The sku field is required.")

	taken := admin.PostJSON("/admin/_records/products", map[string]any{
		"name": "Bánh mới", "sku": "BK-01", "category_id": 1, "price": 100,
	}).AssertStatus(422)
	assertFieldError(t, decodeValidationErrors(t, taken.Body), "sku", "The sku has already been taken.")

	short := admin.PostJSON("/admin/_records/products", map[string]any{
		"name": "ab", "sku": "BK-02", "category_id": 1, "price": 100, "note": "quá dài rồi",
	}).AssertStatus(422)
	errs = decodeValidationErrors(t, short.Body)
	assertFieldError(t, errs, "name", "The name field must be at least 3 characters.")
	assertFieldError(t, errs, "note", "Ghi chú riêng của app tối đa 5 ký tự.")

	choice := staff.PostJSON("/admin/_records/products", map[string]any{
		"name": "Bánh mới", "sku": "ST-01", "category_id": 2, "price": 100,
	}).AssertStatus(422)
	assertFieldError(t, decodeValidationErrors(t, choice.Body), "category_id", "This choice is not in the list.")

	actionMissing := admin.PostJSON("/admin/_action/products/cancel-item", map[string]any{
		"key": "1", "data": map[string]any{},
	}).AssertStatus(422)
	assertFieldError(t, decodeValidationErrors(t, actionMissing.Body), "data.reason", "The data.reason field is required.")
}
