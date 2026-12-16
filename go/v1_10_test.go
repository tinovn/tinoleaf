package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"html"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func extractBootJSON(t *testing.T, htmlBody string) string {
	t.Helper()
	match := bootAttr.FindStringSubmatch(htmlBody)
	if len(match) != 2 {
		t.Fatalf("data-boot attribute missing from shell:\n%s", htmlBody)
	}
	return html.UnescapeString(match[1])
}

func TestV110ChromeColorBootAndPage(t *testing.T) {
	themed := tinoleaf.NewPanel[User]("themed").
		Path("/themed").
		Brand("Bếp & Kho").
		BrandColor("#0f766e").
		ChromeColor("#0f2a6e").
		Access(viewPanel)
	plain := tinoleaf.NewPanel[User]("plain").
		Path("/plain").
		Brand("Cửa hàng").
		Access(viewPanel)

	c := newApp(t, themed, plain)
	boss := makeUser(t, c, "boss@example.vn", true, false)

	// 1. Themed panel emits chrome_color in both HTML shell Boot and _schema Page.
	shellRes := c.Get("/themed").AssertOK()
	bootRaw := extractBootJSON(t, shellRes.Body)
	assertSchema(t, "Boot", bootRaw)
	var boot tinoschema.Boot
	if err := json.Unmarshal([]byte(bootRaw), &boot); err != nil {
		t.Fatalf("decode themed boot: %v", err)
	}
	if boot.Panel.Brand.ChromeColor != "#0f2a6e" || boot.Panel.Brand.Color != "#0f766e" {
		t.Fatalf("themed boot brand = %+v, want color=#0f766e chrome_color=#0f2a6e", boot.Panel.Brand)
	}

	pageRes := c.ActingAs(boss).GetJSON("/themed/_schema?page=").AssertOK()
	assertSchema(t, "Page", pageRes.Body)
	var page tinoschema.Page
	if err := json.Unmarshal([]byte(pageRes.Body), &page); err != nil {
		t.Fatalf("decode themed page: %v", err)
	}
	if page.Panel.Brand.ChromeColor != "#0f2a6e" || page.Panel.Brand.Color != "#0f766e" {
		t.Fatalf("themed page brand = %+v, want color=#0f766e chrome_color=#0f2a6e", page.Panel.Brand)
	}

	// 2. Panel without ChromeColor omits chrome_color completely in both Boot and Page.
	plainShell := c.Get("/plain").AssertOK()
	plainBootRaw := extractBootJSON(t, plainShell.Body)
	assertSchema(t, "Boot", plainBootRaw)
	if strings.Contains(plainBootRaw, "chrome_color") {
		t.Fatalf("plain boot should omit chrome_color: %s", plainBootRaw)
	}

	plainPage := c.ActingAs(boss).GetJSON("/plain/_schema?page=").AssertOK()
	assertSchema(t, "Page", plainPage.Body)
	if strings.Contains(plainPage.Body, "chrome_color") {
		t.Fatalf("plain page should omit chrome_color: %s", plainPage.Body)
	}
}

func TestV110ChromeColorBootChecks(t *testing.T) {
	badColors := []string{
		"#12345",
		"blue",
		"#12345g",
		"#1234567",
		"0f2a6e",
		"   ",
	}
	for _, color := range badColors {
		t.Run(fmt.Sprintf("%q", color), func(t *testing.T) {
			err := panelError(t, adminPanel().ChromeColor(color))
			if err == nil || !strings.Contains(err.Error(), "chrome colour") {
				t.Fatalf("ChromeColor(%q) error = %v, want chrome colour error", color, err)
			}
		})
	}
}

