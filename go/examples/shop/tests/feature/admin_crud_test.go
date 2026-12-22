package feature_test

import (
	json "encoding/json/v2"
	"fmt"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/factory"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/internal/schematest"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/database/factories"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func crudAdmin(t testing.TB, client *laraveltest.Client) *models.User {
	t.Helper()
	u := client.Create(factories.User.State(func(_ *factory.Faker, u *models.User) {
		u.IsAdmin = true
	}))
	return &u
}

func crudDecodeJSON(t testing.TB, body string, dst any) {
	t.Helper()
	if err := json.Unmarshal([]byte(body), dst, json.RejectUnknownMembers(false)); err != nil {
		t.Fatalf("unmarshal response: %v\nbody: %s", err, body)
	}
}

func crudAssertValidationField(t testing.TB, body, field string) {
	t.Helper()
	schematest.Assert(t, "ValidationError", []byte(body))
	var payload struct {
		Errors map[string][]string `json:"errors"`
	}
	crudDecodeJSON(t, body, &payload)
	if len(payload.Errors[field]) == 0 {
		t.Errorf("expected validation error on %q, got %v", field, payload.Errors)
	}
}

func crudAssertValidationMessage(t testing.TB, body, field, want string) {
	t.Helper()
	schematest.Assert(t, "ValidationError", []byte(body))
	var payload struct {
		Errors map[string][]string `json:"errors"`
	}
	crudDecodeJSON(t, body, &payload)
	if got := payload.Errors[field]; len(got) == 0 || got[0] != want {
		t.Errorf("errors[%q] = %v, want [%q]", field, got, want)
	}
}

func TestAdminReadsSeededRowsSchemasAndOptions(t *testing.T) {
	client := tests.New(t)
	client.Seed("database")
	admin := client.ActingAs(crudAdmin(t, client))

	waitingOrders, err := model.Query[models.Order]().WhereEq("status", models.OrderStatusNew).Count(client.Context())
	if err != nil {
		t.Fatal(err)
	}

	// Dashboard schema carries the navigation badge for waiting orders.
	dashRes := admin.Get("/admin/_schema?page=").AssertOK()
	schematest.Assert(t, "Page", []byte(dashRes.Body))
	var dash tinoschema.Page
	crudDecodeJSON(t, dashRes.Body, &dash)
	foundBadge := false
	for _, group := range dash.Navigation {
		for _, item := range group.Items {
			if item.Page == "orders" {
				foundBadge = true
				if item.Badge == nil || *item.Badge != waitingOrders {
					t.Errorf("orders navigation badge = %v, want %d", item.Badge, waitingOrders)
				}
			}
		}
	}
	if !foundBadge {
		t.Error("orders navigation item not found in dashboard schema")
	}

	// List and create schemas for all four resources.
	for _, slug := range []string{"products", "categories", "customers", "orders"} {
		listSchema := admin.Get("/admin/_schema?page=" + slug).AssertOK()
		schematest.Assert(t, "Page", []byte(listSchema.Body))
		createSchema := admin.Get("/admin/_schema?page=" + slug + "/create").AssertOK()
		schematest.Assert(t, "Page", []byte(createSchema.Body))
	}

	// Seeded rows counts match fixed seeder totals.
	wantTotals := map[string]int{
		"products":   60,
		"categories": 6,
		"customers":  150,
		"orders":     300,
	}
	for slug, wantTotal := range wantTotals {
		res := admin.Get("/admin/_rows/" + slug).AssertOK()
		schematest.Assert(t, "Rows", []byte(res.Body))
		var page struct {
			Total int `json:"total"`
		}
		crudDecodeJSON(t, res.Body, &page)
		if page.Total != wantTotal {
			t.Errorf("_rows/%s total = %d, want %d", slug, page.Total, wantTotal)
		}
	}

	// Relationship options endpoints.
	for _, path := range []string{
		"/admin/_options/products/category_id",
		"/admin/_options/orders/customer_id",
	} {
		res := admin.Get(path).AssertOK()
		schematest.Assert(t, "Options", []byte(res.Body))
	}

	// Product filters on seeded data: hidden products = 3, accentless search matches seeded cake.
	hiddenRes := admin.Get("/admin/_rows/products?filter[is_visible]=false").AssertOK()
	schematest.Assert(t, "Rows", []byte(hiddenRes.Body))
	var hiddenPage struct {
		Total int `json:"total"`
	}
	crudDecodeJSON(t, hiddenRes.Body, &hiddenPage)
	if hiddenPage.Total != 3 {
		t.Errorf("hidden products total = %d, want 3", hiddenPage.Total)
	}
}

