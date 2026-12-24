package tinoleaf_test

// Soft deletes over HTTP (schema/v1/http-contract.md §4): what each path reads, delete into the trash, and
// the restore, bulk_restore, force_delete, bulk_force_delete actions with their checks. Users by email:
// the admin does everything; staff sees only its own cakes and may restore but not force delete; the
// viewer only lists.

import (
	"context"
	json "encoding/json/v2"
	"slices"
	"strconv"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type Cake struct {
	ID        int64      `json:"id"`
	Name      string     `json:"name"`
	OwnerID   *int64     `json:"owner_id"`
	DeletedAt *time.Time `json:"deleted_at"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
}

type Slice struct {
	ID        int64     `json:"id"`
	CakeID    int64     `json:"cake_id"`
	Label     string    `json:"label"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

const viewerEmail = "viewer@example.vn"

func mayWrite(_ context.Context, u *User) error {
	return auth.Allow(u.Email != viewerEmail)
}

func onlyAdmin(_ context.Context, u *User) error {
	return auth.Allow(u.Email == "admin@example.vn")
}

func cakeResource() *tinoleaf.Resource[Cake, User] {
	rename := tinoleaf.NewAction[Cake, User]("rename", "Đổi tên").
		CanRun(func(*Cake) auth.Ability[User] { return mayWrite }).
		Handle(func(_ tinoleaf.ActionContext[User], c *Cake) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Đã đổi " + c.Name), nil
		})
	return &tinoleaf.Resource[Cake, User]{
		Slug:        "cakes",
		Icon:        tinoschema.IconCube,
		Label:       "bánh",
		PluralLabel: "Bánh",
		SoftDelete:  func(c *Cake) **time.Time { return &c.DeletedAt },
		Table: func(c *Cake) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Bánh")).
				EditAction().
				DeleteAction().
				RestoreAction().
				ForceDeleteAction().
				Action(rename).
				BulkDeleteAction().
				BulkRestoreAction().
				BulkForceDeleteAction()
		},
		Form: func(c *Cake) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		Infolist: func(c *Cake) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
		},
		HeaderActions: []tinoleaf.RecordAction[Cake, User]{rename},
		Query: func(_ context.Context, u *User) *model.Builder[Cake] {
			if u.Email == staffEmail {
				return model.Query[Cake]().Where("cakes.owner_id", "=", u.ID)
			}
			return model.Query[Cake]()
		},
		CanViewAny:     func(context.Context, *User) error { return nil },
		CanView:        func(*Cake) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:      mayWrite,
		CanUpdate:      func(*Cake) auth.Ability[User] { return mayWrite },
		CanDelete:      func(*Cake) auth.Ability[User] { return mayWrite },
		CanRestore:     func(*Cake) auth.Ability[User] { return mayWrite },
		CanForceDelete: func(*Cake) auth.Ability[User] { return onlyAdmin },
	}
}

func sliceResource() *tinoleaf.Resource[Slice, User] {
	return &tinoleaf.Resource[Slice, User]{
		Slug:        "slices",
		Icon:        tinoschema.IconCube,
		Label:       "miếng",
		PluralLabel: "Miếng",
		Table: func(s *Slice) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&s.Label).Label("Miếng")).
				Column(tinoleaf.NewTextColumn(&s.CakeID).Label("Bánh").Relationship(func(c *Cake) *string { return &c.Name }))
		},
		Form: func(s *Slice) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewSelect(&s.CakeID).Label("Bánh").Relationship(func(c *Cake) *string { return &c.Name }))
		},
		Query:      func(context.Context, *User) *model.Builder[Slice] { return model.Query[Slice]() },
		CanViewAny: func(context.Context, *User) error { return nil },
		CanView:    func(*Slice) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:  mayWrite,
		CanUpdate:  func(*Slice) auth.Ability[User] { return mayWrite },
		CanDelete:  func(*Slice) auth.Ability[User] { return mayWrite },
	}
}

type bakery struct {
	c                    *laraveltest.Client
	admin, staff, viewer *laraveltest.Client
	staffID              int64
}

func newBakery(t *testing.T) bakery {
	t.Helper()
	c := newApp(t, adminPanel().Resource(cakeResource()).Resource(sliceResource()))
	staffUser := makeUser(t, c, staffEmail, true, false)
	return bakery{
		c:       c,
		admin:   c.ActingAs(makeUser(t, c, "admin@example.vn", true, false)),
		staff:   c.ActingAs(staffUser),
		viewer:  c.ActingAs(makeUser(t, c, viewerEmail, true, false)),
		staffID: staffUser.ID,
	}
}

