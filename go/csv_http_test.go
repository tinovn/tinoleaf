package tinoleaf_test

// _export and _import: permissions before the query or the file, the _rows pipeline within Query(user),
// only declared columns, inert formulas, and an import that keeps every row or none.

import (
	"context"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/auth"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/webtest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type goodsInput struct {
	Name       string `json:"name"`
	SKU        string `json:"sku"`
	CategoryID int64  `json:"category_id"`
	Price      int64  `json:"price"`
	Visible    bool   `json:"visible"`
}

func (f *goodsInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required.Message("Nhập tên sản phẩm.")),
		rule.Field(&f.SKU, rule.Required, rule.Unique("products", "sku").Message("Mã sản phẩm đã có.")),
		rule.Field(&f.CategoryID, rule.Required))
}

// goods are products with CSV: staff see only the visible ones; every panel user but viewers exports and
// imports; an import takes three rows of at most 1 KB.
func goods() *tinoleaf.Resource[Product, User] {
	exchange := allowRoles("admin", "staff")
	return &tinoleaf.Resource[Product, User]{
		Slug: "goods", Icon: tinoschema.IconCube, Label: "sản phẩm", PluralLabel: "Sản phẩm",
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Sortable()).
				Column(tinoleaf.NewTextColumn(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name })).
				Column(tinoleaf.NewTextColumn(&p.SKU).Label("Mã")).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá")).
				Column(tinoleaf.NewToggleColumn(&p.Visible).Label("Hiện")).
				Filter(tinoleaf.NewSelectFilter(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name })).
				ExportCSV(tinoleaf.NewCSVExport[User]().Filename("san-pham.csv").CanExport(exchange)).
				ImportCSV(tinoleaf.NewCSVImport[Product, User]().
					MaxRows(3).
					MaxKB(1).
					CanImport(exchange).
					Column("name", "Tên sản phẩm", true).
					Column("sku", "Mã", true).
					Column("category_id", "Danh mục", true).
					Column("price", "Giá", true).
					Column("visible", "Hiện", false))
		},
		Form: func(p *Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
				Field(tinoleaf.NewTextInput(&p.SKU).Label("Mã").Required()).
				Field(tinoleaf.NewSelect(&p.CategoryID).Label("Danh mục").Relationship(func(c *Category) *string { return &c.Name })).
				Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá")).
				Field(tinoleaf.NewToggle(&p.Visible).Label("Hiện"))
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in goodsInput) (*Product, error) {
			p := Product{Name: in.Name, SKU: in.SKU, CategoryID: in.CategoryID, Price: in.Price, Visible: in.Visible}
			return &p, model.Create(ctx, &p)
		}),
		Query: func(_ context.Context, u *User) *model.Builder[Product] {
			if role(u) == "staff" {
				return model.Query[Product]().Where("products.visible", "=", true)
			}
			return model.Query[Product]()
		},
		CanViewAny: allowRoles("admin", "staff", "viewer"),
		CanCreate:  allowRoles("admin", "staff"),
		CanView:    func(*Product) auth.Ability[User] { return allowRoles("admin", "staff", "viewer") },
		CanUpdate:  func(*Product) auth.Ability[User] { return allowRoles("admin") },
		CanDelete:  func(*Product) auth.Ability[User] { return allowRoles("admin") },
	}
}

type csvShop struct {
	c                    *laraveltest.Client
	admin, staff, viewer *laraveltest.Client
}

func newCSVShop(t *testing.T) csvShop {
	t.Helper()
	c := newApp(t, adminPanel().Resource(goods()).Resource(joinCategoryResource()))
	return csvShop{
		c:      c,
		admin:  c.ActingAs(makeUser(t, c, "admin@example.vn", true, false)),
		staff:  c.ActingAs(makeUser(t, c, staffEmail, true, false)),
		viewer: c.ActingAs(makeUser(t, c, viewerEmail, true, false)),
	}
}

func (s csvShop) category(t *testing.T, name string) int64 {
	t.Helper()
	row := Category{Name: name}
	if err := model.Create(s.c.Context(), &row); err != nil {
		t.Fatal(err)
	}
	return row.ID
}

func (s csvShop) product(t *testing.T, name, sku string, category int64, visible bool) string {
	t.Helper()
	row := Product{Name: name, SKU: sku, CategoryID: category, Price: 100000, Visible: visible}
	if err := model.Create(s.c.Context(), &row); err != nil {
		t.Fatal(err)
	}
	return strconv.FormatInt(row.ID, 10)
}

func (s csvShop) skus(t *testing.T) []string {
	t.Helper()
	rows, err := model.Query[Product]().Get(s.c.Context())
	if err != nil {
		t.Fatal(err)
	}
	var skus []string
	for _, row := range rows {
		skus = append(skus, row.SKU)
	}
	slices.Sort(skus)
	return skus
}

func get(as *laraveltest.Client, path string) *webtest.Response {
	return as.WithHeader("Accept", "application/json").Get(path)
}

