package tinoleaf_test

import (
	json "encoding/json/v2"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/model"

	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func jsonUnmarshal(body string, v any) error {
	return json.Unmarshal([]byte(body), v, json.RejectUnknownMembers(false))
}

func TestRecordShowsOnlyFormFields(t *testing.T) {
	c, a := shop(t)
	res := a.Get("/admin/_records/products/1").AssertOK()
	assertSchema(t, "Record", res.Body)
	sameJSON(t, []byte(res.Body), []byte(`{"key":"1","data":{"name":"Bánh kem dâu 20 cm","category_id":"1","price":390000},
		"labels":{"category_id":"Bánh kem"},"can":{"update":false,"delete":false}}`))
	// Category 3 is outside the category resource's Query: no label.
	res = a.Get("/admin/_records/products/4").AssertOK()
	if strings.Contains(res.Body, "labels") {
		t.Errorf("label of a hidden category: %s", res.Body)
	}
	a.Get("/admin/_records/products/01").AssertNotFound()
	a.Get("/admin/_records/products/5").AssertNotFound() // outside Query
	a.Get("/admin/_records/products/99").AssertNotFound()
	a.Get("/admin/_records/categories/2").AssertForbidden() // CanView refuses
	// Without CanViewAny, nothing tells which keys exist.
	clerk := c.ActingAs(makeUser(t, c, "clerk@example.vn", false, false))
	clerk.Get("/admin/_records/products/1").AssertForbidden()
	clerk.Get("/admin/_records/products/99").AssertForbidden()
}

func TestCreateChecksPermissionThenInputThenScope(t *testing.T) {
	c, a := shop(t)
	clerk := c.ActingAs(makeUser(t, c, "clerk@example.vn", false, false))
	// 403 before 422: a user who may not create learns nothing from validation.
	clerk.PostJSON("/admin/_records/products", map[string]any{}).AssertForbidden()

	res := a.PostJSON("/admin/_records/products", map[string]any{"price": 1}).AssertStatus(422)
	assertSchema(t, "ValidationError", res.Body)

	// A category outside the related resource's Query is not a choice.
	res = a.PostJSON("/admin/_records/products", map[string]any{"name": "Bánh quy", "category_id": "3"}).AssertStatus(422)
	if !strings.Contains(res.Body, `"category_id"`) || !strings.Contains(res.Body, "Lựa chọn này không có trong danh sách.") {
		t.Errorf("relation scope: %s", res.Body)
	}

	res = a.PostJSON("/admin/_records/products", map[string]any{"name": "Bánh quy", "category_id": "2", "price": 25000}).AssertStatus(201)
	assertSchema(t, "Saved", res.Body)
	sameJSON(t, []byte(res.Body), []byte(`{"key":"6"}`))

	// A record written outside Query(user) is rolled back.
	a.PostJSON("/admin/_records/products", map[string]any{"name": "Ẩn đi", "category_id": "1"}).AssertForbidden()
	if n, err := model.Query[Product]().Count(c.Context()); err != nil || n != 6 {
		t.Errorf("products after rollback: %d %v", n, err)
	}
}

func TestUpdateChecksTheRecordThenPermission(t *testing.T) {
	c, a := shop(t)
	a.PatchJSON("/admin/_records/products/5", map[string]any{"name": "x"}).AssertNotFound()
	// CanUpdate refuses product 1 (price 390000): 403 before validation.
	a.PatchJSON("/admin/_records/products/1", map[string]any{"name": ""}).AssertForbidden()

	res := a.PatchJSON("/admin/_records/products/2", map[string]any{"name": ""}).AssertStatus(422)
	assertSchema(t, "ValidationError", res.Body)
	a.PatchJSON("/admin/_records/products/2", map[string]any{"category_id": "3"}).AssertStatus(422)

	// Fields left out keep their value.
	res = a.PatchJSON("/admin/_records/products/2", map[string]any{"price": 36000}).AssertOK()
	sameJSON(t, []byte(res.Body), []byte(`{"key":"2"}`))
	p, err := model.Query[Product]().Find(c.Context(), int64(2))
	if err != nil || p.Name != "Bánh mì bơ tỏi" || p.Price != 36000 || p.CategoryID != 2 {
		t.Errorf("after update %+v %v", p, err)
	}

	// An update that moves the record out of Query(user) is rolled back.
	a.PatchJSON("/admin/_records/products/2", map[string]any{"name": "Ẩn đi"}).AssertForbidden()
	if p, _ := model.Query[Product]().Find(c.Context(), int64(2)); p.Name != "Bánh mì bơ tỏi" {
		t.Errorf("rename kept: %q", p.Name)
	}
}

func TestDeleteAndBulkDelete(t *testing.T) {
	c, a := shop(t)
	a.DeleteJSON("/admin/_records/products/1").AssertForbidden() // visible: CanDelete refuses
	a.DeleteJSON("/admin/_records/products/5").AssertNotFound()
	a.DeleteJSON("/admin/_records/products/3").AssertNoContent()

	many := make([]string, 101)
	for i := range many {
		many[i] = strconv.Itoa(i + 1)
	}
	for _, body := range []map[string]any{{}, {"ids": []string{}}, {"ids": many}} {
		res := a.PostJSON("/admin/_action/products/bulk_delete", body).AssertStatus(422)
		assertSchema(t, "ValidationError", res.Body)
	}
	// One key outside Query (5) or malformed refuses the whole batch.
	a.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{"2", "5"}}).AssertNotFound()
	a.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{"2", "02"}}).AssertNotFound()
	a.PostJSON("/admin/_action/products/nope", map[string]any{"ids": []string{"2"}}).AssertNotFound()

	// Product 2 hidden: deletable; product 1 visible: skipped.
	if _, err := db.Table("products").Where("id", "=", 2).Update(c.Context(), db.Values{"visible": false}); err != nil {
		t.Fatal(err)
	}
	res := a.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{"2", "1", "2"}}).AssertOK()
	assertSchema(t, "ActionResult", res.Body)
	var result tinoschema.ActionResult
	if err := jsonUnmarshal(res.Body, &result); err != nil {
		t.Fatal(err)
	}
	if result.Notification.Status != tinoschema.NotificationWarning || result.Notification.Title != "Đã xoá 1 trong 2 bản ghi" {
		t.Errorf("notification %+v", result.Notification)
	}
	if n, _ := model.Query[Product]().Count(c.Context()); n != 3 {
		t.Errorf("products left: %d", n)
	}
	clerk := c.ActingAs(makeUser(t, c, "clerk@example.vn", false, false))
	clerk.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{"1"}}).AssertForbidden()
}

func TestOptions(t *testing.T) {
	c, a := shop(t)
	res := a.Get("/admin/_options/products/category_id").AssertOK()
	assertSchema(t, "Options", res.Body)
	sameJSON(t, []byte(res.Body), []byte(`{"data":[{"value":"1","label":"Bánh kem"},{"value":"2","label":"Bánh mì"}]}`))
	res = a.Get("/admin/_options/products/category_id?q=mi").AssertOK()
	sameJSON(t, []byte(res.Body), []byte(`{"data":[{"value":"2","label":"Bánh mì"}]}`))
	a.Get("/admin/_options/products/category_id?record=2").AssertOK()
	a.Get("/admin/_options/products/category_id?record=1").AssertForbidden() // CanUpdate refuses
	a.Get("/admin/_options/products/category_id?record=5").AssertNotFound()
	a.Get("/admin/_options/products/name").AssertNotFound()
	a.Get("/admin/_options/products/category_id?q=" + strings.Repeat("a", 101)).AssertStatus(422)
	clerk := c.ActingAs(makeUser(t, c, "clerk@example.vn", false, false))
	clerk.Get("/admin/_options/products/category_id").AssertForbidden()
}
