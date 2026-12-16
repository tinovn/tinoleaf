package tinoleaf_test

import (
	"context"
	stdjson "encoding/json"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func v19StringField(m map[string]jsontext.Value, key string) string {
	if m == nil {
		return ""
	}
	raw, ok := m[key]
	if !ok || raw.Kind() != '"' {
		return ""
	}
	var s string
	_ = json.Unmarshal(raw, &s)
	return s
}

func v19DecodeOptions(t *testing.T, body string) []tinoschema.Choice {
	t.Helper()
	assertSchema(t, "Options", body)
	var out tinoschema.Options
	if err := json.Unmarshal([]byte(body), &out); err != nil {
		t.Fatalf("decode Options: %v\nbody=%s", err, body)
	}
	return out.Data
}

func TestV19OptionsPostEndpointsFilteringAndCap(t *testing.T) {
	type capturedCall struct {
		userEmail string
		locale    tinoleaf.Locale
		record    string
		kind      string
		itemIdx   []int
		itemName  string
		q         string
	}
	var last capturedCall

	recordAction := tinoleaf.NewActionWithInput[v18DialogInput, V18Item, User]("assign-sub", "Gán loại").
		CanRun(func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		}).
		Field(
			tinoleaf.NewInputSelect("mode", "Chế độ").
				Option("a", "Nhóm A").
				Option("b", "Nhóm B").
				Required(),
		).
		Field(
			tinoleaf.NewInputSelect("reason_note", "Lý do").
				OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
					last = capturedCall{
						userEmail: oc.User.Email,
						locale:    oc.Locale,
						record:    oc.Record,
						kind:      v19StringField(oc.Form, "mode"),
						q:         oc.Q,
					}
					if v19StringField(oc.Form, "mode") == "b" {
						return []tinoschema.Choice{
							{Value: "b1", Label: "Bánh kem dâu"},
							{Value: "b2", Label: "Trà đào cam sả"},
						}, nil
					}
					return []tinoschema.Choice{{Value: "a1", Label: "Cà phê sữa đá"}}, nil
				}).
				DependsOn("mode"),
		).
		Handle(func(_ tinoleaf.ActionContext[User], _ *V18Item, _ v18DialogInput) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("OK"), nil
		})

	headerAction := tinoleaf.NewHeaderActionWithInput[v18DialogInput, User]("sync-batch", "Đồng bộ").
		CanRun(func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }).
		Field(
			tinoleaf.NewInputSelect("mode", "Chế độ").
				Option("fast", "Nhanh").
				Required(),
		).
		Field(
			tinoleaf.NewInputSelect("reason_note", "Nguồn").
				OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
					last = capturedCall{
						userEmail: oc.User.Email,
						record:    oc.Record,
						kind:      v19StringField(oc.Form, "mode"),
						q:         oc.Q,
					}
					return []tinoschema.Choice{
						{Value: "src_1", Label: "Kho Đà Lạt"},
						{Value: "src_2", Label: "Kho Hà Nội"},
					}, nil
				}).
				DependsOn("mode"),
		).
		Handle(func(_ tinoleaf.ActionContext[User], _ v18DialogInput) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Synced"), nil
		})

	bulkAction := tinoleaf.NewBulkActionWithInput[v18DialogInput, V18Item, User]("bulk-tag", "Gắn hàng loạt").
		CanRun(func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		}).
		Field(
			tinoleaf.NewInputSelect("mode", "Chế độ").
				Option("x", "X").
				Required(),
		).
		Field(
			tinoleaf.NewInputSelect("reason_note", "Nhãn").
				OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
					last = capturedCall{record: oc.Record, kind: v19StringField(oc.Form, "mode")}
					return []tinoschema.Choice{{Value: "tag_x", Label: "Nhãn X"}}, nil
				}).
				DependsOn("mode"),
		).
		Handle(func(_ tinoleaf.ActionContext[User], _ []*V18Item, _ v18DialogInput) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Tagged"), nil
		})

	res := &tinoleaf.Resource[V18Item, User]{
		Slug:        "v19-items",
		Label:       "mục",
		PluralLabel: "Mục",
		SoftDelete:  func(m *V18Item) **time.Time { return &m.DeletedAt },
		Query:       func(context.Context, *User) *model.Builder[V18Item] { return model.Query[V18Item]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanUpdate: func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		Table: func(m *V18Item) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&m.Title)).
				Action(recordAction).
				BulkAction(bulkAction).
				HeaderAction(headerAction).
				EditAction()
		},
		Form: func(m *V18Item) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&m.Title).Required()).
				Field(
					tinoleaf.NewSelect(&m.Kind).
						Option("drink", "Đồ uống").
						Option("cake", "Bánh").
						Option("many", "Nhiều"),
				).
				Field(
					tinoleaf.NewSelect(&m.QuestionType).
						Label("Loại chi tiết").
						Searchable().
						OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
							kind := v19StringField(oc.Form, "kind")
							last = capturedCall{
								userEmail: oc.User.Email,
								locale:    oc.Locale,
								record:    oc.Record,
								kind:      kind,
								q:         oc.Q,
							}
							switch kind {
							case "drink":
								return []tinoschema.Choice{
									{Value: "coffee", Label: "Cà phê sữa đá"},
									{Value: "tea", Label: "Trà đào cam sả"},
									{Value: "watermelon", Label: "Nước ép dưa hấu"},
								}, nil
							case "many":
								out := make([]tinoschema.Choice, 250)
								for i := range out {
									out[i] = tinoschema.Choice{
										Value: fmt.Sprintf("v_%03d", i),
										Label: fmt.Sprintf("Mục số %03d", i),
									}
								}
								return out, nil
							default:
								return []tinoschema.Choice{
									{Value: "strawberry", Label: "Bánh kem dâu"},
								}, nil
							}
						}).
						DependsOn("kind"),
				).
				Field(
					tinoleaf.NewRepeater(&m.OptionGroups).
						Label("Nhóm").
						ItemKey("code").
						Field(tinoleaf.NewInputText("name", "Tên nhóm").Required()).
						Field(
							tinoleaf.NewInputSelect("show_if_group", "Hiện khi chọn nhóm").
								OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
									last = capturedCall{
										record:   oc.Record,
										itemIdx:  slices.Clone(oc.ItemIndex),
										itemName: v19StringField(oc.Item, "name"),
										q:        oc.Q,
									}
									rawGroups, ok := oc.Form["option_groups"]
									if !ok {
										return nil, nil
									}
									var groups []map[string]any
									if err := json.Unmarshal(rawGroups, &groups); err != nil {
										return nil, nil
									}
									limit := len(groups)
									if len(oc.ItemIndex) > 0 && oc.ItemIndex[0] < limit {
										limit = oc.ItemIndex[0]
									}
									var out []tinoschema.Choice
									for _, g := range groups[:limit] {
										code, _ := g["code"].(string)
										name, _ := g["name"].(string)
										if code != "" && name != "" {
											out = append(out, tinoschema.Choice{Value: code, Label: name})
										}
									}
									return out, nil
								}),
						).
						Field(
							tinoleaf.NewUntypedRepeater("values").
								Label("Giá trị").
								Field(tinoleaf.NewInputText("label", "Nhãn").Required()).
								Field(
									tinoleaf.NewInputSelect("tier", "Hạng").
										OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
											last = capturedCall{
												record:   oc.Record,
												itemIdx:  slices.Clone(oc.ItemIndex),
												itemName: v19StringField(oc.Item, "label"),
											}
											return []tinoschema.Choice{
												{Value: "std", Label: "Tiêu chuẩn"},
												{Value: "vip", Label: "Cao cấp"},
											}, nil
										}),
								),
						),
				)
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v18ItemCreateInput) (*V18Item, error) {
			it := V18Item{Title: in.Title, Kind: in.Kind, QuestionType: in.QuestionType, Status: "active", OptionGroups: toRawJSON(in.OptionGroups)}
			return &it, model.Create(ctx, &it)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, it *V18Item, in v18ItemUpdateInput) error {
			return model.Update(ctx, it, db.Values{"title": in.Title, "kind": in.Kind, "question_type": in.QuestionType})
		}),
	}

	c := newApp(t, adminPanel().Resource(res))
	makeUser(t, c, "admin@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	item := V18Item{Title: "Item 1", Kind: "drink", Status: "active"}
	if err := model.Create(c.Context(), &item); err != nil {
		t.Fatal(err)
	}
	key := strconv.FormatInt(item.ID, 10)

	// 1. _schema emits options_from_server and depends_on.
	createSchema := c.Get("/admin/_schema?page=v19-items/create")
	createSchema.AssertStatus(200)
	assertSchema(t, "Page", createSchema.Body)
	if !strings.Contains(createSchema.Body, `"options_from_server":true`) || !strings.Contains(createSchema.Body, `"depends_on":["kind"]`) {
		t.Fatalf("schema missing options_from_server/depends_on:\n%s", createSchema.Body)
	}

	// 2. Create form POST _options (no record) + Vietnamese accent-insensitive filtering.
	resCreate := c.PostJSON("/admin/_options/v19-items/question_type", map[string]any{
		"form": map[string]any{"kind": "drink"},
		"q":    "ca phe",
	})
	resCreate.AssertStatus(200)
	choices := v19DecodeOptions(t, resCreate.Body)
	if len(choices) != 1 || choices[0].Value != "coffee" {
		t.Fatalf("accent-folded filter 'ca phe' = %#v, want [coffee]", choices)
	}
	if last.userEmail != "admin@example.vn" || last.record != "" || last.kind != "drink" || last.q != "ca phe" {
		t.Fatalf("unexpected OptionsContext on create: %#v", last)
	}

	// Diacritics search matches too.
	resDiacritic := c.PostJSON("/admin/_options/v19-items/question_type", map[string]any{
		"form": map[string]any{"kind": "drink"},
		"q":    "dưa hấu",
	})
	resDiacritic.AssertStatus(200)
	choices = v19DecodeOptions(t, resDiacritic.Body)
	if len(choices) != 1 || choices[0].Value != "watermelon" {
		t.Fatalf("accented filter 'dưa hấu' = %#v, want [watermelon]", choices)
	}

	// Empty string q works (does not fail 422).
	resEmptyQ := c.PostJSON("/admin/_options/v19-items/question_type", map[string]any{
		"form": map[string]any{"kind": "drink"},
		"q":    "",
	})
	resEmptyQ.AssertStatus(200)
	if got := v19DecodeOptions(t, resEmptyQ.Body); len(got) != 3 {
		t.Fatalf("empty q = %d choices, want 3", len(got))
	}

	// 3. Edit form POST _options passes verified record key.
	resEdit := c.PostJSON("/admin/_options/v19-items/question_type", map[string]any{
		"record": key,
		"form":   map[string]any{"kind": "cake"},
	})
	resEdit.AssertStatus(200)
	choices = v19DecodeOptions(t, resEdit.Body)
	if len(choices) != 1 || choices[0].Value != "strawberry" || last.record != key {
		t.Fatalf("edit _options got choices=%#v, record=%q (want %q)", choices, last.record, key)
	}

	// 4. Cap at 200 choices (250 returned by callback -> capped to 200; q can still find #240).
	resCap := c.PostJSON("/admin/_options/v19-items/question_type", map[string]any{
		"form": map[string]any{"kind": "many"},
	})
	resCap.AssertStatus(200)
	if got := v19DecodeOptions(t, resCap.Body); len(got) != 200 {
		t.Fatalf("cap = %d, want 200", len(got))
	}
	resCapSearch := c.PostJSON("/admin/_options/v19-items/question_type", map[string]any{
		"form": map[string]any{"kind": "many"},
		"q":    "240",
	})
	resCapSearch.AssertStatus(200)
	if got := v19DecodeOptions(t, resCapSearch.Body); len(got) != 1 || got[0].Value != "v_240" {
		t.Fatalf("q='240' after 250 choices = %#v, want [v_240]", got)
	}

	// 5. Repeater level-1 dotted path receives item and item_index.
	resRep1 := c.PostJSON("/admin/_options/v19-items/option_groups.show_if_group", map[string]any{
		"record": key,
		"form": map[string]any{
			"option_groups": []map[string]any{
				{"code": "g_1", "name": "Kích cỡ"},
				{"code": "g_2", "name": "Màu kem"},
				{"code": "g_3", "name": "Hộp"},
			},
		},
		"item":       map[string]any{"code": "g_2", "name": "Màu kem"},
		"item_index": []int{1},
	})
	resRep1.AssertStatus(200)
	choices = v19DecodeOptions(t, resRep1.Body)
	if len(choices) != 1 || choices[0].Value != "g_1" || last.record != key || !slices.Equal(last.itemIdx, []int{1}) || last.itemName != "Màu kem" {
		t.Fatalf("repeater level-1 got choices=%#v, last=%#v", choices, last)
	}

	// 6. Repeater level-2 dotted path receives 2-element item_index.
	resRep2 := c.PostJSON("/admin/_options/v19-items/option_groups.values.tier", map[string]any{
		"form":       map[string]any{},
		"item":       map[string]any{"label": "Cỡ L"},
		"item_index": []int{0, 1},
	})
	resRep2.AssertStatus(200)
	choices = v19DecodeOptions(t, resRep2.Body)
	if len(choices) != 2 || !slices.Equal(last.itemIdx, []int{0, 1}) || last.itemName != "Cỡ L" {
		t.Fatalf("repeater level-2 got choices=%#v, last=%#v", choices, last)
	}

	// 7. Single-record action dialog receives verified record key.
	resRecAct := c.PostJSON("/admin/_options/v19-items/reason_note", map[string]any{
		"action": "assign-sub",
		"record": key,
		"form":   map[string]any{"mode": "b"},
		"q":      "tra dao",
	})
	resRecAct.AssertStatus(200)
	choices = v19DecodeOptions(t, resRecAct.Body)
	if len(choices) != 1 || choices[0].Value != "b2" || last.record != key {
		t.Fatalf("record action _options got choices=%#v, last=%#v", choices, last)
	}

	// 8. List-header action dialog (record is empty).
	resHeadAct := c.PostJSON("/admin/_options/v19-items/reason_note", map[string]any{
		"action": "sync-batch",
		"form":   map[string]any{"mode": "fast"},
		"q":      "da lat",
	})
	resHeadAct.AssertStatus(200)
	choices = v19DecodeOptions(t, resHeadAct.Body)
	if len(choices) != 1 || choices[0].Value != "src_1" || last.record != "" {
		t.Fatalf("header action _options got choices=%#v, last=%#v", choices, last)
	}

	// 9. Bulk action dialog NEVER passes raw client record into oc.Record.
	resBulkAct := c.PostJSON("/admin/_options/v19-items/reason_note", map[string]any{
		"action": "bulk-tag",
		"record": key,
		"form":   map[string]any{"mode": "x"},
	})
	resBulkAct.AssertStatus(200)
	choices = v19DecodeOptions(t, resBulkAct.Body)
	if len(choices) != 1 || choices[0].Value != "tag_x" || last.record != "" {
		t.Fatalf("bulk action _options got choices=%#v, last=%#v (want empty record)", choices, last)
	}
}

