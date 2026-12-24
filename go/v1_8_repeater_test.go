package tinoleaf_test

import (
	"context"
	stdjson "encoding/json"
	json "encoding/json/v2"
	"fmt"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func v18OptionGroupsRepeater(m *V18Item) *tinoleaf.Repeater {
	return tinoleaf.NewRepeater(&m.OptionGroups).
		Label("Nhóm lựa chọn").
		AddLabel("Thêm nhóm lựa chọn").
		ItemKey("code").
		ItemLabel("name").
		LockField("locked").
		Collapsible(true).
		Cloneable(true).
		MaxItems(10).
		Columns(2).
		Field(tinoleaf.NewInputText("name", "Tên nhóm").Required().MaxLength(40)).
		Field(
			tinoleaf.NewInputSelect("display", "Kiểu hiển thị").
				Required().
				DisabledWhen(tinoleaf.WhenUntypedEq("locked", true)).
				Default("buttons").
				Option("buttons", "Nút chọn").
				Option("dropdown", "Danh sách thả").
				Option("swatch", "Ô màu"),
		).
		Field(
			tinoleaf.NewInputText("swatch_note", "Ghi chú ô màu").
				VisibleWhen(tinoleaf.WhenUntypedEq("display", "swatch")),
		).
		Field(
			tinoleaf.NewUntypedRepeater("values").
				Label("Giá trị lựa chọn").
				VisibleWhen(tinoleaf.WhenUntypedIn("display", "buttons", "dropdown")).
				ColumnSpanFull().
				ItemKey("code").
				ItemLabel("label").
				LockField("locked").
				MinItems(1).
				MaxItems(30).
				Field(tinoleaf.NewInputText("label", "Nhãn").Required().MaxLength(20)),
		)
}

func v18RepeaterResource(repFn func(*V18Item) *tinoleaf.Repeater) *tinoleaf.Resource[V18Item, User] {
	return &tinoleaf.Resource[V18Item, User]{
		Slug:        "v18-items",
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
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title)).ViewAction().EditAction()
		},
		Form: func(m *V18Item) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&m.Title).Required()).
				Field(repFn(m))
		},
		Infolist: func(m *V18Item) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().
				Entry(tinoleaf.NewTextEntry(&m.Title)).
				Entry(tinoleaf.NewJSONEntry(&m.OptionGroups).Label("Nhóm lựa chọn"))
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v18ItemCreateInput) (*V18Item, error) {
			it := V18Item{
				Title:        in.Title,
				Kind:         "question",
				Status:       "active",
				OptionGroups: toRawJSON(in.OptionGroups),
			}
			return &it, model.Create(ctx, &it)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, it *V18Item, in v18ItemUpdateInput) error {
			vals := db.Values{"title": in.Title}
			if raw, ok := in.OptionGroups.Get(); ok {
				vals["option_groups"] = toRawJSON(raw)
			}
			return model.Update(ctx, it, vals)
		}),
	}
}

func decodeValidationErrors(t *testing.T, body string) map[string][]string {
	t.Helper()
	var payload struct {
		Errors map[string][]string `json:"errors"`
	}
	if err := json.Unmarshal([]byte(body), &payload); err != nil {
		t.Fatalf("decode 422 body: %v\nbody=%s", err, body)
	}
	return payload.Errors
}

