package feature_test

// Related records under a record's page: a customer's orders, a category's products and a product's tags.

import (
	json "encoding/json/v2"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/model"

	tinoschema "github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func relationKeys(t *testing.T, body string) []string {
	t.Helper()
	var page struct {
		Data []map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(body), &page); err != nil {
		t.Fatal(err)
	}
	keys := []string{}
	for _, row := range page.Data {
		keys = append(keys, row["_key"].(string))
	}
	slices.Sort(keys)
	return keys
}

func TestAnOrderCreatedUnderACustomerBelongsToThatCustomer(t *testing.T) {
	client := tests.New(t)
	as := client.ActingAs(new(admin(client)))
	ctx := client.Context()
	id := func(n int64) string { return strconv.FormatInt(n, 10) }
	ngan := models.Customer{Name: "Nguyễn Kim Ngân", Email: "ngan@example.vn", Tier: "regular"}
	other := models.Customer{Name: "Trần Bình", Email: "binh@example.vn", Tier: "regular"}
	for _, c := range []*models.Customer{&ngan, &other} {
		if err := model.Create(ctx, c); err != nil {
			t.Fatal(err)
		}
	}
	theirs := models.Order{Code: "DH-1", CustomerID: &other.ID, ItemsCount: 1, Total: 1000, Status: models.OrderStatusNew, PlacedAt: time.Now()}
	if err := model.Create(ctx, &theirs); err != nil {
		t.Fatal(err)
	}

	editRes := as.Get("/admin/_schema?page=customers/" + id(ngan.ID) + "/edit").AssertOK()
	assertSchema(t, "Page", editRes)
	if strings.Contains(editRes.Body, `"relations"`) {
		t.Fatalf("customer edit page should hide orders relation: %s", editRes.Body)
	}
	res := as.Get("/admin/_schema?page=customers/" + id(ngan.ID)).AssertOK()
	assertSchema(t, "Page", res)
	res.AssertJSONPath("relations.0.name", "orders").AssertJSONPath("relations.0.can.create", true)

	created := as.PostJSON("/admin/_relations/customers/"+id(ngan.ID)+"/orders/_records", map[string]any{
		"code": "DH-2", "status": "new", "placed_at": "2026-12-15T09:30:00+07:00",
		"items_count": 2, "total": 780000, "customer_id": other.ID,
	}).AssertStatus(201)
	key := created.JSON[tinoschema.Saved]().Key
	n, _ := strconv.ParseInt(key, 10, 64)
	order, err := model.Query[models.Order]().Find(ctx, n)
	if err != nil {
		t.Fatal(err)
	}
	if order.CustomerID == nil || *order.CustomerID != ngan.ID {
		t.Fatalf("order customer = %v, want %d", order.CustomerID, ngan.ID)
	}

	rows := as.Get("/admin/_relations/customers/" + id(ngan.ID) + "/orders/_rows").AssertOK()
	if got := relationKeys(t, rows.Body); !slices.Equal(got, []string{key}) {
		t.Fatalf("customer orders = %v, want [%s]", got, key)
	}
	// Another customer's order is not one of this customer's.
	as.DeleteJSON("/admin/_relations/customers/" + id(ngan.ID) + "/orders/_records/" + id(theirs.ID)).AssertStatus(404)
}

func TestACategoryListsItsProductsAndAProductTakesTags(t *testing.T) {
	client := tests.New(t)
	as := client.ActingAs(new(admin(client)))
	ctx := client.Context()
	id := func(n int64) string { return strconv.FormatInt(n, 10) }
	cakes := category(t, client, "Bánh kem", "banh-kem")
	breads := category(t, client, "Bánh mì", "banh-mi")
	strawberry := product(t, client, cakes, "Bánh kem dâu", "BK-0142", 390_000, 10)
	product(t, client, breads, "Bánh mì bơ", "BM-0001", 25_000, 10)

	rows := as.Get("/admin/_relations/categories/" + id(cakes.ID) + "/products/_rows").AssertOK()
	if got := relationKeys(t, rows.Body); !slices.Equal(got, []string{id(strawberry.ID)}) {
		t.Fatalf("category products = %v", got)
	}

	birthday := models.Tag{Name: "Sinh nhật"}
	if err := model.Create(ctx, &birthday); err != nil {
		t.Fatal(err)
	}
	tags := "/admin/_relations/products/" + id(strawberry.ID) + "/tags"
	as.PostJSON(tags+"/_attach", map[string]any{"id": id(birthday.ID)}).AssertOK().
		AssertJSONPath("notification.title", "Đã thêm nhãn")
	if got := relationKeys(t, as.Get(tags+"/_rows").AssertOK().Body); !slices.Equal(got, []string{id(birthday.ID)}) {
		t.Fatalf("product tags = %v", got)
	}
	as.PostJSON(tags+"/_detach", map[string]any{"ids": []string{id(birthday.ID)}}).AssertOK()
	if got := relationKeys(t, as.Get(tags+"/_rows").AssertOK().Body); len(got) != 0 {
		t.Fatalf("product tags after detach = %v", got)
	}
}