func TestV110LinkActionsRowsPageAndDispatch(t *testing.T) {
	warnCap := &captureWarnHandler{}
	prevLogger := slog.Default()
	slog.SetDefault(slog.New(warnCap))
	t.Cleanup(func() { slog.SetDefault(prevLogger) })

	urlByName := map[string]string{
		"ok_normal":     "/admin/orders/1",
		"ok_root":       "/",
		"ok_max_len":    "/" + strings.Repeat("a", 2047),
		"empty_url":     "",
		"denied_row":    "/admin/orders/999",
		"trashed_row":   "/admin/orders/777",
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

	var deniedRowURLCalls atomic.Int64
	var trashedRowURLCalls atomic.Int64
	var pageOnlyDeniedCalls atomic.Int64

	openDetail := tinoleaf.NewAction[Cake, User]("open-detail", "Mở chi tiết").
		Icon(tinoschema.IconUser).
		NewTab().
		CanRun(func(c *Cake) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				return auth.Allow(u.IsAdmin && c.Name != "denied_row")
			}
		}).
		URL(func(c *Cake) string {
			if c.Name == "denied_row" {
				deniedRowURLCalls.Add(1)
			}
			if c.DeletedAt != nil {
				trashedRowURLCalls.Add(1)
			}
			return urlByName[c.Name]
		})

	pageOnlyLink := tinoleaf.NewAction[Cake, User]("view-origin", "Xem nguồn").
		Icon(tinoschema.IconTag).
		CanRun(func(c *Cake) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				return auth.Allow(u.IsAdmin && c.Name != "denied_row")
			}
		}).
		URL(func(c *Cake) string {
			if c.Name == "denied_row" {
				pageOnlyDeniedCalls.Add(1)
			}
			return urlByName[c.Name]
		})

	plainAction := tinoleaf.NewAction[Cake, User]("plain-run", "Chạy thường").
		CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
		Handle(func(_ tinoleaf.ActionContext[User], c *Cake) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("OK " + c.Name), nil
		})

	sliceLink := tinoleaf.NewAction[Slice, User]("open-cake", "Xem bánh").
		Icon(tinoschema.IconCube).
		CanRun(func(*Slice) auth.Ability[User] { return viewPanel }).
		URL(func(s *Slice) string {
			if s.Label == "bad" {
				return "javascript:alert(1)"
			}
			return fmt.Sprintf("/admin/cakes/%d", s.CakeID)
		})

	slicesRes := &tinoleaf.Resource[Slice, User]{
		Slug:        "slices",
		Icon:        tinoschema.IconCube,
		Label:       "miếng",
		PluralLabel: "Miếng bánh",
		Query:       func(context.Context, *User) *model.Builder[Slice] { return model.Query[Slice]() },
		CanViewAny:  viewPanel,
		CanView:     func(*Slice) auth.Ability[User] { return viewPanel },
		CanCreate:   viewPanel,
		CanUpdate:   func(*Slice) auth.Ability[User] { return viewPanel },
		CanDelete:   func(*Slice) auth.Ability[User] { return viewPanel },
		Table: func(s *Slice) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&s.Label).Label("Nhãn")).
				Action(sliceLink)
		},
	}

	// Only admin@example.vn passes CanViewAny on cakes, so another panel admin (no-list@example.vn)
	// can verify POST _action returns 404 before CanViewAny (not 403).
	canListCakes := func(_ context.Context, u *User) error {
		return auth.Allow(u.Email == "admin@example.vn")
	}

	cakesRes := &tinoleaf.Resource[Cake, User]{
		Slug:        "cakes",
		Icon:        tinoschema.IconCube,
		Label:       "bánh",
		PluralLabel: "Bánh",
		SoftDelete:  func(c *Cake) **time.Time { return &c.DeletedAt },
		Query:       func(context.Context, *User) *model.Builder[Cake] { return model.Query[Cake]() },
		CanViewAny:  canListCakes,
		CanView:     func(*Cake) auth.Ability[User] { return canListCakes },
		CanCreate:   canListCakes,
		CanUpdate:   func(*Cake) auth.Ability[User] { return canListCakes },
		CanDelete:   func(*Cake) auth.Ability[User] { return canListCakes },
		Table: func(c *Cake) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).
				Action(openDetail).
				Action(plainAction).
				ViewAction().
				EditAction().
				EmptyState("Chưa có bánh", "Thêm bánh để bắt đầu.").
				EmptyAction("Xem danh mục", "/admin/categories")
		},
		Form: func(c *Cake) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		Infolist: func(c *Cake) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
		},
		HeaderActions: []tinoleaf.RecordAction[Cake, User]{
			openDetail,
			pageOnlyLink,
			plainAction,
		},
		Relations: []tinoleaf.RelationOf[Cake, User]{
			tinoleaf.NewHasMany[Cake, Slice, User]("slices", slicesRes, func(s *Slice) any { return &s.CakeID }).
				Title("Miếng bánh"),
		},
	}

	plainCats := &tinoleaf.Resource[Category, User]{
		Slug:        "plain-cats",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Query:       func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny:  viewPanel,
		CanView:     func(*Category) auth.Ability[User] { return viewPanel },
		CanCreate:   viewPanel,
		CanUpdate:   func(*Category) auth.Ability[User] { return viewPanel },
		CanDelete:   func(*Category) auth.Ability[User] { return viewPanel },
		Table: func(cat *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&cat.Name).Label("Tên"))
		},
	}

	cakesWidget := tinoleaf.NewTableWidget("recent-cakes", cakesRes, 25, func(c *Cake) []tinoleaf.Column {
		return []tinoleaf.Column{tinoleaf.NewTextColumn(&c.Name).Label("Tên")}
	}).Title("Bánh gần đây")

	c := newApp(t, adminPanel().Resource(cakesRes).Resource(slicesRes).Resource(plainCats).Widget(cakesWidget))
	boss := makeUser(t, c, "admin@example.vn", true, false)
	noListAdmin := makeUser(t, c, "no-list@example.vn", true, false)

	names := []string{
		"ok_normal", "ok_root", "ok_max_len", "empty_url", "denied_row", "trashed_row",
		"bad_js", "bad_proto_rel", "bad_backslash", "bad_space", "bad_http",
		"bad_too_long", "bad_tab", "bad_newline", "bad_nul", "bad_del",
	}
	ids := map[string]int64{}
	trashedAt := time.Now().Add(-time.Hour)
	for _, name := range names {
		cake := Cake{Name: name}
		if name == "trashed_row" {
			cake.DeletedAt = &trashedAt
		}
		if err := model.Create(c.Context(), &cake); err != nil {
			t.Fatal(err)
		}
		ids[name] = cake.ID
	}
	if err := model.Create(c.Context(), &Slice{CakeID: ids["ok_normal"], Label: "good"}); err != nil {
		t.Fatal(err)
	}
	if err := model.Create(c.Context(), &Slice{CakeID: ids["ok_normal"], Label: "bad"}); err != nil {
		t.Fatal(err)
	}
	if err := model.Create(c.Context(), &Category{Name: "Plain"}); err != nil {
		t.Fatal(err)
	}

	as := c.ActingAs(boss)

	// 1. Table schema emits link: true and new_tab: true without url, plus static empty_state.action.
	listSchema := as.GetJSON("/admin/_schema?page=cakes").AssertOK()
	assertSchema(t, "Page", listSchema.Body)
	var listPage tinoschema.Page
	if err := json.Unmarshal([]byte(listSchema.Body), &listPage); err != nil {
		t.Fatal(err)
	}
	var foundLinkAction *tinoschema.CustomAction
	for _, ra := range listPage.Table.Actions {
		if ra.Type == tinoschema.RowActionCustom && ra.Custom != nil && ra.Custom.Name == "open-detail" {
			foundLinkAction = ra.Custom
		}
	}
	if foundLinkAction == nil || !foundLinkAction.Link || !foundLinkAction.NewTab || foundLinkAction.URL != "" {
		t.Fatalf("table schema link action = %+v, want link=true new_tab=true url=\"\"", foundLinkAction)
	}
	if listPage.Table.EmptyState == nil || listPage.Table.EmptyState.Action == nil ||
		listPage.Table.EmptyState.Action.Label != "Xem danh mục" ||
		listPage.Table.EmptyState.Action.URL != "/admin/categories" {
		t.Fatalf("table empty_state = %+v", listPage.Table.EmptyState)
	}

	// 2. GET _rows with trashed=with: verifies _can.actions, _action_urls, closure order, trash, bad URLs, warn-once.
	warnCap.reset()
	deniedRowURLCalls.Store(0)
	trashedRowURLCalls.Store(0)

	rowsRes := as.GetJSON("/admin/_rows/cakes?per_page=25&trashed=with").AssertOK()
	assertSchema(t, "Rows", rowsRes.Body)
	var rows tinoschema.Rows
	if err := json.Unmarshal([]byte(rowsRes.Body), &rows); err != nil {
		t.Fatal(err)
	}
	byName := map[string]tinoschema.Row{}
	for _, row := range rows.Data {
		var name string
		_ = json.Unmarshal(row.Values["name"].Raw(), &name)
		byName[name] = row
	}

	for _, name := range []string{"ok_normal", "ok_root", "ok_max_len"} {
		row := byName[name]
		if !row.Can.Actions["open-detail"] {
			t.Fatalf("%s: _can.actions[open-detail] = false, want true", name)
		}
		if row.ActionURLs["open-detail"] != urlByName[name] {
			t.Fatalf("%s: _action_urls[open-detail] = %q, want %q", name, row.ActionURLs["open-detail"], urlByName[name])
		}
	}
	for _, name := range []string{
		"empty_url", "denied_row", "trashed_row",
		"bad_js", "bad_proto_rel", "bad_backslash", "bad_space", "bad_http",
		"bad_too_long", "bad_tab", "bad_newline", "bad_nul", "bad_del",
	} {
		row := byName[name]
		if row.Can.Actions["open-detail"] {
			t.Fatalf("%s: _can.actions[open-detail] = true, want false", name)
		}
		if len(row.ActionURLs) != 0 {
			t.Fatalf("%s: _action_urls = %#v, want empty", name, row.ActionURLs)
		}
	}
	if deniedRowURLCalls.Load() != 0 {
		t.Fatalf("URL closure called %d times for CanRun=false row, want 0", deniedRowURLCalls.Load())
	}
	if trashedRowURLCalls.Load() != 0 {
		t.Fatalf("URL closure called %d times for trashed row, want 0", trashedRowURLCalls.Load())
	}
	if n := warnCap.count("ignored unsafe action URL"); n != 1 {
		t.Fatalf("unsafe action URL warning count = %d, want 1", n)
	}

	// 3. Plain table without link actions omits _action_urls entirely.
	plainRows := as.GetJSON("/admin/_rows/plain-cats").AssertOK()
	assertSchema(t, "Rows", plainRows.Body)
	if strings.Contains(plainRows.Body, `"_action_urls"`) {
		t.Fatalf("plain table should omit _action_urls:\n%s", plainRows.Body)
	}

	// 4. RelationManager _rows and TableWidget inherit row link actions through the shared projector.
	relRowsRes := as.GetJSON("/admin/_relations/cakes/" + strconv.FormatInt(ids["ok_normal"], 10) + "/slices/_rows").AssertOK()
	assertSchema(t, "Rows", relRowsRes.Body)
	var relRows tinoschema.Rows
	if err := json.Unmarshal([]byte(relRowsRes.Body), &relRows); err != nil {
		t.Fatal(err)
	}
	wantCakeURL := fmt.Sprintf("/admin/cakes/%d", ids["ok_normal"])
	for _, row := range relRows.Data {
		var label string
		_ = json.Unmarshal(row.Values["label"].Raw(), &label)
		if label == "good" {
			if !row.Can.Actions["open-cake"] || row.ActionURLs["open-cake"] != wantCakeURL {
				t.Fatalf("relation good row = %+v, want open-cake -> %s", row, wantCakeURL)
			}
		} else if row.Can.Actions["open-cake"] || len(row.ActionURLs) != 0 {
			t.Fatalf("relation bad row should drop unsafe link action: %+v", row)
		}
	}

	widgetRes := as.GetJSON("/admin/_widgets/recent-cakes").AssertOK()
	assertSchema(t, "TableWidgetData", widgetRes.Body)
	if !strings.Contains(widgetRes.Body, `"_action_urls":{"open-detail":"/admin/orders/1"}`) {
		t.Fatalf("table widget missing _action_urls:\n%s", widgetRes.Body)
	}

	// 5. Page.actions on both edit and view pages: valid, denied (no closure call), empty, unsafe, trashed.
	for _, suffix := range []string{"", "/edit"} {
		t.Run("page_actions"+suffix, func(t *testing.T) {
			// Valid record
			okRes := as.GetJSON("/admin/_schema?page=cakes/" + strconv.FormatInt(ids["ok_normal"], 10) + suffix).AssertOK()
			assertSchema(t, "Page", okRes.Body)
			var okPage tinoschema.Page
			if err := json.Unmarshal([]byte(okRes.Body), &okPage); err != nil {
				t.Fatal(err)
			}
			byAction := map[string]tinoschema.CustomAction{}
			for _, a := range okPage.Actions {
				byAction[a.Name] = a
			}
			if a := byAction["open-detail"]; !a.Link || !a.NewTab || a.URL != "/admin/orders/1" {
				t.Fatalf("ok_normal open-detail = %+v", a)
			}
			if a := byAction["view-origin"]; !a.Link || a.NewTab || a.URL != "/admin/orders/1" {
				t.Fatalf("ok_normal view-origin = %+v", a)
			}

			// Denied record: omitted AND URL closures NOT called.
			deniedRowURLCalls.Store(0)
			pageOnlyDeniedCalls.Store(0)
			deniedRes := as.GetJSON("/admin/_schema?page=cakes/" + strconv.FormatInt(ids["denied_row"], 10) + suffix).AssertOK()
			assertSchema(t, "Page", deniedRes.Body)
			if strings.Contains(deniedRes.Body, `"open-detail"`) || strings.Contains(deniedRes.Body, `"view-origin"`) {
				t.Fatalf("denied_row should omit link actions:\n%s", deniedRes.Body)
			}
			if deniedRowURLCalls.Load() != 0 || pageOnlyDeniedCalls.Load() != 0 {
				t.Fatalf("denied page header link closures called: open=%d pageOnly=%d", deniedRowURLCalls.Load(), pageOnlyDeniedCalls.Load())
			}

			// Empty URL: omitted without warning.
			warnCap.reset()
			emptyRes := as.GetJSON("/admin/_schema?page=cakes/" + strconv.FormatInt(ids["empty_url"], 10) + suffix).AssertOK()
			assertSchema(t, "Page", emptyRes.Body)
			if strings.Contains(emptyRes.Body, `"open-detail"`) || strings.Contains(emptyRes.Body, `"view-origin"`) {
				t.Fatalf("empty_url should omit link actions:\n%s", emptyRes.Body)
			}
			if warnCap.count("ignored unsafe action URL") != 0 {
				t.Fatalf("empty_url should not warn")
			}

			// Unsafe URL: omitted and warned.
			warnCap.reset()
			badRes := as.GetJSON("/admin/_schema?page=cakes/" + strconv.FormatInt(ids["bad_js"], 10) + suffix).AssertOK()
			assertSchema(t, "Page", badRes.Body)
			if strings.Contains(badRes.Body, `"open-detail"`) || strings.Contains(badRes.Body, `"view-origin"`) {
				t.Fatalf("bad_js should omit link actions:\n%s", badRes.Body)
			}
			if warnCap.count("ignored unsafe action URL") != 2 {
				t.Fatalf("bad_js expected 2 warnings (one per action), got %d", warnCap.count("ignored unsafe action URL"))
			}

			// Trashed record follows existing Page.actions rule (same as regular page header actions).
			trashedRes := as.GetJSON("/admin/_schema?page=cakes/" + strconv.FormatInt(ids["trashed_row"], 10) + suffix).AssertOK()
			assertSchema(t, "Page", trashedRes.Body)
			if !strings.Contains(trashedRes.Body, `"url":"/admin/orders/777"`) {
				t.Fatalf("trashed_row page actions should follow existing action rule:\n%s", trashedRes.Body)
			}
		})
	}

	// 6. POST _action for link actions always returns 404 — valid body, malformed body, and before CanViewAny.
	okKey := strconv.FormatInt(ids["ok_normal"], 10)
	as.PostJSON("/admin/_action/cakes/open-detail", map[string]any{"key": okKey}).AssertStatus(404)
	as.PostJSON("/admin/_action/cakes/view-origin", map[string]any{"key": okKey}).AssertStatus(404)

	// Invalid ActionRequest payload (wrong types for key/ids) still returns 404 before body decoding;
	// on an executable action the same body fails body decoding after passing existence + CanViewAny.
	badActionBody := map[string]any{"key": 12345, "ids": "not-an-array"}
	as.PostJSON("/admin/_action/cakes/open-detail", badActionBody).AssertStatus(404)
	as.PostJSON("/admin/_action/cakes/open-detail", map[string]any{}).AssertStatus(404)
	as.PostJSON("/admin/_action/cakes/plain-run", badActionBody).AssertStatus(400)

	// Non-JSON body (plain text) also returns 404 before body parsing.
	req, err := http.NewRequest(http.MethodPost, "/admin/_action/cakes/open-detail", strings.NewReader("not-json"))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "text/plain")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Sec-Fetch-Site", "same-origin")
	as.Do(req).AssertStatus(404)

	// Panel user without CanViewAny on cakes gets 404 (not 403), proving 404 precedes resource authorization.
	c.ActingAs(noListAdmin).PostJSON("/admin/_action/cakes/open-detail", map[string]any{"key": okKey}).AssertStatus(404)
	// Contrast with a real executable action on the same resource: noListAdmin gets 403.
	c.ActingAs(noListAdmin).PostJSON("/admin/_action/cakes/plain-run", map[string]any{"key": okKey}).AssertStatus(403)
}