func TestV18RepeaterSaveReadKeysAndNestedPath(t *testing.T) {
	c := newApp(t, adminPanel().Resource(v18RepeaterResource(v18OptionGroupsRepeater)))
	makeUser(t, c, "admin@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	// 1. Create drops all item_keys (top-level & child), ignores client lock_field (forces false),
	//    strips unknown keys, and omits hidden sub-fields (swatch_note when display=buttons; values when display=swatch).
	res := c.PostJSON("/admin/_records/v18-items", map[string]any{
		"title": "Bánh kem dâu",
		"option_groups": []map[string]any{
			{
				"code":        "client_key_1",
				"locked":      true,
				"unknown_key": "drop_me",
				"name":        "Kích cỡ",
				"display":     "buttons",
				"swatch_note": "hidden_should_omit",
				"values": []map[string]any{
					{"code": "v_client", "locked": true, "extra": 123, "label": "20 cm"},
					{"label": "24 cm"},
				},
			},
			{
				"code":        "client_key_2",
				"name":        "Màu kem",
				"display":     "swatch",
				"swatch_note": "Màu tự nhiên",
				"values":      []map[string]any{{"label": "hidden_child"}},
			},
		},
	})
	res.AssertStatus(201)
	var saved tinoschema.Saved
	_ = json.Unmarshal([]byte(res.Body), &saved)

	// Read back via GET _records: returns JSON array matching Record schema.
	recRes := c.Get("/admin/_records/v18-items/" + saved.Key)
	recRes.AssertStatus(200)
	assertSchema(t, "Record", recRes.Body)

	var rec tinoschema.Record
	if err := json.Unmarshal([]byte(recRes.Body), &rec); err != nil {
		t.Fatal(err)
	}
	items, ok := rec.Data["option_groups"].AsRepeaterItems()
	if !ok || len(items) != 2 {
		t.Fatalf("GET _records option_groups = %s, want 2 items", rec.Data["option_groups"].Raw())
	}
	// Create must strip all keys, force locked=false, strip unknown_key, omit hidden swatch_note.
	if _, hasCode := items[0]["code"]; hasCode {
		t.Fatalf("create must drop item_key, got %s", rec.Data["option_groups"].Raw())
	}
	if _, hasUnknown := items[0]["unknown_key"]; hasUnknown {
		t.Fatalf("unknown key was not stripped: %s", rec.Data["option_groups"].Raw())
	}
	if _, hasHidden := items[0]["swatch_note"]; hasHidden {
		t.Fatalf("hidden swatch_note must be omitted: %s", rec.Data["option_groups"].Raw())
	}
	if string(items[0]["locked"].Raw()) != "false" {
		t.Fatalf("create must set lock_field=false, got %s", items[0]["locked"].Raw())
	}
	vals0, ok := items[0]["values"].AsRepeaterItems()
	if !ok || len(vals0) != 2 {
		t.Fatalf("child values = %s, want 2 items", items[0]["values"].Raw())
	}
	if _, hasChildCode := vals0[0]["code"]; hasChildCode {
		t.Fatalf("create must drop child item_key, got %s", items[0]["values"].Raw())
	}
	if _, hasExtra := vals0[0]["extra"]; hasExtra {
		t.Fatalf("child unknown key was not stripped: %s", items[0]["values"].Raw())
	}
	if string(vals0[0]["locked"].Raw()) != "false" {
		t.Fatalf("create must set child lock_field=false, got %s", vals0[0]["locked"].Raw())
	}
	// Item 1 (display=swatch): swatch_note kept, hidden child repeater `values` omitted!
	if _, hasValues := items[1]["values"]; hasValues {
		t.Fatalf("hidden child repeater must be omitted: %s", rec.Data["option_groups"].Raw())
	}

	// GET _infolist with NewJSONEntry returns formatted JSON string of the Repeater column.
	infoRes := c.Get("/admin/_infolist/v18-items/" + saved.Key)
	infoRes.AssertStatus(200)
	assertSchema(t, "InfolistRecord", infoRes.Body)

	// 2. Nested error path: option_groups.1.values.0.label (required missing / too long).
	badNested := c.PostJSON("/admin/_records/v18-items", map[string]any{
		"title": "Bad nested",
		"option_groups": []map[string]any{
			{
				"name":    "Nhóm 1",
				"display": "buttons",
				"values":  []map[string]any{{"label": "OK"}},
			},
			{
				"name":    "Nhóm 2",
				"display": "dropdown",
				"values":  []map[string]any{{"label": ""}},
			},
		},
	})
	badNested.AssertStatus(422)
	errs := decodeValidationErrors(t, badNested.Body)
	if len(errs["option_groups.1.values.0.label"]) == 0 {
		t.Fatalf("expected error at option_groups.1.values.0.label, got %#v", errs)
	}

	// 3. Duplicate item_key -> 422 at option_groups.1.
	dupKey := c.PatchJSON("/admin/_records/v18-items/"+saved.Key, map[string]any{
		"option_groups": []map[string]any{
			{"code": "dup", "name": "A", "display": "swatch"},
			{"code": "dup", "name": "B", "display": "swatch"},
		},
	})
	dupKey.AssertStatus(422)
	errs = decodeValidationErrors(t, dupKey.Body)
	if len(errs["option_groups.1"]) == 0 {
		t.Fatalf("expected duplicate key error at option_groups.1, got %#v", errs)
	}

	// 4. Update with unmatched item_key drops the key (treated as new item without key).
	unmatched := c.PatchJSON("/admin/_records/v18-items/"+saved.Key, map[string]any{
		"option_groups": []map[string]any{
			{"code": "ghost_key", "name": "Mới", "display": "swatch", "swatch_note": "Đỏ"},
		},
	})
	unmatched.AssertStatus(200)
	recRes2 := c.Get("/admin/_records/v18-items/" + saved.Key)
	recRes2.AssertStatus(200)
	var rec2 tinoschema.Record
	_ = json.Unmarshal([]byte(recRes2.Body), &rec2)
	items2, _ := rec2.Data["option_groups"].AsRepeaterItems()
	if len(items2) != 1 {
		t.Fatalf("expected 1 item, got %d", len(items2))
	}
	if _, hasCode := items2[0]["code"]; hasCode {
		t.Fatalf("unmatched item_key on update must be dropped, got %s", rec2.Data["option_groups"].Raw())
	}
}

func TestV18RepeaterAdversarialLocksAndDisabledWhen(t *testing.T) {
	runCase := func(t *testing.T, locale tinoleaf.Locale, wantLockedSubstr string) {
		p := adminPanel().Locale(locale).Resource(v18RepeaterResource(v18OptionGroupsRepeater))
		c := newApp(t, p)
		makeUser(t, c, "admin@example.vn", true, false)
		signIn(t, c, "admin@example.vn", password)

		// Seed item directly with server-assigned keys and locks:
		// - group "size" (locked: true, display: "buttons") containing child "20cm" (locked: true) and "24cm" (locked: false)
		// - group "topping" (locked: false, display: "buttons") containing child "berry" (locked: true)
		initial := stdjson.RawMessage(`[
			{
				"code": "size",
				"locked": true,
				"name": "Kích cỡ",
				"display": "buttons",
				"values": [
					{"code": "20cm", "locked": true, "label": "20 cm"},
					{"code": "24cm", "locked": false, "label": "24 cm"}
				]
			},
			{
				"code": "topping",
				"locked": false,
				"name": "Phủ kem",
				"display": "buttons",
				"values": [
					{"code": "berry", "locked": true, "label": "Dâu tây"}
				]
			}
		]`)
		j := db.NewJSON(initial)
		row := V18Item{Title: "Bánh khoá", Kind: "question", Status: "active", OptionGroups: &j}
		if err := model.Create(c.Context(), &row); err != nil {
			t.Fatal(err)
		}
		id := strconv.FormatInt(row.ID, 10)

		// Adversarial 1: client sends locked=false on locked item, locked=true on new item,
		// AND tries to change disabled_when field `display` on locked item "size" from "buttons" to "dropdown".
		// -> server must keep size.locked=true, size.display="buttons", new.locked=false, new has no code!
		adv1 := c.PatchJSON("/admin/_records/v18-items/"+id, map[string]any{
			"option_groups": []map[string]any{
				{
					"code":    "size",
					"locked":  false,
					"name":    "Kích cỡ bánh",
					"display": "dropdown",
					"values": []map[string]any{
						{"code": "20cm", "locked": false, "label": "20 cm tiêu chuẩn"},
						{"code": "24cm", "locked": true, "label": "24 cm"},
					},
				},
				{
					"code":    "topping",
					"locked":  true,
					"name":    "Phủ kem",
					"display": "buttons",
					"values": []map[string]any{
						{"code": "berry", "locked": false, "label": "Dâu tây"},
					},
				},
				{
					"code":    "forged_new_key",
					"locked":  true,
					"name":    "Nhóm mới",
					"display": "swatch",
				},
			},
		})
		adv1.AssertStatus(200)
		gotRec := c.Get("/admin/_records/v18-items/" + id)
		gotRec.AssertStatus(200)
		var rec tinoschema.Record
		_ = json.Unmarshal([]byte(gotRec.Body), &rec)
		groups, _ := rec.Data["option_groups"].AsRepeaterItems()
		if len(groups) != 3 {
			t.Fatalf("expected 3 groups, got %d", len(groups))
		}
		if string(groups[0]["locked"].Raw()) != "true" {
			t.Fatalf("locked group must remain locked=true, got %s", groups[0]["locked"].Raw())
		}
		if string(groups[0]["display"].Raw()) != `"buttons"` {
			t.Fatalf("disabled_when field display on locked item must keep stored \"buttons\", got %s", groups[0]["display"].Raw())
		}
		sizeVals, _ := groups[0]["values"].AsRepeaterItems()
		if string(sizeVals[0]["locked"].Raw()) != "true" {
			t.Fatalf("locked child 20cm must remain locked=true, got %s", sizeVals[0]["locked"].Raw())
		}
		if string(sizeVals[1]["locked"].Raw()) != "false" {
			t.Fatalf("unlocked child 24cm must remain locked=false even when client sends true, got %s", sizeVals[1]["locked"].Raw())
		}
		if string(groups[1]["locked"].Raw()) != "false" {
			t.Fatalf("unlocked group topping must remain locked=false, got %s", groups[1]["locked"].Raw())
		}
		if _, hasKey := groups[2]["code"]; hasKey {
			t.Fatalf("new group must not keep forged key")
		}
		if string(groups[2]["locked"].Raw()) != "false" {
			t.Fatalf("new group must have locked=false, got %s", groups[2]["locked"].Raw())
		}

		// Adversarial 2: remove locked group "size" -> 422 with localized message naming «Kích cỡ bánh».
		delLocked := c.PatchJSON("/admin/_records/v18-items/"+id, map[string]any{
			"option_groups": []map[string]any{
				{
					"code":    "topping",
					"name":    "Phủ kem",
					"display": "buttons",
					"values":  []map[string]any{{"code": "berry", "label": "Dâu tây"}},
				},
			},
		})
		delLocked.AssertStatus(422)
		errs := decodeValidationErrors(t, delLocked.Body)
		if len(errs["option_groups"]) == 0 || !strings.Contains(errs["option_groups"][0], wantLockedSubstr) {
			t.Fatalf("delete locked group errs = %#v, want substring %q", errs, wantLockedSubstr)
		}

		// Adversarial 3: send null/empty array when locked items exist -> 422.
		delNull := c.PatchJSON("/admin/_records/v18-items/"+id, map[string]any{
			"option_groups": nil,
		})
		delNull.AssertStatus(422)

		// Adversarial 4: remove unlocked parent "topping" that contains locked child "berry" -> 422!
		delParentWithLockedChild := c.PatchJSON("/admin/_records/v18-items/"+id, map[string]any{
			"option_groups": []map[string]any{
				{
					"code":    "size",
					"name":    "Kích cỡ bánh",
					"display": "buttons",
					"values":  []map[string]any{{"code": "20cm", "label": "20 cm"}},
				},
			},
		})
		delParentWithLockedChild.AssertStatus(422)
		errs = decodeValidationErrors(t, delParentWithLockedChild.Body)
		if len(errs["option_groups"]) == 0 || !strings.Contains(errs["option_groups"][0], "Phủ kem") {
			t.Fatalf("delete parent with locked child errs = %#v, want «Phủ kem»", errs)
		}

		// Adversarial 5: hide child repeater `values` on unlocked parent "topping" by changing display="swatch" -> 422!
		hideLockedChild := c.PatchJSON("/admin/_records/v18-items/"+id, map[string]any{
			"option_groups": []map[string]any{
				{
					"code":    "size",
					"name":    "Kích cỡ bánh",
					"display": "buttons",
					"values":  []map[string]any{{"code": "20cm", "label": "20 cm"}},
				},
				{
					"code":    "topping",
					"name":    "Phủ kem",
					"display": "swatch",
				},
			},
		})
		hideLockedChild.AssertStatus(422)

		// Adversarial 6: move locked child "berry" from parent "topping" into parent "size" -> 422!
		moveLockedChild := c.PatchJSON("/admin/_records/v18-items/"+id, map[string]any{
			"option_groups": []map[string]any{
				{
					"code":    "size",
					"name":    "Kích cỡ bánh",
					"display": "buttons",
					"values": []map[string]any{
						{"code": "20cm", "label": "20 cm"},
						{"code": "berry", "label": "Dâu tây"},
					},
				},
				{
					"code":    "topping",
					"name":    "Phủ kem",
					"display": "buttons",
					"values": []map[string]any{
						{"label": "Thay thế"},
					},
				},
			},
		})
		moveLockedChild.AssertStatus(422)
		errs = decodeValidationErrors(t, moveLockedChild.Body)
		if len(errs["option_groups.1.values"]) == 0 || !strings.Contains(errs["option_groups.1.values"][0], "Dâu tây") {
			t.Fatalf("move locked child errs = %#v, want error on option_groups.1.values naming «Dâu tây»", errs)
		}
	}

	t.Run("vi", func(t *testing.T) {
		runCase(t, tinoleaf.Vi, "Không xóa được «Kích cỡ bánh» vì đã khóa.")
	})
	t.Run("en", func(t *testing.T) {
		runCase(t, tinoleaf.En, "«Kích cỡ bánh» is locked and cannot be removed.")
	})
}

func TestV18RepeaterAllSubFieldTypesAndLimits(t *testing.T) {
	allTypesRep := func(m *V18Item) *tinoleaf.Repeater {
		return tinoleaf.NewRepeater(&m.OptionGroups).
			Required().
			MinItems(1).
			MaxItems(3).
			Field(tinoleaf.NewInputText("txt", "Text").Required().MaxLength(5)).
			Field(tinoleaf.NewInputTextarea("area", "Area").MaxLength(8)).
			Field(tinoleaf.NewInputSelect("sel", "Select").Option("a", "A").Option("b", "B")).
			Field(tinoleaf.NewInputRadio("rad", "Radio").Option("r1", "R1").Option("r2", "R2")).
			Field(tinoleaf.NewInputDatePicker("dt", "Date")).
			Field(tinoleaf.NewInputDateTimePicker("ts", "Datetime")).
			Field(tinoleaf.NewInputNumber("num", "Number").Min(1).Max(10)).
			Field(tinoleaf.NewInputMoney("price", "Money").Min(0).Max(1000)).
			Field(tinoleaf.NewInputToggle("flag", "Toggle")).
			Field(tinoleaf.NewInputTags("tags", "Tags").MaxItems(2).MaxTagLength(4)).
			Field(tinoleaf.NewInputCheckboxList("checks", "Checks").Option("c1", "C1").Option("c2", "C2")).
			Field(tinoleaf.NewInputMultiSelect("multi", "Multi").Option("m1", "M1").Option("m2", "M2")).
			Field(
				tinoleaf.NewUntypedRepeater("kids").
					Field(tinoleaf.NewInputText("k", "K").Required()),
			)
	}

	c := newApp(t, adminPanel().Resource(v18RepeaterResource(allTypesRep)))
	makeUser(t, c, "admin@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	// Valid item exercising every single sub-field kind!
	validItem := map[string]any{
		"txt":    "Bánh",
		"area":   "Ngọt dịu",
		"sel":    "a",
		"rad":    "r1",
		"dt":     "2026-12-16",
		"ts":     "2026-12-16T07:30:00+07:00",
		"num":    5.5,
		"price":  500,
		"flag":   true,
		"tags":   []string{"t1", "t2"},
		"checks": []string{"c1"},
		"multi":  []string{"m1", "m2"},
		"kids":   []map[string]any{{"k": "ok"}},
	}
	c.PostJSON("/admin/_records/v18-items", map[string]any{
		"title":         "Valid all kinds",
		"option_groups": []map[string]any{validItem},
	}).AssertStatus(201)

	// Outer wrong shape & item non-object & count bounds.
	for name, payload := range map[string]any{
		"outer string":     "not-an-array",
		"outer object":     map[string]any{"a": 1},
		"item non-object":  []any{"bad"},
		"empty required":   []any{},
		"null required":    nil,
		"exceeds maxItems": []any{validItem, validItem, validItem, validItem},
	} {
		t.Run("outer/"+name, func(t *testing.T) {
			c.PostJSON("/admin/_records/v18-items", map[string]any{
				"title":         "Bad " + name,
				"option_groups": payload,
			}).AssertStatus(422)
		})
	}

	// Missing required repeater on create -> 422.
	c.PostJSON("/admin/_records/v18-items", map[string]any{
		"title": "Missing required repeater",
	}).AssertStatus(422)

	// Wrong shape & constraint failure for EVERY single sub-field kind!
	fieldBadCases := []struct {
		name    string
		field   string
		badVal  any
		errPath string
	}{
		{"text wrong shape", "txt", 123, "option_groups.0.txt"},
		{"text max_length runes", "txt", "Bánh mì", "option_groups.0.txt"},
		{"textarea wrong shape", "area", true, "option_groups.0.area"},
		{"textarea max_length", "area", "123456789", "option_groups.0.area"},
		{"select wrong shape", "sel", 42, "option_groups.0.sel"},
		{"select out of list", "sel", "z", "option_groups.0.sel"},
		{"radio wrong shape", "rad", false, "option_groups.0.rad"},
		{"radio out of list", "rad", "r9", "option_groups.0.rad"},
		{"date wrong shape", "dt", 20261216, "option_groups.0.dt"},
		{"date invalid calendar", "dt", "2026-02-30", "option_groups.0.dt"},
		{"datetime wrong shape", "ts", 123456, "option_groups.0.ts"},
		{"datetime missing tz", "ts", "2026-12-16 07:30:00", "option_groups.0.ts"},
		{"number wrong shape string", "num", "5", "option_groups.0.num"},
		{"number below min", "num", 0.5, "option_groups.0.num"},
		{"number above max", "num", 10.1, "option_groups.0.num"},
		{"money wrong shape string", "price", "500", "option_groups.0.price"},
		{"money float rejected", "price", 12.5, "option_groups.0.price"},
		{"money below min", "price", -1, "option_groups.0.price"},
		{"money above max", "price", 1001, "option_groups.0.price"},
		{"toggle wrong shape", "flag", "true", "option_groups.0.flag"},
		{"tags wrong shape string", "tags", "t1", "option_groups.0.tags"},
		{"tags wrong element type", "tags", []any{123}, "option_groups.0.tags"},
		{"tags max_items", "tags", []string{"a", "b", "c"}, "option_groups.0.tags"},
		{"tags max_tag_length", "tags", []string{"12345"}, "option_groups.0.tags"},
		{"checkbox_list wrong shape", "checks", "c1", "option_groups.0.checks"},
		{"checkbox_list out of list", "checks", []string{"c9"}, "option_groups.0.checks"},
		{"multi_select wrong shape", "multi", 99, "option_groups.0.multi"},
		{"multi_select out of list", "multi", []string{"m9"}, "option_groups.0.multi"},
		{"child repeater wrong shape", "kids", "bad", "option_groups.0.kids"},
		{"child repeater non-object elem", "kids", []any{123}, "option_groups.0.kids.0"},
	}

	for _, tc := range fieldBadCases {
		t.Run(tc.name, func(t *testing.T) {
			item := map[string]any{"txt": "OK"}
			item[tc.field] = tc.badVal
			res := c.PostJSON("/admin/_records/v18-items", map[string]any{
				"title":         "Bad " + tc.name,
				"option_groups": []map[string]any{item},
			})
			res.AssertStatus(422)
			errs := decodeValidationErrors(t, res.Body)
			if len(errs[tc.errPath]) == 0 {
				t.Fatalf("%s: expected error at %q, got %#v", tc.name, tc.errPath, errs)
			}
		})
	}
}

func TestV18RepeaterDefault200CapAndRelationManager(t *testing.T) {
	t.Run("default 200 cap", func(t *testing.T) {
		capRep := func(m *V18Item) *tinoleaf.Repeater {
			return tinoleaf.NewRepeater(&m.OptionGroups).
				Field(tinoleaf.NewInputText("name", "Name").Required())
		}
		c := newApp(t, adminPanel().Resource(v18RepeaterResource(capRep)))
		makeUser(t, c, "admin@example.vn", true, false)
		signIn(t, c, "admin@example.vn", password)

		tooMany := make([]map[string]any, 201)
		for i := range tooMany {
			tooMany[i] = map[string]any{"name": fmt.Sprintf("Item %d", i)}
		}
		res := c.PostJSON("/admin/_records/v18-items", map[string]any{
			"title":         "Cap 200",
			"option_groups": tooMany,
		})
		res.AssertStatus(422)
		errs := decodeValidationErrors(t, res.Body)
		if len(errs["option_groups"]) == 0 {
			t.Fatalf("expected 200 cap error at option_groups, got %#v", errs)
		}
	})

	t.Run("relation manager repeater", func(t *testing.T) {
		type childCreateIn struct {
			Title string              `json:"title"`
			Items *stdjson.RawMessage `json:"items"`
		}
		type childUpdateIn struct {
			Title validation.Sometimes[string]              `json:"title"`
			Items validation.Sometimes[*stdjson.RawMessage] `json:"items"`
		}
		childRes := &tinoleaf.Resource[V18GroupItem, User]{
			Slug:        "v18-group-items",
			Label:       "mục con",
			PluralLabel: "Mục con",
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
			Table: func(m *V18GroupItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title))
			},
			Form: func(m *V18GroupItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&m.Title).Required())
			},
			Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in childCreateIn) (*V18GroupItem, error) {
				it := V18GroupItem{Title: in.Title, Kind: "text", Items: toRawJSON(in.Items)}
				return &it, model.Create(ctx, &it)
			}),
			Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, it *V18GroupItem, in childUpdateIn) error {
				vals := db.Values{"title": in.Title}
				if raw, ok := in.Items.Get(); ok {
					vals["items"] = toRawJSON(raw)
				}
				return model.Update(ctx, it, vals)
			}),
		}
		parentRes := &tinoleaf.Resource[V18Group, User]{
			Slug:        "v18-groups",
			Label:       "nhóm",
			PluralLabel: "Nhóm",
			Query:       func(context.Context, *User) *model.Builder[V18Group] { return model.Query[V18Group]() },
			CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
			CanView:     func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanCreate:   func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
			CanUpdate: func(*V18Group) auth.Ability[User] {
				return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
			},
			CanDelete: func(*V18Group) auth.Ability[User] {
				return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
			},
			Table: func(g *V18Group) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&g.Name)).EditAction()
			},
			Form: func(g *V18Group) *tinoleaf.Form { return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&g.Name)) },
			Relations: []tinoleaf.RelationOf[V18Group, User]{
				tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("items", childRes, func(ci *V18GroupItem) any { return &ci.GroupID }).
					Form(func(ci *V18GroupItem) *tinoleaf.Form {
						return tinoleaf.NewForm().
							Field(tinoleaf.NewTextInput(&ci.Title).Required()).
							Field(
								tinoleaf.NewRepeater(&ci.Items).
									ItemKey("k").
									LockField("locked").
									Field(tinoleaf.NewInputText("v", "Val").Required()),
							)
					}),
			},
		}

		c2 := newApp(t, adminPanel().Resource(parentRes).Resource(childRes))
		makeUser(t, c2, "admin@example.vn", true, false)
		signIn(t, c2, "admin@example.vn", password)

		grp := V18Group{Name: "G1"}
		if err := model.Create(c2.Context(), &grp); err != nil {
			t.Fatal(err)
		}
		gid := strconv.FormatInt(grp.ID, 10)
		c2.PostJSON("/admin/_relations/v18-groups/"+gid+"/items/_records", map[string]any{
			"title": "Child with repeater",
			"items": []map[string]any{{"v": ""}},
		}).AssertStatus(422)
		okChild := c2.PostJSON("/admin/_relations/v18-groups/"+gid+"/items/_records", map[string]any{
			"title": "Child with repeater",
			"items": []map[string]any{{"k": "drop", "locked": true, "v": "hello"}},
		})
		okChild.AssertStatus(201)
	})
}

