package tinoleaf_test

// Multi-database search matrix across SQLite, PostgreSQL, and MySQL:
// 1. Vietnamese NFC ("Bánh mì Đắk Lắk", "Sữa đặc Ông Thọ") and NFD ("Ba\u0301nh mi\u0300")
//    folding on _rows, _options, _relations, _export, and _search.
// 2. LIKE wildcard escaping ("100%" vs "1000", "SKU_01" vs "SKU901", "a\b" vs "ab") across all
//    five search surfaces.

import (
	"context"
	json "encoding/json/v2"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

const (
	matrixNFCBanhMi  = "Bánh mì Đắk Lắk"
	matrixNFCSuaDac  = "Sữa đặc Ông Thọ"
	matrixNFDBanhMi  = "Ba\u0301nh mi\u0300"
	matrixDistractor = "Trà xanh Thái Nguyên"
)

func matrixApp(t *testing.T) (*laraveltest.Client, *laraveltest.Client) {
	t.Helper()
	allow := func(context.Context, *User) error { return nil }

	products := &tinoleaf.Resource[Product, User]{
		Slug:        "products",
		Icon:        tinoschema.IconCube,
		Label:       "sản phẩm",
		PluralLabel: "Sản phẩm",
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Searchable().Sortable()).
				Column(tinoleaf.NewTextColumn(&p.SKU).Label("Mã").Searchable().Mono()).
				Column(tinoleaf.NewTextColumn(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name })).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").Sortable()).
				Column(tinoleaf.NewToggleColumn(&p.Visible).Label("Hiện")).
				ExportCSV(tinoleaf.NewCSVExport[User]().Filename("products.csv").CanExport(allow))
		},
		Form: func(p *Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Name).Label("Tên sản phẩm").Required()).
				Field(tinoleaf.NewTextInput(&p.SKU).Label("Mã").Required()).
				Field(tinoleaf.NewSelect(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name })).
				Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá")).
				Field(tinoleaf.NewToggle(&p.Visible).Label("Hiện"))
		},
		GlobalSearchColumns: func(p *Product) []any { return []any{&p.Name, &p.SKU} },
		Query:               func(context.Context, *User) *model.Builder[Product] { return model.Query[Product]() },
		CanViewAny:          allow,
		CanView:             func(*Product) auth.Ability[User] { return allow },
		CanCreate:           allow,
		CanUpdate:           func(*Product) auth.Ability[User] { return allow },
		CanDelete:           func(*Product) auth.Ability[User] { return allow },
	}

	categories := &tinoleaf.Resource[Category, User]{
		Slug:        "categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên").Searchable())
		},
		Form: func(c *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên"))
		},
		GlobalSearchColumns: func(c *Category) []any { return []any{&c.Name} },
		Relations: []tinoleaf.RelationOf[Category, User]{
			tinoleaf.NewHasMany[Category, Product, User]("products", products, func(p *Product) any { return &p.CategoryID }),
		},
		Query:      func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny: allow,
		CanView:    func(*Category) auth.Ability[User] { return allow },
		CanCreate:  allow,
		CanUpdate:  func(*Category) auth.Ability[User] { return allow },
		CanDelete:  func(*Category) auth.Ability[User] { return allow },
	}

	combos := &tinoleaf.Resource[Combo, User]{
		Slug:        "combos",
		Icon:        tinoschema.IconCube,
		Label:       "combo",
		PluralLabel: "Combo",
		Table: func(c *Combo) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên").Searchable())
		},
		Form: func(c *Combo) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên"))
		},
		Relations: []tinoleaf.RelationOf[Combo, User]{
			tinoleaf.NewBelongsToMany[Combo, Category, User]("categories", "categories", categories, func(c *Category) *string { return &c.Name }),
		},
		Query:      func(context.Context, *User) *model.Builder[Combo] { return model.Query[Combo]() },
		CanViewAny: allow,
		CanView:    func(*Combo) auth.Ability[User] { return allow },
		CanCreate:  allow,
		CanUpdate:  func(*Combo) auth.Ability[User] { return allow },
		CanDelete:  func(*Combo) auth.Ability[User] { return allow },
	}

	c := newApp(t, adminPanel().Resource(products).Resource(categories).Resource(combos))
	admin := c.ActingAs(makeUser(t, c, "matrix-admin@example.vn", true, false))
	return c, admin
}

