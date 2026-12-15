package commands

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	laravel "go.laravel.com"
	"go.laravel.com/laraveltest"

	"github.com/tinovn/tinoleaf/go/internal/commands/modelparse"
)

// codeOnly returns text without comment lines so assertions check generated code rather than docs.
func codeOnly(text string) string {
	var out []string
	for line := range strings.Lines(text) {
		if !strings.HasPrefix(strings.TrimSpace(line), "//") {
			out = append(out, line)
		}
	}
	return strings.Join(out, "")
}

func newCommandApp(t *testing.T, base string) *laraveltest.Client {
	t.Helper()
	return laraveltest.New(t, laravel.Options{
		Commands: []laravel.Command{&MakeResource{}},
	}, laraveltest.Env(map[string]string{
		"APP_BASE_PATH": base,
	}))
}

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func readText(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func copyGoFiles(t *testing.T, srcDir, dstDir string) {
	t.Helper()
	entries, err := os.ReadDir(srcDir)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(dstDir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".go") || strings.HasSuffix(entry.Name(), "_test.go") {
			continue
		}
		data, err := os.ReadFile(filepath.Join(srcDir, entry.Name()))
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dstDir, entry.Name()), data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func setupShopApp(t *testing.T) string {
	t.Helper()
	base := t.TempDir()
	writeFile(t, filepath.Join(base, "go.mod"), "module example.com/shop\n\ngo 1.27\n")
	copyGoFiles(t, filepath.Join("modelparse", "testdata", "shop"), filepath.Join(base, "models"))
	return base
}

func commandOutput(res *laraveltest.CommandResult) string {
	return "--- stderr ---\n" + res.Stderr + "--- stdout ---\n" + res.Stdout
}

const oddModelsSource = `package models

import (
	"time"

	"go.laravel.com/date"
)

type ItemStatus string

const (
	ItemStatusDraft  ItemStatus = "draft"
	ItemStatusActive ItemStatus = "active"
)

type Author struct {
	ID    int64   ` + "`json:\"id\"`" + `
	Title *string ` + "`json:\"title\"`" + `
	Email string  ` + "`json:\"email\"`" + `
}

type Metric struct {
	ID    int64 ` + "`json:\"id\"`" + `
	Count int64 ` + "`json:\"count\"`" + `
}

type OddItem struct {
	ID            int64       ` + "`json:\"id\"`" + `
	Title         string      ` + "`json:\"title\"`" + `
	Subtitle      *string     ` + "`json:\"subtitle\"`" + `
	Day           date.Date   ` + "`json:\"day\"`" + `
	EndDay        *date.Date  ` + "`json:\"end_day\"`" + `
	Rating        float64     ` + "`json:\"rating\"`" + `
	Discount      *float64    ` + "`json:\"discount\"`" + `
	Status        ItemStatus  ` + "`json:\"status\"`" + `
	SecretNote    string      ` + "`json:\"-\"`" + `
	Published     bool        ` + "`json:\"published\" db:\",default\"`" + `
	AuthorID      int64       ` + "`json:\"author_id\"`" + `
	Author        *Author     ` + "`json:\"author,omitzero\" model:\"belongs_to\"`" + `
	ReviewerEmail *string     ` + "`json:\"reviewer_email\"`" + `
	Reviewer      *Author     ` + "`json:\"reviewer,omitzero\" model:\"belongs_to,foreign_key=reviewer_email,owner_key=email\"`" + `
	MetricID      int64       ` + "`json:\"metric_id\"`" + `
	Metric        *Metric     ` + "`json:\"metric,omitzero\" model:\"belongs_to\"`" + `
	DeletedAt     *time.Time  ` + "`json:\"deleted_at\"`" + `
	CreatedAt     time.Time   ` + "`json:\"created_at\"`" + `
	UpdatedAt     time.Time   ` + "`json:\"updated_at\"`" + `
}
`

func TestMakeResourceGoldens(t *testing.T) {
	cases := []struct {
		name  string
		cmd   string
		file  string
		setup func(t *testing.T) string
	}{
		{name: "product", cmd: "make:tinoleaf-resource Product --generate", file: "product", setup: setupShopApp},
		{name: "order", cmd: "make:tinoleaf-resource Order --generate", file: "order", setup: setupShopApp},
		{name: "customer", cmd: "make:tinoleaf-resource Customer --generate", file: "customer", setup: setupShopApp},
		{name: "category", cmd: "make:tinoleaf-resource Category --generate", file: "category", setup: setupShopApp},
		{name: "user", cmd: "make:tinoleaf-resource User --generate", file: "user", setup: setupShopApp},
		{name: "product-plain", cmd: "make:tinoleaf-resource Product", file: "product", setup: setupShopApp},
		{name: "product-en", cmd: "make:tinoleaf-resource Product --generate --lang=en", file: "product", setup: setupShopApp},
		{
			name: "odd",
			cmd:  "make:tinoleaf-resource OddItem --generate",
			file: "odd_item",
			setup: func(t *testing.T) string {
				base := setupShopApp(t)
				writeFile(t, filepath.Join(base, "models", "odd_item.go"), oddModelsSource)
				return base
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			base := tc.setup(t)
			res := newCommandApp(t, base).Command(tc.cmd).AssertSuccessful()
			resource := readText(t, filepath.Join(base, "admin", "resources", tc.file+".go"))
			policy := readText(t, filepath.Join(base, "policies", tc.file+".go"))

			prefix := filepath.Join("make_resource", tc.name)
			golden(t, filepath.Join(prefix, "admin", "resources", tc.file+".go.golden"), resource)
			golden(t, filepath.Join(prefix, "policies", tc.file+".go.golden"), policy)
			golden(t, filepath.Join(prefix, "output.txt.golden"), commandOutput(res))
		})
	}
}

func TestMakeResourceSecondRunNeverOverwrites(t *testing.T) {
	base := setupShopApp(t)
	client := newCommandApp(t, base)

	client.Command("make:tinoleaf-resource Product --generate").AssertSuccessful()
	resourcePath := filepath.Join(base, "admin", "resources", "product.go")
	policyPath := filepath.Join(base, "policies", "product.go")
	wantResource := readText(t, resourcePath)
	wantPolicy := readText(t, policyPath)

	second := client.Command("make:tinoleaf-resource Product --generate --lang=en").
		AssertSuccessful().
		AssertErrorOutputContains("admin/resources/product.go exists and was not overwritten.").
		AssertErrorOutputContains("policies/product.go exists and was not overwritten.").
		AssertErrorOutputMissing("Created ").
		AssertOutputContains("Tinoleaf resource for Product, from make:tinoleaf-resource.").
		AssertOutputContains("Who may do what with Product.")

	if got := readText(t, resourcePath); got != wantResource {
		t.Errorf("second run overwrote %s", resourcePath)
	}
	if got := readText(t, policyPath); got != wantPolicy {
		t.Errorf("second run overwrote %s", policyPath)
	}
	if !strings.Contains(second.Stdout, "Resource(resources.Products())") {
		t.Errorf("missing registration hint in stdout:\n%s", second.Stdout)
	}
}

func TestMakeResourceErrorsWriteNothing(t *testing.T) {
	assertNoGeneratedFiles := func(t *testing.T, base string) {
		t.Helper()
		for _, dir := range []string{"admin", "policies"} {
			if _, err := os.Stat(filepath.Join(base, dir)); !os.IsNotExist(err) {
				t.Errorf("unexpected %s directory written on failed run", dir)
			}
		}
	}

	t.Run("bad model names", func(t *testing.T) {
		for _, bad := range []string{"product", "order_item", "1Product", "Order-Item"} {
			base := setupShopApp(t)
			newCommandApp(t, base).Command("make:tinoleaf-resource " + bad).
				AssertExitCode(1).
				AssertErrorOutputContains("Tên model viết như tên struct")
			assertNoGeneratedFiles(t, base)
		}
	})

	t.Run("reserved model names and plural clashes", func(t *testing.T) {
		names := append([]string{}, reservedModels...)
		names = append(names, "Rule", "Value") // str.Plural -> Rules, Values
		for _, name := range names {
			base := setupShopApp(t)
			newCommandApp(t, base).Command("make:tinoleaf-resource " + name).
				AssertExitCode(1).
				AssertErrorOutputContains(name + " trùng một tên mà tệp sinh ra đã dùng")
			assertNoGeneratedFiles(t, base)
		}
	})

	t.Run("generate without model file", func(t *testing.T) {
		base := setupShopApp(t)
		newCommandApp(t, base).Command("make:tinoleaf-resource Invoice --generate").
			AssertExitCode(1).
			AssertErrorOutputContains("Không đọc được models/invoice.go; chạy lại không có --generate.")
		assertNoGeneratedFiles(t, base)

		newCommandApp(t, base).Command("make:tinoleaf-resource Invoice --generate --lang=en").
			AssertExitCode(1).
			AssertErrorOutputContains("Cannot read models/invoice.go; run again without --generate.")
		assertNoGeneratedFiles(t, base)
	})

	t.Run("invalid lang", func(t *testing.T) {
		base := setupShopApp(t)
		newCommandApp(t, base).Command("make:tinoleaf-resource Product --lang=fr").
			AssertExitCode(1).
			AssertErrorOutputContains("--lang must be vi or en")
		assertNoGeneratedFiles(t, base)
	})

	t.Run("missing go.mod", func(t *testing.T) {
		base := t.TempDir()
		newCommandApp(t, base).Command("make:tinoleaf-resource Product").
			AssertExitCode(1).
			AssertErrorOutputContains("Không đọc được go.mod của app")
		assertNoGeneratedFiles(t, base)
	})

	t.Run("invalid panel slug", func(t *testing.T) {
		for _, bad := range []string{"Warehouse", "../evil", "/warehouse", "my_panel", "-warehouse", ""} {
			base := setupShopApp(t)
			newCommandApp(t, base).Command("make:tinoleaf-resource Product --panel=" + bad).
				AssertExitCode(1).
				AssertErrorOutputContains("--panel phải là slug")
			assertNoGeneratedFiles(t, base)
		}
		base := setupShopApp(t)
		newCommandApp(t, base).Command("make:tinoleaf-resource Product --panel=BadSlug --lang=en").
			AssertExitCode(1).
			AssertErrorOutputContains("--panel must be a slug")
		assertNoGeneratedFiles(t, base)
	})
}

func TestMakeResourcePanelFlag(t *testing.T) {
	base := setupShopApp(t)
	client := newCommandApp(t, base)

	client.Command("make:tinoleaf-resource Product --generate --panel=warehouse").
		AssertSuccessful().
		AssertErrorOutputContains("Đã tạo warehouse/resources/product.go").
		AssertErrorOutputContains("Đăng ký trong panel (warehouse/panel.go):").
		AssertOutputContains(`"example.com/shop/warehouse/resources"`)

	if _, err := os.Stat(filepath.Join(base, "warehouse", "resources", "product.go")); err != nil {
		t.Fatalf("expected warehouse/resources/product.go: %v", err)
	}
	if _, err := os.Stat(filepath.Join(base, "policies", "product.go")); err != nil {
		t.Fatalf("expected policies/product.go: %v", err)
	}
	if _, err := os.Stat(filepath.Join(base, "admin")); !os.IsNotExist(err) {
		t.Errorf("unexpected admin directory created when --panel=warehouse was passed")
	}

	// Hyphenated panel slug works in English too and does not overwrite the shared policy.
	client.Command("make:tinoleaf-resource Product --panel=back-office --lang=en").
		AssertSuccessful().
		AssertErrorOutputContains("Created back-office/resources/product.go").
		AssertErrorOutputContains("policies/product.go exists and was not overwritten.").
		AssertErrorOutputContains("Register it in the panel (back-office/panel.go):").
		AssertOutputContains(`"example.com/shop/back-office/resources"`)
	if _, err := os.Stat(filepath.Join(base, "back-office", "resources", "product.go")); err != nil {
		t.Fatalf("expected back-office/resources/product.go: %v", err)
	}
}

func TestMakeResourcePolicyRefusesAllFiveAbilities(t *testing.T) {
	base := setupShopApp(t)
	newCommandApp(t, base).Command("make:tinoleaf-resource Product --generate").AssertSuccessful()
	raw := readText(t, filepath.Join(base, "policies", "product.go"))
	code := codeOnly(raw)

	if n := strings.Count(code, "return auth.Allow(false)"); n != 5 {
		t.Fatalf("got %d false refusals, want 5:\n%s", n, code)
	}
	if strings.Contains(code, "auth.Allow(true)") {
		t.Fatalf("generated policy allows access:\n%s", code)
	}
	for _, fn := range []string{"ProductViewAny", "ProductView", "ProductCreate", "ProductUpdate", "ProductDelete"} {
		if !strings.Contains(code, "func "+fn+"(") {
			t.Errorf("missing policy function %s", fn)
		}
	}
	if n := strings.Count(raw, "// TODO(tinoleaf): cho phép ai? Ví dụ: return auth.Allow(user.IsAdmin)"); n != 5 {
		t.Errorf("got %d TODO comments, want 5", n)
	}
}

func TestSensitiveFieldsOfUserStayOut(t *testing.T) {
	t.Run("shop User model", func(t *testing.T) {
		base := setupShopApp(t)
		res := newCommandApp(t, base).Command("make:tinoleaf-resource User --generate").AssertSuccessful()
		raw := readText(t, filepath.Join(base, "admin", "resources", "user.go"))
		code := codeOnly(raw)

		for _, forbidden := range []string{
			"Password", "password",
			"RememberToken", "remember_token",
			"IsAdmin", "is_admin",
			"EmailVerifiedAt", "email_verified_at",
		} {
			if strings.Contains(code, forbidden) {
				t.Errorf("sensitive identifier %q leaked into generated code:\n%s", forbidden, code)
			}
		}
		for _, left := range []string{"ID", "EmailVerifiedAt", "Password", "RememberToken", "IsAdmin", "CreatedAt", "UpdatedAt"} {
			if !strings.Contains(raw, "// - "+left+":") {
				t.Errorf("missing %q in header left-out list:\n%s", left, raw)
			}
		}
		for _, appCol := range []string{"r.ID", "r.CreatedAt", "r.UpdatedAt"} {
			if strings.Contains(code, appCol) {
				t.Errorf("app-managed field %q should stay out:\n%s", appCol, code)
			}
		}
		if !strings.Contains(code, "tinoleaf.NewTextColumn(&r.Email).Searchable().Sortable()") {
			t.Errorf("missing Email searchable/sortable column:\n%s", code)
		}
		if !strings.Contains(code, "model.Unique[models.User]().Ignore(key)") {
			t.Errorf("missing Email unique ignore rule:\n%s", code)
		}
		if !strings.Contains(raw, "// TODO(tinoleaf): Password, IsAdmin") {
			t.Errorf("missing Create TODO for Password, IsAdmin:\n%s", raw)
		}
		res.AssertErrorOutputContains("Kiểm lại Create: Password, IsAdmin bắt buộc")
	})

	t.Run("extended User model with tokens, 2FA, lock and active flags", func(t *testing.T) {
		user := userModel(t, starterUser+`
	IsAdmin         bool    `+"`json:\"is_admin\"`"+`
	IsLocked        bool    `+"`json:\"is_locked\"`"+`
	IsActive        bool    `+"`json:\"is_active\"`"+`
	APIToken        *string `+"`json:\"api_token\"`"+`
	TwoFactorSecret *string `+"`json:\"-\"`")
		gen, err := generateResource("example.com/shop", "User", user, nil, Vi)
		if err != nil {
			t.Fatal(err)
		}
		code := codeOnly(gen.resource)
		for _, forbidden := range []string{
			"IsAdmin", "IsLocked", "IsActive", "Password", "RememberToken", "APIToken", "TwoFactorSecret", "EmailVerifiedAt",
			"is_admin", "is_locked", "is_active", "password", "remember_token", "api_token", "two_factor_secret", "email_verified_at",
		} {
			if strings.Contains(code, forbidden) {
				t.Errorf("sensitive field %q leaked into code:\n%s", forbidden, code)
			}
		}
	})
}

func TestProductMapsEachKindOfField(t *testing.T) {
	base := setupShopApp(t)
	res := newCommandApp(t, base).Command("make:tinoleaf-resource Product --generate").AssertSuccessful()
	raw := readText(t, filepath.Join(base, "admin", "resources", "product.go"))

	for _, want := range []string{
		`func Products() *tinoleaf.Resource[models.Product, models.User]`,
		`Slug: "products"`,
		`Icon: schema.IconDoc`,
		`Label:       "product"`,
		`PluralLabel: "Products"`,
		`Column(tinoleaf.NewTextColumn(&r.CategoryID).Relationship(func(t *models.Category) *string { return &t.Name }))`,
		`Column(tinoleaf.NewTextColumn(&r.Name).Searchable().Sortable())`,
		`Column(tinoleaf.NewTextColumn(&r.SKU).Searchable().Sortable())`,
		`Column(tinoleaf.NewMoneyColumn(&r.Price).Sortable())`,
		`Column(tinoleaf.NewMoneyColumn(&r.ComparePrice).Sortable())`,
		`Column(tinoleaf.NewNumberColumn(&r.Stock))`,
		`Column(tinoleaf.NewToggleColumn(&r.IsVisible))`,
		`Field(tinoleaf.NewSelect(&r.CategoryID).Relationship(func(t *models.Category) *string { return &t.Name }).Required())`,
		`Field(tinoleaf.NewMoneyInput(&r.Price).Required())`,
		`Field(tinoleaf.NewNumberInput(&r.Stock))`,
		`Field(tinoleaf.NewToggle(&r.IsVisible))`,
		`Field(tinoleaf.NewTextarea(&r.Description))`,
		`Stock        validation.Sometimes[int32] ` + "`json:\"stock\"`",
		`ComparePrice *int64                      ` + "`json:\"compare_price\"`",
		`ComparePrice validation.Sometimes[*int64]  ` + "`json:\"compare_price\"`",
		`rule.Field(&f.CategoryID, rule.Required, model.Exists[models.Category]())`,
		`rule.Field(&f.SKU, rule.Required, rule.Max(255), model.Unique[models.Product]())`,
		`rule.Field(&f.SKU, rule.Required, rule.Max(255), model.Unique[models.Product]().Ignore(key))`,
		`rule.Field(&f.Price, rule.Required, rule.Min(0))`,
		`rule.Field(&f.ComparePrice, rule.Min(0))`,
		`rule.Field(&f.Description, rule.Max(10000))`,
		`if v, ok := in.Stock.Get(); ok {`,
		`return &record, model.Create(ctx, &record)`,
		`return model.Update(ctx, record, db.Values{`,
	} {
		if !strings.Contains(raw, want) {
			t.Errorf("missing %q in:\n%s", want, raw)
		}
	}
	if strings.Contains(raw, "NewTextColumn(&r.Description)") {
		t.Errorf("Description should not be a table column:\n%s", raw)
	}
	if strings.Contains(codeOnly(raw), "\tDelete:") {
		t.Errorf("Delete field should be omitted:\n%s", raw)
	}
	res.AssertErrorOutputContains("Kiểm lại SKU: input kiểm unique")
	res.AssertErrorOutputContains("Quan hệ CategoryID cần resource của Category trong panel")
}

func TestOrderLeavesEnumOutAndFallsBackWithoutTarget(t *testing.T) {
	order, err := modelparse.Parse(filepath.Join("modelparse", "testdata", "shop"), "Order")
	if err != nil {
		t.Fatal(err)
	}
	gen, err := generateResource("example.com/shop", "Order", order, map[string]relatedModel{}, En)
	if err != nil {
		t.Fatal(err)
	}

	foundStatus := false
	for _, s := range gen.leftOut {
		if s.Name == "Status" && s.Why == "type OrderStatus has no input yet" {
			foundStatus = true
		}
	}
	if !foundStatus {
		t.Errorf("leftOut = %+v, want Status with unsupported type message", gen.leftOut)
	}
	for _, want := range []string{
		`"time"`,
		`Column(tinoleaf.NewNumberColumn(&r.CustomerID))`,
		`Field(tinoleaf.NewNumberInput(&r.CustomerID))`,
		`Field(tinoleaf.NewDateTimePicker(&r.PlacedAt).Required())`,
		`Column(tinoleaf.NewMoneyColumn(&r.Total).Sortable())`,
	} {
		if !strings.Contains(gen.resource, want) {
			t.Errorf("missing %q in:\n%s", want, gen.resource)
		}
	}
	if strings.Contains(gen.resource, "model.Exists[") {
		t.Errorf("unexpected Exists rule without target:\n%s", gen.resource)
	}
	checks := strings.Join(gen.checks, "\n")
	if !strings.Contains(checks, "Check CustomerID:") {
		t.Errorf("missing fallback check for CustomerID in %q", checks)
	}
}

func TestDatesKeysAndOwnerKeys(t *testing.T) {
	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "holiday.go"), `package models

import "go.laravel.com/date"

type Country struct {
	ID   string `+"`json:\"id\"`"+`
	Name string `+"`json:\"name\"`"+`
}

type User struct {
	ID   int64  `+"`json:\"id\"`"+`
	Name string `+"`json:\"name\"`"+`
}

type Holiday struct {
	ID          string    `+"`json:\"id\"`"+`
	Code        string    `+"`json:\"code\"`"+`
	CountryCode string    `+"`json:\"country_code\"`"+`
	Name        string    `+"`json:\"name\"`"+`
	Day         date.Date `+"`json:\"day\"`"+`
	AuthorEmail *string   `+"`json:\"author_email\"`"+`

	Country *Country `+"`model:\"belongs_to,foreign_key=country_code\"`"+`
	Author  *User    `+"`model:\"belongs_to,foreign_key=author_email,owner_key=email\"`"+`
}
`)
	holiday, err := modelparse.Parse(dir, "Holiday")
	if err != nil {
		t.Fatal(err)
	}
	related := loadRelatedModels(dir, holiday)
	gen, err := generateResource("example.com/app", "Holiday", holiday, related, En)
	if err != nil {
		t.Fatal(err)
	}

	for _, want := range []string{
		`"go.laravel.com/date"`,
		`Field(tinoleaf.NewDatePicker(&r.Day).Required())`,
		`rule.Field(&f.CountryCode, rule.Required, model.Exists[models.Country]())`,
		`Field(tinoleaf.NewTextInput(&r.AuthorEmail))`,
		`key := r.PathValue("key")`,
		`model.Unique[models.Holiday]().Ignore(key)`,
	} {
		if !strings.Contains(gen.resource, want) {
			t.Errorf("missing %q in:\n%s", want, gen.resource)
		}
	}
	if strings.Contains(gen.resource, `"strconv"`) {
		t.Errorf("string key should not import strconv:\n%s", gen.resource)
	}
	if strings.Contains(gen.resource, "model.Exists[models.User]") {
		t.Errorf("owner_key relation should not add Exists:\n%s", gen.resource)
	}
	checks := strings.Join(gen.checks, "\n")
	if !strings.Contains(checks, "Check AuthorEmail:") {
		t.Errorf("missing owner_key check in %q", checks)
	}

	// Verify uint64 key parses with strconv.ParseUint.
	uintDir := t.TempDir()
	writeFile(t, filepath.Join(uintDir, "coupon.go"), `package models

type Coupon struct {
	ID   uint64 `+"`json:\"id\"`"+`
	Code string `+"`json:\"code\"`"+`
}
`)
	coupon, err := modelparse.Parse(uintDir, "Coupon")
	if err != nil {
		t.Fatal(err)
	}
	couponGen, err := generateResource("example.com/app", "Coupon", coupon, nil, En)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(couponGen.resource, `"strconv"`) || !strings.Contains(couponGen.resource, `strconv.ParseUint(r.PathValue("key"), 10, 64)`) {
		t.Errorf("uint64 key should use strconv.ParseUint:\n%s", couponGen.resource)
	}

	// Verify no-rule and zero-mapped-field models omit unused imports and format cleanly.
	edgeDir := t.TempDir()
	writeFile(t, filepath.Join(edgeDir, "edge.go"), `package models

type ToggleFlag struct {
	ID      int64 `+"`json:\"id\"`"+`
	Enabled bool  `+"`json:\"enabled\"`"+`
}

type SecretOnly struct {
	ID       int64  `+"`json:\"id\"`"+`
	Password string `+"`json:\"-\"`"+`
}
`)
	toggleFlag, err := modelparse.Parse(edgeDir, "ToggleFlag")
	if err != nil {
		t.Fatal(err)
	}
	flagGen, err := generateResource("example.com/app", "ToggleFlag", toggleFlag, nil, Vi)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(flagGen.resource, `"go.laravel.com/validation/rule"`) {
		t.Errorf("ToggleFlag should not import validation/rule:\n%s", flagGen.resource)
	}
	secretOnly, err := modelparse.Parse(edgeDir, "SecretOnly")
	if err != nil {
		t.Fatal(err)
	}
	secretGen, err := generateResource("example.com/app", "SecretOnly", secretOnly, nil, Vi)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		"type SecretOnlyCreateInput struct{}",
		"type SecretOnlyUpdateInput struct{}",
		"record := models.SecretOnly{}",
		"return model.Update(ctx, record, db.Values{})",
	} {
		if !strings.Contains(secretGen.resource, want) {
			t.Errorf("SecretOnly missing %q:\n%s", want, secretGen.resource)
		}
	}
}