func upload(as *laraveltest.Client, contents string) *webtest.Response {
	return as.WithHeader("Accept", "application/json").
		Upload("/admin/_import/goods", nil, webtest.File{Field: "file", Name: "san-pham.csv", Content: []byte(contents)})
}

func TestAnExportIsTheFilteredRowsWithFormulasMadeInert(t *testing.T) {
	s := newCSVShop(t)
	cakes, breads := s.category(t, "Bánh kem"), s.category(t, "Bánh mì")
	s.product(t, "=cmd|'/C calc'!A0", "F1", cakes, true)
	s.product(t, "+84903123214", "F2", cakes, false)
	s.product(t, "Bánh mì que", "QUE", breads, true)

	res := get(s.admin, "/admin/_export/goods?filter[category_id]="+strconv.FormatInt(cakes, 10)+"&sort=name&dir=asc").
		AssertOK().
		AssertHeader("Content-Type", "text/csv; charset=utf-8").
		AssertDownload("san-pham.csv")
	want := "\ufeffSản phẩm,Danh mục,Mã,Giá,Hiện\r\n" +
		"'+84903123214,Bánh kem,F2,100000,Không\r\n" +
		"'=cmd|'/C calc'!A0,Bánh kem,F1,100000,Có\r\n"
	if res.Body != want {
		t.Fatalf("export = %q, want %q", res.Body, want)
	}
	// Staff export only the visible products, as their list shows.
	mine := get(s.staff, "/admin/_export/goods?filter[category_id]="+strconv.FormatInt(cakes, 10)).AssertOK()
	if want := "\ufeffSản phẩm,Danh mục,Mã,Giá,Hiện\r\n'=cmd|'/C calc'!A0,Bánh kem,F1,100000,Có\r\n"; mine.Body != want {
		t.Fatalf("staff export = %q, want %q", mine.Body, want)
	}
}

func TestAnExportChecksPermissionFirstAndSelectedKeysMustBeVisible(t *testing.T) {
	s := newCSVShop(t)
	cakes := s.category(t, "Bánh kem")
	shown := s.product(t, "Bánh dâu", "DAU", cakes, true)
	hidden := s.product(t, "Bánh cam", "CAM", cakes, false)

	get(s.c, "/admin/_export/goods").AssertUnauthorized()
	// 403 before the query is read: the unknown sort is never looked at.
	get(s.viewer, "/admin/_export/goods?sort=nope").AssertForbidden()
	get(s.admin, "/admin/_export/categories").AssertNotFound()
	get(s.admin, "/admin/_export/nope").AssertNotFound()
	get(s.admin, "/admin/_export/goods?sort=nope").AssertUnprocessable()

	selected := get(s.staff, "/admin/_export/goods?ids[]="+shown).AssertOK()
	if !strings.HasSuffix(selected.Body, "\r\nBánh dâu,Bánh kem,DAU,100000,Có\r\n") {
		t.Fatalf("selected export = %q", selected.Body)
	}
	// A selected key the staff member may not see is 404, the whole export.
	get(s.staff, "/admin/_export/goods?ids[]="+shown+"&ids[]="+hidden).AssertNotFound()
	var tooMany strings.Builder
	for id := 1; id <= 101; id++ {
		tooMany.WriteString("ids[]=" + strconv.Itoa(id) + "&")
	}
	get(s.admin, "/admin/_export/goods?"+tooMany.String()).AssertUnprocessable()
}

func TestExportsAndImportsAreLimitedToTenAMinute(t *testing.T) {
	s := newCSVShop(t)
	for range 10 {
		get(s.admin, "/admin/_export/goods").AssertOK()
	}
	get(s.admin, "/admin/_export/goods").AssertTooManyRequests().AssertHeaderPresent("Retry-After")
	upload(s.admin, "x").AssertTooManyRequests()
}

func TestTheListPageOffersCSVToWhomItAllows(t *testing.T) {
	s := newCSVShop(t)
	page := get(s.admin, "/admin/_schema?page=goods").AssertOK()
	assertSchema(t, "Page", page.Body)
	page.AssertJSONPath("table.csv_export.filename", "san-pham.csv").
		AssertJSONPath("table.csv_import.max_rows", 3).
		AssertJSONPath("table.csv_import.columns.0.label", "Tên sản phẩm")

	viewer := get(s.viewer, "/admin/_schema?page=goods").AssertOK()
	if strings.Contains(viewer.Body, "csv_export") || strings.Contains(viewer.Body, "csv_import") {
		t.Fatalf("viewer list page offers CSV: %s", viewer.Body)
	}
}

