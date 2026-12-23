package tinoleaf_test

// BelongsTo relationship column sorting and Vietnamese accent-insensitive searching across
// _schema, _rows, _relations/.../_rows, and _export:
// 1. NFC, NFD, đ/Đ, and LIKE wildcard escaping (%, _, \).
// 2. asc / desc sorting with NULL foreign keys always last + primary-key tie-breaker + pagination.
// 3. Security invariant 1: !TargetResource.CanViewAny hides sortable/searchable/default_sort in _schema
//    and completely skips the relationship column in ?q= and ?sort= (no side-channel).
// 4. Security invariant 2: TargetResource.Query(ctx, user) and SoftDelete filtering apply inside every
//    search and sort subquery so out-of-scope or trashed related records behave identically to NULL.
// 5. _export CSV, _relations/.../_rows, and self-referential BelongsTo match _rows.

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
	dbschema "go.laravel.com/schema"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type RelCustomer struct {
	ID        int64      `json:"id"`
	Name      string     `json:"name"`
	Branch    string     `json:"branch"`
	ParentID  *int64     `json:"parent_id"`
	DeletedAt *time.Time `json:"deleted_at"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
}

type RelShop struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type RelOrder struct {
	ID         int64     `json:"id"`
	Code       string    `json:"code"`
	ShopID     *int64    `json:"shop_id"`
	CustomerID *int64    `json:"customer_id"`
	Total      int64     `json:"total"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

func createRelOrdersTables(ctx context.Context) error {
	if err := dbschema.Create(ctx, "rel_customers", func(t *dbschema.Blueprint) {
		t.ID()
		t.String("name")
		t.String("branch").Default("A")
		t.BigInteger("parent_id").Nullable()
		t.SoftDeletes()
		t.Timestamps()
	}); err != nil {
		return err
	}
	if err := dbschema.Create(ctx, "rel_shops", func(t *dbschema.Blueprint) {
		t.ID()
		t.String("name")
		t.Timestamps()
	}); err != nil {
		return err
	}
	return dbschema.Create(ctx, "rel_orders", func(t *dbschema.Blueprint) {
		t.ID()
		t.String("code")
		t.BigInteger("shop_id").Nullable()
		t.BigInteger("customer_id").Nullable()
		t.BigInteger("total").Default(0)
		t.Timestamps()
	})
}

const (
	relAdminEmail     = "rel-admin@example.vn"
	relBranchAEmail   = "rel-branch-a@example.vn"
	relWarehouseEmail = "rel-warehouse@example.vn"
)

type relAppFixture struct {
	c                         *laraveltest.Client
	admin, branchA, warehouse *laraveltest.Client
}

func newRelApp(t *testing.T) relAppFixture {
	t.Helper()
	allowAll := func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
	canSeeCustomers := func(_ context.Context, u *User) error {
		return auth.Allow(u.IsAdmin && u.Email != relWarehouseEmail)
	}
	onlyRelAdmin := func(_ context.Context, u *User) error {
		return auth.Allow(u.Email == relAdminEmail)
	}

	customers := &tinoleaf.Resource[RelCustomer, User]{
		Slug:        "rel-customers",
		Icon:        tinoschema.IconTag,
		Label:       "khách hàng",
		PluralLabel: "Khách hàng",
		SoftDelete:  func(c *RelCustomer) **time.Time { return &c.DeletedAt },
		Table: func(c *RelCustomer) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên").Searchable().Sortable()).
				Column(tinoleaf.BelongsTo(
					tinoleaf.NewTextColumn(&c.ParentID).Label("Người giới thiệu"),
					func(p *RelCustomer) *string { return &p.Name },
				).Sortable().Searchable())
		},
		Form: func(c *RelCustomer) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		Query: func(_ context.Context, u *User) *model.Builder[RelCustomer] {
			if u.Email == relBranchAEmail {
				return model.Query[RelCustomer]().Where("rel_customers.branch", "=", "A")
			}
			return model.Query[RelCustomer]()
		},
		CanViewAny: canSeeCustomers,
		CanView:    func(*RelCustomer) auth.Ability[User] { return canSeeCustomers },
		CanCreate:  onlyRelAdmin,
		CanUpdate:  func(*RelCustomer) auth.Ability[User] { return onlyRelAdmin },
		CanDelete:  func(*RelCustomer) auth.Ability[User] { return onlyRelAdmin },
	}

	orders := &tinoleaf.Resource[RelOrder, User]{
		Slug:        "rel-orders",
		Icon:        tinoschema.IconCube,
		Label:       "đơn hàng",
		PluralLabel: "Đơn hàng",
		Table: func(o *RelOrder) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã đơn").Mono().Searchable().Sortable()).
				Column(tinoleaf.BelongsTo(
					tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách hàng"),
					func(c *RelCustomer) *string { return &c.Name },
				).Sortable().Searchable()).
				Column(tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng").Sortable()).
				Column(tinoleaf.NewNumberColumn(&o.ShopID).Label("Mã cửa hàng").Sortable()).
				DefaultSort(&o.CustomerID, tinoleaf.Asc).
				ExportCSV(tinoleaf.NewCSVExport[User]().Filename("orders.csv").CanExport(allowAll))
		},
		Form: func(o *RelOrder) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&o.Code).Label("Mã đơn").Required())
		},
		Query:      func(context.Context, *User) *model.Builder[RelOrder] { return model.Query[RelOrder]() },
		CanViewAny: allowAll,
		CanView:    func(*RelOrder) auth.Ability[User] { return allowAll },
		CanCreate:  onlyRelAdmin,
		CanUpdate:  func(*RelOrder) auth.Ability[User] { return onlyRelAdmin },
		CanDelete:  func(*RelOrder) auth.Ability[User] { return onlyRelAdmin },
	}

	shops := &tinoleaf.Resource[RelShop, User]{
		Slug:        "rel-shops",
		Icon:        tinoschema.IconCube,
		Label:       "cửa hàng",
		PluralLabel: "Cửa hàng",
		Table: func(s *RelShop) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&s.Name).Label("Cửa hàng")).ViewAction()
		},
		Form: func(s *RelShop) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&s.Name).Label("Cửa hàng").Required())
		},
		Infolist: func(s *RelShop) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&s.Name).Label("Cửa hàng"))
		},
		Relations: []tinoleaf.RelationOf[RelShop, User]{
			tinoleaf.NewHasMany[RelShop, RelOrder, User]("orders", orders, func(o *RelOrder) any { return &o.ShopID }),
		},
		Query:      func(context.Context, *User) *model.Builder[RelShop] { return model.Query[RelShop]() },
		CanViewAny: allowAll,
		CanView:    func(*RelShop) auth.Ability[User] { return allowAll },
		CanCreate:  onlyRelAdmin,
		CanUpdate:  func(*RelShop) auth.Ability[User] { return onlyRelAdmin },
		CanDelete:  func(*RelShop) auth.Ability[User] { return onlyRelAdmin },
	}

	c := newApp(t, adminPanel().Resource(orders).Resource(customers).Resource(shops))
	return relAppFixture{
		c:         c,
		admin:     c.ActingAs(makeUser(t, c, relAdminEmail, true, false)),
		branchA:   c.ActingAs(makeUser(t, c, relBranchAEmail, true, false)),
		warehouse: c.ActingAs(makeUser(t, c, relWarehouseEmail, true, false)),
	}
}