func TestWithoutGenerateResourceIsEmptyAndReturns501(t *testing.T) {
	base := t.TempDir()
	writeFile(t, filepath.Join(base, "go.mod"), "module example.com/shop\n\ngo 1.27\n")
	// Without --generate, models/invoice.go does not need to exist.
	newCommandApp(t, base).Command("make:tinoleaf-resource Invoice").AssertSuccessful()
	raw := readText(t, filepath.Join(base, "admin", "resources", "invoice.go"))

	for _, want := range []string{
		"func Invoices() *tinoleaf.Resource[models.Invoice, models.User]",
		"type InvoiceCreateInput struct{}",
		"type InvoiceUpdateInput struct{}",
		"return nil, &web.Error{Status: 501}",
		"return &web.Error{Status: 501}",
	} {
		if !strings.Contains(raw, want) {
			t.Errorf("missing %q in:\n%s", want, raw)
		}
	}
	if strings.Contains(raw, "Sometimes") {
		t.Errorf("plain resource should not mention Sometimes:\n%s", raw)
	}
}

func TestTitleColumnPriorityAndFallback(t *testing.T) {
	shopDir := filepath.Join("modelparse", "testdata", "shop")
	for modelName, want := range map[string]string{
		"Customer": "Name",
		"User":     "Name",
		"Order":    "Code",
		"Category": "Name",
	} {
		m, err := modelparse.Parse(shopDir, modelName)
		if err != nil {
			t.Fatal(err)
		}
		got, ok := titleColumn(m)
		if !ok || got.Name != want {
			t.Errorf("titleColumn(%s) = (%q, %v), want (%q, true)", modelName, got.Name, ok, want)
		}
	}

	// Fallback to first non-sensitive string column, skipping sensitive and json:"-" fields.
	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "extra.go"), `package models

type Fallback struct {
	ID       int64  `+"`json:\"id\"`"+`
	Password string `+"`json:\"-\"`"+`
	APIToken string `+"`json:\"api_token\"`"+`
	Phone    string `+"`json:\"phone\"`"+`
}

type NoStrings struct {
	ID       int64  `+"`json:\"id\"`"+`
	Password string `+"`json:\"-\"`"+`
	Count    int32  `+"`json:\"count\"`"+`
}
`)
	fb, err := modelparse.Parse(dir, "Fallback")
	if err != nil {
		t.Fatal(err)
	}
	if got, ok := titleColumn(fb); !ok || got.Name != "Phone" {
		t.Errorf("titleColumn(Fallback) = (%q, %v), want (Phone, true)", got.Name, ok)
	}
	ns, err := modelparse.Parse(dir, "NoStrings")
	if err != nil {
		t.Fatal(err)
	}
	if got, ok := titleColumn(ns); ok {
		t.Errorf("titleColumn(NoStrings) = (%q, true), want (_, false)", got.Name)
	}
}