func TestV110LinkActionsBootChecks(t *testing.T) {
	base := func(act *tinoleaf.Action[Cake, User]) *tinoleaf.Panel[User] {
		res := &tinoleaf.Resource[Cake, User]{
			Slug:        "cakes",
			Icon:        tinoschema.IconCube,
			Label:       "bánh",
			PluralLabel: "Bánh",
			Query:       func(context.Context, *User) *model.Builder[Cake] { return model.Query[Cake]() },
			CanViewAny:  viewPanel,
			CanView:     func(*Cake) auth.Ability[User] { return viewPanel },
			CanCreate:   viewPanel,
			CanUpdate:   func(*Cake) auth.Ability[User] { return viewPanel },
			CanDelete:   func(*Cake) auth.Ability[User] { return viewPanel },
			Table: func(c *Cake) *tinoleaf.Table {
				return tinoleaf.NewTable().
					Column(tinoleaf.NewTextColumn(&c.Name)).
					Action(act)
			},
		}
		return adminPanel().Resource(res)
	}

	noopHandle := func(_ tinoleaf.ActionContext[User], _ *Cake) (tinoleaf.ActionOutcome, error) {
		return tinoleaf.ActionSuccess("ok"), nil
	}
	validURL := func(c *Cake) string { return fmt.Sprintf("/admin/cakes/%d", c.ID) }

	// Link action without Handle succeeds boot.
	validAct := tinoleaf.NewAction[Cake, User]("go", "Mở").
		CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
		URL(validURL).
		NewTab()
	if err := panelError(t, base(validAct)); err != nil {
		t.Fatalf("valid link action without Handle failed boot: %v", err)
	}

	cases := map[string]struct {
		act  *tinoleaf.Action[Cake, User]
		want string
	}{
		"URL with Handle": {
			act: tinoleaf.NewAction[Cake, User]("go", "Mở").
				CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
				URL(validURL).
				Handle(noopHandle),
			want: "cannot also set Handle",
		},
		"URL with Field": {
			act: tinoleaf.NewAction[Cake, User]("go", "Mở").
				CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
				URL(validURL).
				Field(tinoleaf.NewInputText("note", "Ghi chú")),
			want: "cannot declare dialog Field",
		},
		"URL with Confirm": {
			act: tinoleaf.NewAction[Cake, User]("go", "Mở").
				CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
				URL(validURL).
				Confirm("Chắc?", "Mô tả"),
			want: "cannot configure Confirm",
		},
		"URL with ConfirmTypeName": {
			act: tinoleaf.NewAction[Cake, User]("go", "Mở").
				CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
				URL(validURL).
				ConfirmTypeName("Gõ tên", ""),
			want: "cannot configure Confirm",
		},
		"URL with ConfirmReason": {
			act: tinoleaf.NewAction[Cake, User]("go", "Mở").
				CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
				URL(validURL).
				ConfirmReason("Lý do", "", 5),
			want: "cannot configure Confirm",
		},
		"URL with ConfirmLabel": {
			act: tinoleaf.NewAction[Cake, User]("go", "Mở").
				CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
				URL(validURL).
				ConfirmLabel("Đi"),
			want: "cannot configure Confirm",
		},
		"URL with CancelLabel": {
			act: tinoleaf.NewAction[Cake, User]("go", "Mở").
				CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
				URL(validURL).
				CancelLabel("Thôi"),
			want: "cannot configure Confirm",
		},
		"NewTab without URL": {
			act: tinoleaf.NewAction[Cake, User]("go", "Mở").
				CanRun(func(*Cake) auth.Ability[User] { return viewPanel }).
				Handle(noopHandle).
				NewTab(),
			want: "sets NewTab() without URL",
		},
		"URL without CanRun": {
			act:  tinoleaf.NewAction[Cake, User]("go", "Mở").URL(validURL),
			want: "missing CanRun",
		},
	}

	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			err := panelError(t, base(tc.act))
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}
}

