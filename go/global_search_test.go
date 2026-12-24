package tinoleaf_test

// GET {path}/_search: only resources the user may list, through Query(user) and without the trash; every
// href leads to a page the user may open; a long q is 422, a blank one finds nothing; the bar shows on
// _schema only when at least one searched resource is listed.

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

// searchedCakes are searched by name and open on a view page; the viewer may not view a cake without an
// owner.
func searchedCakes() *tinoleaf.Resource[Cake, User] {
	r := cakeResource()
	r.GlobalSearchColumns = func(c *Cake) []any { return []any{&c.Name} }
	r.GlobalSearchSubtitle = func(c *Cake) string {
		if c.OwnerID == nil {
			return ""
		}
		return "Có chủ"
	}
	r.Infolist = func(c *Cake) *tinoleaf.Infolist {
		return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
	}
	r.CanView = func(c *Cake) auth.Ability[User] {
		return func(_ context.Context, u *User) error { return auth.Allow(u.Email != viewerEmail || c.OwnerID != nil) }
	}
	return r
}

// searchedCategories have no view page: a hit opens the edit page when the user may edit the record.
func searchedCategories() *tinoleaf.Resource[Category, User] {
	r := categoriesResource(false)
	r.GlobalSearchColumns = func(c *Category) []any { return []any{&c.Name} }
	r.Update = tinoleaf.UpdateWith(func(ctx context.Context, _ *User, c *Category, in categoryInput) error {
		c.Name = in.Name
		return model.Save(ctx, c)
	})
	return r
}

func searchPanel() *tinoleaf.Panel[User] {
	return adminPanel().GlobalSearchPlaceholder("Tìm bánh, danh mục").
		Resource(searchedCakes()).Resource(searchedCategories())
}

type searchHit struct{ resource, title, href string }

func searchHits(t *testing.T, body string) []searchHit {
	t.Helper()
	assertSchema(t, "GlobalSearchResponse", body)
	var res tinoschema.GlobalSearchResponse
	if err := json.Unmarshal([]byte(body), &res); err != nil {
		t.Fatal(err)
	}
	hits := []searchHit{}
	for _, hit := range res.Hits {
		hits = append(hits, searchHit{hit.Resource, hit.Title, hit.Href})
	}
	return hits
}

func makeCake(t *testing.T, ctx context.Context, name string, owner *User, trashed bool) *Cake {
	t.Helper()
	cake := Cake{Name: name}
	if owner != nil {
		cake.OwnerID = &owner.ID
	}
	if trashed {
		now := time.Now()
		cake.DeletedAt = &now
	}
	if err := model.Create(ctx, &cake); err != nil {
		t.Fatal(err)
	}
	return &cake
}

func TestASearchFindsOnlyWhatTheUserMayListAndLinksToAPageTheyMayOpen(t *testing.T) {
	c := newApp(t, searchPanel())
	ctx := c.Context()
	admin := makeUser(t, c, "admin@example.vn", true, false)
	staff := makeUser(t, c, staffEmail, true, false)
	viewer := makeUser(t, c, viewerEmail, true, false)
	// Category 2 may not be viewed, category 3 is outside every user's scope.
	var cats [3]Category
	for i, name := range []string{"Bánh kem", "Bánh kem ẩn", "Bánh kem ngoài"} {
		cats[i] = Category{Name: name}
		if err := model.Create(ctx, &cats[i]); err != nil {
			t.Fatal(err)
		}
	}
	strawberry := makeCake(t, ctx, "Bánh kem dâu", staff, false)
	chocolate := makeCake(t, ctx, "Bánh kem socola", nil, false)
	makeCake(t, ctx, "Bánh kem cũ", nil, true)
	cakeHref := func(cake *Cake) string { return "/admin/cakes/" + strconv.FormatInt(cake.ID, 10) }

	// Without accents and in lower case, as typed; the trash is left out.
	body := c.ActingAs(admin).Get("/admin/_search?q=banh%20kem").AssertOK().Body
	want := []searchHit{
		{"cakes", "Bánh kem dâu", cakeHref(strawberry)},
		{"cakes", "Bánh kem socola", cakeHref(chocolate)},
		{"categories", "Bánh kem", "/admin/categories/" + strconv.FormatInt(cats[0].ID, 10) + "/edit"},
		{"categories", "Bánh kem ẩn", "/admin/categories?q=banh%20kem"},
	}
	if got := searchHits(t, body); !slices.Equal(got, want) {
		t.Errorf("admin hits\n got %v\nwant %v", got, want)
	}
	var raw map[string][]map[string]any
	if err := json.Unmarshal([]byte(body), &raw); err != nil {
		t.Fatal(err)
	}
	first, second := raw["hits"][0], raw["hits"][1]
	if first["subtitle"] != "Có chủ" || first["resource_label"] != "Bánh" || first["icon"] != "cube" || first["key"] != strconv.FormatInt(strawberry.ID, 10) {
		t.Errorf("first hit %v", first)
	}
	if _, ok := second["subtitle"]; ok {
		t.Errorf("an empty subtitle is left out: %v", second)
	}

	// Query(user): staff see their own cake; categories, which they may not list, are not searched.
	got := searchHits(t, c.ActingAs(staff).Get("/admin/_search?q=B%C3%A1nh%20kem").AssertOK().Body)
	if want := []searchHit{{"cakes", "Bánh kem dâu", cakeHref(strawberry)}}; !slices.Equal(got, want) {
		t.Errorf("staff hits %v", got)
	}

	// The viewer may not view a cake without an owner, nor edit it: that hit opens the filtered list.
	got = searchHits(t, c.ActingAs(viewer).Get("/admin/_search?q=socola").AssertOK().Body)
	if want := []searchHit{{"cakes", "Bánh kem socola", "/admin/cakes?q=socola"}}; !slices.Equal(got, want) {
		t.Errorf("viewer hits %v", got)
	}
}

