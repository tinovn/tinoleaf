package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"fmt"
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
	s := shop(t)
	res := s.a.Get("/admin/_records/products/" + s.prodKey(0)).AssertOK()
	assertSchema(t, "Record", res.Body)
	sameJSON(t, []byte(res.Body), []byte(fmt.Sprintf(`{"key":%q,"data":{"name":"Bánh kem dâu 20 cm","category_id":%q,"price":390000},
		"labels":{"category_id":"Bánh kem"},"can":{"update":false,"delete":false}}`, s.prodKey(0), s.catKey(0))))
	// Category 3 is outside the category resource's Query: no label.
	res = s.a.Get("/admin/_records/products/" + s.prodKey(3)).AssertOK()
	if strings.Contains(res.Body, "labels") {
		t.Errorf("label of a hidden category: %s", res.Body)
	}
	s.a.Get("/admin/_records/products/0" + s.prodKey(0)).AssertNotFound()
	s.a.Get("/admin/_records/products/" + s.prodKey(4)).AssertNotFound() // outside Query
	s.a.Get("/admin/_records/products/999999").AssertNotFound()
	s.a.Get("/admin/_records/categories/" + s.catKey(1)).AssertForbidden() // CanView refuses
	// Without CanViewAny, nothing tells which keys exist.
	st := staff(t, s.c)
	st.Get("/admin/_records/products/" + s.prodKey(0)).AssertForbidden()
	st.Get("/admin/_records/products/999999").AssertForbidden()
}

func TestCreateChecksPermissionThenInputThenScope(t *testing.T) {
	s := shop(t)
	// 403 before 422: a user who may not create learns nothing from validation.
	staff(t, s.c).PostJSON("/admin/_records/products", map[string]any{}).AssertForbidden()

	res := s.a.PostJSON("/admin/_records/products", map[string]any{"price": 1}).AssertStatus(422)
	assertSchema(t, "ValidationError", res.Body)

	// A category outside the related resource's Query is not a choice.
	res = s.a.PostJSON("/admin/_records/products", map[string]any{"name": "Bánh quy", "category_id": s.catKey(2)}).AssertStatus(422)
	if !strings.Contains(res.Body, `"category_id"`) || !strings.Contains(res.Body, "Lựa chọn này không có trong danh sách.") {
		t.Errorf("relation scope: %s", res.Body)
	}

	res = s.a.PostJSON("/admin/_records/products", map[string]any{"name": "Bánh quy", "category_id": s.catKey(1), "price": 25000}).AssertStatus(201)
	assertSchema(t, "Saved", res.Body)
	var saved tinoschema.Saved
	if err := jsonUnmarshal(res.Body, &saved); err != nil {
		t.Fatal(err)
	}
	createdID, err := strconv.ParseInt(saved.Key, 10, 64)
	if err != nil {
		t.Fatalf("saved key %q: %v", saved.Key, err)
	}
	if created, err := model.Query[Product]().Find(s.c.Context(), createdID); err != nil || created.Name != "Bánh quy" {
		t.Errorf("created product %+v %v", created, err)
	}

	// A record written outside Query(user) is rolled back.
	s.a.PostJSON("/admin/_records/products", map[string]any{"name": "Ẩn đi", "category_id": s.catKey(0)}).AssertForbidden()
	if n, err := model.Query[Product]().Count(s.c.Context()); err != nil || n != 6 {
		t.Errorf("products after rollback: %d %v", n, err)
	}
}

func TestUpdateChecksTheRecordThenPermission(t *testing.T) {
	s := shop(t)
	s.a.PatchJSON("/admin/_records/products/"+s.prodKey(4), map[string]any{"name": "x"}).AssertNotFound()
	staff(t, s.c).PatchJSON("/admin/_records/products/"+s.prodKey(1), map[string]any{"name": ""}).AssertForbidden()
	// CanUpdate refuses product 1 (price 390000): 403 before validation.
	s.a.PatchJSON("/admin/_records/products/"+s.prodKey(0), map[string]any{"name": ""}).AssertForbidden()

	res := s.a.PatchJSON("/admin/_records/products/"+s.prodKey(1), map[string]any{"name": ""}).AssertStatus(422)
	assertSchema(t, "ValidationError", res.Body)
	s.a.PatchJSON("/admin/_records/products/"+s.prodKey(1), map[string]any{"category_id": s.catKey(2)}).AssertStatus(422)

	// Fields left out keep their value.
	res = s.a.PatchJSON("/admin/_records/products/"+s.prodKey(1), map[string]any{"price": 36000}).AssertOK()
	sameJSON(t, []byte(res.Body), []byte(fmt.Sprintf(`{"key":%q}`, s.prodKey(1))))
	p, err := model.Query[Product]().Find(s.c.Context(), s.prod[1])
	if err != nil || p.Name != "Bánh mì bơ tỏi" || p.Price != 36000 || p.CategoryID != s.cat[1] {
		t.Errorf("after update %+v %v", p, err)
	}

	// An update that moves the record out of Query(user) is rolled back.
	s.a.PatchJSON("/admin/_records/products/"+s.prodKey(1), map[string]any{"name": "Ẩn đi"}).AssertForbidden()
	if p, _ := model.Query[Product]().Find(s.c.Context(), s.prod[1]); p.Name != "Bánh mì bơ tỏi" {
		t.Errorf("rename kept: %q", p.Name)
	}
}