func TestV19OptionsPostAccessControlValidationAndCallbackError(t *testing.T) {
	var callbackCalls atomic.Int32
	var shouldFail atomic.Bool

	recAction := tinoleaf.NewActionWithInput[v18DialogInput, V18Item, User]("rec-act", "Action bản ghi").
		CanRun(func(m *V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				return auth.Allow(u.Email == "admin@example.vn" && m.Title != "NoRun")
			}
		}).
		Field(
			tinoleaf.NewInputSelect("mode", "Chế độ").
				OptionsUsing(func(_ context.Context, _ *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
					callbackCalls.Add(1)
					return []tinoschema.Choice{{Value: "ok", Label: "OK"}}, nil
				}),
		).
		Handle(func(_ tinoleaf.ActionContext[User], _ *V18Item, _ v18DialogInput) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("OK"), nil
		})

	hdrAction := tinoleaf.NewHeaderActionWithInput[v18DialogInput, User]("hdr-act", "Action đầu bảng").
		CanRun(func(_ context.Context, u *User) error {
			return auth.Allow(u.Email == "admin@example.vn")
		}).
		Field(
			tinoleaf.NewInputSelect("mode", "Chế độ").
				OptionsUsing(func(_ context.Context, _ *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
					callbackCalls.Add(1)
					return []tinoschema.Choice{{Value: "ok", Label: "OK"}}, nil
				}),
		).
		Handle(func(_ tinoleaf.ActionContext[User], _ v18DialogInput) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("OK"), nil
		})

	res := &tinoleaf.Resource[V18Item, User]{
		Slug:        "v19-sec",
		Label:       "mục",
		PluralLabel: "Mục",
		SoftDelete:  func(m *V18Item) **time.Time { return &m.DeletedAt },
		Query: func(_ context.Context, _ *User) *model.Builder[V18Item] {
			return model.Query[V18Item]().Where("title", "!=", "OutsideScope")
		},
		CanViewAny: func(_ context.Context, u *User) error {
			return auth.Allow(u.Email != "noview@example.vn")
		},
		CanView: func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate: func(_ context.Context, u *User) error {
			return auth.Allow(u.Email == "admin@example.vn")
		},
		CanUpdate: func(m *V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				return auth.Allow(u.Email == "admin@example.vn" && m.Title != "NoUpdate")
			}
		},
		CanDelete: func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(m *V18Item) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&m.Title)).
				Action(recAction).
				HeaderAction(hdrAction).
				EditAction()
		},
		Form: func(m *V18Item) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&m.Title).Required()).
				Field(tinoleaf.NewSelect(&m.Kind).Option("a", "A")).
				Field(
					tinoleaf.NewSelect(&m.QuestionType).
						OptionsUsing(func(_ context.Context, _ *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
							callbackCalls.Add(1)
							if shouldFail.Load() {
								return nil, errors.New("secret-sql-password-leak")
							}
							return []tinoschema.Choice{{Value: "x", Label: "X"}}, nil
						}),
				)
		},
	}

	c := newApp(t, adminPanel().Resource(res))
	makeUser(t, c, "admin@example.vn", true, false)
	makeUser(t, c, "viewer@example.vn", true, false)
	makeUser(t, c, "noview@example.vn", true, false)

	live := V18Item{Title: "Live", Kind: "a", Status: "active"}
	noUpdate := V18Item{Title: "NoUpdate", Kind: "a", Status: "active"}
	noRun := V18Item{Title: "NoRun", Kind: "a", Status: "active"}
	outside := V18Item{Title: "OutsideScope", Kind: "a", Status: "active"}
	now := time.Now()
	trashed := V18Item{Title: "Trashed", Kind: "a", Status: "active", DeletedAt: &now}
	for _, it := range []*V18Item{&live, &noUpdate, &noRun, &outside, &trashed} {
		if err := model.Create(c.Context(), it); err != nil {
			t.Fatal(err)
		}
	}
	kLive := strconv.FormatInt(live.ID, 10)
	kNoUpdate := strconv.FormatInt(noUpdate.ID, 10)
	kNoRun := strconv.FormatInt(noRun.ID, 10)
	kOutside := strconv.FormatInt(outside.ID, 10)
	kTrashed := strconv.FormatInt(trashed.ID, 10)

	// Guest gets 401.
	c.PostJSON("/admin/_options/v19-sec/question_type", map[string]any{"form": map[string]any{}}).AssertStatus(401)
	if callbackCalls.Load() != 0 {
		t.Fatalf("callback must not run for guest")
	}

	// Admin checks: 404 cases (no callback invoked).
	signIn(t, c, "admin@example.vn", password)
	for name, tc := range map[string]struct {
		url  string
		body map[string]any
	}{
		"static select without OptionsUsing": {url: "/admin/_options/v19-sec/kind", body: map[string]any{"form": map[string]any{}}},
		"text field without OptionsUsing":    {url: "/admin/_options/v19-sec/title", body: map[string]any{"form": map[string]any{}}},
		"unknown field path":                 {url: "/admin/_options/v19-sec/does_not_exist", body: map[string]any{"form": map[string]any{}}},
		"bad dotted path":                    {url: "/admin/_options/v19-sec/title.sub", body: map[string]any{"form": map[string]any{}}},
		"unknown resource":                   {url: "/admin/_options/unknown-res/question_type", body: map[string]any{"form": map[string]any{}}},
		"unknown action":                     {url: "/admin/_options/v19-sec/mode", body: map[string]any{"action": "nope", "form": map[string]any{}}},
		"empty action string":                {url: "/admin/_options/v19-sec/mode", body: map[string]any{"action": "", "form": map[string]any{}}},
		"record outside Query(user)":         {url: "/admin/_options/v19-sec/question_type", body: map[string]any{"record": kOutside, "form": map[string]any{}}},
		"record action missing record":       {url: "/admin/_options/v19-sec/mode", body: map[string]any{"action": "rec-act", "form": map[string]any{}}},
		"record action on trashed record":    {url: "/admin/_options/v19-sec/mode", body: map[string]any{"action": "rec-act", "record": kTrashed, "form": map[string]any{}}},
		"record action on out-of-scope":      {url: "/admin/_options/v19-sec/mode", body: map[string]any{"action": "rec-act", "record": kOutside, "form": map[string]any{}}},
	} {
		t.Run("404/"+name, func(t *testing.T) {
			before := callbackCalls.Load()
			c.PostJSON(tc.url, tc.body).AssertStatus(404)
			if callbackCalls.Load() != before {
				t.Fatalf("callback ran on 404 case %q", name)
			}
		})
	}

	// Admin denied CanUpdate on NoUpdate record, and denied CanRun on NoRun record -> 403 before callback and before 422!
	c.PostJSON("/admin/_options/v19-sec/question_type", map[string]any{"record": kNoUpdate}).AssertStatus(403)
	c.PostJSON("/admin/_options/v19-sec/mode", map[string]any{"action": "rec-act", "record": kNoRun}).AssertStatus(403)
	if callbackCalls.Load() != 0 {
		t.Fatalf("callback ran on 403 record checks")
	}

	// 422 malformed OptionsRequest bodies (as authorized admin).
	for name, body := range map[string]any{
		"missing form":        map[string]any{},
		"form null":           map[string]any{"form": nil},
		"form array":          map[string]any{"form": []int{1}},
		"item string":         map[string]any{"form": map[string]any{}, "item": "bad"},
		"item null":           map[string]any{"form": map[string]any{}, "item": nil},
		"item_index empty":    map[string]any{"form": map[string]any{}, "item_index": []int{}},
		"item_index 3 levels": map[string]any{"form": map[string]any{}, "item_index": []int{0, 1, 2}},
		"item_index negative": map[string]any{"form": map[string]any{}, "item_index": []int{-1}},
		"item_index float":    map[string]any{"form": map[string]any{}, "item_index": []float64{1.5}},
		"item_index string":   map[string]any{"form": map[string]any{}, "item_index": []string{"0"}},
		"q too long":          map[string]any{"form": map[string]any{}, "q": strings.Repeat("a", 101)},
		"q null":              map[string]any{"form": map[string]any{}, "q": nil},
		"q number":            map[string]any{"form": map[string]any{}, "q": 42},
		"unknown key":         map[string]any{"form": map[string]any{}, "unexpected": true},
		"record empty":        map[string]any{"record": "", "form": map[string]any{}},
		"record int":          map[string]any{"record": 1, "form": map[string]any{}},
		"record too long":     map[string]any{"record": strings.Repeat("9", 256), "form": map[string]any{}},
		"action int":          map[string]any{"action": 1, "form": map[string]any{}},
		"non-object body":     []any{1, 2},
	} {
		t.Run("422/"+name, func(t *testing.T) {
			before := callbackCalls.Load()
			res := c.PostJSON("/admin/_options/v19-sec/question_type", body)
			res.AssertStatus(422)
			assertSchema(t, "ValidationError", res.Body)
			if callbackCalls.Load() != before {
				t.Fatalf("callback ran on 422 case %q", name)
			}
		})
	}

	// 500 when callback errors — must NOT leak underlying error message.
	shouldFail.Store(true)
	resErr := c.PostJSON("/admin/_options/v19-sec/question_type", map[string]any{"form": map[string]any{}})
	resErr.AssertStatus(500)
	assertSchema(t, "Error", resErr.Body)
	if strings.Contains(resErr.Body, "secret-sql-password-leak") {
		t.Fatalf("500 response leaked callback error: %s", resErr.Body)
	}
	shouldFail.Store(false)

	// Viewer (no CanCreate, no CanUpdate, no header CanRun) gets 403 before 422 and before callback!
	callbackCalls.Store(0)
	c.PostJSON("/admin/_logout", map[string]any{}).AssertStatus(204)
	signIn(t, c, "viewer@example.vn", password)
	c.PostJSON("/admin/_options/v19-sec/question_type", map[string]any{}).AssertStatus(403)
	c.PostJSON("/admin/_options/v19-sec/question_type", map[string]any{"record": kLive, "form": map[string]any{}}).AssertStatus(403)
	c.PostJSON("/admin/_options/v19-sec/mode", map[string]any{"action": "hdr-act", "form": map[string]any{}}).AssertStatus(403)
	c.PostJSON("/admin/_options/v19-sec/mode", map[string]any{"action": "rec-act", "record": kLive, "form": map[string]any{}}).AssertStatus(403)
	if callbackCalls.Load() != 0 {
		t.Fatalf("callback ran for unauthorized viewer (%d times)", callbackCalls.Load())
	}

	// User without CanViewAny gets 403 on action options.
	c.PostJSON("/admin/_logout", map[string]any{}).AssertStatus(204)
	signIn(t, c, "noview@example.vn", password)
	c.PostJSON("/admin/_options/v19-sec/mode", map[string]any{"action": "hdr-act", "form": map[string]any{}}).AssertStatus(403)
	if callbackCalls.Load() != 0 {
		t.Fatalf("callback ran for user without CanViewAny")
	}
}