func matrixCreateCategory(t *testing.T, c *laraveltest.Client, name string) int64 {
	t.Helper()
	row := Category{Name: name}
	if err := model.Create(c.Context(), &row); err != nil {
		t.Fatal(err)
	}
	return row.ID
}

func matrixCreateProduct(t *testing.T, c *laraveltest.Client, name, sku string, categoryID int64) {
	t.Helper()
	row := Product{Name: name, SKU: sku, CategoryID: categoryID, Price: 100000, Visible: true}
	if err := model.Create(c.Context(), &row); err != nil {
		t.Fatal(err)
	}
}

func matrixRowNames(t *testing.T, admin *laraveltest.Client, path, q string) []string {
	t.Helper()
	res := admin.Get(path + "?q=" + url.QueryEscape(q)).AssertOK()
	assertSchema(t, "Rows", res.Body)
	var page rowsPage
	if err := json.Unmarshal([]byte(res.Body), &page, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	out := make([]string, 0, len(page.Data))
	for _, row := range page.Data {
		var name string
		if err := json.Unmarshal(row.Values["name"].Raw(), &name); err != nil {
			t.Fatal(err)
		}
		out = append(out, name)
	}
	slices.Sort(out)
	return out
}

func matrixOptionLabels(t *testing.T, admin *laraveltest.Client, path, q string) []string {
	t.Helper()
	res := admin.Get(path + "?q=" + url.QueryEscape(q)).AssertOK()
	assertSchema(t, "Options", res.Body)
	var opts tinoschema.Options
	if err := json.Unmarshal([]byte(res.Body), &opts); err != nil {
		t.Fatal(err)
	}
	out := make([]string, 0, len(opts.Data))
	for _, item := range opts.Data {
		out = append(out, item.Label)
	}
	slices.Sort(out)
	return out
}

func matrixGlobalHitTitles(t *testing.T, admin *laraveltest.Client, q, resource string) []string {
	t.Helper()
	res := admin.Get("/admin/_search?q=" + url.QueryEscape(q)).AssertOK()
	assertSchema(t, "GlobalSearchResponse", res.Body)
	var body tinoschema.GlobalSearchResponse
	if err := json.Unmarshal([]byte(res.Body), &body); err != nil {
		t.Fatal(err)
	}
	out := []string{}
	for _, hit := range body.Hits {
		if hit.Resource == resource {
			out = append(out, hit.Title)
		}
	}
	slices.Sort(out)
	return out
}

func matrixExportFirstColumn(t *testing.T, admin *laraveltest.Client, q string) []string {
	t.Helper()
	res := admin.Get("/admin/_export/products?q=" + url.QueryEscape(q)).AssertOK()
	body := strings.TrimPrefix(res.Body, "\uFEFF")
	lines := strings.Split(strings.ReplaceAll(body, "\r\n", "\n"), "\n")
	out := []string{}
	for _, line := range lines[1:] {
		if line == "" {
			continue
		}
		first, _, _ := strings.Cut(line, ",")
		out = append(out, strings.Trim(first, `"`))
	}
	slices.Sort(out)
	return out
}

func assertMatrixSurfaces(t *testing.T, admin *laraveltest.Client, relRows, attachOpts, query string, want []string) {
	t.Helper()
	sortedWant := slices.Clone(want)
	slices.Sort(sortedWant)

	check := func(surface string, got []string) {
		t.Helper()
		if !slices.Equal(got, sortedWant) {
			t.Errorf("%s %q: got %q, want %q", surface, query, got, sortedWant)
		}
	}

	check("_rows", matrixRowNames(t, admin, "/admin/_rows/products", query))
	check("_options", matrixOptionLabels(t, admin, "/admin/_options/products/category_id", query))
	check("_relations/_rows", matrixRowNames(t, admin, relRows, query))
	check("_relations/_attach-options", matrixOptionLabels(t, admin, attachOpts, query))
	check("_export", matrixExportFirstColumn(t, admin, query))
	check("_search products", matrixGlobalHitTitles(t, admin, query, "products"))
	check("_search categories", matrixGlobalHitTitles(t, admin, query, "categories"))
}

func TestVietnameseNFCAndNFDMatrixMatchesAcrossAllSearchSurfaces(t *testing.T) {
	c, admin := matrixApp(t)
	shelfID := matrixCreateCategory(t, c, matrixNFCBanhMi)
	matrixCreateCategory(t, c, matrixNFCSuaDac)
	matrixCreateCategory(t, c, matrixNFDBanhMi)
	matrixCreateCategory(t, c, matrixDistractor)

	matrixCreateProduct(t, c, matrixNFCBanhMi, "BM-DL-01", shelfID)
	matrixCreateProduct(t, c, matrixNFCSuaDac, "SD-OT-01", shelfID)
	matrixCreateProduct(t, c, matrixNFDBanhMi, "BM-NFD-01", shelfID)
	matrixCreateProduct(t, c, matrixDistractor, "TX-TN-01", shelfID)

	combo := Combo{Name: "Combo sáng"}
	if err := model.Create(c.Context(), &combo); err != nil {
		t.Fatal(err)
	}

	relRows := "/admin/_relations/categories/" + strconv.FormatInt(shelfID, 10) + "/products/_rows"
	attachOpts := "/admin/_relations/combos/" + strconv.FormatInt(combo.ID, 10) + "/categories/_attach-options"

	cases := []struct {
		query string
		want  []string
	}{
		{"banh mi", []string{matrixNFCBanhMi, matrixNFDBanhMi}},
		{"dak lak", []string{matrixNFCBanhMi}},
		{"ĐẮK", []string{matrixNFCBanhMi}},
		{"sua dac", []string{matrixNFCSuaDac}},
		{"ong tho", []string{matrixNFCSuaDac}},
	}
	for _, tc := range cases {
		assertMatrixSurfaces(t, admin, relRows, attachOpts, tc.query, tc.want)
	}
}

func TestLikeWildcardsDoNotBleedAcrossAllSearchSurfaces(t *testing.T) {
	c, admin := matrixApp(t)
	shelfID := matrixCreateCategory(t, c, "Giảm 100%")
	matrixCreateCategory(t, c, "Giảm 1000")
	matrixCreateCategory(t, c, "Mã SKU_01")
	matrixCreateCategory(t, c, "Mã SKU901")
	matrixCreateCategory(t, c, `Đường a\b`)
	matrixCreateCategory(t, c, "Đường ab")

	matrixCreateProduct(t, c, "Giảm 100%", "W-100-PCT", shelfID)
	matrixCreateProduct(t, c, "Giảm 1000", "W-1000", shelfID)
	matrixCreateProduct(t, c, "Mã SKU_01", "SKU_01", shelfID)
	matrixCreateProduct(t, c, "Mã SKU901", "SKU901", shelfID)
	matrixCreateProduct(t, c, `Đường a\b`, "W-SLASH", shelfID)
	matrixCreateProduct(t, c, "Đường ab", "W-PLAIN", shelfID)

	combo := Combo{Name: "Combo ký tự"}
	if err := model.Create(c.Context(), &combo); err != nil {
		t.Fatal(err)
	}

	relRows := "/admin/_relations/categories/" + strconv.FormatInt(shelfID, 10) + "/products/_rows"
	attachOpts := "/admin/_relations/combos/" + strconv.FormatInt(combo.ID, 10) + "/categories/_attach-options"

	cases := []struct {
		query string
		want  string
	}{
		{"100%", "Giảm 100%"},
		{"SKU_01", "Mã SKU_01"},
		{`a\b`, `Đường a\b`},
	}
	for _, tc := range cases {
		assertMatrixSurfaces(t, admin, relRows, attachOpts, tc.query, []string{tc.want})
	}
}

func TestBelongsToRelationSearchAndNullsLastSortAcrossDatabases(t *testing.T) {
	f := newRelApp(t)
	mai := f.makeCustomer(t, "Đặng Thị Mai", "A", false)
	nfdAn := f.makeCustomer(t, "Nguye\u0302\u0303n Văn An", "A", false)
	pct := f.makeCustomer(t, "Ưu đãi 100%", "A", false)

	f.makeOrder(t, "ORD-NULL", nil, nil, 0)
	f.makeOrder(t, "ORD-PCT", &pct.ID, nil, 0)
	f.makeOrder(t, "ORD-MAI", &mai.ID, nil, 0)
	f.makeOrder(t, "ORD-AN", &nfdAn.ID, nil, 0)

	for _, tc := range []struct {
		q, want string
	}{
		{"dang thi", "ORD-MAI"},
		{"nguyen van an", "ORD-AN"},
		{"100%", "ORD-PCT"},
	} {
		codes, _ := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders?q="+url.QueryEscape(tc.q))
		if !slices.Equal(codes, []string{tc.want}) {
			t.Errorf("belongs_to search %q: got %v, want [%s]", tc.q, codes, tc.want)
		}
	}

	for _, dir := range []string{"asc", "desc"} {
		codes, _ := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders?sort=customer.name&dir="+dir)
		if len(codes) != 4 || codes[3] != "ORD-NULL" {
			t.Errorf("dir=%s: got %v, want ORD-NULL last", dir, codes)
		}
	}
}

func TestAdvancedFiltersAndDateRangeMatrixAcrossDatabases(t *testing.T) {
	f := newAdvApp(t)
	ctx := f.c.Context()

	mai := RelCustomer{Name: "Đặng Thị Mai", Branch: "HCM"}
	if err := model.Create(ctx, &mai); err != nil {
		t.Fatal(err)
	}

	tot, items := int64(350_000), 2
	note1, note2 := "Giao gấp Đắk Lắk", ""
	delNow := f.tsHCM(2026, 12, 5, 13, 0, 0)

	seed := []AdvOrder{
		{
			Code: "M-ORD-1", Branch: "HCM", CustomerID: &mai.ID, Status: "new",
			Total: &tot, ItemsCount: &items, IsPriority: true,
			PlacedAt: f.tsHCM(2026, 12, 5, 0, 0, 0), DeliveryDate: advDate(t, "2026-12-06"), Note: &note1,
		},
		{
			Code: "M-ORD-2", Branch: "HCM", Status: "paid",
			PlacedAt: f.tsHCM(2026, 12, 6, 23, 59, 59), Note: &note2,
		},
		{
			Code: "M-ORD-HN", Branch: "HN", CustomerID: &mai.ID, Status: "new",
			Total: &tot, ItemsCount: &items, IsPriority: true,
			PlacedAt: f.tsHCM(2026, 12, 5, 12, 0, 0),
		},
		{
			Code: "M-ORD-DEL", Branch: "HCM", CustomerID: &mai.ID, Status: "new",
			Total: &tot, ItemsCount: &items, IsPriority: true,
			PlacedAt: f.tsHCM(2026, 12, 5, 12, 0, 0), DeletedAt: &delNow,
		},
	}
	for i := range seed {
		if err := model.Create(ctx, &seed[i]); err != nil {
			t.Fatal(err)
		}
	}

	if got := advRowCodes(t, f.staff, "filter[placed_at]=2026-12-05..2026-12-06"); !slices.Equal(got, []string{"M-ORD-1", "M-ORD-2"}) {
		t.Fatalf("DateRangeFilter across DBs: got %v", got)
	}

	rulesAll := `{"match":"all","rules":[{"field":"note","op":"contains","value":"dak lak"},{"field":"customer_id","op":"contains","value":"dang thi"},{"field":"total","op":"between","value":300000,"value_to":400000}]}`
	if got := advRowCodes(t, f.staff, "rules="+url.QueryEscape(rulesAll)); !slices.Equal(got, []string{"M-ORD-1"}) {
		t.Fatalf("FilterQuery match=all across DBs: got %v", got)
	}

	// PostgreSQL 18 type safety: is_empty on integer, money, date, belongs_to, and text ("" + NULL).
	rulesEmpty := `{"match":"all","rules":[{"field":"total","op":"is_empty"},{"field":"items_count","op":"is_empty"},{"field":"delivery_date","op":"is_empty"},{"field":"customer_id","op":"is_empty"},{"field":"note","op":"is_empty"}]}`
	if got := advRowCodes(t, f.staff, "rules="+url.QueryEscape(rulesEmpty)); !slices.Equal(got, []string{"M-ORD-2"}) {
		t.Fatalf("FilterQuery is_empty across DBs: got %v", got)
	}

	// Broad match=any NEVER leaks HN branch or soft-deleted rows!
	rulesAny := `{"match":"any","rules":[{"field":"status","op":"eq","value":"new"},{"field":"status","op":"eq","value":"paid"}]}`
	if got := advRowCodes(t, f.staff, "rules="+url.QueryEscape(rulesAny)); !slices.Equal(got, []string{"M-ORD-1", "M-ORD-2"}) {
		t.Fatalf("FilterQuery match=any scope isolation across DBs: got %v", got)
	}
}

func TestSavedViewsAndTabCountsMatrixAcrossDatabases(t *testing.T) {
	f := newSavedViewsFixture(t, true)
	ctx := f.c.Context()
	now := time.Date(2026, 12, 21, 9, 0, 0, 0, time.UTC)

	seed := []struct {
		code, branch, status string
		total                int64
		deleted              bool
	}{
		{"SV-HCM-BIG", "HCM", "new", 600_000, false},
		{"SV-HCM-SMALL", "HCM", "paid", 120_000, false},
		{"SV-HCM-DEL", "HCM", "new", 900_000, true},
		{"SV-HN-BIG", "HN", "new", 750_000, false},
	}
	for _, s := range seed {
		tot := s.total
		var delAt *time.Time
		if s.deleted {
			delAt = &now
		}
		rec := AdvOrder{Code: s.code, Branch: s.branch, Status: s.status, Total: &tot, PlacedAt: now, DeletedAt: delAt}
		if err := model.Create(ctx, &rec); err != nil {
			t.Fatal(err)
		}
	}

	// _tab-counts across SQLite / PG 18 / MySQL 8.4 respects branch scope and excludes soft-deleted rows.
	hcmCounts := decodeTabCounts(t, f.staffA.Get("/admin/_tab-counts/orders").AssertOK())
	if hcmCounts.Counts["all"] != 2 || hcmCounts.Counts["pending"] != 1 {
		t.Fatalf("unexpected HCM counts across DBs: %+v", hcmCounts.Counts)
	}

	// Admin creates a team-shared shortcut; HCM staff creates a personal shortcut; ordering is shared-first;
	// HCM staff applying the team-shared shortcut ONLY sees HCM rows matching total >= 500_000.
	f.staffA.PostJSON("/admin/_views/orders", map[string]any{
		"name":      "Cá nhân HCM",
		"is_shared": false,
		"state":     map[string]any{"tab": "pending"},
	}).AssertStatus(201)

	f.admin.PostJSON("/admin/_views/orders", map[string]any{
		"name":      "Đơn lớn nhóm",
		"is_shared": true,
		"state": map[string]any{
			"tab": "all",
			"rules": map[string]any{
				"match": "all",
				"rules": []map[string]any{{"field": "total", "op": "gte", "value": 500_000}},
			},
		},
	}).AssertStatus(201)

	list := decodeSavedViewsList(t, f.staffA.Get("/admin/_views/orders").AssertOK()).Items
	if len(list) != 2 || !list[0].IsShared || list[0].CanManage || list[1].IsShared || !list[1].CanManage {
		t.Fatalf("unexpected saved views ordering across DBs: %+v", list)
	}
	rulesBytes, err := json.Marshal(list[0].State.Rules)
	if err != nil {
		t.Fatal(err)
	}
	applied := svOrderCodes(t, f.staffA, "?tab=all&rules="+url.QueryEscape(string(rulesBytes)))
	if !slices.Equal(applied, []string{"SV-HCM-BIG"}) {
		t.Fatalf("team shortcut leaked out-of-scope row across DBs: got %v", applied)
	}
}