func (f relAppFixture) makeCustomer(t *testing.T, name, branch string, trashed bool) RelCustomer {
	t.Helper()
	row := RelCustomer{Name: name, Branch: branch}
	if trashed {
		now := time.Now().UTC()
		row.DeletedAt = &now
	}
	if err := model.Create(f.c.Context(), &row); err != nil {
		t.Fatal(err)
	}
	return row
}

func (f relAppFixture) makeOrder(t *testing.T, code string, customerID *int64, shopID *int64, total int64) RelOrder {
	t.Helper()
	row := RelOrder{Code: code, CustomerID: customerID, ShopID: shopID, Total: total}
	if err := model.Create(f.c.Context(), &row); err != nil {
		t.Fatal(err)
	}
	return row
}

func relOrderCodes(t *testing.T, client *laraveltest.Client, path string) ([]string, rowsPage) {
	t.Helper()
	res := client.Get(path).AssertOK()
	assertSchema(t, "Rows", res.Body)
	var page rowsPage
	if err := json.Unmarshal([]byte(res.Body), &page, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	codes := make([]string, 0, len(page.Data))
	for _, row := range page.Data {
		var code string
		if err := json.Unmarshal(row.Values["code"].Raw(), &code); err != nil {
			t.Fatal(err)
		}
		codes = append(codes, code)
	}
	return codes, page
}

func TestAccentlessNFCNFDAndWildcardEscapedSearchOnBelongsToColumn(t *testing.T) {
	f := newRelApp(t)
	mai := f.makeCustomer(t, "Đặng Thị Mai", "A", false)
	nfdAn := f.makeCustomer(t, "Nguye\u0302\u0303n Văn An", "A", false)
	pct := f.makeCustomer(t, "Khách VIP 100%", "A", false)
	pctOther := f.makeCustomer(t, "Khách VIP 1000", "A", false)
	under := f.makeCustomer(t, "Nhóm A_B", "A", false)
	underOther := f.makeCustomer(t, "Nhóm AXB", "A", false)
	slash := f.makeCustomer(t, `Đường a\b`, "A", false)
	slashOther := f.makeCustomer(t, "Đường ab", "A", false)

	f.makeOrder(t, "DH-MAI", &mai.ID, nil, 120000)
	f.makeOrder(t, "DH-AN", &nfdAn.ID, nil, 150000)
	f.makeOrder(t, "DH-PCT", &pct.ID, nil, 100000)
	f.makeOrder(t, "DH-1000", &pctOther.ID, nil, 100000)
	f.makeOrder(t, "DH-UND", &under.ID, nil, 100000)
	f.makeOrder(t, "DH-AXB", &underOther.ID, nil, 100000)
	f.makeOrder(t, "DH-SL", &slash.ID, nil, 100000)
	f.makeOrder(t, "DH-AB", &slashOther.ID, nil, 100000)
	f.makeOrder(t, "DH-GUEST", nil, nil, 90000)

	cases := []struct {
		q    string
		want []string
	}{
		{"dang thi", []string{"DH-MAI"}},
		{"ĐẶNG THỊ MAI", []string{"DH-MAI"}},
		{"nguyen van an", []string{"DH-AN"}},
		{"100%", []string{"DH-PCT"}},
		{"A_B", []string{"DH-UND"}},
		{`a\b`, []string{"DH-SL"}},
		{"dh-guest", []string{"DH-GUEST"}},
	}
	for _, tc := range cases {
		codes, _ := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders?q="+url.QueryEscape(tc.q))
		if !slices.Equal(codes, tc.want) {
			t.Errorf("q=%q: got %v, want %v", tc.q, codes, tc.want)
		}
	}
}

func TestSortingBelongsToKeepsNullForeignKeysLastAndPaginatesCleanly(t *testing.T) {
	f := newRelApp(t)
	an := f.makeCustomer(t, "An Bình", "A", false)
	chau := f.makeCustomer(t, "Châu Pha", "A", false)
	minh := f.makeCustomer(t, "Minh Quân", "A", false)

	f.makeOrder(t, "DH-01", nil, nil, 10000)
	f.makeOrder(t, "DH-02", &minh.ID, nil, 20000)
	f.makeOrder(t, "DH-03", &an.ID, nil, 30000)
	f.makeOrder(t, "DH-04", &chau.ID, nil, 40000)
	f.makeOrder(t, "DH-05", &an.ID, nil, 50000)
	f.makeOrder(t, "DH-06", nil, nil, 60000)

	wantAsc := []string{"DH-03", "DH-05", "DH-04", "DH-02", "DH-01", "DH-06"}
	wantDesc := []string{"DH-02", "DH-04", "DH-03", "DH-05", "DH-01", "DH-06"}

	defCodes, defPage := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders")
	if defPage.Total != 6 || !slices.Equal(defCodes, wantAsc) {
		t.Fatalf("default sort got total=%d codes=%v, want %v", defPage.Total, defCodes, wantAsc)
	}

	for _, param := range []string{"customer.name", "customer_id"} {
		ascCodes, _ := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders?sort="+param+"&dir=asc")
		if !slices.Equal(ascCodes, wantAsc) {
			t.Errorf("asc via %s: got %v, want %v", param, ascCodes, wantAsc)
		}
		descCodes, _ := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders?sort="+param+"&dir=desc")
		if !slices.Equal(descCodes, wantDesc) {
			t.Errorf("desc via %s: got %v, want %v", param, descCodes, wantDesc)
		}
	}

	for idx := 7; idx <= 12; idx++ {
		var cid *int64
		if idx%2 == 0 {
			cid = &chau.ID
		}
		f.makeOrder(t, "DH-"+strconv.Itoa(idx), cid, nil, 10000)
	}
	p1Codes, p1 := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders?sort=customer.name&dir=asc&per_page=10&page=1")
	p2Codes, p2 := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders?sort=customer.name&dir=asc&per_page=10&page=2")
	if p1.Total != 12 || p2.Total != 12 || len(p1Codes) != 10 || len(p2Codes) != 2 {
		t.Fatalf("pagination totals=(%d,%d) lens=(%d,%d)", p1.Total, p2.Total, len(p1Codes), len(p2Codes))
	}
	seen := map[string]bool{}
	for _, code := range append(slices.Clone(p1Codes), p2Codes...) {
		seen[code] = true
	}
	if len(seen) != 12 {
		t.Fatalf("expected 12 unique rows across pages 1 and 2, got %d (%v + %v)", len(seen), p1Codes, p2Codes)
	}
}

func TestSecurityDenyingTargetViewAnyHidesSchemaFlagsAndBlocksOracles(t *testing.T) {
	f := newRelApp(t)
	shop := RelShop{Name: "Chi nhánh Quận 1"}
	if err := model.Create(f.c.Context(), &shop); err != nil {
		t.Fatal(err)
	}
	mai := f.makeCustomer(t, "Đặng Thị Mai", "A", false)
	an := f.makeCustomer(t, "An Bình", "A", false)

	f.makeOrder(t, "DH-101", &mai.ID, &shop.ID, 100000)
	f.makeOrder(t, "DH-102", &an.ID, &shop.ID, 200000)

	// 1. _schema on list page hides sortable/searchable on customer.name and clears default_sort,
	// without mutating compiledTable.schema for admin!
	wSchemaRes := f.warehouse.Get("/admin/_schema?page=rel-orders").AssertOK()
	assertSchema(t, "Page", wSchemaRes.Body)
	var wPage tinoschema.Page
	if err := json.Unmarshal([]byte(wSchemaRes.Body), &wPage); err != nil {
		t.Fatal(err)
	}
	if wPage.Table.DefaultSort != nil {
		t.Errorf("warehouse DefaultSort got %+v, want nil", wPage.Table.DefaultSort)
	}
	custCol, ok := wPage.Table.Columns[1].(tinoschema.TextColumn)
	if !ok || custCol.Sortable || custCol.Searchable {
		t.Errorf("warehouse customer.name got %+v, want Sortable=false Searchable=false", wPage.Table.Columns[1])
	}

	// Admin still sees Sortable=true, Searchable=true, DefaultSort=customer.name!
	aSchemaRes := f.admin.Get("/admin/_schema?page=rel-orders").AssertOK()
	var aPage tinoschema.Page
	if err := json.Unmarshal([]byte(aSchemaRes.Body), &aPage); err != nil {
		t.Fatal(err)
	}
	aCustCol := aPage.Table.Columns[1].(tinoschema.TextColumn)
	if !aCustCol.Sortable || !aCustCol.Searchable || aPage.Table.DefaultSort == nil || aPage.Table.DefaultSort.Column != "customer.name" {
		t.Errorf("admin schema mutated by warehouse request: col=%+v defaultSort=%+v", aCustCol, aPage.Table.DefaultSort)
	}

	// Relation manager table on view page also gates customer.name.
	shopViewRes := f.warehouse.Get("/admin/_schema?page=rel-shops/" + strconv.FormatInt(shop.ID, 10)).AssertOK()
	assertSchema(t, "Page", shopViewRes.Body)
	var shopPage tinoschema.Page
	if err := json.Unmarshal([]byte(shopViewRes.Body), &shopPage); err != nil {
		t.Fatal(err)
	}
	relCustCol := shopPage.Relations[0].Table.Columns[1].(tinoschema.TextColumn)
	if relCustCol.Sortable || relCustCol.Searchable {
		t.Errorf("warehouse relation manager customer.name got %+v", relCustCol)
	}

	// 2. ?q=Mai returns 0 rows (does not leak Mai's order), while ?q=DH-101 matches plain code column.
	probeCodes, probePage := relOrderCodes(t, f.warehouse, "/admin/_rows/rel-orders?q=Mai")
	if probePage.Total != 0 || len(probeCodes) != 0 {
		t.Errorf("warehouse ?q=Mai leaked %v", probeCodes)
	}
	codeMatch, _ := relOrderCodes(t, f.warehouse, "/admin/_rows/rel-orders?q=DH-101")
	if !slices.Equal(codeMatch, []string{"DH-101"}) {
		t.Errorf("warehouse ?q=DH-101 got %v", codeMatch)
	}

	// 3. ?sort=customer.name and ?sort=customer_id do not 403/422 and fall back to key DESC (DH-102, DH-101).
	for _, q := range []string{
		"",
		"?sort=customer.name&dir=asc",
		"?sort=customer.name&dir=desc",
		"?sort=customer_id&dir=asc",
		"?sort=customer_id&dir=desc",
	} {
		codes, page := relOrderCodes(t, f.warehouse, "/admin/_rows/rel-orders"+q)
		if !slices.Equal(codes, []string{"DH-102", "DH-101"}) {
			t.Errorf("warehouse sort %q got %v, want [DH-102 DH-101]", q, codes)
		}
		if !page.Data[0].Values["customer.name"].IsNull() {
			t.Errorf("warehouse projected customer.name must be null")
		}
	}
}

func TestSecurityOutOfScopeAndTrashedRelatedRecordsNeverMatchAndSortAsNull(t *testing.T) {
	f := newRelApp(t)
	hiddenB := f.makeCustomer(t, "Bùi Chi Nhánh B", "B", false)
	trashedA := f.makeCustomer(t, "Vũ Đã Xoá", "A", true)
	anA := f.makeCustomer(t, "An Chi Nhánh A", "A", false)
	yenA := f.makeCustomer(t, "Yến Chi Nhánh A", "A", false)

	f.makeOrder(t, "DH-B", &hiddenB.ID, nil, 100000)
	f.makeOrder(t, "DH-TRASH", &trashedA.ID, nil, 100000)
	f.makeOrder(t, "DH-AN", &anA.ID, nil, 100000)
	f.makeOrder(t, "DH-YEN", &yenA.ID, nil, 100000)
	f.makeOrder(t, "DH-NULL", nil, nil, 100000)

	if _, p := relOrderCodes(t, f.branchA, "/admin/_rows/rel-orders?q=Bui"); p.Total != 0 {
		t.Errorf("out-of-scope customer leaked via search: total=%d", p.Total)
	}
	if _, p := relOrderCodes(t, f.branchA, "/admin/_rows/rel-orders?q=Vu"); p.Total != 0 {
		t.Errorf("trashed customer leaked via search: total=%d", p.Total)
	}
	visibleCodes, _ := relOrderCodes(t, f.branchA, "/admin/_rows/rel-orders?q=chi+nhanh+a")
	if !slices.Equal(visibleCodes, []string{"DH-AN", "DH-YEN"}) {
		t.Errorf("visible branch A search got %v", visibleCodes)
	}

	ascCodes, ascPage := relOrderCodes(t, f.branchA, "/admin/_rows/rel-orders?sort=customer.name&dir=asc")
	wantAsc := []string{"DH-AN", "DH-YEN", "DH-B", "DH-TRASH", "DH-NULL"}
	if !slices.Equal(ascCodes, wantAsc) {
		t.Errorf("branchA sort asc got %v, want %v", ascCodes, wantAsc)
	}
	if !ascPage.Data[2].Values["customer.name"].IsNull() || !ascPage.Data[3].Values["customer.name"].IsNull() {
		t.Errorf("out-of-scope and trashed customer titles must project as null")
	}

	descCodes, _ := relOrderCodes(t, f.branchA, "/admin/_rows/rel-orders?sort=customer.name&dir=desc")
	wantDesc := []string{"DH-YEN", "DH-AN", "DH-B", "DH-TRASH", "DH-NULL"}
	if !slices.Equal(descCodes, wantDesc) {
		t.Errorf("branchA sort desc got %v, want %v", descCodes, wantDesc)
	}
}

func TestCSVExportRelationManagerRowsAndSelfReferentialBelongsTo(t *testing.T) {
	f := newRelApp(t)
	shop := RelShop{Name: "Cửa hàng trung tâm"}
	if err := model.Create(f.c.Context(), &shop); err != nil {
		t.Fatal(err)
	}
	ngBinh := f.makeCustomer(t, "Nguyễn Bình", "A", false)
	ngAn := f.makeCustomer(t, "Nguyễn An", "A", false)
	ngAn.ParentID = &ngBinh.ID
	if err := model.Save(f.c.Context(), &ngAn); err != nil {
		t.Fatal(err)
	}
	tran := f.makeCustomer(t, "Trần Khoa", "A", false)

	f.makeOrder(t, "DH-201", &ngBinh.ID, &shop.ID, 110000)
	f.makeOrder(t, "DH-202", &ngAn.ID, &shop.ID, 220000)
	f.makeOrder(t, "DH-203", &tran.ID, &shop.ID, 330000)

	// 1. _export CSV matches _rows filter and sort order.
	rowsCodes, _ := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders?q=nguyen&sort=customer_id&dir=asc")
	if !slices.Equal(rowsCodes, []string{"DH-202", "DH-201"}) {
		t.Fatalf("_rows got %v", rowsCodes)
	}
	csvRes := f.admin.Get("/admin/_export/rel-orders?q=nguyen&sort=customer_id&dir=asc").AssertOK()
	csvText := strings.TrimPrefix(csvRes.Body, "\uFEFF")
	var lines []string
	for _, line := range strings.Split(strings.ReplaceAll(csvText, "\r\n", "\n"), "\n") {
		if line != "" {
			lines = append(lines, line)
		}
	}
	if len(lines) != 3 || lines[0] != "Mã đơn,Khách hàng,Tổng,Mã cửa hàng" {
		t.Fatalf("csv lines: %v", lines)
	}
	if !strings.HasPrefix(lines[1], "DH-202,Nguyễn An,") || !strings.HasPrefix(lines[2], "DH-201,Nguyễn Bình,") {
		t.Fatalf("csv order mismatch: %v", lines)
	}

	// 2. _relations/rel-shops/{id}/orders/_rows searches and sorts by BelongsTo column.
	relPath := "/admin/_relations/rel-shops/" + strconv.FormatInt(shop.ID, 10) + "/orders/_rows?q=nguyen&sort=customer.name&dir=desc"
	relCodes, _ := relOrderCodes(t, f.admin, relPath)
	if !slices.Equal(relCodes, []string{"DH-201", "DH-202"}) {
		t.Fatalf("_relations/_rows got %v", relCodes)
	}

	// 3. Self-referential BelongsTo (rel_customers.parent_id -> rel_customers.id).
	selfSearchRes := f.admin.Get("/admin/_rows/rel-customers?q=binh").AssertOK()
	assertSchema(t, "Rows", selfSearchRes.Body)
	var custPage rowsPage
	if err := json.Unmarshal([]byte(selfSearchRes.Body), &custPage, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if custPage.Total != 2 {
		t.Fatalf("self-referential search total=%d, want 2", custPage.Total)
	}

	selfSortRes := f.admin.Get("/admin/_rows/rel-customers?sort=parent.name&dir=asc").AssertOK()
	var sortedCustPage rowsPage
	if err := json.Unmarshal([]byte(selfSortRes.Body), &sortedCustPage, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	var firstName string
	if err := json.Unmarshal(sortedCustPage.Data[0].Values["name"].Raw(), &firstName); err != nil {
		t.Fatal(err)
	}
	if firstName != "Nguyễn An" {
		t.Fatalf("self-referential sort first row=%q, want Nguyễn An", firstName)
	}
}

// PostgreSQL counts NULL as the largest value, the others as the smallest: largest first, empty cells come last on
// all of them, in the order of the key.
func TestEmptyCellsComeLastInDescendingOrder(t *testing.T) {
	f := newRelApp(t)
	var shops []int64
	for _, name := range []string{"Quận 1", "Quận 3"} {
		shop := RelShop{Name: name}
		if err := model.Create(f.c.Context(), &shop); err != nil {
			t.Fatal(err)
		}
		shops = append(shops, shop.ID)
	}
	f.makeOrder(t, "A", nil, nil, 1)
	f.makeOrder(t, "B", nil, &shops[0], 1)
	f.makeOrder(t, "C", nil, &shops[1], 1)
	f.makeOrder(t, "D", nil, nil, 1)
	f.makeOrder(t, "E", nil, &shops[0], 1)
	codes, _ := relOrderCodes(t, f.admin, "/admin/_rows/rel-orders?sort=shop_id&dir=desc")
	if want := []string{"C", "E", "B", "D", "A"}; !slices.Equal(codes, want) {
		t.Fatalf("got %v, want %v", codes, want)
	}
}