func TestASearchTakesFiveRecordsOfAResource(t *testing.T) {
	c := newApp(t, searchPanel())
	admin := makeUser(t, c, "admin@example.vn", true, false)
	for i := 1; i <= 7; i++ {
		makeCake(t, c.Context(), fmt.Sprintf("Kem %d", i), nil, false)
	}
	got := searchHits(t, c.ActingAs(admin).Get("/admin/_search?q=kem").AssertOK().Body)
	if len(got) != 5 || got[0].title != "Kem 1" || got[4].title != "Kem 5" {
		t.Errorf("hits %v", got)
	}
}

func TestALongQueryIsRefusedAndABlankOneFindsNothing(t *testing.T) {
	c := newApp(t, searchPanel())
	admin := makeUser(t, c, "admin@example.vn", true, false)
	long := make([]byte, 101)
	for i := range long {
		long[i] = 'a'
	}
	refused := c.ActingAs(admin).Get("/admin/_search?q=" + string(long)).AssertStatus(422)
	assertSchema(t, "ValidationError", refused.Body)
	refused.AssertJSONPath("errors.q.0", "Từ khóa tìm kiếm dài tối đa 100 ký tự.")

	sameJSON(t, []byte(c.ActingAs(admin).Get("/admin/_search?q=%20%20%20").AssertOK().Body), []byte(`{"hits":[]}`))

	c.Get("/admin/_search?q=b").AssertUnauthorized()
	outsider := makeUser(t, c, "khach@example.vn", false, false)
	c.ActingAs(outsider).Get("/admin/_search?q=b").AssertForbidden()
}

func TestOneUserGetsSixtySearchesAMinute(t *testing.T) {
	c := newApp(t, searchPanel())
	admin := makeUser(t, c, "admin@example.vn", true, false)
	for range 60 {
		c.ActingAs(admin).Get("/admin/_search?q=b").AssertOK()
	}
	// The limit gives one search back each second, so a run that took longer has a few left.
	refused := c.ActingAs(admin).Get("/admin/_search?q=b")
	for range 60 {
		if refused.Status == http.StatusTooManyRequests {
			break
		}
		refused = c.ActingAs(admin).Get("/admin/_search?q=b")
	}
	refused.AssertTooManyRequests().AssertHeaderPresent("Retry-After")
	assertSchema(t, "Error", refused.Body)
	// Another user keeps their own count.
	c.ActingAs(makeUser(t, c, staffEmail, true, false)).Get("/admin/_search?q=b").AssertOK()
}

func TestTheBarShowsWhenASearchedResourceIsListed(t *testing.T) {
	c := newApp(t, searchPanel())
	staff := makeUser(t, c, staffEmail, true, false)
	page := pageOf(t, c.ActingAs(staff).Get("/admin/_schema").AssertOK().Body)
	if page.GlobalSearch == nil || page.GlobalSearch.Placeholder != "Tìm bánh, danh mục" {
		t.Errorf("global_search %+v", page.GlobalSearch)
	}
}

func TestTheBarIsLeftOutWhenNoSearchedResourceIsListed(t *testing.T) {
	// Cakes are listed by everyone but not searched; only categories are, which staff may not list.
	c := newApp(t, adminPanel().Resource(cakeResource()).Resource(searchedCategories()))
	staff := makeUser(t, c, staffEmail, true, false)
	if page := pageOf(t, c.ActingAs(staff).Get("/admin/_schema").AssertOK().Body); page.GlobalSearch != nil {
		t.Errorf("global_search %+v", page.GlobalSearch)
	}
	admin := makeUser(t, c, "admin@example.vn", true, false)
	body := c.ActingAs(admin).Get("/admin/_schema").AssertOK().Body
	var raw map[string]any
	if err := json.Unmarshal([]byte(body), &raw); err != nil {
		t.Fatal(err)
	}
	if bar, ok := raw["global_search"].(map[string]any); !ok || len(bar) != 0 {
		t.Errorf("global_search %v", raw["global_search"])
	}
}
