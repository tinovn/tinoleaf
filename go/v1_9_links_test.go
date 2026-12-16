package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"log/slog"
	"strconv"
	"strings"
	"sync"
	"testing"

	"go.laravel.com/auth"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type captureWarnHandler struct {
	mu       sync.Mutex
	messages []string
}

func (h *captureWarnHandler) Enabled(_ context.Context, level slog.Level) bool {
	return level >= slog.LevelWarn
}

func (h *captureWarnHandler) Handle(_ context.Context, r slog.Record) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.messages = append(h.messages, r.Message)
	return nil
}

func (h *captureWarnHandler) WithAttrs([]slog.Attr) slog.Handler { return h }
func (h *captureWarnHandler) WithGroup(string) slog.Handler      { return h }

func (h *captureWarnHandler) count(substr string) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	n := 0
	for _, m := range h.messages {
		if strings.Contains(m, substr) {
			n++
		}
	}
	return n
}

func (h *captureWarnHandler) reset() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.messages = nil
}

func TestV19LinksProjectionSafetyWarnOnceAndCSV(t *testing.T) {
	warnCap := &captureWarnHandler{}
	prevLogger := slog.Default()
	slog.SetDefault(slog.New(warnCap))
	t.Cleanup(func() { slog.SetDefault(prevLogger) })

	// Map item titles to URLs under test (valid, empty, and every unsafe class).
	urlByTitle := map[string]string{
		"ok_order":      "/admin/orders/1",
		"ok_root":       "/",
		"ok_max_len":    "/" + strings.Repeat("a", 2047),
		"empty_url":     "",
		"bad_js":        "javascript:alert(1)",
		"bad_proto_rel": "//evil.example",
		"bad_backslash": `/a\b`,
		"bad_space":     "/a b",
		"bad_http":      "http://x",
		"bad_too_long":  "/" + strings.Repeat("a", 2048),
		"bad_tab":       "/a\tb",
		"bad_newline":   "/a\nb",
		"bad_nul":       "/a\x00b",
		"bad_del":       "/a\x7fb",
	}

	childRes := &tinoleaf.Resource[V18GroupItem, User]{
		Slug:        "v19-link-items",
		Label:       "mục",
		PluralLabel: "Mục",
		Query:       func(context.Context, *User) *model.Builder[V18GroupItem] { return model.Query[V18GroupItem]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18GroupItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanUpdate: func(*V18GroupItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*V18GroupItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		Table: func(gi *V18GroupItem) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(
					tinoleaf.NewTextColumn(&gi.Title).
						Label("Tiêu đề").
						URL(func(rec *V18GroupItem) string { return urlByTitle[rec.Title] }),
				).
				Column(
					tinoleaf.NewTextColumn(&gi.Kind).
						Label("Tệp").
						URL(func(rec *V18GroupItem) string {
							if rec.Kind == "dl" {
								return fmt.Sprintf("/admin/_files/v19-link-items/%d/file", rec.ID)
							}
							return ""
						}).
						Download(),
				).
				ExportCSV(
					tinoleaf.NewCSVExport[User]().
						Filename("links.csv").
						CanExport(func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }),
				).
				ViewAction()
		},
		Infolist: func(gi *V18GroupItem) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().
				Entry(
					tinoleaf.NewTextEntry(&gi.Title).
						Label("Tiêu đề").
						URL(func(rec *V18GroupItem) string { return urlByTitle[rec.Title] }),
				).
				Entry(
					tinoleaf.NewTextEntry(&gi.Kind).
						Label("Tải về").
						URL(func(rec *V18GroupItem) string {
							if rec.Kind == "dl" {
								return fmt.Sprintf("/admin/_files/v19-link-items/%d/file", rec.ID)
							}
							return ""
						}).
						Download(),
				)
		},
	}

	plainRes := &tinoleaf.Resource[V18Tag, User]{
		Slug:        "v19-plain-tags",
		Label:       "nhãn",
		PluralLabel: "Nhãn",
		Query:       func(context.Context, *User) *model.Builder[V18Tag] { return model.Query[V18Tag]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate:   func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanDelete:   func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table:       func(tg *V18Tag) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&tg.Name)) },
		Infolist: func(tg *V18Tag) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&tg.Name))
		},
	}

	parentRes := &tinoleaf.Resource[V18Group, User]{
		Slug:        "v19-groups",
		Label:       "nhóm",
		PluralLabel: "Nhóm",
		Query:       func(context.Context, *User) *model.Builder[V18Group] { return model.Query[V18Group]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate:   func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanDelete:   func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(g *V18Group) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&g.Name)).ViewAction()
		},
		Infolist: func(g *V18Group) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&g.Name))
		},
		Relations: []tinoleaf.RelationOf[V18Group, User]{
			tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("items", childRes, func(gi *V18GroupItem) any { return &gi.GroupID }).
				Title("Mục liên quan").
				Table(func(gi *V18GroupItem) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(
						tinoleaf.NewTextColumn(&gi.Title).
							URL(func(rec *V18GroupItem) string { return urlByTitle[rec.Title] }),
					)
				}),
		},
	}

	widget := tinoleaf.NewTableWidget("recent-links", childRes, 25, func(gi *V18GroupItem) []tinoleaf.Column {
		return []tinoleaf.Column{
			tinoleaf.NewTextColumn(&gi.Title).URL(func(rec *V18GroupItem) string { return urlByTitle[rec.Title] }),
		}
	}).Title("Liên kết gần đây")

	c := newApp(t, adminPanel().Resource(childRes).Resource(plainRes).Resource(parentRes).Widget(widget))
	makeUser(t, c, "admin@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	grp := V18Group{Name: "G1", Position: 1}
	if err := model.Create(c.Context(), &grp); err != nil {
		t.Fatal(err)
	}
	gid := strconv.FormatInt(grp.ID, 10)

	orderedTitles := []string{
		"ok_order", "ok_root", "ok_max_len", "empty_url",
		"bad_js", "bad_proto_rel", "bad_backslash", "bad_space",
		"bad_http", "bad_too_long", "bad_tab", "bad_newline", "bad_nul", "bad_del",
	}
	idsByTitle := map[string]int64{}
	for _, title := range orderedTitles {
		kind := "plain"
		if title == "ok_order" {
			kind = "dl"
		}
		rec := V18GroupItem{GroupID: grp.ID, Title: title, Kind: kind, Stock: 1}
		if err := model.Create(c.Context(), &rec); err != nil {
			t.Fatal(err)
		}
		idsByTitle[title] = rec.ID
	}
	plainTag := V18Tag{Name: "Plain", Position: 1}
	if err := model.Create(c.Context(), &plainTag); err != nil {
		t.Fatal(err)
	}

	// 1. Schema emits link: "page" and link: "download" on table and infolist.
	listSchema := c.Get("/admin/_schema?page=v19-link-items")
	listSchema.AssertStatus(200)
	assertSchema(t, "Page", listSchema.Body)
	if !strings.Contains(listSchema.Body, `"link":"page"`) || !strings.Contains(listSchema.Body, `"link":"download"`) {
		t.Fatalf("table schema missing link modes:\n%s", listSchema.Body)
	}
	viewSchema := c.Get("/admin/_schema?page=v19-link-items/" + strconv.FormatInt(idsByTitle["ok_order"], 10))
	viewSchema.AssertStatus(200)
	assertSchema(t, "Page", viewSchema.Body)
	if !strings.Contains(viewSchema.Body, `"link":"page"`) || !strings.Contains(viewSchema.Body, `"link":"download"`) {
		t.Fatalf("infolist schema missing link modes:\n%s", viewSchema.Body)
	}

	// 2. GET _rows emits _urls ONLY for safe non-empty URLs and warns at most ONCE per column!
	warnCap.reset()
	rowsRes := c.Get("/admin/_rows/v19-link-items?per_page=25")
	rowsRes.AssertStatus(200)
	assertSchema(t, "Rows", rowsRes.Body)

	var rows tinoschema.Rows
	if err := json.Unmarshal([]byte(rowsRes.Body), &rows); err != nil {
		t.Fatalf("decode rows: %v", err)
	}
	byTitle := map[string]tinoschema.Row{}
	for _, row := range rows.Data {
		var title string
		_ = json.Unmarshal(row.Values["title"].Raw(), &title)
		byTitle[title] = row
	}
	// Safe URLs kept.
	if got := byTitle["ok_order"].URLs["title"]; got != "/admin/orders/1" {
		t.Fatalf("ok_order title url = %q, want /admin/orders/1", got)
	}
	wantDL := fmt.Sprintf("/admin/_files/v19-link-items/%d/file", idsByTitle["ok_order"])
	if got := byTitle["ok_order"].URLs["kind"]; got != wantDL {
		t.Fatalf("ok_order kind url = %q, want %q", got, wantDL)
	}
	if got := byTitle["ok_root"].URLs["title"]; got != "/" {
		t.Fatalf("ok_root title url = %q, want /", got)
	}
	if got := byTitle["ok_max_len"].URLs["title"]; got != urlByTitle["ok_max_len"] {
		t.Fatalf("ok_max_len title url length = %d, want 2048", len(got))
	}
	// Empty & unsafe URLs dropped (no _urls map at all for those rows).
	for _, title := range []string{"empty_url", "bad_js", "bad_proto_rel", "bad_backslash", "bad_space", "bad_http", "bad_too_long", "bad_tab", "bad_newline", "bad_nul", "bad_del"} {
		if len(byTitle[title].URLs) != 0 {
			t.Fatalf("%s expected empty _urls, got %#v", title, byTitle[title].URLs)
		}
	}
	// Warning fired AT MOST ONCE for the `title` column despite 10 bad rows!
	if n := warnCap.count("ignored unsafe column URL"); n != 1 {
		t.Fatalf("expected exactly 1 unsafe column URL warning per request, got %d", n)
	}

	// 3. _urls key is completely absent when a table / infolist has no URL column/entry.
	plainRows := c.Get("/admin/_rows/v19-plain-tags")
	plainRows.AssertStatus(200)
	assertSchema(t, "Rows", plainRows.Body)
	if strings.Contains(plainRows.Body, `"_urls"`) {
		t.Fatalf("plain table should omit _urls, got:\n%s", plainRows.Body)
	}
	plainInfo := c.Get("/admin/_infolist/v19-plain-tags/" + strconv.FormatInt(plainTag.ID, 10))
	plainInfo.AssertStatus(200)
	assertSchema(t, "InfolistRecord", plainInfo.Body)
	if strings.Contains(plainInfo.Body, `"_urls"`) {
		t.Fatalf("plain infolist should omit _urls, got:\n%s", plainInfo.Body)
	}

	// 4. RelationManager _rows emits Row._urls.
	relRows := c.Get("/admin/_relations/v19-groups/" + gid + "/items/_rows?per_page=25")
	relRows.AssertStatus(200)
	assertSchema(t, "Rows", relRows.Body)
	if !strings.Contains(relRows.Body, `"/admin/orders/1"`) || strings.Contains(relRows.Body, `javascript:`) {
		t.Fatalf("relation _rows _urls unexpected:\n%s", relRows.Body)
	}

	// 5. TableWidget emits Row._urls.
	wRes := c.Get("/admin/_widgets/recent-links")
	wRes.AssertStatus(200)
	assertSchema(t, "TableWidgetData", wRes.Body)
	if !strings.Contains(wRes.Body, `"/admin/orders/1"`) || strings.Contains(wRes.Body, `//evil.example`) {
		t.Fatalf("table widget _urls unexpected:\n%s", wRes.Body)
	}

	// 6. GET _infolist emits _urls for safe URLs, drops unsafe URLs (with warning), omits on empty URL (no warning).
	warnCap.reset()
	okInfo := c.Get("/admin/_infolist/v19-link-items/" + strconv.FormatInt(idsByTitle["ok_order"], 10))
	okInfo.AssertStatus(200)
	assertSchema(t, "InfolistRecord", okInfo.Body)
	var recInfo tinoschema.InfolistRecord
	if err := json.Unmarshal([]byte(okInfo.Body), &recInfo); err != nil {
		t.Fatal(err)
	}
	if recInfo.URLs["title"] != "/admin/orders/1" || recInfo.URLs["kind"] != wantDL {
		t.Fatalf("infolist _urls = %#v", recInfo.URLs)
	}
	if warnCap.count("ignored unsafe entry URL") != 0 {
		t.Fatalf("safe infolist should not warn")
	}

	emptyInfo := c.Get("/admin/_infolist/v19-link-items/" + strconv.FormatInt(idsByTitle["empty_url"], 10))
	emptyInfo.AssertStatus(200)
	assertSchema(t, "InfolistRecord", emptyInfo.Body)
	if strings.Contains(emptyInfo.Body, `"_urls"`) {
		t.Fatalf("empty-url infolist should omit _urls: %s", emptyInfo.Body)
	}
	if warnCap.count("ignored unsafe entry URL") != 0 {
		t.Fatalf("empty entry URL should not warn")
	}

	badInfo := c.Get("/admin/_infolist/v19-link-items/" + strconv.FormatInt(idsByTitle["bad_js"], 10))
	badInfo.AssertStatus(200)
	assertSchema(t, "InfolistRecord", badInfo.Body)
	if strings.Contains(badInfo.Body, `"_urls"`) {
		t.Fatalf("unsafe infolist should drop _urls: %s", badInfo.Body)
	}
	if warnCap.count("ignored unsafe entry URL") != 1 {
		t.Fatalf("unsafe entry URL should warn once")
	}

	// 7. CSV export writes plain text cells only (no URLs).
	csvRes := c.Get("/admin/_export/v19-link-items")
	csvRes.AssertStatus(200)
	if !strings.Contains(csvRes.Body, "ok_order,dl") || strings.Contains(csvRes.Body, "/admin/orders/1") || strings.Contains(csvRes.Body, "/_files/") {
		t.Fatalf("CSV export should contain only plain text, got:\n%s", csvRes.Body)
	}
}