func TestV19OptionsSaveRevalidationFormRepeaterAndActions(t *testing.T) {
	var lastSaveRecord string
	var failCallback atomic.Bool

	type dialogMultiInput struct {
		Mode  string   `json:"mode"`
		Pick  *string  `json:"pick"`
		Picks []string `json:"picks"`
		Hid   *string  `json:"hid"`
		Lock  *string  `json:"lock"`
	}

	recAct := tinoleaf.NewActionWithInput[dialogMultiInput, V18Item, User]("apply-opts", "Áp dụng").
		CanRun(func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		}).
		Field(
			tinoleaf.NewInputSelect("mode", "Chế độ").
				Option("a", "A").
				Option("b", "B").
				Required(),
		).
		Field(
			tinoleaf.NewInputSelect("pick", "Chọn 1").
				OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
					if failCallback.Load() {
						return nil, errors.New("dialog-boom-secret")
					}
					lastSaveRecord = oc.Record
					if v19StringField(oc.Form, "mode") == "b" {
						return []tinoschema.Choice{{Value: "b1", Label: "B1"}}, nil
					}
					return []tinoschema.Choice{{Value: "a1", Label: "A1"}}, nil
				}).
				DependsOn("mode"),
		).
		Field(
			tinoleaf.NewInputMultiSelect("picks", "Chọn nhiều").
				OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
					if v19StringField(oc.Form, "mode") == "b" {
						return []tinoschema.Choice{{Value: "mb1", Label: "MB1"}, {Value: "mb2", Label: "MB2"}}, nil
					}
					return []tinoschema.Choice{{Value: "ma1", Label: "MA1"}}, nil
				}).
				DependsOn("mode"),
		).
		Field(
			tinoleaf.NewInputSelect("hid", "Ẩn").
				VisibleWhen(tinoleaf.WhenUntypedEq("mode", "b")).
				Default("stale_hidden_default").
				OptionsUsing(func(_ context.Context, _ *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
					return []tinoschema.Choice{{Value: "only_when_visible", Label: "Visible"}}, nil
				}),
		).
		Field(
			tinoleaf.NewInputSelect("lock", "Khoá").
				Disabled().
				Default("stale_locked_default").
				OptionsUsing(func(_ context.Context, _ *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
					return []tinoschema.Choice{{Value: "never_matches_default", Label: "Locked"}}, nil
				}),
		).
		Handle(func(_ tinoleaf.ActionContext[User], _ *V18Item, _ dialogMultiInput) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Applied"), nil
		})

	itemRes := &tinoleaf.Resource[V18Item, User]{
		Slug:        "v19-save",
		Label:       "mục",
		PluralLabel: "Mục",
		Query:       func(context.Context, *User) *model.Builder[V18Item] { return model.Query[V18Item]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanUpdate: func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		Table: func(m *V18Item) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title)).Action(recAct).EditAction()
		},
		Form: func(m *V18Item) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&m.Title).Required()).
				Field(
					tinoleaf.NewSelect(&m.Kind).
						Option("open", "Mở").
						Option("closed", "Đóng").
						Option("many", "Nhiều"),
				).
				Field(
					tinoleaf.NewSelect(&m.QuestionType).
						OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
							if failCallback.Load() {
								return nil, errors.New("save-boom-secret")
							}
							lastSaveRecord = oc.Record
							switch v19StringField(oc.Form, "kind") {
							case "closed":
								return []tinoschema.Choice{{Value: "closed_done", Label: "Hoàn tất"}}, nil
							case "many":
								out := make([]tinoschema.Choice, 230)
								for i := range out {
									out[i] = tinoschema.Choice{Value: fmt.Sprintf("opt_%d", i), Label: fmt.Sprintf("Lựa chọn %d", i)}
								}
								return out, nil
							default:
								return []tinoschema.Choice{{Value: "open_new", Label: "Mới mở"}}, nil
							}
						}).
						DependsOn("kind"),
				).
				Field(
					tinoleaf.NewSelect(&m.HiddenNote).
						VisibleWhen(tinoleaf.WhenEq(&m.Kind, "closed")).
						Default("stale_default").
						OptionsUsing(func(_ context.Context, _ *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
							return []tinoschema.Choice{{Value: "valid_hidden", Label: "Valid"}}, nil
						}),
				).
				Field(
					tinoleaf.NewSelect(&m.ExtraNote).
						DisabledWhen(tinoleaf.WhenEq(&m.Status, "locked")).
						OptionsUsing(func(_ context.Context, _ *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
							return []tinoschema.Choice{{Value: "valid_extra", Label: "Valid"}}, nil
						}),
				).
				Field(
					tinoleaf.NewSelect(&m.Status).
						Option("active", "Hoạt động").
						Option("locked", "Khoá"),
				).
				Field(
					tinoleaf.NewRepeater(&m.OptionGroups).
						ItemKey("code").
						LockField("locked").
						Field(tinoleaf.NewInputText("name", "Tên nhóm").Required()).
						Field(
							tinoleaf.NewInputSelect("show_if_group", "Hiện khi chọn nhóm").
								DisabledWhen(tinoleaf.WhenUntypedEq("locked", true)).
								OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
									rawGroups, ok := oc.Form["option_groups"]
									if !ok {
										return nil, nil
									}
									var groups []map[string]any
									_ = json.Unmarshal(rawGroups, &groups)
									limit := len(groups)
									if len(oc.ItemIndex) > 0 && oc.ItemIndex[0] < limit {
										limit = oc.ItemIndex[0]
									}
									var out []tinoschema.Choice
									for _, g := range groups[:limit] {
										code, _ := g["code"].(string)
										name, _ := g["name"].(string)
										if code != "" && name != "" {
											out = append(out, tinoschema.Choice{Value: code, Label: name})
										}
									}
									return out, nil
								}),
						).
						Field(
							tinoleaf.NewInputSelect("show_if_value", "Hiện khi chọn giá trị").
								VisibleWhen(tinoleaf.WhenUntypedFilled("show_if_group")).
								OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
									wanted := v19StringField(oc.Item, "show_if_group")
									rawGroups, ok := oc.Form["option_groups"]
									if !ok || wanted == "" {
										return nil, nil
									}
									var groups []map[string]any
									_ = json.Unmarshal(rawGroups, &groups)
									limit := len(groups)
									if len(oc.ItemIndex) > 0 && oc.ItemIndex[0] < limit {
										limit = oc.ItemIndex[0]
									}
									for _, g := range groups[:limit] {
										if code, _ := g["code"].(string); code == wanted {
											vals, _ := g["values"].([]any)
											var out []tinoschema.Choice
											for _, rawV := range vals {
												vm, _ := rawV.(map[string]any)
												vc, _ := vm["code"].(string)
												vl, _ := vm["label"].(string)
												if vc != "" && vl != "" {
													out = append(out, tinoschema.Choice{Value: vc, Label: vl})
												}
											}
											return out, nil
										}
									}
									return nil, nil
								}).
								DependsOn("show_if_group"),
						).
						Field(
							tinoleaf.NewUntypedRepeater("values").
								ItemKey("code").
								Field(tinoleaf.NewInputText("label", "Nhãn").Required()).
								Field(
									tinoleaf.NewInputMultiSelect("tiers", "Hạng").
										OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
											if len(oc.ItemIndex) != 2 {
												return nil, nil
											}
											return []tinoschema.Choice{
												{Value: "std", Label: "Tiêu chuẩn"},
												{Value: "vip", Label: "VIP"},
											}, nil
										}),
								),
						),
				)
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v18ItemCreateInput) (*V18Item, error) {
			status := in.Status
			if status == "" {
				status = "active"
			}
			it := V18Item{
				Title:        in.Title,
				Kind:         in.Kind,
				QuestionType: in.QuestionType,
				HiddenNote:   in.HiddenNote,
				ExtraNote:    in.ExtraNote,
				Status:       status,
				OptionGroups: toRawJSON(in.OptionGroups),
			}
			return &it, model.Create(ctx, &it)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, it *V18Item, in v18ItemUpdateInput) error {
			vals := db.Values{
				"title":         in.Title,
				"kind":          in.Kind,
				"question_type": in.QuestionType,
				"hidden_note":   in.HiddenNote,
				"extra_note":    in.ExtraNote,
				"status":        in.Status,
			}
			if raw, ok := in.OptionGroups.Get(); ok {
				vals["option_groups"] = toRawJSON(raw)
			}
			return model.Update(ctx, it, vals)
		}),
	}

	albumRes := &tinoleaf.Resource[Album, User]{
		Slug:        "v19-albums",
		Label:       "album",
		PluralLabel: "Album",
		Query:       func(context.Context, *User) *model.Builder[Album] { return model.Query[Album]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*Album) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanUpdate: func(*Album) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*Album) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		Table: func(a *Album) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&a.Title)) },
		Form: func(a *Album) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&a.Title).Required()).
				Field(
					tinoleaf.NewMultiSelect(&a.Scans).
						Label("Mã quét").
						OptionsUsing(func(_ context.Context, oc *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) {
							if v19StringField(oc.Form, "title") == "Special" {
								return []tinoschema.Choice{{Value: "s1", Label: "S1"}, {Value: "s2", Label: "S2"}}, nil
							}
							return []tinoschema.Choice{{Value: "n1", Label: "N1"}}, nil
						}).
						DependsOn("title"),
				)
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, u *User, in albumInput) (*Album, error) {
			a := Album{Title: in.Title.Value, Scans: db.JSON[[]string]{V: in.Scans.Value}, OwnerID: u.ID}
			return &a, model.Create(ctx, &a)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, a *Album, in albumInput) error {
			vals := db.Values{"title": in.Title}
			if scans, ok := in.Scans.Get(); ok {
				vals["scans"] = db.JSON[[]string]{V: scans}
			}
			return model.Update(ctx, a, vals)
		}),
	}

	c := newApp(t, adminPanel().Resource(itemRes).Resource(albumRes))
	makeUser(t, c, "admin@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	// 1. Main form POST: invalid choice -> 422 on field; valid choice (including hidden field with invalid default) -> 201!
	badCreate := c.PostJSON("/admin/_records/v19-save", map[string]any{
		"title":         "First",
		"kind":          "open",
		"question_type": "closed_done",
		"status":        "active",
	})
	badCreate.AssertStatus(422)
	if errs := decodeValidationErrors(t, badCreate.Body); len(errs["question_type"]) == 0 {
		t.Fatalf("expected 422 on question_type, got %v", errs)
	}

	// Choice #220 (beyond 200 POST _options display cap) is still valid on save.
	okMany := c.PostJSON("/admin/_records/v19-save", map[string]any{
		"title":         "Many",
		"kind":          "many",
		"question_type": "opt_220",
		"hidden_note":   "ignored_because_hidden",
		"status":        "active",
	})
	okMany.AssertStatus(201)
	if lastSaveRecord != "" {
		t.Fatalf("create save expected empty oc.Record, got %q", lastSaveRecord)
	}

	// Empty value for optional OptionsUsing field skips choice check.
	okEmpty := c.PostJSON("/admin/_records/v19-save", map[string]any{
		"title":         "Empty",
		"kind":          "open",
		"question_type": "",
		"status":        "active",
	})
	okEmpty.AssertStatus(201)

	// 2. Partial PATCH sees stored `kind` in oc.Form and passes canonical record key in oc.Record.
	stored := V18Item{
		Title:        "Stored",
		Kind:         "open",
		Status:       "locked",
		ExtraNote:    new("legacy_locked_value"),
		OptionGroups: toRawJSON(rawPtr(`[{"code":"g_1","locked":true,"name":"Kích cỡ","show_if_group":"legacy_locked_group","values":[{"code":"v_1","label":"S"},{"code":"v_2","label":"M"}]},{"code":"g_2","locked":false,"name":"Màu kem","show_if_group":"g_1","show_if_value":"v_2"}]`)),
	}
	if err := model.Create(c.Context(), &stored); err != nil {
		t.Fatal(err)
	}
	key := strconv.FormatInt(stored.ID, 10)

	// Partial PATCH sends only question_type="closed_done" while stored kind="open" -> 422!
	badPatch := c.PatchJSON("/admin/_records/v19-save/"+key, map[string]any{
		"question_type": "closed_done",
	})
	badPatch.AssertStatus(422)
	if errs := decodeValidationErrors(t, badPatch.Body); len(errs["question_type"]) == 0 {
		t.Fatalf("partial PATCH expected 422 on question_type, got %v", errs)
	}
	if lastSaveRecord != key {
		t.Fatalf("PATCH save expected oc.Record=%q, got %q", key, lastSaveRecord)
	}

	// Partial PATCH with valid choice AND locked ExtraNote (status=="locked") keeping stale value -> 200!
	c.PatchJSON("/admin/_records/v19-save/"+key, map[string]any{
		"question_type": "open_new",
		"extra_note":    "attacker_value_ignored_because_locked",
	}).AssertStatus(200)

	// 3. Repeater level-1 & level-2 save re-validation (exact dotted paths + locked item skips validation).
	badRep1 := c.PatchJSON("/admin/_records/v19-save/"+key, map[string]any{
		"option_groups": []map[string]any{
			{
				"code":   "g_1",
				"name":   "Kích cỡ",
				"values": []map[string]any{{"code": "v_1", "label": "S"}, {"code": "v_2", "label": "M"}},
			},
			{
				"code":          "g_2",
				"name":          "Màu kem",
				"show_if_group": "g_1",
				"show_if_value": "not_in_g1",
			},
		},
	})
	badRep1.AssertStatus(422)
	if errs := decodeValidationErrors(t, badRep1.Body); len(errs["option_groups.1.show_if_value"]) == 0 {
		t.Fatalf("expected 422 at option_groups.1.show_if_value, got %v", errs)
	}

	// Level-2 Repeater MultiSelect invalid choice -> 422 at option_groups.0.values.1.tiers.
	badRep2 := c.PatchJSON("/admin/_records/v19-save/"+key, map[string]any{
		"option_groups": []map[string]any{
			{
				"code": "g_1",
				"name": "Kích cỡ",
				"values": []map[string]any{
					{"code": "v_1", "label": "S", "tiers": []string{"std"}},
					{"code": "v_2", "label": "M", "tiers": []string{"std", "bogus"}},
				},
			},
		},
	})
	badRep2.AssertStatus(422)
	if errs := decodeValidationErrors(t, badRep2.Body); len(errs["option_groups.0.values.1.tiers"]) == 0 {
		t.Fatalf("expected 422 at option_groups.0.values.1.tiers, got %v", errs)
	}

	// Valid Repeater save succeeds even though locked g_1 holds stale show_if_group ("legacy_locked_group")
	// and g_2 hides show_if_value when show_if_group is blank!
	c.PatchJSON("/admin/_records/v19-save/"+key, map[string]any{
		"option_groups": []map[string]any{
			{
				"code":          "g_1",
				"name":          "Kích cỡ",
				"show_if_group": "ignored_because_locked",
				"values": []map[string]any{
					{"code": "v_1", "label": "S", "tiers": []string{"std"}},
					{"code": "v_2", "label": "M", "tiers": []string{"vip"}},
				},
			},
			{
				"code":          "g_2",
				"name":          "Màu kem",
				"show_if_group": "g_1",
				"show_if_value": "v_2",
			},
			{
				"name":          "Nhóm ẩn",
				"show_if_group": "",
				"show_if_value": "hidden_so_not_checked",
			},
		},
	}).AssertStatus(200)

	// 4. Top-level MultiSelect OptionsUsing save re-validation (partial bad item -> 422, empty [] -> 201, valid -> 201).
	badMulti := c.PostJSON("/admin/_records/v19-albums", map[string]any{
		"title": "Special",
		"scans": []string{"s1", "bad_scan"},
	})
	badMulti.AssertStatus(422)
	if errs := decodeValidationErrors(t, badMulti.Body); len(errs["scans"]) == 0 {
		t.Fatalf("expected 422 on scans, got %v", errs)
	}
	c.PostJSON("/admin/_records/v19-albums", map[string]any{
		"title": "Special",
		"scans": []string{},
	}).AssertStatus(201)
	c.PostJSON("/admin/_records/v19-albums", map[string]any{
		"title": "Special",
		"scans": []string{"s1", "s2"},
	}).AssertStatus(201)

	// 5. Custom action dialog re-validation (Select + MultiSelect, hidden & locked fields skipped).
	badAct := c.PostJSON("/admin/_action/v19-save/apply-opts", map[string]any{
		"key": key,
		"data": map[string]any{
			"mode":  "a",
			"pick":  "b1",
			"picks": []string{"ma1", "invalid_pick"},
		},
	})
	badAct.AssertStatus(422)
	if errs := decodeValidationErrors(t, badAct.Body); len(errs["data.pick"]) == 0 || len(errs["data.picks"]) == 0 {
		t.Fatalf("expected 422 on data.pick and data.picks, got %v", errs)
	}

	// Valid action dialog (hidden `hid` with stale default and locked `lock` with stale default are skipped).
	c.PostJSON("/admin/_action/v19-save/apply-opts", map[string]any{
		"key": key,
		"data": map[string]any{
			"mode":  "a",
			"pick":  "a1",
			"picks": []string{"ma1"},
			"hid":   "ignored_hidden",
			"lock":  "ignored_locked",
		},
	}).AssertStatus(200)
	if lastSaveRecord != key {
		t.Fatalf("action save expected oc.Record=%q, got %q", key, lastSaveRecord)
	}

	// 6. Callback error during save returns 500 without leaking error details.
	failCallback.Store(true)
	errSave := c.PostJSON("/admin/_records/v19-save", map[string]any{
		"title":         "Fail",
		"kind":          "open",
		"question_type": "open_new",
		"status":        "active",
	})
	errSave.AssertStatus(500)
	assertSchema(t, "Error", errSave.Body)
	if strings.Contains(errSave.Body, "save-boom-secret") {
		t.Fatalf("save 500 leaked error: %s", errSave.Body)
	}

	errAct := c.PostJSON("/admin/_action/v19-save/apply-opts", map[string]any{
		"key":  key,
		"data": map[string]any{"mode": "a", "pick": "a1"},
	})
	errAct.AssertStatus(500)
	assertSchema(t, "Error", errAct.Body)
	if strings.Contains(errAct.Body, "dialog-boom-secret") {
		t.Fatalf("action 500 leaked error: %s", errAct.Body)
	}
	failCallback.Store(false)
}