func TestAnImportKeepsEveryRowOrNone(t *testing.T) {
	s := newCSVShop(t)
	cakes := strconv.FormatInt(s.category(t, "Bánh kem"), 10)

	done := upload(s.admin, "\ufeffTên sản phẩm,Mã,Danh mục,Giá,Hiện\r\n"+
		"Bánh dâu,DAU,"+cakes+",120000,1\r\n"+
		"\"Bánh cam, sữa\",CAM,"+cakes+",90000,0\r\n"+
		",,,,\r\n").AssertOK()
	assertSchema(t, "CsvImportResult", done.Body)
	sameJSON(t, []byte(done.Body), []byte(`{"imported":2,"notification":{"status":"success","title":"Đã nhập 2 sản phẩm"}}`))
	strawberry, err := model.Query[Product]().Where("sku", "=", "DAU").First(s.c.Context())
	if err != nil {
		t.Fatal(err)
	}
	if strawberry.Price != 120000 || !strawberry.Visible || strconv.FormatInt(strawberry.CategoryID, 10) != cakes {
		t.Fatalf("imported product = %+v", strawberry)
	}
	if got := s.skus(t); !slices.Equal(got, []string{"CAM", "DAU"}) {
		t.Fatalf("skus = %v", got)
	}

	// Line 3 repeats line 2's code and line 4 has no name: nothing of the file is kept, line 2 included.
	failed := upload(s.admin, "name,sku,category_id,price\n"+
		"Bánh chanh,CHANH,"+cakes+",1000\n"+
		"Bánh chanh to,CHANH,"+cakes+",2000\n"+
		",MOI,"+cakes+",1000\n").AssertUnprocessable()
	assertSchema(t, "CsvImportFailed", failed.Body)
	sameJSON(t, []byte(failed.Body), []byte(`{
		"message": "Chưa nhập dòng nào: 2 dòng có lỗi. Sửa tệp rồi tải lên lại.",
		"row_errors": [
			{"line": 3, "errors": {"sku": ["Mã sản phẩm đã có."]}},
			{"line": 4, "errors": {"name": ["Nhập tên sản phẩm."]}}
		],
		"total_errors": 2
	}`))
	if got := s.skus(t); !slices.Equal(got, []string{"CAM", "DAU"}) {
		t.Fatalf("skus after a failed import = %v", got)
	}
}

func TestAnImportChecksPermissionBeforeTheFileThenTheWholeFile(t *testing.T) {
	s := newCSVShop(t)
	cakes := strconv.FormatInt(s.category(t, "Bánh kem"), 10)
	internal := strconv.FormatInt(s.category(t, "Nội bộ"), 10)

	// 403 before the file is read, even with no file at all.
	s.viewer.WithHeader("Accept", "application/json").Post("/admin/_import/goods", nil).AssertForbidden()
	get(s.viewer, "/admin/_import/goods/template").AssertForbidden()
	get(s.admin, "/admin/_import/categories/template").AssertNotFound()
	template := get(s.admin, "/admin/_import/goods/template").
		AssertOK().
		AssertHeader("Content-Type", "text/csv; charset=utf-8")
	if want := "\ufeffTên sản phẩm,Mã,Danh mục,Giá,Hiện\r\n"; template.Body != want {
		t.Fatalf("template = %q, want %q", template.Body, want)
	}

	fileError := func(res *webtest.Response, want string) {
		t.Helper()
		res.AssertUnprocessable().AssertJSONPath("errors.file.0", want)
	}
	fileError(s.admin.WithHeader("Accept", "application/json").Post("/admin/_import/goods", url.Values{"note": {"x"}}),
		"Chọn một tệp CSV để nhập.")
	fileError(upload(s.admin, "\xff\xfe\x00"), "Tệp phải là văn bản UTF-8. Trong Excel, chọn lưu dạng CSV UTF-8.")
	fileError(upload(s.admin, "name,colour\nBánh,đỏ\n"), `Cột "colour" không có trong tệp mẫu.`)
	fileError(upload(s.admin, "name,sku,category_id\nBánh,B1,1\n"), `Thiếu cột "Giá".`)
	fileError(upload(s.admin, "name,sku,category_id,price\na,1,1,1\nb,2,1,1\nc,3,1,1\nd,4,1,1\n"),
		"Tệp có hơn 3 dòng dữ liệu. Chia nhỏ tệp rồi nhập từng phần.")
	upload(s.admin, "name,sku,category_id,price\n"+strings.Repeat("x", 1100)+"\n").
		AssertStatus(413)

	// A staff member's hidden product would leave their products: the row fails as a whole, and a category
	// they may not see fails on its column.
	res := upload(s.staff, "name,sku,category_id,price,visible\n"+
		"Bánh ẩn,AN,"+cakes+",1000,0\n"+
		"Bánh nội bộ,NB,"+internal+",1000,1\n").AssertUnprocessable()
	sameJSON(t, []byte(res.Body), []byte(`{
		"message": "Chưa nhập dòng nào: 2 dòng có lỗi. Sửa tệp rồi tải lên lại.",
		"row_errors": [
			{"line": 2, "errors": {"_row": ["Dòng này tạo ra bản ghi nằm ngoài phạm vi bạn được xem."]}},
			{"line": 3, "errors": {"category_id": ["Lựa chọn này không có trong danh sách."]}}
		],
		"total_errors": 2
	}`))
	if got := s.skus(t); len(got) != 0 {
		t.Fatalf("skus after a refused import = %v", got)
	}
}