func TestV19LinksBootChecks(t *testing.T) {
	baseChild := func() *tinoleaf.Resource[V18GroupItem, User] {
		return &tinoleaf.Resource[V18GroupItem, User]{
			Slug:        "items",
			Label:       "item",
			PluralLabel: "Items",
			Query:       func(context.Context, *User) *model.Builder[V18GroupItem] { return model.Query[V18GroupItem]() },
			CanViewAny:  func(context.Context, *User) error { return nil },
			CanView:     func(*V18GroupItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanCreate:   func(context.Context, *User) error { return nil },
			CanUpdate:   func(*V18GroupItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanDelete:   func(*V18GroupItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			Table: func(gi *V18GroupItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&gi.Title))
			},
		}
	}
	baseParent := func() *tinoleaf.Resource[V18Group, User] {
		return &tinoleaf.Resource[V18Group, User]{
			Slug:        "groups",
			Label:       "group",
			PluralLabel: "Groups",
			Query:       func(context.Context, *User) *model.Builder[V18Group] { return model.Query[V18Group]() },
			CanViewAny:  func(context.Context, *User) error { return nil },
			CanView:     func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanCreate:   func(context.Context, *User) error { return nil },
			CanUpdate:   func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanDelete:   func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			Table:       func(g *V18Group) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&g.Name)) },
		}
	}

	cases := map[string]struct {
		build func() *tinoleaf.Panel[User]
		want  string
	}{
		"table column Download without URL": {
			build: func() *tinoleaf.Panel[User] {
				r := baseChild()
				r.Table = func(gi *V18GroupItem) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&gi.Title).Download())
				}
				return adminPanel().Resource(r)
			},
			want: "sets Download() without URL(..)",
		},
		"table column URL wrong model type": {
			build: func() *tinoleaf.Panel[User] {
				r := baseChild()
				r.Table = func(gi *V18GroupItem) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&gi.Title).URL(func(*V18Tag) string { return "/x" }))
				}
				return adminPanel().Resource(r)
			},
			want: "URL(..) model type",
		},
		"relation table column Download without URL": {
			build: func() *tinoleaf.Panel[User] {
				child := baseChild()
				parent := baseParent()
				parent.Relations = []tinoleaf.RelationOf[V18Group, User]{
					tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("items", child, func(gi *V18GroupItem) any { return &gi.GroupID }).
						Title("Items").
						Table(func(gi *V18GroupItem) *tinoleaf.Table {
							return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&gi.Title).Download())
						}),
				}
				return adminPanel().Resource(parent).Resource(child)
			},
			want: "sets Download() without URL(..)",
		},
		"table widget column Download without URL": {
			build: func() *tinoleaf.Panel[User] {
				r := baseChild()
				w := tinoleaf.NewTableWidget("bad-links", r, 5, func(gi *V18GroupItem) []tinoleaf.Column {
					return []tinoleaf.Column{tinoleaf.NewTextColumn(&gi.Title).Download()}
				}).Title("Bad")
				return adminPanel().Resource(r).Widget(w)
			},
			want: "sets Download() without URL(..)",
		},
		"table widget column URL wrong model type": {
			build: func() *tinoleaf.Panel[User] {
				r := baseChild()
				w := tinoleaf.NewTableWidget("bad-model", r, 5, func(gi *V18GroupItem) []tinoleaf.Column {
					return []tinoleaf.Column{tinoleaf.NewTextColumn(&gi.Title).URL(func(*V18Tag) string { return "/x" })}
				}).Title("Bad")
				return adminPanel().Resource(r).Widget(w)
			},
			want: "URL(..) model type",
		},
		"infolist entry Download without URL": {
			build: func() *tinoleaf.Panel[User] {
				r := baseChild()
				r.Infolist = func(gi *V18GroupItem) *tinoleaf.Infolist {
					return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&gi.Title).Download())
				}
				return adminPanel().Resource(r)
			},
			want: "sets Download() without URL(..)",
		},
		"infolist entry URL wrong model type": {
			build: func() *tinoleaf.Panel[User] {
				r := baseChild()
				r.Infolist = func(gi *V18GroupItem) *tinoleaf.Infolist {
					return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&gi.Title).URL(func(*V18Tag) string { return "/x" }))
				}
				return adminPanel().Resource(r)
			},
			want: "URL(..) model type",
		},
	}

	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			err := panelError(t, tc.build())
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}
}
