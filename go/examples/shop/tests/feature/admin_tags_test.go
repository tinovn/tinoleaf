package feature_test

// A product's tags live in the product_tag join table: the product form reads and saves them, and deleting a
// tag drops its joins.

import (
	json "encoding/json/v2"
	"slices"
	"strconv"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoschema "github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func tag(t *testing.T, c *laraveltest.Client, name string) models.Tag {
	t.Helper()
	m := models.Tag{Name: name}
	if err := model.Create(c.Context(), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

func joinedTags(t *testing.T, c *laraveltest.Client, productID int64) []int64 {
	t.Helper()
	p, err := model.Query[models.Product]().With("tags").Find(c.Context(), productID)
	if err != nil {
		t.Fatal(err)
	}
	keys := []int64{}
	for _, tg := range p.Tags {
		keys = append(keys, tg.ID)
	}
	slices.Sort(keys)
	return keys
}

func TestTheProductFormReadsAndSavesItsTags(t *testing.T) {
	client := tests.New(t)
	as := client.ActingAs(new(admin(client)))
	cakes := category(t, client, "Bánh kem", "banh-kem")
	best := tag(t, client, "Bán chạy")
	fresh := tag(t, client, "Mới")
	key := func(m models.Tag) string { return strconv.FormatInt(m.ID, 10) }

	created := as.PostJSON("/admin/_records/products", map[string]any{
		"name": "Bánh kem dâu", "sku": "BK-0142", "price": 390_000, "category_id": cakes.ID,
		"tag_ids": []string{key(best), key(fresh)},
	}).AssertStatus(201)
	var saved tinoschema.Saved
	if err := json.Unmarshal([]byte(created.Body), &saved); err != nil {
		t.Fatal(err)
	}
	id, _ := strconv.ParseInt(saved.Key, 10, 64)
	if got := joinedTags(t, client, id); !slices.Equal(got, []int64{best.ID, fresh.ID}) {
		t.Fatalf("joined = %v", got)
	}

	path := "/admin/_records/products/" + saved.Key
	res := as.Get(path).AssertOK()
	assertSchema(t, "Record", res)
	var record tinoschema.Record
	if err := json.Unmarshal([]byte(res.Body), &record); err != nil {
		t.Fatal(err)
	}
	if got := record.MultiLabels["tag_ids"][key(best)]; got != "Bán chạy" {
		t.Fatalf("label = %q", got)
	}

	as.PatchJSON(path, map[string]any{"tag_ids": []string{key(fresh)}}).AssertOK()
	if got := joinedTags(t, client, id); !slices.Equal(got, []int64{fresh.ID}) {
		t.Fatalf("joined after swap = %v", got)
	}

	as.PatchJSON(path, map[string]any{"tag_ids": []string{"999999"}}).AssertStatus(422)
	if got := joinedTags(t, client, id); !slices.Equal(got, []int64{fresh.ID}) {
		t.Fatalf("joined after a refused key = %v", got)
	}
}

func TestDeletingATagDropsItsJoins(t *testing.T) {
	client := tests.New(t)
	as := client.ActingAs(new(admin(client)))
	strawberry := product(t, client, category(t, client, "Bánh kem", "banh-kem"), "Bánh kem dâu", "BK-0142", 390_000, 5)
	best := tag(t, client, "Bán chạy")
	if err := model.Attach(client.Context(), &strawberry, "tags", best.ID); err != nil {
		t.Fatal(err)
	}

	as.Delete("/admin/_records/tags/" + strconv.FormatInt(best.ID, 10)).AssertStatus(204)
	client.AssertDatabaseCount("product_tag", 0)
	client.AssertDatabaseCount("products", 1)
}