// cake stores a cake, owned by owner when not 0, in the trash when trashed; its key as text.
func (b bakery) cake(t *testing.T, name string, owner int64, trashed bool) string {
	t.Helper()
	cake := Cake{Name: name}
	if owner != 0 {
		cake.OwnerID = &owner
	}
	if trashed {
		now := time.Now()
		cake.DeletedAt = &now
	}
	if err := model.Create(b.c.Context(), &cake); err != nil {
		t.Fatal(err)
	}
	return strconv.FormatInt(cake.ID, 10)
}

// state is "live", "trash" or "gone".
func (b bakery) state(t *testing.T, key string) string {
	t.Helper()
	id, _ := strconv.ParseInt(key, 10, 64)
	cake, err := model.Query[Cake]().Find(b.c.Context(), id)
	if db.IsNotFound(err) {
		return "gone"
	}
	if err != nil {
		t.Fatal(err)
	}
	if cake.DeletedAt != nil {
		return "trash"
	}
	return "live"
}

func cakeNames(t *testing.T, a *laraveltest.Client, query string) ([]string, []tinoschema.Row) {
	t.Helper()
	res := a.Get("/admin/_rows/cakes" + query).AssertOK()
	assertSchema(t, "Rows", res.Body)
	var page struct {
		Data []tinoschema.Row `json:"data"`
	}
	if err := json.Unmarshal([]byte(res.Body), &page); err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, row := range page.Data {
		var name string
		if err := json.Unmarshal(row.Values["name"].Raw(), &name); err != nil {
			t.Fatal(err)
		}
		names = append(names, name)
	}
	slices.Sort(names)
	return names, page.Data
}

func notification(t *testing.T, body string) tinoschema.Notification {
	t.Helper()
	assertSchema(t, "ActionResult", body)
	var result tinoschema.ActionResult
	if err := json.Unmarshal([]byte(body), &result); err != nil {
		t.Fatal(err)
	}
	return result.Notification
}

func TestTheListHidesTheTrashUnlessAsked(t *testing.T) {
	b := newBakery(t)
	b.cake(t, "Bông lan", 0, false)
	b.cake(t, "Su kem", 0, true)

	if names, _ := cakeNames(t, b.admin, ""); !slices.Equal(names, []string{"Bông lan"}) {
		t.Errorf("default: %v", names)
	}
	if names, _ := cakeNames(t, b.admin, "?trashed=without"); !slices.Equal(names, []string{"Bông lan"}) {
		t.Errorf("without: %v", names)
	}
	if names, _ := cakeNames(t, b.admin, "?trashed=with"); !slices.Equal(names, []string{"Bông lan", "Su kem"}) {
		t.Errorf("with: %v", names)
	}
	names, rows := cakeNames(t, b.admin, "?trashed=only")
	if !slices.Equal(names, []string{"Su kem"}) {
		t.Fatalf("only: %v", names)
	}
	if can := rows[0].Can; !can.Trashed || !can.Restore || !can.ForceDelete || can.Delete || can.Actions["rename"] {
		t.Errorf("trashed row can: %+v", can)
	}
	if _, live := cakeNames(t, b.admin, ""); live[0].Can.Trashed || !live[0].Can.Actions["rename"] {
		t.Errorf("live row can: %+v", live[0].Can)
	}
	b.admin.Get("/admin/_rows/cakes?trashed=all").AssertStatus(422)
	b.admin.Get("/admin/_rows/slices?trashed=only").AssertStatus(422)
	b.admin.Get("/admin/_rows/slices?trashed=without").AssertOK()

	// Staff may restore but not force delete.
	b.cake(t, "Của mình", b.staffID, true)
	if _, rows := cakeNames(t, b.staff, "?trashed=only"); !rows[0].Can.Restore || rows[0].Can.ForceDelete {
		t.Errorf("staff row can: %+v", rows[0].Can)
	}
}

func TestDeleteMovesIntoTheTrashOnce(t *testing.T) {
	b := newBakery(t)
	a, bb, gone := b.cake(t, "A", 0, false), b.cake(t, "B", 0, false), b.cake(t, "C", 0, true)

	b.admin.Delete("/admin/_records/cakes/" + a).AssertStatus(204)
	if got := b.state(t, a); got != "trash" {
		t.Errorf("after delete: %s", got)
	}
	b.admin.Delete("/admin/_records/cakes/" + a).AssertNotFound()

	res := b.admin.PostJSON("/admin/_action/cakes/bulk_delete", map[string]any{"ids": []string{bb}}).AssertOK()
	if n := notification(t, res.Body); n.Title != "Đã chuyển 1 bản ghi vào thùng rác" {
		t.Errorf("bulk delete: %+v", n)
	}
	if got := b.state(t, bb); got != "trash" {
		t.Errorf("after bulk delete: %s", got)
	}
	b.admin.PostJSON("/admin/_action/cakes/bulk_delete", map[string]any{"ids": []string{gone}}).AssertNotFound()
}

