package feature_test

// CSV export and import on the Shop resources: filtered order export, customer/product export,
// product template and atomic import, and panel access refusal for non-admins.

import (
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/webtest"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func productSKUs(t *testing.T, c *laraveltest.Client) []string {
	t.Helper()
	rows, err := model.Query[models.Product]().Get(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	skus := make([]string, 0, len(rows))
	for _, row := range rows {
		skus = append(skus, row.SKU)
	}
	slices.Sort(skus)
	return skus
}

func TestAnAdminExportsFilteredPaidOrdersAsUTF8BOMCSV(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	as := c.ActingAs(&boss)
	ctx := c.Context()

	loc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatal(err)
	}
	lan := models.Customer{Name: "Lê Thị Lan", Email: "lan@example.vn", Tier: "vip"}
	minh := models.Customer{Name: "Trần Minh", Email: "minh@example.vn", Tier: "regular"}
	for _, cust := range []*models.Customer{&lan, &minh} {
		if err := model.Create(ctx, cust); err != nil {
			t.Fatal(err)
		}
	}
	placedPaid := time.Date(2026, 12, 10, 9, 15, 0, 0, loc)
	placedNew := time.Date(2026, 12, 11, 14, 0, 0, 0, loc)
	for _, ord := range []*models.Order{
		{Code: "DH-PAID-01", CustomerID: &lan.ID, ItemsCount: 2, Total: 450_000, Status: models.OrderStatusPaid, PlacedAt: placedPaid},
		{Code: "DH-NEW-02", CustomerID: &minh.ID, ItemsCount: 1, Total: 120_000, Status: models.OrderStatusNew, PlacedAt: placedNew},
		{Code: "DH-CANCEL-03", CustomerID: nil, ItemsCount: 3, Total: 890_000, Status: models.OrderStatusCancel, PlacedAt: placedNew},
	} {
		if err := model.Create(ctx, ord); err != nil {
			t.Fatal(err)
		}
	}

	res := as.Get("/admin/_export/orders?filter[status]=paid").
		AssertOK().
		AssertHeader("Content-Type", "text/csv; charset=utf-8").
		AssertDownload("don-hang.csv")
	assertSecurityHeaders(t, res)

	if !strings.HasPrefix(res.Body, "\ufeff") {
		t.Fatalf("export missing UTF-8 BOM: %q", res.Body)
	}
	lines := strings.Split(strings.TrimPrefix(res.Body, "\ufeff"), "\r\n")
	if want := "Đơn,Khách hàng,Số món,Tổng,Trạng thái,Lúc đặt,Ghi chú"; lines[0] != want {
		t.Fatalf("header = %q, want %q", lines[0], want)
	}
	if len(lines) != 3 {
		t.Fatalf("expected header + 1 paid order + trailing CRLF, got %d lines: %q", len(lines), lines)
	}
	if !strings.HasPrefix(lines[1], "DH-PAID-01,Lê Thị Lan,2,450000,Đã thanh toán,") {
		t.Fatalf("paid order line = %q", lines[1])
	}
	if strings.Contains(res.Body, "DH-NEW-02") || strings.Contains(res.Body, "DH-CANCEL-03") {
		t.Fatalf("unpaid orders leaked into filtered export: %q", res.Body)
	}

	// Customers and products also expose their configured CSV filenames.
	as.Get("/admin/_export/customers").
		AssertOK().
		AssertHeader("Content-Type", "text/csv; charset=utf-8").
		AssertDownload("khach-hang.csv")
	as.Get("/admin/_export/products").
		AssertOK().
		AssertHeader("Content-Type", "text/csv; charset=utf-8").
		AssertDownload("san-pham.csv")
}

func TestAnAdminDownloadsTheProductImportTemplate(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	as := c.ActingAs(&boss)

	res := as.Get("/admin/_import/products/template").
		AssertOK().
		AssertHeader("Content-Type", "text/csv; charset=utf-8")
	assertSecurityHeaders(t, res)
	if want := "\ufeffTên,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n"; res.Body != want {
		t.Fatalf("template = %q, want %q", res.Body, want)
	}
}

func TestAnAdminImportsProductsAtomicallyWithRowErrorsThenSucceeds(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	as := c.ActingAs(&boss)
	cakes := category(t, c, "Bánh kem", "banh-kem")

	badCSV := fmt.Sprintf(
		"\ufeffTên,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n"+
			"Bánh kem dâu,CSV-01,%d,320000,15\r\n"+
			",CSV-02,%d,180000,8\r\n"+
			"Bánh su kem,CSV-03,%d,95000,\r\n",
		cakes.ID, cakes.ID, cakes.ID,
	)
	failed := as.WithHeader("Accept", "application/json").
		Upload("/admin/_import/products", nil, webtest.File{Field: "file", Name: "san-pham.csv", Content: []byte(badCSV)}).
		AssertUnprocessable()
	assertSchema(t, "CsvImportFailed", failed)
	assertSecurityHeaders(t, failed)
	failed.AssertJSONPath("total_errors", 1).
		AssertJSONPath("row_errors.0.line", 3)
	if !strings.Contains(failed.Body, `"name"`) {
		t.Fatalf("expected name error in row_errors: %s", failed.Body)
	}
	if got := productSKUs(t, c); len(got) != 0 {
		t.Fatalf("rolled back import still left products: %v", got)
	}

	goodCSV := fmt.Sprintf(
		"\ufeffTên,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n"+
			"Bánh kem dâu,CSV-01,%d,320000,15\r\n"+
			"Bánh bông lan cam,CSV-02,%d,180000,8\r\n"+
			"Bánh su kem,CSV-03,%d,95000,\r\n",
		cakes.ID, cakes.ID, cakes.ID,
	)
	done := as.WithHeader("Accept", "application/json").
		Upload("/admin/_import/products", nil, webtest.File{Field: "file", Name: "san-pham.csv", Content: []byte(goodCSV)}).
		AssertOK()
	assertSchema(t, "CsvImportResult", done)
	assertSecurityHeaders(t, done)
	done.AssertJSONPath("imported", 3).
		AssertJSONPath("notification.status", "success").
		AssertJSONPath("notification.title", "Đã nhập 3 sản phẩm")

	if got := productSKUs(t, c); !slices.Equal(got, []string{"CSV-01", "CSV-02", "CSV-03"}) {
		t.Fatalf("skus = %v, want [CSV-01 CSV-02 CSV-03]", got)
	}
	third, err := model.Query[models.Product]().WhereEq("sku", "CSV-03").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	if third.Name != "Bánh su kem" || third.Price != 95_000 || third.CategoryID != cakes.ID {
		t.Fatalf("third product = %+v", third)
	}
}

func TestANonAdminIsForbiddenFromCSVEndpoints(t *testing.T) {
	c := tests.New(t)
	user := shopper(c)
	as := c.ActingAs(&user)

	for _, path := range []string{
		"/admin/_export/orders",
		"/admin/_export/customers",
		"/admin/_export/products",
		"/admin/_import/products/template",
	} {
		res := as.GetJSON(path).AssertForbidden()
		assertSchema(t, "Error", res)
		assertSecurityHeaders(t, res)
	}

	res := as.WithHeader("Accept", "application/json").
		Upload("/admin/_import/products", nil, webtest.File{Field: "file", Name: "san-pham.csv", Content: []byte("name\nA\n")}).
		AssertForbidden()
	assertSchema(t, "Error", res)
	assertSecurityHeaders(t, res)
}