func TestV110HiddenOnEditAndRelationEmptyAction(t *testing.T) {
	warnCap := &captureWarnHandler{}
	prevLogger := slog.Default()
	slog.SetDefault(slog.New(warnCap))
	t.Cleanup(func() { slog.SetDefault(prevLogger) })

	sliceRes := &tinoleaf.Resource[Slice, User]{
		Slug:        "slices",
		Icon:        tinoschema.IconCube,
		Label:       "miếng",
		PluralLabel: "Miếng",
		Query:       func(context.Context, *User) *model.Builder[Slice] { return model.Query[Slice]() },
		CanViewAny:  viewPanel,
		CanView:     func(*Slice) auth.Ability[User] { return viewPanel },
		CanCreate:   viewPanel,
		CanUpdate:   func(*Slice) auth.Ability[User] { return viewPanel },
		CanDelete:   func(*Slice) auth.Ability[User] { return viewPanel },
		Table: func(s *Slice) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&s.Label))
		},
		Form: func(s *Slice) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&s.Label).Required())
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in struct {
			Label string `json:"label"`
		}) (*Slice, error) {
			s := Slice{Label: in.Label}
			return &s, model.Create(ctx, &s)
		}),
	}

	// Cake has ONLY one relation, marked HiddenOnEdit + AllowOnView -> edit page must omit "relations" key entirely.
	cakeRes := &tinoleaf.Resource[Cake, User]{
		Slug:        "cakes",
		Icon:        tinoschema.IconCube,
		Label:       "bánh",
		PluralLabel: "Bánh",
		Query:       func(context.Context, *User) *model.Builder[Cake] { return model.Query[Cake]() },
		CanViewAny:  viewPanel,
		CanView:     func(*Cake) auth.Ability[User] { return viewPanel },
		CanCreate:   viewPanel,
		CanUpdate:   func(*Cake) auth.Ability[User] { return viewPanel },
		CanDelete:   func(*Cake) auth.Ability[User] { return viewPanel },
		Table: func(c *Cake) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).ViewAction().EditAction()
		},
		Form: func(c *Cake) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Required())
		},
		Infolist: func(c *Cake) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name))
		},
		Relations: []tinoleaf.RelationOf[Cake, User]{
			tinoleaf.NewHasMany[Cake, Slice, User]("slices", sliceRes, func(s *Slice) any { return &s.CakeID }).
				Title("Các miếng bánh").
				HiddenOnEdit().
				AllowOnView().
				Form(func(s *Slice) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&s.Label).Required())
				}),
		},
	}

	// Categories + Combos (belongs_to_many): tests HiddenOnEdit + dynamic EmptyAction overriding static EmptyAction.
	catRes := &tinoleaf.Resource[Category, User]{
		Slug:        "categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Query:       func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny:  viewPanel,
		CanView:     func(*Category) auth.Ability[User] { return viewPanel },
		CanCreate:   viewPanel,
		CanUpdate:   func(*Category) auth.Ability[User] { return viewPanel },
		CanDelete:   func(*Category) auth.Ability[User] { return viewPanel },
		Table: func(cat *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&cat.Name))
		},
	}

	comboRes := &tinoleaf.Resource[Combo, User]{
		Slug:        "combos",
		Icon:        tinoschema.IconLayers,
		Label:       "combo",
		PluralLabel: "Combo",
		Query:       func(context.Context, *User) *model.Builder[Combo] { return model.Query[Combo]() },
		CanViewAny:  viewPanel,
		CanView:     func(*Combo) auth.Ability[User] { return viewPanel },
		CanCreate:   viewPanel,
		CanUpdate:   func(*Combo) auth.Ability[User] { return viewPanel },
		CanDelete:   func(*Combo) auth.Ability[User] { return viewPanel },
		Table: func(co *Combo) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&co.Name)).ViewAction().EditAction()
		},
		Form: func(co *Combo) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&co.Name).Required())
		},
		Infolist: func(co *Combo) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&co.Name))
		},
		Relations: []tinoleaf.RelationOf[Combo, User]{
			tinoleaf.NewBelongsToMany[Combo, Category, User]("categories", "categories", catRes, func(cat *Category) *string { return &cat.Name }).
				Title("Danh mục của combo").
				HiddenOnEdit().
				AllowOnView().
				Table(func(cat *Category) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&cat.Name)).
						EmptyState("Chưa có danh mục", "Gắn danh mục cho combo.").
						EmptyAction("Tĩnh", "/admin/static-fallback")
				}).
				EmptyAction("Mở danh mục", func(co *Combo) string {
					switch co.Name {
					case "empty":
						return ""
					case "unsafe":
						return "javascript:alert(1)"
					default:
						return fmt.Sprintf("/admin/categories?combo=%d", co.ID)
					}
				}),
		},
	}

	// V18Group + V18GroupItem (has_many): tests per-parent EmptyAction on BOTH edit and view pages,
	// alongside a second HiddenOnEdit relation (so edit keeps the first and hides the second).
	itemRes := &tinoleaf.Resource[V18GroupItem, User]{
		Slug:        "group-items",
		Icon:        tinoschema.IconCube,
		Label:       "mục",
		PluralLabel: "Mục",
		Query:       func(context.Context, *User) *model.Builder[V18GroupItem] { return model.Query[V18GroupItem]() },
		CanViewAny:  viewPanel,
		CanView:     func(*V18GroupItem) auth.Ability[User] { return viewPanel },
		CanCreate:   viewPanel,
		CanUpdate:   func(*V18GroupItem) auth.Ability[User] { return viewPanel },
		CanDelete:   func(*V18GroupItem) auth.Ability[User] { return viewPanel },
		Table: func(gi *V18GroupItem) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&gi.Title))
		},
	}

	groupRes := &tinoleaf.Resource[V18Group, User]{
		Slug:        "groups",
		Icon:        tinoschema.IconLayers,
		Label:       "nhóm",
		PluralLabel: "Nhóm",
		Query:       func(context.Context, *User) *model.Builder[V18Group] { return model.Query[V18Group]() },
		CanViewAny:  viewPanel,
		CanView:     func(*V18Group) auth.Ability[User] { return viewPanel },
		CanCreate:   viewPanel,
		CanUpdate:   func(*V18Group) auth.Ability[User] { return viewPanel },
		CanDelete:   func(*V18Group) auth.Ability[User] { return viewPanel },
		Table: func(g *V18Group) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&g.Name)).ViewAction().EditAction()
		},
		Form: func(g *V18Group) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&g.Name).Required())
		},
		Infolist: func(g *V18Group) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&g.Name))
		},
		Relations: []tinoleaf.RelationOf[V18Group, User]{
			tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("items", itemRes, func(gi *V18GroupItem) any { return &gi.GroupID }).
				Title("Mục thuộc nhóm").
				Table(func(gi *V18GroupItem) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&gi.Title)).
						EmptyState("Nhóm trống", "Chưa có mục nào.").
						EmptyAction("Cố định", "/admin/static-items")
				}).
				EmptyAction("Thêm mục cho nhóm", func(g *V18Group) string {
					switch g.Name {
					case "empty":
						return ""
					case "unsafe":
						return "//evil.example"
					default:
						return fmt.Sprintf("/admin/group-items/create?group=%d", g.ID)
					}
				}),
			tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("items-view-only", itemRes, func(gi *V18GroupItem) any { return &gi.GroupID }).
				Title("Mục chỉ ở trang xem").
				HiddenOnEdit(),
		},
	}

	c := newApp(t, adminPanel().
		Resource(cakeRes).Resource(sliceRes).
		Resource(comboRes).Resource(catRes).
		Resource(groupRes).Resource(itemRes))
	boss := makeUser(t, c, "boss@example.vn", true, false)
	as := c.ActingAs(boss)

	cake := Cake{Name: "Bánh kem"}
	if err := model.Create(c.Context(), &cake); err != nil {
		t.Fatal(err)
	}
	cakeKey := strconv.FormatInt(cake.ID, 10)

	// 1. HiddenOnEdit omits the relation on edit (and omits the "relations" key when none left),
	//    keeps it on view with AllowOnView, and leaves _relations endpoints working.
	cakeEdit := as.GetJSON("/admin/_schema?page=cakes/" + cakeKey + "/edit").AssertOK()
	assertSchema(t, "Page", cakeEdit.Body)
	if strings.Contains(cakeEdit.Body, `"relations"`) {
		t.Fatalf("cake edit page should omit relations key when all are HiddenOnEdit:\n%s", cakeEdit.Body)
	}
	cakeView := as.GetJSON("/admin/_schema?page=cakes/" + cakeKey).AssertOK()
	assertSchema(t, "Page", cakeView.Body)
	var cakeViewPage tinoschema.Page
	if err := json.Unmarshal([]byte(cakeView.Body), &cakeViewPage); err != nil {
		t.Fatal(err)
	}
	if len(cakeViewPage.Relations) != 1 || cakeViewPage.Relations[0].Name != "slices" || !cakeViewPage.Relations[0].Can.Create {
		t.Fatalf("cake view relations = %+v, want slices with can.create=true", cakeViewPage.Relations)
	}
	as.GetJSON("/admin/_relations/cakes/" + cakeKey + "/slices/_rows").AssertOK()

	// 2. BelongsToMany HiddenOnEdit + per-parent EmptyAction (overriding static, empty, unsafe).
	co1, co2 := Combo{Name: "c1"}, Combo{Name: "c2"}
	coEmpty, coUnsafe := Combo{Name: "empty"}, Combo{Name: "unsafe"}
	for _, co := range []*Combo{&co1, &co2, &coEmpty, &coUnsafe} {
		if err := model.Create(c.Context(), co); err != nil {
			t.Fatal(err)
		}
	}
	coEdit := as.GetJSON("/admin/_schema?page=combos/" + strconv.FormatInt(co1.ID, 10) + "/edit").AssertOK()
	assertSchema(t, "Page", coEdit.Body)
	if strings.Contains(coEdit.Body, `"relations"`) {
		t.Fatalf("combo edit page should omit relations key:\n%s", coEdit.Body)
	}
	as.GetJSON("/admin/_relations/combos/" + strconv.FormatInt(co1.ID, 10) + "/categories/_rows").AssertOK()

	for _, tc := range []struct {
		co   Combo
		want string
	}{
		{co1, fmt.Sprintf("/admin/categories?combo=%d", co1.ID)},
		{co2, fmt.Sprintf("/admin/categories?combo=%d", co2.ID)},
	} {
		res := as.GetJSON("/admin/_schema?page=combos/" + strconv.FormatInt(tc.co.ID, 10)).AssertOK()
		assertSchema(t, "Page", res.Body)
		var p tinoschema.Page
		if err := json.Unmarshal([]byte(res.Body), &p); err != nil {
			t.Fatal(err)
		}
		if len(p.Relations) != 1 || p.Relations[0].Table.EmptyState == nil || p.Relations[0].Table.EmptyState.Action == nil {
			t.Fatalf("combo %s missing empty_state.action: %s", tc.co.Name, res.Body)
		}
		got := p.Relations[0].Table.EmptyState.Action
		if got.Label != "Mở danh mục" || got.URL != tc.want {
			t.Fatalf("combo %s empty_state.action = %+v, want label='Mở danh mục' url=%q", tc.co.Name, got, tc.want)
		}
	}
	warnCap.reset()
	coEmptyRes := as.GetJSON("/admin/_schema?page=combos/" + strconv.FormatInt(coEmpty.ID, 10)).AssertOK()
	assertSchema(t, "Page", coEmptyRes.Body)
	if strings.Contains(coEmptyRes.Body, `"action"`) {
		t.Fatalf("combo empty closure should omit empty_state.action (even overriding static):\n%s", coEmptyRes.Body)
	}
	if warnCap.count("ignored unsafe relation empty-state action URL") != 0 {
		t.Fatalf("empty relation EmptyAction should not warn")
	}
	coUnsafeRes := as.GetJSON("/admin/_schema?page=combos/" + strconv.FormatInt(coUnsafe.ID, 10)).AssertOK()
	assertSchema(t, "Page", coUnsafeRes.Body)
	if strings.Contains(coUnsafeRes.Body, `"action"`) {
		t.Fatalf("combo unsafe closure should omit empty_state.action:\n%s", coUnsafeRes.Body)
	}
	if warnCap.count("ignored unsafe relation empty-state action URL") != 1 {
		t.Fatalf("unsafe relation EmptyAction should warn once, got %d", warnCap.count("ignored unsafe relation empty-state action URL"))
	}

	// 3. HasMany per-parent EmptyAction on BOTH edit and view pages + mixed HiddenOnEdit relations.
	g1, g2 := V18Group{Name: "g1", Position: 1}, V18Group{Name: "g2", Position: 2}
	gEmpty, gUnsafe := V18Group{Name: "empty", Position: 3}, V18Group{Name: "unsafe", Position: 4}
	for _, g := range []*V18Group{&g1, &g2, &gEmpty, &gUnsafe} {
		if err := model.Create(c.Context(), g); err != nil {
			t.Fatal(err)
		}
	}
	for _, suffix := range []string{"/edit", ""} {
		wantCount := 1
		if suffix == "" {
			wantCount = 2
		}
		for _, g := range []V18Group{g1, g2} {
			res := as.GetJSON("/admin/_schema?page=groups/" + strconv.FormatInt(g.ID, 10) + suffix).AssertOK()
			assertSchema(t, "Page", res.Body)
			var p tinoschema.Page
			if err := json.Unmarshal([]byte(res.Body), &p); err != nil {
				t.Fatal(err)
			}
			if len(p.Relations) != wantCount {
				t.Fatalf("group %s%s relations count = %d, want %d", g.Name, suffix, len(p.Relations), wantCount)
			}
			act := p.Relations[0].Table.EmptyState.Action
			wantURL := fmt.Sprintf("/admin/group-items/create?group=%d", g.ID)
			if act == nil || act.Label != "Thêm mục cho nhóm" || act.URL != wantURL {
				t.Fatalf("group %s%s empty_state.action = %+v, want %q", g.Name, suffix, act, wantURL)
			}
		}

		warnCap.reset()
		emptyRes := as.GetJSON("/admin/_schema?page=groups/" + strconv.FormatInt(gEmpty.ID, 10) + suffix).AssertOK()
		assertSchema(t, "Page", emptyRes.Body)
		var emptyPage tinoschema.Page
		_ = json.Unmarshal([]byte(emptyRes.Body), &emptyPage)
		if emptyPage.Relations[0].Table.EmptyState.Action != nil {
			t.Fatalf("group empty%s should omit action: %+v", suffix, emptyPage.Relations[0].Table.EmptyState.Action)
		}
		if warnCap.count("ignored unsafe relation empty-state action URL") != 0 {
			t.Fatalf("group empty%s should not warn", suffix)
		}

		unsafeRes := as.GetJSON("/admin/_schema?page=groups/" + strconv.FormatInt(gUnsafe.ID, 10) + suffix).AssertOK()
		assertSchema(t, "Page", unsafeRes.Body)
		var unsafePage tinoschema.Page
		_ = json.Unmarshal([]byte(unsafeRes.Body), &unsafePage)
		if unsafePage.Relations[0].Table.EmptyState.Action != nil {
			t.Fatalf("group unsafe%s should omit action: %+v", suffix, unsafePage.Relations[0].Table.EmptyState.Action)
		}
		if warnCap.count("ignored unsafe relation empty-state action URL") != 1 {
			t.Fatalf("group unsafe%s should warn once", suffix)
		}
	}
}