func TestARecordInTheTrashOpensFlagged(t *testing.T) {
	b := newBakery(t)
	gone := b.cake(t, "Su kem", 0, true)

	res := b.admin.Get("/admin/_records/cakes/" + gone).AssertOK()
	assertSchema(t, "Record", res.Body)
	var record tinoschema.Record
	if err := json.Unmarshal([]byte(res.Body), &record); err != nil {
		t.Fatal(err)
	}
	if !record.Can.Trashed || !record.Can.Restore || record.Can.Delete {
		t.Errorf("record can: %+v", record.Can)
	}
	page := pageOf(t, b.admin.Get("/admin/_schema?page=cakes/"+gone+"/edit").AssertOK().Body)
	if !page.Page.Trashed {
		t.Errorf("edit page not flagged trashed")
	}
}

func TestThePagesOfARecordInTheTrashOfferNoActionThatRuns(t *testing.T) {
	b := newBakery(t)
	gone := b.cake(t, "Su kem", 0, true)
	live := b.cake(t, "Bông lan", 0, false)
	for key, want := range map[string]int{gone: 0, live: 1} {
		for _, suffix := range []string{"", "/edit"} {
			page := pageOf(t, b.admin.Get("/admin/_schema?page=cakes/"+key+suffix).AssertOK().Body)
			if len(page.Actions) != want {
				t.Errorf("%s%s: %d actions, want %d", key, suffix, len(page.Actions), want)
			}
		}
	}
}

func TestCustomActionsChoicesAndTitlesSkipTheTrash(t *testing.T) {
	b := newBakery(t)
	live := b.cake(t, "Bông lan", 0, false)
	gone := b.cake(t, "Su kem", 0, true)
	goneID, _ := strconv.ParseInt(gone, 10, 64)
	if err := model.Create(b.c.Context(), &Slice{CakeID: goneID, Label: "Miếng 1"}); err != nil {
		t.Fatal(err)
	}

	b.admin.PostJSON("/admin/_action/cakes/rename", map[string]any{"key": gone}).AssertNotFound()
	res := b.admin.Get("/admin/_options/slices/cake_id").AssertOK()
	sameJSON(t, []byte(res.Body), []byte(`{"data":[{"value":"`+live+`","label":"Bông lan"}]}`))
	rows := b.admin.Get("/admin/_rows/slices").AssertOK()
	var page struct {
		Data []map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(rows.Body), &page); err != nil {
		t.Fatal(err)
	}
	if page.Data[0]["cake_id"] != nil {
		t.Errorf("title of a cake in the trash: %v", page.Data[0]["cake_id"])
	}
}

func TestRestoreTakesOnlyRecordsInTheTrashOfTheUser(t *testing.T) {
	b := newBakery(t)
	own := b.cake(t, "Của mình", b.staffID, true)
	others := b.cake(t, "Của người khác", 0, true)
	live := b.cake(t, "Đang bán", b.staffID, false)

	b.staff.PostJSON("/admin/_action/cakes/restore", map[string]any{"key": others}).AssertNotFound()
	b.staff.PostJSON("/admin/_action/cakes/restore", map[string]any{"key": live}).AssertNotFound()
	b.staff.PostJSON("/admin/_action/cakes/restore", map[string]any{"key": "abc"}).AssertNotFound()
	b.viewer.PostJSON("/admin/_action/cakes/restore", map[string]any{"key": own}).AssertForbidden()
	if got := b.state(t, own); got != "trash" {
		t.Fatalf("restored without permission: %s", got)
	}
	res := b.staff.PostJSON("/admin/_action/cakes/restore", map[string]any{"key": own}).AssertOK()
	if n := notification(t, res.Body); n.Status != tinoschema.NotificationSuccess || n.Title != "Đã khôi phục 1 bản ghi" {
		t.Errorf("restore: %+v", n)
	}
	if got := b.state(t, own); got != "live" {
		t.Errorf("after restore: %s", got)
	}

	x, y := b.cake(t, "X", b.staffID, true), b.cake(t, "Y", b.staffID, true)
	b.staff.PostJSON("/admin/_action/cakes/bulk_restore", map[string]any{"ids": []string{x, others}}).AssertNotFound()
	b.staff.PostJSON("/admin/_action/cakes/bulk_restore", map[string]any{"ids": []string{}}).AssertStatus(422)
	res = b.staff.PostJSON("/admin/_action/cakes/bulk_restore", map[string]any{"ids": []string{x, y, x}}).AssertOK()
	if n := notification(t, res.Body); n.Title != "Đã khôi phục 2 bản ghi" {
		t.Errorf("bulk restore: %+v", n)
	}
}