func TestGeneratedShopResourcesCompileAndPassPanelCheck(t *testing.T) {
	if testing.Short() {
		t.Skip("skipping generated module compile test in -short mode")
	}
	if runtime.GOOS != "linux" {
		t.Skip("generated module compile test runs on Linux where the module cache is populated")
	}

	goDir, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	parentGoMod := readText(t, filepath.Join(goDir, "go.mod"))
	parentGoSum := readText(t, filepath.Join(goDir, "go.sum"))

	modDir := t.TempDir()
	// Copy all requirements from go/go.mod so go build/test runs offline with GOPROXY=off.
	var modLines []string
	modLines = append(modLines, "module example.com/shop", "", "go 1.27", "", "require github.com/tinovn/tinoleaf/go v0.0.0", "")
	for line := range strings.Lines(parentGoMod) {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "module ") || strings.HasPrefix(trimmed, "go ") {
			continue
		}
		modLines = append(modLines, strings.TrimRight(line, "\r\n"))
	}
	modLines = append(modLines, "", fmt.Sprintf("replace github.com/tinovn/tinoleaf/go => %s", goDir), "")
	writeFile(t, filepath.Join(modDir, "go.mod"), strings.Join(modLines, "\n"))
	writeFile(t, filepath.Join(modDir, "go.sum"), parentGoSum)

	copyGoFiles(t, filepath.Join("modelparse", "testdata", "shop"), filepath.Join(modDir, "models"))
	// Add OddItem (+ Author with *string title, Metric with no string column), ToggleFlag and Note (for plain 501 check).
	writeFile(t, filepath.Join(modDir, "models", "odd_item.go"), oddModelsSource)
	writeFile(t, filepath.Join(modDir, "models", "extra.go"), `package models

import "time"

type ToggleFlag struct {
	ID      int64 `+"`json:\"id\"`"+`
	Enabled bool  `+"`json:\"enabled\"`"+`
}

type Note struct {
	ID        int64     `+"`json:\"id\"`"+`
	Name      string    `+"`json:\"name\"`"+`
	CreatedAt time.Time `+"`json:\"created_at\"`"+`
	UpdatedAt time.Time `+"`json:\"updated_at\"`"+`
}
`)

	client := newCommandApp(t, modDir)
	for _, modelName := range []string{"Category", "Customer", "Order", "Product", "User", "Author", "Metric", "OddItem", "ToggleFlag"} {
		client.Command("make:tinoleaf-resource " + modelName + " --generate").AssertSuccessful()
	}
	client.Command("make:tinoleaf-resource Note").AssertSuccessful()

	writeFile(t, filepath.Join(modDir, "admin", "panel_generated_test.go"), `package admin_test

import (
	"context"
	"testing"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/cache"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/hash"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/schema"
	"go.laravel.com/session"

	tinoleaf "github.com/tinovn/tinoleaf/go"

	"example.com/shop/admin/resources"
	"example.com/shop/models"
)

func allowAdmin(_ context.Context, u *models.User) error { return auth.Allow(u.IsAdmin) }

func TestGeneratedResourcesPassPanelCheck(t *testing.T) {
	panel := tinoleaf.NewPanel[models.User]("admin").
		Access(allowAdmin).
		Resource(resources.Categories()).
		Resource(resources.Customers()).
		Resource(resources.Orders()).
		Resource(resources.Products()).
		Resource(resources.Users()).
		Resource(resources.Authors()).
		Resource(resources.Metrics()).
		Resource(resources.OddItems()).
		Resource(resources.ToggleFlags())

	app, err := laravel.New(laravel.Options{
		Config:   laraveltest.Config(),
		Env:      config.NewEnv(nil),
		Packages: []laravel.Package{tinoleaf.New(panel)},
	})
	if err != nil {
		t.Fatalf("panel check failed: %v", err)
	}
	_ = app.Close()
}

func TestPlainResourceCreateAndUpdateAnswer501(t *testing.T) {
	notes := resources.Notes()
	notes.Table = func(r *models.Note) *tinoleaf.Table {
		return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&r.Name))
	}
	notes.Form = func(r *models.Note) *tinoleaf.Form {
		return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&r.Name))
	}
	notes.CanViewAny = allowAdmin
	notes.CanView = func(*models.Note) auth.Ability[models.User] { return allowAdmin }
	notes.CanCreate = allowAdmin
	notes.CanUpdate = func(*models.Note) auth.Ability[models.User] { return allowAdmin }
	notes.CanDelete = func(*models.Note) auth.Ability[models.User] { return allowAdmin }

	panel := tinoleaf.NewPanel[models.User]("admin").
		Access(allowAdmin).
		Resource(notes)

	migrations := []db.Migration{
		{Name: "0001_users", Run: func(ctx context.Context) error {
			return schema.Create(ctx, "users", func(b *schema.Blueprint) {
				b.ID()
				b.String("name")
				b.String("email").Unique()
				b.Timestamp("email_verified_at").Nullable()
				b.String("password")
				b.String("remember_token").Nullable()
				b.Boolean("is_admin").Default(false)
				b.Timestamps()
			})
		}},
		{Name: "0002_sessions", Run: session.CreateTable},
		{Name: "0003_cache", Run: cache.CreateTables},
		{Name: "0004_notes", Run: func(ctx context.Context) error {
			return schema.Create(ctx, "notes", func(b *schema.Blueprint) {
				b.ID()
				b.String("name")
				b.Timestamps()
			})
		}},
	}

	c := laraveltest.New(t, laravel.Options{
		Drivers:    []db.Driver{sqlite.Driver},
		Migrations: migrations,
		Packages:   []laravel.Package{tinoleaf.New(panel)},
		Middleware: func(m *laravel.Middleware, _ *config.Config) {
			m.Web.Append(auth.Session[models.User]{})
		},
	}, laraveltest.Env(map[string]string{
		"DATABASE_URL":  "sqlite::memory:",
		"BCRYPT_ROUNDS": "4",
		"CACHE_STORE":   "database",
	}), laraveltest.RefreshDatabase)

	hashed, err := hash.Make(c.Context(), "correct horse battery")
	if err != nil {
		t.Fatal(err)
	}
	admin := models.User{Name: "Admin", Email: "admin@example.vn", Password: hashed, IsAdmin: true}
	if err := model.Create(c.Context(), &admin); err != nil {
		t.Fatal(err)
	}
	note := models.Note{Name: "Hello"}
	if err := model.Create(c.Context(), &note); err != nil {
		t.Fatal(err)
	}

	a := c.ActingAs(&admin)
	a.PostJSON("/admin/_records/notes", map[string]any{}).AssertStatus(501)
	a.PatchJSON("/admin/_records/notes/1", map[string]any{}).AssertStatus(501)
}
`)

	runGo := func(args ...string) {
		t.Helper()
		cmd := exec.Command("go", args...)
		cmd.Dir = modDir
		cmd.Env = append(os.Environ(), "GOFLAGS=-mod=mod", "GOPROXY=off")
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("go %s failed: %v\n%s", strings.Join(args, " "), err, out)
		}
	}
	runGo("build", "./...")
	runGo("vet", "./...")
	runGo("test", "-count=1", "./...")
}