func TestV110HiddenOnEditAndEmptyActionBootChecks(t *testing.T) {
	baseSlice := func() *tinoleaf.Resource[Slice, User] {
		return &tinoleaf.Resource[Slice, User]{
			Slug:        "slices",
			Icon:        tinoschema.IconCube,
			Label:       "miếng",
			PluralLabel: "Miếng",
			Query:       func(context.Context, *User) *model.Builder[Slice] { return model.Query[Slice]() },
			CanViewAny:  viewPanel,
			CanView:     func(*Slice) auth.Ability[User] { return viewPanel },
			CanCreate:   viewPanel,
			CanUpdate:   func(*Slice) auth.Ability[User] { return viewPanel },
			CanDelete:   func(*Slice) auth.Ability[User] { return viewPanel },
			Table:       func(s *Slice) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&s.Label)) },
		}
	}
	baseCat := func() *tinoleaf.Resource[Category, User] {
		return &tinoleaf.Resource[Category, User]{
			Slug:        "categories",
			Icon:        tinoschema.IconTag,
			Label:       "danh mục",
			PluralLabel: "Danh mục",
			Query:       func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
			CanViewAny:  viewPanel,
			CanView:     func(*Category) auth.Ability[User] { return viewPanel },
			CanCreate:   viewPanel,
			CanUpdate:   func(*Category) auth.Ability[User] { return viewPanel },
			CanDelete:   func(*Category) auth.Ability[User] { return viewPanel },
			Table: func(cat *Category) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&cat.Name))
			},
		}
	}
	baseCake := func(withInfolist bool) *tinoleaf.Resource[Cake, User] {
		r := &tinoleaf.Resource[Cake, User]{
			Slug:        "cakes",
			Icon:        tinoschema.IconCube,
			Label:       "bánh",
			PluralLabel: "Bánh",
			Query:       func(context.Context, *User) *model.Builder[Cake] { return model.Query[Cake]() },
			CanViewAny:  viewPanel,
			CanView:     func(*Cake) auth.Ability[User] { return viewPanel },
			CanCreate:   viewPanel,
			CanUpdate:   func(*Cake) auth.Ability[User] { return viewPanel },
			CanDelete:   func(*Cake) auth.Ability[User] { return viewPanel },
			Table:       func(c *Cake) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)) },
		}
		if withInfolist {
			r.Infolist = func(c *Cake) *tinoleaf.Infolist {
				return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name))
			}
		}
		return r
	}
	baseCombo := func(withInfolist bool) *tinoleaf.Resource[Combo, User] {
		r := &tinoleaf.Resource[Combo, User]{
			Slug:        "combos",
			Icon:        tinoschema.IconLayers,
			Label:       "combo",
			PluralLabel: "Combo",
			Query:       func(context.Context, *User) *model.Builder[Combo] { return model.Query[Combo]() },
			CanViewAny:  viewPanel,
			CanView:     func(*Combo) auth.Ability[User] { return viewPanel },
			CanCreate:   viewPanel,
			CanUpdate:   func(*Combo) auth.Ability[User] { return viewPanel },
			CanDelete:   func(*Combo) auth.Ability[User] { return viewPanel },
			Table:       func(co *Combo) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&co.Name)) },
		}
		if withInfolist {
			r.Infolist = func(co *Combo) *tinoleaf.Infolist {
				return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&co.Name))
			}
		}
		return r
	}

	// 60 Vietnamese runes is valid (checks rune count, not byte length).
	label60Vi := strings.Repeat("á", 60)
	label61 := strings.Repeat("a", 61)
	okCake := baseCake(false)
	okCake.Table = func(c *Cake) *tinoleaf.Table {
		return tinoleaf.NewTable().
			Column(tinoleaf.NewTextColumn(&c.Name)).
			EmptyState("Trống", "").
			EmptyAction(label60Vi, "/admin/cakes/create")
	}
	if err := panelError(t, adminPanel().Resource(okCake)); err != nil {
		t.Fatalf("60-rune Vietnamese EmptyAction label failed boot: %v", err)
	}

	// Verify EmptyAction called before EmptyState also succeeds.
	reorderedCake := baseCake(false)
	reorderedCake.Table = func(c *Cake) *tinoleaf.Table {
		return tinoleaf.NewTable().
			Column(tinoleaf.NewTextColumn(&c.Name)).
			EmptyAction("Thêm bánh", "/admin/cakes/create").
			EmptyState("Trống", "")
	}
	if err := panelError(t, adminPanel().Resource(reorderedCake)); err != nil {
		t.Fatalf("EmptyAction before EmptyState failed boot: %v", err)
	}

	cases := map[string]struct {
		build func() *tinoleaf.Panel[User]
		want  string
	}{
		"has_many HiddenOnEdit without Infolist": {
			build: func() *tinoleaf.Panel[User] {
				slices := baseSlice()
				cakes := baseCake(false)
				cakes.Relations = []tinoleaf.RelationOf[Cake, User]{
					tinoleaf.NewHasMany[Cake, Slice, User]("slices", slices, func(s *Slice) any { return &s.CakeID }).
						HiddenOnEdit(),
				}
				return adminPanel().Resource(cakes).Resource(slices)
			},
			want: "no Infolist",
		},
		"belongs_to_many HiddenOnEdit without Infolist": {
			build: func() *tinoleaf.Panel[User] {
				cats := baseCat()
				combos := baseCombo(false)
				combos.Relations = []tinoleaf.RelationOf[Combo, User]{
					tinoleaf.NewBelongsToMany[Combo, Category, User]("categories", "categories", cats, func(cat *Category) *string { return &cat.Name }).
						HiddenOnEdit(),
				}
				return adminPanel().Resource(combos).Resource(cats)
			},
			want: "no Infolist",
		},
		"table EmptyAction without EmptyState": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyAction("Thêm", "/admin/cakes/create")
				}
				return adminPanel().Resource(cakes)
			},
			want: "requires EmptyState",
		},
		"table EmptyAction empty label": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction("", "/admin/x")
				}
				return adminPanel().Resource(cakes)
			},
			want: "1 to 60 characters",
		},
		"table EmptyAction whitespace label": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction("   ", "/admin/x")
				}
				return adminPanel().Resource(cakes)
			},
			want: "1 to 60 characters",
		},
		"table EmptyAction label over 60 chars": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction(label61, "/admin/x")
				}
				return adminPanel().Resource(cakes)
			},
			want: "1 to 60 characters",
		},
		"table EmptyAction bad URL javascript": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction("Đi", "javascript:alert(1)")
				}
				return adminPanel().Resource(cakes)
			},
			want: "safe relative URL",
		},
		"table EmptyAction bad URL protocol-relative": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction("Đi", "//evil.example")
				}
				return adminPanel().Resource(cakes)
			},
			want: "safe relative URL",
		},
		"table EmptyAction bad URL http": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction("Đi", "http://example.com")
				}
				return adminPanel().Resource(cakes)
			},
			want: "safe relative URL",
		},
		"table EmptyAction bad URL backslash": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction("Đi", `/a\b`)
				}
				return adminPanel().Resource(cakes)
			},
			want: "safe relative URL",
		},
		"table EmptyAction bad URL space": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction("Đi", "/a b")
				}
				return adminPanel().Resource(cakes)
			},
			want: "safe relative URL",
		},
		"table EmptyAction bad URL 2049 chars": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction("Đi", "/"+strings.Repeat("a", 2048))
				}
				return adminPanel().Resource(cakes)
			},
			want: "safe relative URL",
		},
		"table EmptyAction empty URL": {
			build: func() *tinoleaf.Panel[User] {
				cakes := baseCake(false)
				cakes.Table = func(c *Cake) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name)).EmptyState("Trống", "").EmptyAction("Đi", "")
				}
				return adminPanel().Resource(cakes)
			},
			want: "safe relative URL",
		},
		"relation table static EmptyAction without EmptyState": {
			build: func() *tinoleaf.Panel[User] {
				slices := baseSlice()
				cakes := baseCake(true)
				cakes.Relations = []tinoleaf.RelationOf[Cake, User]{
					tinoleaf.NewHasMany[Cake, Slice, User]("slices", slices, func(s *Slice) any { return &s.CakeID }).
						Table(func(s *Slice) *tinoleaf.Table {
							return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&s.Label)).EmptyAction("Đi", "/admin/slices")
						}),
				}
				return adminPanel().Resource(cakes).Resource(slices)
			},
			want: "requires EmptyState",
		},
		"has_many dynamic EmptyAction without EmptyState": {
			build: func() *tinoleaf.Panel[User] {
				slices := baseSlice()
				cakes := baseCake(true)
				cakes.Relations = []tinoleaf.RelationOf[Cake, User]{
					tinoleaf.NewHasMany[Cake, Slice, User]("slices", slices, func(s *Slice) any { return &s.CakeID }).
						EmptyAction("Đi", func(*Cake) string { return "/admin/slices" }),
				}
				return adminPanel().Resource(cakes).Resource(slices)
			},
			want: "requires EmptyState",
		},
		"belongs_to_many dynamic EmptyAction without EmptyState": {
			build: func() *tinoleaf.Panel[User] {
				cats := baseCat()
				combos := baseCombo(true)
				combos.Relations = []tinoleaf.RelationOf[Combo, User]{
					tinoleaf.NewBelongsToMany[Combo, Category, User]("categories", "categories", cats, func(cat *Category) *string { return &cat.Name }).
						EmptyAction("Đi", func(*Combo) string { return "/admin/categories" }),
				}
				return adminPanel().Resource(combos).Resource(cats)
			},
			want: "requires EmptyState",
		},
		"relation dynamic EmptyAction empty label": {
			build: func() *tinoleaf.Panel[User] {
				slices := baseSlice()
				cakes := baseCake(true)
				cakes.Relations = []tinoleaf.RelationOf[Cake, User]{
					tinoleaf.NewHasMany[Cake, Slice, User]("slices", slices, func(s *Slice) any { return &s.CakeID }).
						Table(func(s *Slice) *tinoleaf.Table {
							return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&s.Label)).EmptyState("Trống", "")
						}).
						EmptyAction("", func(*Cake) string { return "/admin/slices" }),
				}
				return adminPanel().Resource(cakes).Resource(slices)
			},
			want: "1 to 60 characters",
		},
		"relation dynamic EmptyAction label over 60 chars": {
			build: func() *tinoleaf.Panel[User] {
				cats := baseCat()
				combos := baseCombo(true)
				combos.Relations = []tinoleaf.RelationOf[Combo, User]{
					tinoleaf.NewBelongsToMany[Combo, Category, User]("categories", "categories", cats, func(cat *Category) *string { return &cat.Name }).
						Table(func(cat *Category) *tinoleaf.Table {
							return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&cat.Name)).EmptyState("Trống", "")
						}).
						EmptyAction(label61, func(*Combo) string { return "/admin/categories" }),
				}
				return adminPanel().Resource(combos).Resource(cats)
			},
			want: "1 to 60 characters",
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