// docs:start products-test

func TestAdminManagesProducts(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()
	admin := client.ActingAs(crudAdmin(t, client))

	cakes := models.Category{Name: "Bánh kem", Slug: "banh-kem"}
	breads := models.Category{Name: "Bánh mì", Slug: "banh-mi"}
	if err := model.Create(ctx, &cakes); err != nil {
		t.Fatal(err)
	}
	if err := model.Create(ctx, &breads); err != nil {
		t.Fatal(err)
	}
	existing := models.Product{
		CategoryID: cakes.ID,
		Name:       "Bánh kem dâu",
		SKU:        "BK-0142",
		Price:      390_000,
		Stock:      10,
		IsVisible:  true,
	}
	garlicBread := models.Product{
		CategoryID: breads.ID,
		Name:       "Bánh mì bơ tỏi",
		SKU:        "BM-0031",
		Price:      45_000,
		Stock:      10,
		IsVisible:  true,
	}
	if err := model.Create(ctx, &existing); err != nil {
		t.Fatal(err)
	}
	if err := model.Create(ctx, &garlicBread); err != nil {
		t.Fatal(err)
	}

	// Search by SKU and filter by category.
	found := admin.Get("/admin/_rows/products?q=bm-0031").AssertOK()
	schematest.Assert(t, "Rows", []byte(found.Body))
	var foundPage struct {
		Total int              `json:"total"`
		Data  []map[string]any `json:"data"`
	}
	crudDecodeJSON(t, found.Body, &foundPage)
	if foundPage.Total != 1 || foundPage.Data[0]["name"] != "Bánh mì bơ tỏi" {
		t.Fatalf("SKU search got %+v", foundPage)
	}

	filtered := admin.Get(fmt.Sprintf("/admin/_rows/products?filter[category_id]=%d", cakes.ID)).AssertOK()
	schematest.Assert(t, "Rows", []byte(filtered.Body))
	var filteredPage struct {
		Total int `json:"total"`
	}
	crudDecodeJSON(t, filtered.Body, &filteredPage)
	if filteredPage.Total != 1 {
		t.Errorf("category filter total = %d, want 1", filteredPage.Total)
	}

	// Validation: missing required fields, duplicate SKU, negative price.
	missing := admin.PostJSON("/admin/_records/products", map[string]any{}).AssertStatus(422)
	crudAssertValidationField(t, missing.Body, "name")
	crudAssertValidationField(t, missing.Body, "sku")
	crudAssertValidationField(t, missing.Body, "price")
	crudAssertValidationField(t, missing.Body, "category_id")

	taken := admin.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh mới",
		"sku":         "BK-0142",
		"price":       100_000,
		"category_id": cakes.ID,
	}).AssertStatus(422)
	crudAssertValidationMessage(t, taken.Body, "sku", "SKU đã có, hãy dùng giá trị khác.")

	negative := admin.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh lỗi",
		"sku":         "BK-0999",
		"price":       -1,
		"category_id": cakes.ID,
	}).AssertStatus(422)
	crudAssertValidationField(t, negative.Body, "price")

	// Create leaving stock and is_visible out applies defaults (0, true).
	created := admin.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Tiramisu hộp",
		"sku":         "BK-0188",
		"price":       120_000,
		"category_id": strconv.FormatInt(cakes.ID, 10),
	}).AssertStatus(201)
	schematest.Assert(t, "Saved", []byte(created.Body))
	var saved tinoschema.Saved
	crudDecodeJSON(t, created.Body, &saved)

	tiramisu, err := model.Query[models.Product]().WhereEq("sku", "BK-0188").First(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if tiramisu.Stock != 0 || !tiramisu.IsVisible {
		t.Errorf("created product defaults: stock=%d is_visible=%v, want 0 and true", tiramisu.Stock, tiramisu.IsVisible)
	}

	path := fmt.Sprintf("/admin/_records/products/%s", saved.Key)
	gotRecord := admin.Get(path).AssertOK()
	schematest.Assert(t, "Record", []byte(gotRecord.Body))
	var rec tinoschema.Record
	crudDecodeJSON(t, gotRecord.Body, &rec)
	if rec.Labels["category_id"] != "Bánh kem" {
		t.Errorf("record category_id label = %q, want %q", rec.Labels["category_id"], "Bánh kem")
	}

	// Partial update changes only sent fields and keeps unsent ones.
	patched := admin.PatchJSON(path, map[string]any{
		"price":      125_000,
		"is_visible": false,
	}).AssertOK()
	schematest.Assert(t, "Saved", []byte(patched.Body))

	reloaded, err := model.Find[models.Product](ctx, tiramisu.ID)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Price != 125_000 || reloaded.IsVisible || reloaded.Name != "Tiramisu hộp" || reloaded.SKU != "BK-0188" {
		t.Errorf("after partial patch: %+v", reloaded)
	}

	// Updating with the record's own SKU succeeds; another product's SKU fails 422.
	ownSKU := admin.PatchJSON(path, map[string]any{"sku": "BK-0188"}).AssertOK()
	schematest.Assert(t, "Saved", []byte(ownSKU.Body))

	dupSKU := admin.PatchJSON(path, map[string]any{"sku": "BK-0142"}).AssertStatus(422)
	crudAssertValidationField(t, dupSKU.Body, "sku")

	// Delete moves the record to the trash; force delete then removes it for good.
	admin.DeleteJSON(path).AssertNoContent()
	trashed, err := model.Find[models.Product](ctx, tiramisu.ID)
	if err != nil || trashed.DeletedAt == nil {
		t.Errorf("deleted product = %+v, err = %v, want it in the trash", trashed, err)
	}
	key := map[string]any{"key": strconv.FormatInt(tiramisu.ID, 10)}
	admin.PostJSON("/admin/_action/products/force_delete", key).AssertOK()
	if _, err := model.Find[models.Product](ctx, tiramisu.ID); !db.IsNotFound(err) {
		t.Errorf("force-deleted product lookup err = %v, want not found", err)
	}
}