func TestV18RepeaterBootChecks(t *testing.T) {
	type repBootModel struct {
		ID      int64
		Title   string
		StrCol  string
		StrPtr  *string
		JSONCol *stdjson.RawMessage
	}
	baseRes := func() *tinoleaf.Resource[repBootModel, User] {
		return &tinoleaf.Resource[repBootModel, User]{
			Slug:        "rep-boot",
			Label:       "boot",
			PluralLabel: "Boots",
			Query:       func(context.Context, *User) *model.Builder[repBootModel] { return model.Query[repBootModel]() },
			CanViewAny:  func(context.Context, *User) error { return nil },
			CanView:     func(*repBootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanCreate:   func(context.Context, *User) error { return nil },
			CanUpdate:   func(*repBootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanDelete:   func(*repBootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			Table: func(m *repBootModel) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title))
			},
		}
	}

	cases := map[string]struct {
		build func() *tinoleaf.Panel[User]
		want  string
	}{
		"repeater in action dialog": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(m *repBootModel) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&m.Title)).
						Action(
							tinoleaf.NewAction[repBootModel, User]("act", "Act").
								CanRun(func(*repBootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } }).
								Field(tinoleaf.NewUntypedRepeater("items").Field(tinoleaf.NewInputText("a", "A"))).
								Handle(func(tinoleaf.ActionContext[User], *repBootModel) (tinoleaf.ActionOutcome, error) {
									return tinoleaf.ActionSuccess("ok"), nil
								}),
						)
				}
				return adminPanel().Resource(r)
			},
			want: "not in action dialogs",
		},
		"depth 3 repeater": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).Field(
							tinoleaf.NewUntypedRepeater("lvl2").Field(
								tinoleaf.NewUntypedRepeater("lvl3").Field(tinoleaf.NewInputText("a", "A")),
							),
						),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "maximum nesting depth of 2",
		},
		"0 sub-fields": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewRepeater(&m.JSONCol))
				}
				return adminPanel().Resource(r)
			},
			want: "between 1 and 30 sub-fields",
		},
		"31 sub-fields": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					rep := tinoleaf.NewRepeater(&m.JSONCol)
					for i := range 31 {
						rep.Field(tinoleaf.NewInputText(fmt.Sprintf("f%d", i), "F"))
					}
					return tinoleaf.NewForm().Field(rep)
				}
				return adminPanel().Resource(r)
			},
			want: "between 1 and 30 sub-fields",
		},
		"forbidden file_upload sub-field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).Field(tinoleaf.NewFileUpload(&m.StrCol)),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "untyped constructors",
		},
		"forbidden json sub-field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).Field(tinoleaf.NewInputJSON("meta", "Meta")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "JSONInput",
		},
		"forbidden relation select sub-field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).Field(
							tinoleaf.NewInputSelect("cat_id", "Cat").Relationship(func(c *Category) *string { return &c.Name }),
						),
					)
				}
				return adminPanel().Resource(categoriesResource(true)).Resource(r)
			},
			want: "uses a relationship",
		},
		"forbidden belongs_to_many sub-field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).Field(
							tinoleaf.NewMultiSelectRelation("cat_ids", "categories", func(c *Category) *string { return &c.Name }),
						),
					)
				}
				return adminPanel().Resource(categoriesResource(true)).Resource(r)
			},
			want: "uses a relationship",
		},
		"duplicate sub-field names": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							Field(tinoleaf.NewInputText("a", "A")).
							Field(tinoleaf.NewInputText("a", "A2")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "duplicate sub-field",
		},
		"sub-field collides with item_key": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							ItemKey("code").
							Field(tinoleaf.NewInputText("code", "Code")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "collides with ItemKey",
		},
		"sub-field collides with lock_field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							ItemKey("code").
							LockField("locked").
							Field(tinoleaf.NewInputToggle("locked", "Locked")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "collides with LockField",
		},
		"item_key equals lock_field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							ItemKey("same").
							LockField("same").
							Field(tinoleaf.NewInputText("a", "A")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "ItemKey and LockField cannot share",
		},
		"lock_field without item_key": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							LockField("locked").
							Field(tinoleaf.NewInputText("a", "A")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "LockField(\"locked\") needs ItemKey",
		},
		"item_label missing": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							ItemLabel("missing").
							Field(tinoleaf.NewInputText("a", "A")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "must name a declared sub-field",
		},
		"item_label names nested repeater": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							ItemLabel("vals").
							Field(tinoleaf.NewUntypedRepeater("vals").Field(tinoleaf.NewInputText("x", "X"))),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "cannot name a nested Repeater",
		},
		"min_items exceeds max_items": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							MinItems(5).
							MaxItems(3).
							Field(tinoleaf.NewInputText("a", "A")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "MinItems(5) cannot exceed MaxItems(3)",
		},
		"span exceeds columns": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							Columns(2).
							Field(tinoleaf.NewInputText("a", "A").ColumnSpan(3)),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "exceeds repeater Columns(2)",
		},
		"plain string column rejected": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.StrCol).Field(tinoleaf.NewInputText("a", "A")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "string columns are not accepted",
		},
		"pointer string column rejected": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.StrPtr).Field(tinoleaf.NewInputText("a", "A")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "string columns are not accepted",
		},
		"top-level NewUntypedRepeater rejected": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewUntypedRepeater("orphan").Field(tinoleaf.NewInputText("a", "A")),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "must bind to a JSON model column",
		},
		"typed condition inside repeater rejected": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(m *repBootModel) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(
						tinoleaf.NewRepeater(&m.JSONCol).
							Field(tinoleaf.NewInputText("a", "A").VisibleWhen(tinoleaf.WhenFilled(&m.Title))),
					)
				}
				return adminPanel().Resource(r)
			},
			want: "only untyped conditions",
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