func TestADeletedAtColumnGetsTheTrashWithBothAbilitiesRefused(t *testing.T) {
	base := setupShopApp(t)
	writeFile(t, filepath.Join(base, "models", "odd_item.go"), oddModelsSource)
	client := newCommandApp(t, base)
	client.Command("make:tinoleaf-resource OddItem --generate --lang=en").AssertSuccessful()
	resource := codeOnly(readText(t, filepath.Join(base, "admin", "resources", "odd_item.go")))
	for _, want := range []string{
		"RestoreAction().",
		"ForceDeleteAction().",
		"BulkRestoreAction().",
		"BulkForceDeleteAction()",
		"SoftDelete:     func(r *models.OddItem) **time.Time { return &r.DeletedAt },",
		"CanRestore:     policies.OddItemRestore,",
		"CanForceDelete: policies.OddItemForceDelete,",
	} {
		if !strings.Contains(resource, want) {
			t.Errorf("missing %q in:\n%s", want, resource)
		}
	}
	raw := readText(t, filepath.Join(base, "policies", "odd_item.go"))
	if n := strings.Count(codeOnly(raw), "return auth.Allow(false)"); n != 7 {
		t.Errorf("got %d refusals, want 7:\n%s", n, raw)
	}
	for _, want := range []string{
		"func OddItemRestore(", "func OddItemForceDelete(",
		"// TODO(tinoleaf): who may restore from the trash?",
		"// TODO(tinoleaf): who may? A force delete cannot be undone.",
	} {
		if !strings.Contains(raw, want) {
			t.Errorf("missing %q in:\n%s", want, raw)
		}
	}

	// Without deleted_at nothing about the trash is written.
	client.Command("make:tinoleaf-resource Product --generate").AssertSuccessful()
	product := readText(t, filepath.Join(base, "admin", "resources", "product.go"))
	if strings.Contains(product, "Restore") || strings.Contains(product, "SoftDelete") {
		t.Errorf("a product without deleted_at got the trash:\n%s", product)
	}
	if strings.Contains(readText(t, filepath.Join(base, "policies", "product.go")), "Restore") {
		t.Errorf("a product without deleted_at got a restore policy")
	}
}