// docs:end

func TestAdminManagesCategories(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()
	admin := client.ActingAs(crudAdmin(t, client))

	cakes := models.Category{Name: "Bánh kem", Slug: "banh-kem"}
	if err := model.Create(ctx, &cakes); err != nil {
		t.Fatal(err)
	}
	cake := models.Product{
		CategoryID: cakes.ID,
		Name:       "Bánh kem dâu",
		SKU:        "BK-0142",
		Price:      390_000,
		Stock:      10,
		IsVisible:  true,
	}
	if err := model.Create(ctx, &cake); err != nil {
		t.Fatal(err)
	}

	rowsRes := admin.Get("/admin/_rows/categories").AssertOK()
	schematest.Assert(t, "Rows", []byte(rowsRes.Body))

	// Missing required fields and non-ASCII/uppercase slug are refused with 422.
	missing := admin.PostJSON("/admin/_records/categories", map[string]any{}).AssertStatus(422)
	crudAssertValidationField(t, missing.Body, "name")
	crudAssertValidationField(t, missing.Body, "slug")

	badSlug := admin.PostJSON("/admin/_records/categories", map[string]any{
		"name": "Đồ uống",
		"slug": "Đồ uống",
	}).AssertStatus(422)
	crudAssertValidationField(t, badSlug.Body, "slug")

	upperSlug := admin.PostJSON("/admin/_records/categories", map[string]any{
		"name": "Đồ uống",
		"slug": "Do-Uong",
	}).AssertStatus(422)
	crudAssertValidationField(t, upperSlug.Body, "slug")

	// Create an empty category.
	created := admin.PostJSON("/admin/_records/categories", map[string]any{
		"name": "Theo mùa",
		"slug": "theo-mua",
	}).AssertStatus(201)
	schematest.Assert(t, "Saved", []byte(created.Body))
	var saved tinoschema.Saved
	crudDecodeJSON(t, created.Body, &saved)

	// Duplicate slug fails 422.
	dup := admin.PostJSON("/admin/_records/categories", map[string]any{
		"name": "Trùng đường dẫn",
		"slug": "theo-mua",
	}).AssertStatus(422)
	crudAssertValidationField(t, dup.Body, "slug")

	// GET record and partial PATCH keeping unsent slug.
	emptyPath := fmt.Sprintf("/admin/_records/categories/%s", saved.Key)
	recRes := admin.Get(emptyPath).AssertOK()
	schematest.Assert(t, "Record", []byte(recRes.Body))

	patchRes := admin.PatchJSON(emptyPath, map[string]any{"name": "Bánh theo mùa"}).AssertOK()
	schematest.Assert(t, "Saved", []byte(patchRes.Body))

	emptyID, err := strconv.ParseInt(saved.Key, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	reloaded, err := model.Find[models.Category](ctx, emptyID)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Name != "Bánh theo mùa" || reloaded.Slug != "theo-mua" {
		t.Errorf("after partial patch: %+v", reloaded)
	}

	// Updating with own slug passes; another category's slug fails 422.
	ownSlug := admin.PatchJSON(emptyPath, map[string]any{"slug": "theo-mua"}).AssertOK()
	schematest.Assert(t, "Saved", []byte(ownSlug.Body))
	otherSlug := admin.PatchJSON(emptyPath, map[string]any{"slug": "banh-kem"}).AssertStatus(422)
	crudAssertValidationField(t, otherSlug.Body, "slug")

	// Deleting a category that still has products returns 409 and keeps the category.
	refused := admin.DeleteJSON(fmt.Sprintf("/admin/_records/categories/%d", cakes.ID)).AssertStatus(409)
	schematest.Assert(t, "Error", []byte(refused.Body))
	var errBody struct {
		Message string `json:"message"`
	}
	crudDecodeJSON(t, refused.Body, &errBody)
	if !strings.Contains(errBody.Message, "còn 1 sản phẩm") {
		t.Errorf("409 message = %q, want substring %q", errBody.Message, "còn 1 sản phẩm")
	}
	if _, err := model.Find[models.Category](ctx, cakes.ID); err != nil {
		t.Errorf("category with products should remain in DB: %v", err)
	}

	// Deleting an empty category returns 204.
	admin.DeleteJSON(emptyPath).AssertNoContent()
	if _, err := model.Find[models.Category](ctx, emptyID); !db.IsNotFound(err) {
		t.Errorf("deleted category lookup err = %v, want not found", err)
	}
}

func TestAdminManagesCustomers(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()
	admin := client.ActingAs(crudAdmin(t, client))

	existing := client.Create(factories.Customer)

	rowsRes := admin.Get("/admin/_rows/customers").AssertOK()
	schematest.Assert(t, "Rows", []byte(rowsRes.Body))

	// Validation: missing required, invalid email, invalid tier, duplicate email.
	missing := admin.PostJSON("/admin/_records/customers", map[string]any{}).AssertStatus(422)
	crudAssertValidationField(t, missing.Body, "name")
	crudAssertValidationField(t, missing.Body, "email")
	crudAssertValidationField(t, missing.Body, "tier")

	badInput := admin.PostJSON("/admin/_records/customers", map[string]any{
		"name":  "Khách lỗi",
		"email": "not-an-email",
		"tier":  "gold",
	}).AssertStatus(422)
	crudAssertValidationField(t, badInput.Body, "email")
	crudAssertValidationField(t, badInput.Body, "tier")

	dupEmail := admin.PostJSON("/admin/_records/customers", map[string]any{
		"name":  "Trùng email",
		"email": existing.Email,
		"tier":  "regular",
	}).AssertStatus(422)
	crudAssertValidationField(t, dupEmail.Body, "email")

	// Create valid customer with formatted VN phone, tax_code, and id_card.
	created := admin.PostJSON("/admin/_records/customers", map[string]any{
		"name":     "Lê Minh Anh",
		"email":    "le.minh.anh@example.vn",
		"phone":    "+84 90 123 4567",
		"tax_code": "0100109106",
		"id_card":  "079 201 001234",
		"tier":     "vip",
	}).AssertStatus(201)
	schematest.Assert(t, "Saved", []byte(created.Body))
	var saved tinoschema.Saved
	crudDecodeJSON(t, created.Body, &saved)

	maskedRows := admin.Get("/admin/_rows/customers?q=L%C3%AA+Minh+Anh").AssertOK()
	if !strings.Contains(maskedRows.Body, "090***4567") || !strings.Contains(maskedRows.Body, "********1234") {
		t.Errorf("expected masked phone and id_card in _rows, got: %s", maskedRows.Body)
	}
	if strings.Contains(maskedRows.Body, "0901234567") || strings.Contains(maskedRows.Body, "079201001234") {
		t.Errorf("raw phone or id_card leaked in _rows: %s", maskedRows.Body)
	}

	path := fmt.Sprintf("/admin/_records/customers/%s", saved.Key)
	recRes := admin.Get(path).AssertOK()
	schematest.Assert(t, "Record", []byte(recRes.Body))

	// Partial PATCH updates tier and keeps normalized name, email, phone, tax_code, id_card.
	patchRes := admin.PatchJSON(path, map[string]any{"tier": "new"}).AssertOK()
	schematest.Assert(t, "Saved", []byte(patchRes.Body))

	id, err := strconv.ParseInt(saved.Key, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	reloaded, err := model.Find[models.Customer](ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Tier != "new" || reloaded.Name != "Lê Minh Anh" || reloaded.Email != "le.minh.anh@example.vn" ||
		reloaded.Phone == nil || *reloaded.Phone != "0901234567" ||
		reloaded.TaxCode == nil || *reloaded.TaxCode != "0100109106" ||
		reloaded.IDCard == nil || *reloaded.IDCard != "079201001234" {
		t.Errorf("after partial patch: %+v", reloaded)
	}

	// Updating with own email passes; another customer's email fails 422.
	ownEmail := admin.PatchJSON(path, map[string]any{"email": "le.minh.anh@example.vn"}).AssertOK()
	schematest.Assert(t, "Saved", []byte(ownEmail.Body))
	takenEmail := admin.PatchJSON(path, map[string]any{"email": existing.Email}).AssertStatus(422)
	crudAssertValidationField(t, takenEmail.Body, "email")

	// Delete removes the customer.
	admin.DeleteJSON(path).AssertNoContent()
	if _, err := model.Find[models.Customer](ctx, id); !db.IsNotFound(err) {
		t.Errorf("deleted customer lookup err = %v, want not found", err)
	}
}

func TestAdminManagesOrders(t *testing.T) {
	client := tests.New(t)
	ctx := client.Context()
	admin := client.ActingAs(crudAdmin(t, client))

	customer := client.Create(factories.Customer)
	existing := client.Create(factories.Order)

	rowsRes := admin.Get("/admin/_rows/orders").AssertOK()
	schematest.Assert(t, "Rows", []byte(rowsRes.Body))

	// Validation: missing required, invalid status, items_count < 1, total < 0, duplicate code.
	missing := admin.PostJSON("/admin/_records/orders", map[string]any{}).AssertStatus(422)
	crudAssertValidationField(t, missing.Body, "code")
	crudAssertValidationField(t, missing.Body, "items_count")
	crudAssertValidationField(t, missing.Body, "total")
	crudAssertValidationField(t, missing.Body, "status")
	crudAssertValidationField(t, missing.Body, "placed_at")

	placedAt := time.Date(2026, 12, 14, 9, 30, 0, 0, time.UTC).Format(time.RFC3339)

	badValues := admin.PostJSON("/admin/_records/orders", map[string]any{
		"code":        "ORD-BAD-01",
		"customer_id": strconv.FormatInt(customer.ID, 10),
		"items_count": 0,
		"total":       -100,
		"status":      "unknown",
		"placed_at":   placedAt,
	}).AssertStatus(422)
	crudAssertValidationField(t, badValues.Body, "items_count")
	crudAssertValidationField(t, badValues.Body, "total")
	crudAssertValidationField(t, badValues.Body, "status")

	dupCode := admin.PostJSON("/admin/_records/orders", map[string]any{
		"code":        existing.Code,
		"customer_id": strconv.FormatInt(customer.ID, 10),
		"items_count": 2,
		"total":       250_000,
		"status":      "new",
		"placed_at":   placedAt,
	}).AssertStatus(422)
	crudAssertValidationField(t, dupCode.Body, "code")

	// Create valid customer order (string foreign key as sent by select input).
	created := admin.PostJSON("/admin/_records/orders", map[string]any{
		"code":        "ORD-NEW-01",
		"customer_id": strconv.FormatInt(customer.ID, 10),
		"items_count": 3,
		"total":       450_000,
		"status":      "new",
		"placed_at":   placedAt,
	}).AssertStatus(201)
	schematest.Assert(t, "Saved", []byte(created.Body))
	var saved tinoschema.Saved
	crudDecodeJSON(t, created.Body, &saved)

	// Create valid guest order (null customer_id).
	guestCreated := admin.PostJSON("/admin/_records/orders", map[string]any{
		"code":        "ORD-GUEST-01",
		"customer_id": nil,
		"items_count": 1,
		"total":       85_000,
		"status":      "paid",
		"placed_at":   placedAt,
	}).AssertStatus(201)
	schematest.Assert(t, "Saved", []byte(guestCreated.Body))
	var guestSaved tinoschema.Saved
	crudDecodeJSON(t, guestCreated.Body, &guestSaved)
	guestID, err := strconv.ParseInt(guestSaved.Key, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	guestOrder, err := model.Find[models.Order](ctx, guestID)
	if err != nil {
		t.Fatal(err)
	}
	if guestOrder.CustomerID != nil {
		t.Errorf("guest order customer_id = %v, want nil", *guestOrder.CustomerID)
	}

	// GET record includes customer label.
	path := fmt.Sprintf("/admin/_records/orders/%s", saved.Key)
	recRes := admin.Get(path).AssertOK()
	schematest.Assert(t, "Record", []byte(recRes.Body))
	var rec tinoschema.Record
	crudDecodeJSON(t, recRes.Body, &rec)
	if rec.Labels["customer_id"] != customer.Name {
		t.Errorf("order customer_id label = %q, want %q", rec.Labels["customer_id"], customer.Name)
	}

	// Partial PATCH updates status and keeps unsent fields.
	patchRes := admin.PatchJSON(path, map[string]any{"status": "ship"}).AssertOK()
	schematest.Assert(t, "Saved", []byte(patchRes.Body))

	id, err := strconv.ParseInt(saved.Key, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	reloaded, err := model.Find[models.Order](ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Status != models.OrderStatusShip || reloaded.Code != "ORD-NEW-01" ||
		reloaded.CustomerID == nil || *reloaded.CustomerID != customer.ID ||
		reloaded.ItemsCount != 3 || reloaded.Total != 450_000 {
		t.Errorf("after partial patch: %+v", reloaded)
	}

	// Updating with own code passes; another order's code fails 422; clearing customer_id to null works.
	ownCode := admin.PatchJSON(path, map[string]any{"code": "ORD-NEW-01"}).AssertOK()
	schematest.Assert(t, "Saved", []byte(ownCode.Body))
	takenCode := admin.PatchJSON(path, map[string]any{"code": existing.Code}).AssertStatus(422)
	crudAssertValidationField(t, takenCode.Body, "code")

	clearCustomer := admin.PatchJSON(path, map[string]any{"customer_id": nil}).AssertOK()
	schematest.Assert(t, "Saved", []byte(clearCustomer.Body))
	cleared, err := model.Find[models.Order](ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if cleared.CustomerID != nil {
		t.Errorf("after clearing customer_id: got %v, want nil", *cleared.CustomerID)
	}

	// Delete removes the order.
	admin.DeleteJSON(path).AssertNoContent()
	if _, err := model.Find[models.Order](ctx, id); !db.IsNotFound(err) {
		t.Errorf("deleted order lookup err = %v, want not found", err)
	}
}

func TestAdminProductMultiFieldsAndCustomerRadioCards(t *testing.T) {
	client := tests.New(t)
	admin := client.ActingAs(crudAdmin(t, client))
	cat := category(t, client, "Bánh kem", "banh-kem")

	// Schemas pass v1.3 JSON Schema: products uses 2 tabs + 3-col fieldset and exposes all multi-value fields.
	prodSchema := admin.Get("/admin/_schema?page=products/create").AssertOK()
	schematest.Assert(t, "Page", []byte(prodSchema.Body))
	for _, want := range []string{
		`"sections":[]`,
		`"tabs":[`,
		`"type":"fieldset"`,
		`"Giá & Tồn kho"`,
		`"type":"tags"`,
		`"type":"multi_select"`,
		`"type":"checkbox_list"`,
	} {
		if !strings.Contains(prodSchema.Body, want) {
			t.Errorf("products create schema missing %s", want)
		}
	}
	custSchema := admin.Get("/admin/_schema?page=customers/create").AssertOK()
	schematest.Assert(t, "Page", []byte(custSchema.Body))
	if !strings.Contains(custSchema.Body, `"type":"radio"`) || !strings.Contains(custSchema.Body, `"cards":true`) {
		t.Errorf("customers create schema missing radio cards: %s", custSchema.Body)
	}

	// Create product with array fields, read back via GET _records.
	createRes := admin.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh kem dâu đặc biệt",
		"sku":         "BK-ARR-GO-1",
		"price":       390_000,
		"category_id": cat.ID,
		"options":     []string{"Ghi chữ", "Hộp quà"},
		"allergens":   []string{"milk", "egg"},
		"channels":    []string{"web", "pos"},
	}).AssertStatus(201)
	var saved tinoschema.Saved
	crudDecodeJSON(t, createRes.Body, &saved)
	path := fmt.Sprintf("/admin/_records/products/%s", saved.Key)

	recRes := admin.Get(path).AssertOK()
	schematest.Assert(t, "Record", []byte(recRes.Body))
	var rec tinoschema.Record
	crudDecodeJSON(t, recRes.Body, &rec)
	if got, ok := rec.Data["options"].AsStrings(); !ok || strings.Join(got, ",") != "Ghi chữ,Hộp quà" {
		t.Errorf("options = %v (%v), want [Ghi chữ Hộp quà]", got, ok)
	}
	if got, ok := rec.Data["allergens"].AsStrings(); !ok || strings.Join(got, ",") != "milk,egg" {
		t.Errorf("allergens = %v (%v), want [milk egg]", got, ok)
	}
	if got, ok := rec.Data["channels"].AsStrings(); !ok || strings.Join(got, ",") != "web,pos" {
		t.Errorf("channels = %v (%v), want [web pos]", got, ok)
	}

	// PATCH omitting array fields preserves them (Sometimes).
	admin.PatchJSON(path, map[string]any{"price": 410_000}).AssertOK()
	keptRes := admin.Get(path).AssertOK()
	var kept tinoschema.Record
	crudDecodeJSON(t, keptRes.Body, &kept)
	if got, _ := kept.Data["options"].AsStrings(); strings.Join(got, ",") != "Ghi chữ,Hộp quà" {
		t.Errorf("options after price-only patch = %v", got)
	}

	// PATCH updating options persists all 3 tags.
	admin.PatchJSON(path, map[string]any{"options": []string{"Ghi chữ", "Hộp quà", "Đá khô"}}).AssertOK()
	updatedRes := admin.Get(path).AssertOK()
	var updated tinoschema.Record
	crudDecodeJSON(t, updatedRes.Body, &updated)
	if got, _ := updated.Data["options"].AsStrings(); strings.Join(got, ",") != "Ghi chữ,Hộp quà,Đá khô" {
		t.Errorf("options after update = %v", got)
	}

	// Validation: max_items(6) and max_tag_length(32).
	tooMany := admin.PatchJSON(path, map[string]any{"options": []string{"1", "2", "3", "4", "5", "6", "7"}}).AssertStatus(422)
	crudAssertValidationField(t, tooMany.Body, "options")
	tooLong := admin.PatchJSON(path, map[string]any{"options": []string{strings.Repeat("a", 33)}}).AssertStatus(422)
	schematest.Assert(t, "ValidationError", []byte(tooLong.Body))
	if !strings.Contains(tooLong.Body, `"options`) {
		t.Errorf("expected options validation error, got %s", tooLong.Body)
	}
}