func rawPtr(s string) *stdjson.RawMessage {
	r := stdjson.RawMessage(s)
	return &r
}

type v19OtherUser struct {
	ID int64
}

func (u v19OtherUser) AuthIdentifier() string    { return strconv.FormatInt(u.ID, 10) }
func (u v19OtherUser) AuthPassword() string      { return "" }
func (u v19OtherUser) AuthRememberToken() string { return "" }

func TestV19OptionsBootChecks(t *testing.T) {
	type bootModel struct {
		ID                                           int64
		Title                                        string
		State                                        string
		Sub                                          string
		Codes                                        db.JSON[[]string]
		Groups                                       *stdjson.RawMessage
		CatID                                        int64
		TagList                                      []V18Tag `model:"belongs_to_many"`
		F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11 string
	}

	noop := func(context.Context, *tinoleaf.OptionsContext[User]) ([]tinoschema.Choice, error) { return nil, nil }
	wrongUser := func(context.Context, *tinoleaf.OptionsContext[v19OtherUser]) ([]tinoschema.Choice, error) {
		return nil, nil
	}

	baseRes := func() *tinoleaf.Resource[bootModel, User] {
		return &tinoleaf.Resource[bootModel, User]{
			Slug:        "boot-items",
			Label:       "item",
			PluralLabel: "Items",
			Query:       func(context.Context, *User) *model.Builder[bootModel] { return model.Query[bootModel]() },
			CanViewAny:  func(context.Context, *User) error { return nil },
			CanView:     func(*bootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanCreate:   func(context.Context, *User) error { return nil },
			CanUpdate:   func(*bootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanDelete:   func(*bootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			Table: func(m *bootModel) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title))
			},
		}
	}

	tagRes := &tinoleaf.Resource[V18Tag, User]{
		Slug:        "v18-tags",
		Label:       "tag",
		PluralLabel: "Tags",
		Query:       func(context.Context, *User) *model.Builder[V18Tag] { return model.Query[V18Tag]() },
		CanViewAny:  func(context.Context, *User) error { return nil },
		CanView:     func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate:   func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanDelete:   func(*V18Tag) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table:       func(tg *V18Tag) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&tg.Name)) },
	}

	cases := map[string]struct {
		build func() *tinoleaf.Panel[User]
		want  string
	}{
		"select OptionsUsing with static Option": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewSelect(&m.Sub).Option("a", "A").OptionsUsing(noop))
				}
				return adminPanel().Resource(r)
			},
			want: "cannot combine OptionsUsing(..) with static Option(..)",
		},
		"select OptionsUsing with Relationship": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewSelect(&m.CatID).Relationship(func(tg *V18Tag) *string { return &tg.Name }).OptionsUsing(noop),
					)
				}
				return adminPanel().Resource(r).Resource(tagRes)
			},
			want: "cannot combine OptionsUsing(..) with Relationship(..)",
		},
		"multi_select OptionsUsing with static Option": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewMultiSelect(&m.Codes).Option("a", "A").OptionsUsing(noop))
				}
				return adminPanel().Resource(r)
			},
			want: "cannot combine OptionsUsing(..) with static Option(..)/Options(..)",
		},
		"multi_select OptionsUsing with Options": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewMultiSelect(&m.Codes).Options(tinoschema.Choice{Value: "a", Label: "A"}).OptionsUsing(noop),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "cannot combine OptionsUsing(..) with static Option(..)/Options(..)",
		},
		"multi_select OptionsUsing with Relationship": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewMultiSelect(&m.Codes).Relationship(func(tg *V18Tag) *string { return &tg.Name }).OptionsUsing(noop),
					)
				}
				return adminPanel().Resource(r).Resource(tagRes)
			},
			want: "cannot combine OptionsUsing(..) with Relationship(..)",
		},
		"NewMultiSelectRelation with OptionsUsing": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewMultiSelectRelation("tag_ids", "tag_list", func(tg *V18Tag) *string { return &tg.Name }).OptionsUsing(noop),
					)
				}
				return adminPanel().Resource(r).Resource(tagRes)
			},
			want: "cannot combine OptionsUsing(..) with Relationship(..) or NewMultiSelectRelation",
		},
		"OptionsUsing in RelationManager form": {
			build: func() *tinoleaf.Panel[User] {
				childRes := &tinoleaf.Resource[V18GroupItem, User]{
					Slug:        "group-items",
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
				parentRes := &tinoleaf.Resource[V18Group, User]{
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
					Relations: []tinoleaf.RelationOf[V18Group, User]{
						tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("items", childRes, func(gi *V18GroupItem) any { return &gi.GroupID }).
							Title("Items").
							Table(func(gi *V18GroupItem) *tinoleaf.Table {
								return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&gi.Title))
							}).
							Form(func(gi *V18GroupItem) *tinoleaf.Form {
								return tinoleaf.NewForm().
									Field(tinoleaf.NewTextInput(&gi.Title)).
									Field(tinoleaf.NewSelect(&gi.Kind).OptionsUsing(noop))
							}),
					},
				}
				return adminPanel().Resource(parentRes).Resource(childRes)
			},
			want: "not supported in a RelationManager form",
		},
		"OptionsUsing in RelationManager Repeater": {
			build: func() *tinoleaf.Panel[User] {
				childRes := &tinoleaf.Resource[V18GroupItem, User]{
					Slug:        "group-items",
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
				parentRes := &tinoleaf.Resource[V18Group, User]{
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
					Relations: []tinoleaf.RelationOf[V18Group, User]{
						tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("items", childRes, func(gi *V18GroupItem) any { return &gi.GroupID }).
							Title("Items").
							Table(func(gi *V18GroupItem) *tinoleaf.Table {
								return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&gi.Title))
							}).
							Form(func(gi *V18GroupItem) *tinoleaf.Form {
								return tinoleaf.NewForm().
									Field(tinoleaf.NewRepeater(&gi.Items).Field(tinoleaf.NewInputSelect("sub", "Sub").OptionsUsing(noop)))
							}),
					},
				}
				return adminPanel().Resource(parentRes).Resource(childRes)
			},
			want: "not supported in a RelationManager form",
		},
		"select DependsOn without OptionsUsing": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewTextInput(&m.State)).
						Field(tinoleaf.NewSelect(&m.Sub).Option("a", "A").DependsOn("state"))
				}
				return adminPanel().Resource(r)
			},
			want: "sets DependsOn(..) without OptionsUsing(..)",
		},
		"multi_select DependsOn without OptionsUsing": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewTextInput(&m.State)).
						Field(tinoleaf.NewMultiSelect(&m.Codes).Option("a", "A").DependsOn("state"))
				}
				return adminPanel().Resource(r)
			},
			want: "sets DependsOn(..) without OptionsUsing(..)",
		},
		"DependsOn self": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewSelect(&m.Sub).OptionsUsing(noop).DependsOn("sub"))
				}
				return adminPanel().Resource(r)
			},
			want: "cannot reference itself",
		},
		"DependsOn missing field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewSelect(&m.Sub).OptionsUsing(noop).DependsOn("missing"))
				}
				return adminPanel().Resource(r)
			},
			want: "must name a declared field in the same scope",
		},
		"Repeater DependsOn top-level field (wrong scope)": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewTextInput(&m.State)).
						Field(
							tinoleaf.NewRepeater(&m.Groups).
								Field(tinoleaf.NewInputSelect("sub", "Sub").OptionsUsing(noop).DependsOn("state")),
						)
				}
				return adminPanel().Resource(r)
			},
			want: "must name a declared field in the same scope",
		},
		"DependsOn duplicate": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewTextInput(&m.State)).
						Field(tinoleaf.NewSelect(&m.Sub).OptionsUsing(noop).DependsOn("state", "state"))
				}
				return adminPanel().Resource(r)
			},
			want: "more than once",
		},
		"DependsOn > 10": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewTextInput(&m.F1)).
						Field(tinoleaf.NewTextInput(&m.F2)).
						Field(tinoleaf.NewTextInput(&m.F3)).
						Field(tinoleaf.NewTextInput(&m.F4)).
						Field(tinoleaf.NewTextInput(&m.F5)).
						Field(tinoleaf.NewTextInput(&m.F6)).
						Field(tinoleaf.NewTextInput(&m.F7)).
						Field(tinoleaf.NewTextInput(&m.F8)).
						Field(tinoleaf.NewTextInput(&m.F9)).
						Field(tinoleaf.NewTextInput(&m.F10)).
						Field(tinoleaf.NewTextInput(&m.F11)).
						Field(tinoleaf.NewSelect(&m.Sub).OptionsUsing(noop).DependsOn("f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11"))
				}
				return adminPanel().Resource(r)
			},
			want: "at most 10 fields",
		},
		"OptionsUsing wrong user type": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *bootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewSelect(&m.Sub).OptionsUsing(wrongUser))
				}
				return adminPanel().Resource(r)
			},
			want: "OptionsUsing user type",
		},
		"action dialog DependsOn missing field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				act := tinoleaf.NewHeaderAction[User]("bad-act", "Bad").
					CanRun(func(context.Context, *User) error { return nil }).
					Field(tinoleaf.NewInputSelect("sub", "Sub").OptionsUsing(noop).DependsOn("missing")).
					Handle(func(tinoleaf.ActionContext[User]) (tinoleaf.ActionOutcome, error) {
						return tinoleaf.ActionSuccess("ok"), nil
					})
				r.Table = func(m *bootModel) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title)).HeaderAction(act)
				}
				return adminPanel().Resource(r)
			},
			want: "must name a declared field in the same scope",
		},
		"action dialog OptionsUsing wrong user type": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				act := tinoleaf.NewHeaderAction[User]("bad-user-act", "Bad").
					CanRun(func(context.Context, *User) error { return nil }).
					Field(tinoleaf.NewInputSelect("sub", "Sub").OptionsUsing(wrongUser)).
					Handle(func(tinoleaf.ActionContext[User]) (tinoleaf.ActionOutcome, error) {
						return tinoleaf.ActionSuccess("ok"), nil
					})
				r.Table = func(m *bootModel) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title)).HeaderAction(act)
				}
				return adminPanel().Resource(r)
			},
			want: "OptionsUsing user type",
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