func TestDeleteAndBulkDelete(t *testing.T) {
	s := shop(t)
	s.a.DeleteJSON("/admin/_records/products/" + s.prodKey(0)).AssertForbidden() // visible: CanDelete refuses
	staffer := staff(t, s.c)
	staffer.DeleteJSON("/admin/_records/products/" + s.prodKey(2)).AssertForbidden()
	s.a.DeleteJSON("/admin/_records/products/" + s.prodKey(4)).AssertNotFound()
	s.a.DeleteJSON("/admin/_records/products/" + s.prodKey(2)).AssertNoContent()

	many := make([]string, 101)
	for i := range many {
		many[i] = strconv.Itoa(i + 1)
	}
	for _, body := range []map[string]any{{}, {"ids": []string{}}, {"ids": many}} {
		res := s.a.PostJSON("/admin/_action/products/bulk_delete", body).AssertStatus(422)
		assertSchema(t, "ValidationError", res.Body)
	}
	// One key outside Query or malformed refuses the whole batch.
	s.a.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{s.prodKey(1), s.prodKey(4)}}).AssertNotFound()
	s.a.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{s.prodKey(1), "0" + s.prodKey(1)}}).AssertNotFound()
	s.a.PostJSON("/admin/_action/products/nope", map[string]any{"ids": []string{s.prodKey(1)}}).AssertNotFound()

	// Product 2 hidden: deletable; product 1 visible: skipped.
	if _, err := db.Table("products").Where("id", "=", s.prod[1]).Update(s.c.Context(), db.Values{"visible": false}); err != nil {
		t.Fatal(err)
	}
	res := s.a.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{s.prodKey(1), s.prodKey(0), s.prodKey(1)}}).AssertOK()
	assertSchema(t, "ActionResult", res.Body)
	var result tinoschema.ActionResult
	if err := jsonUnmarshal(res.Body, &result); err != nil {
		t.Fatal(err)
	}
	if result.Notification.Status != tinoschema.NotificationWarning || result.Notification.Title != "Đã xoá 1 trong 2 bản ghi" {
		t.Errorf("notification %+v", result.Notification)
	}
	if n, _ := model.Query[Product]().Count(s.c.Context()); n != 3 {
		t.Errorf("products left: %d", n)
	}
	staffer.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{s.prodKey(0)}}).AssertForbidden()
}

func TestOptions(t *testing.T) {
	s := shop(t)
	res := s.a.Get("/admin/_options/products/category_id").AssertOK()
	assertSchema(t, "Options", res.Body)
	sameJSON(t, []byte(res.Body), []byte(fmt.Sprintf(`{"data":[{"value":%q,"label":"Bánh kem"},{"value":%q,"label":"Bánh mì"}]}`, s.catKey(0), s.catKey(1))))
	res = s.a.Get("/admin/_options/products/category_id?q=mi").AssertOK()
	sameJSON(t, []byte(res.Body), []byte(fmt.Sprintf(`{"data":[{"value":%q,"label":"Bánh mì"}]}`, s.catKey(1))))
	s.a.Get("/admin/_options/products/category_id?record=" + s.prodKey(1)).AssertOK()
	s.a.Get("/admin/_options/products/category_id?record=" + s.prodKey(0)).AssertForbidden() // CanUpdate refuses
	s.a.Get("/admin/_options/products/category_id?record=" + s.prodKey(4)).AssertNotFound()
	s.a.Get("/admin/_options/products/name").AssertNotFound()
	s.a.Get("/admin/_options/products/category_id?q=" + strings.Repeat("a", 101)).AssertStatus(422)
	staff(t, s.c).Get("/admin/_options/products/category_id").AssertForbidden()
}

func TestBulkDeleteFailingHalfwayDeletesNothing(t *testing.T) {
	r := productsResource()
	r.Delete = func(ctx context.Context, _ *User, p *Product) error {
		if p.SKU == "D" {
			return errors.New("the bakery still sells it")
		}
		return model.Delete(ctx, p)
	}
	c := newApp(t, shopPanel(true).Resource(r))
	ctx := c.Context()
	var cats [2]int64
	for i, name := range []string{"Bánh kem", "Bánh mì"} {
		cat := Category{Name: name}
		if err := model.Create(ctx, &cat); err != nil {
			t.Fatal(err)
		}
		cats[i] = cat.ID
	}
	var prods [4]int64
	for i, p := range []Product{{Name: "Một", SKU: "A", CategoryID: cats[0]}, {Name: "Hai", SKU: "B", CategoryID: cats[0]}, {Name: "Ba", SKU: "C", CategoryID: cats[1]}, {Name: "Bốn", SKU: "D", CategoryID: cats[1]}} {
		if err := model.Create(ctx, &p); err != nil {
			t.Fatal(err)
		}
		prods[i] = p.ID
	}
	a := c.ActingAs(makeUser(t, c, "admin@example.vn", true, false))
	a.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{strconv.FormatInt(prods[2], 10), strconv.FormatInt(prods[3], 10)}}).AssertStatus(500)
	if n, _ := model.Query[Product]().Count(ctx); n != 4 {
		t.Errorf("products left after a failed batch: %d", n)
	}
}