func TestForceDeleteNeedsItsOwnPermissionAndAForeignKeyIs409(t *testing.T) {
	b := newBakery(t)
	own := b.cake(t, "Của mình", b.staffID, true)
	live := b.cake(t, "Đang bán", 0, false)

	b.staff.PostJSON("/admin/_action/cakes/force_delete", map[string]any{"key": own}).AssertForbidden()
	res := b.staff.PostJSON("/admin/_action/cakes/bulk_force_delete", map[string]any{"ids": []string{own}}).AssertOK()
	if n := notification(t, res.Body); n.Status != tinoschema.NotificationWarning || n.Title != "Đã xóa vĩnh viễn 0 trong 1 bản ghi" ||
		n.Body != "1 bản ghi không có quyền xóa vĩnh viễn." {
		t.Errorf("staff bulk force delete: %+v", n)
	}
	b.admin.PostJSON("/admin/_action/cakes/force_delete", map[string]any{"key": live}).AssertNotFound()
	res = b.admin.PostJSON("/admin/_action/cakes/force_delete", map[string]any{"key": own}).AssertOK()
	if n := notification(t, res.Body); n.Title != "Đã xóa vĩnh viễn 1 bản ghi" {
		t.Errorf("force delete: %+v", n)
	}
	if got := b.state(t, own); got != "gone" {
		t.Errorf("after force delete: %s", got)
	}

	free, used := b.cake(t, "Không ai dùng", 0, true), b.cake(t, "Đang có miếng", 0, true)
	usedID, _ := strconv.ParseInt(used, 10, 64)
	if err := model.Create(b.c.Context(), &Slice{CakeID: usedID, Label: "Miếng 1"}); err != nil {
		t.Fatal(err)
	}
	res = b.admin.PostJSON("/admin/_action/cakes/bulk_force_delete", map[string]any{"ids": []string{free, used}}).AssertStatus(409)
	sameJSON(t, []byte(res.Body), []byte(`{"message":"Không xóa vĩnh viễn được vì dữ liệu khác vẫn đang liên kết tới bản ghi này."}`))
	if b.state(t, free) != "trash" || b.state(t, used) != "trash" {
		t.Errorf("a refused batch changed records")
	}
	// A resource without soft deletes has no trash action.
	b.admin.PostJSON("/admin/_action/slices/restore", map[string]any{"key": "1"}).AssertNotFound()
}

func TestChartRange(t *testing.T) {
	chart := tinoleaf.NewChartWidget[User]("doanh-thu", "Doanh thu theo ngày").
		Bar().
		Ranges(tinoleaf.ChartRange{Key: "7d", Label: "7 ngày"}, tinoleaf.ChartRange{Key: "30d", Label: "30 ngày"}).
		DefaultRange("7d").
		CanView(onlyAdmin).
		Load(func(ctx tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
			return tinoleaf.NewChartData([]string{"01/12", "02/12"}).
				Summary(ctx.Range).
				Series(tinoleaf.NewChartSeries("Doanh thu", []float64{100000, 250000})), nil
		})
	broken := tinoleaf.NewChartWidget[User]("hong", "Biểu đồ hỏng").Line().
		Load(func(tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
			return tinoleaf.NewChartData([]string{"01/12", "02/12"}).Series(tinoleaf.NewChartSeries("Đơn", []float64{1})), nil
		})
	c := newApp(t, adminPanel().Resource(cakeResource()).Widget(chart).Widget(broken))
	admin := c.ActingAs(makeUser(t, c, "admin@example.vn", true, false))
	viewer := c.ActingAs(makeUser(t, c, viewerEmail, true, false))

	summary := func(url string) string {
		res := admin.Get(url).AssertOK()
		assertSchema(t, "ChartWidgetData", res.Body)
		var data tinoschema.ChartWidgetData
		if err := json.Unmarshal([]byte(res.Body), &data); err != nil {
			t.Fatal(err)
		}
		return data.Summary
	}
	if got := summary("/admin/_widgets/doanh-thu"); got != "7d" {
		t.Errorf("default range: %q", got)
	}
	if got := summary("/admin/_widgets/doanh-thu?range=30d"); got != "30d" {
		t.Errorf("asked range: %q", got)
	}
	res := admin.Get("/admin/_widgets/doanh-thu?range=1y").AssertStatus(422)
	assertSchema(t, "ValidationError", res.Body)
	// Permission comes before the range.
	viewer.Get("/admin/_widgets/doanh-thu?range=1y").AssertForbidden()
	res = admin.Get("/admin/_widgets/hong").AssertStatus(500)
	sameJSON(t, []byte(res.Body), []byte(`{"message":"The widget could not be loaded."}`))
}
