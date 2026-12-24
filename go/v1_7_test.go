package tinoleaf_test

import (
	"context"
	stdjson "encoding/json"
	"math"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/schema"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type V17Item struct {
	ID           int64                        `json:"id"`
	Title        string                       `json:"title"`
	Note         *string                      `json:"note"`
	OnSale       bool                         `json:"on_sale"`
	SalePrice    *int64                       `json:"sale_price"`
	DiscountCode *string                      `json:"discount_code"`
	Status       string                       `json:"status"`
	OwnerID      *int64                       `json:"owner_id"`
	Specs        *db.JSON[stdjson.RawMessage] `json:"specs"`
	RawJSON      *string                      `json:"raw_json"`
	RawMsg       *stdjson.RawMessage          `json:"raw_msg"`
	DeletedAt    *time.Time                   `json:"deleted_at"`
	CreatedAt    time.Time                    `json:"created_at"`
	UpdatedAt    time.Time                    `json:"updated_at"`
}

func (V17Item) TableName() string { return "v17_items" }

func createV17Items(ctx context.Context) error {
	return schema.Create(ctx, "v17_items", func(t *schema.Blueprint) {
		t.ID()
		t.String("title")
		t.Text("note").Nullable()
		t.Boolean("on_sale").Default(false)
		t.BigInteger("sale_price").Nullable()
		t.String("discount_code").Nullable()
		t.String("status").Default("new")
		t.BigInteger("owner_id").Nullable()
		t.JSON("specs").Nullable()
		t.Text("raw_json").Nullable()
		t.JSON("raw_msg").Nullable()
		t.SoftDeletes()
		t.Timestamps()
	})
}

type v17CreateInput struct {
	Title        string  `json:"title"`
	Note         *string `json:"note"`
	OnSale       bool    `json:"on_sale"`
	SalePrice    *int64  `json:"sale_price"`
	DiscountCode *string `json:"discount_code"`
	Status       *string `json:"status"`
	Specs        *string `json:"specs"`
	RawJSON      *string `json:"raw_json"`
	RawMsg       *string `json:"raw_msg"`
}

func (f *v17CreateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Title, rule.Required),
	)
}

type v17UpdateInput struct {
	Title        validation.Sometimes[string]  `json:"title"`
	Note         validation.Sometimes[*string] `json:"note"`
	OnSale       validation.Sometimes[bool]    `json:"on_sale"`
	SalePrice    validation.Sometimes[*int64]  `json:"sale_price"`
	DiscountCode validation.Sometimes[*string] `json:"discount_code"`
	Status       validation.Sometimes[string]  `json:"status"`
	Specs        validation.Sometimes[*string] `json:"specs"`
	RawJSON      validation.Sometimes[*string] `json:"raw_json"`
	RawMsg       validation.Sometimes[*string] `json:"raw_msg"`
}

func (f *v17UpdateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Title, rule.Required),
	)
}

type v17RequiredJSONInput struct {
	Title string `json:"title"`
	Specs string `json:"specs"`
}

func (f *v17RequiredJSONInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Title, rule.Required),
		rule.Field(&f.Specs, rule.Required),
	)
}

func toJSONPtr(s *string) *db.JSON[stdjson.RawMessage] {
	if s == nil {
		return nil
	}
	v := db.NewJSON(stdjson.RawMessage(*s))
	return &v
}

func toRawMsgPtr(s *string) *stdjson.RawMessage {
	if s == nil {
		return nil
	}
	r := stdjson.RawMessage(*s)
	return &r
}

func v17Resource(staticDisabledTarget bool, allowWrite bool) *tinoleaf.Resource[V17Item, User] {
	canWrite := func(_ context.Context, u *User) error {
		return auth.Allow(allowWrite && u.Email == "admin@example.vn")
	}
	return &tinoleaf.Resource[V17Item, User]{
		Slug:        "v17-items",
		Label:       "mục v17",
		PluralLabel: "Mục v17",
		SoftDelete:  func(m *V17Item) **time.Time { return &m.DeletedAt },
		Query: func(ctx context.Context, _ *User) *model.Builder[V17Item] {
			return model.Query[V17Item]().Where("title", "!=", "Ngoài phạm vi")
		},
		CanViewAny: func(_ context.Context, u *User) error { return auth.Allow(u.Email == "admin@example.vn") },
		CanView:    func(*V17Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:  canWrite,
		CanUpdate:  func(*V17Item) auth.Ability[User] { return canWrite },
		CanDelete:  func(*V17Item) auth.Ability[User] { return canWrite },
		Table: func(p *V17Item) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Title).Label("Tiêu đề").Sortable().Searchable()).
				Column(tinoleaf.NewTextColumn(&p.Note).Label("Ghi chú").Limit(20)).
				Column(tinoleaf.NewBadgeColumn(&p.Status).Label("Trạng thái").
					Option("new", "Mới", tinoschema.ColorWarning).
					Option("done", "Xong", tinoschema.ColorSuccess)).
				Column(tinoleaf.NewToggleColumn(&p.OnSale).Label("Khuyến mãi")).
				Filter(tinoleaf.NewSelectFilter(&p.Status).Label("Trạng thái").
					Option("new", "Mới").
					Option("done", "Xong").
					Default("new")).
				Filter(tinoleaf.NewTernaryFilter(&p.OnSale).Label("Khuyến mãi").Default(true)).
				ExportCSV(tinoleaf.NewCSVExport[User]().CanExport(func(context.Context, *User) error { return nil })).
				ViewAction().
				EditAction()
		},
		Form: func(p *V17Item) *tinoleaf.Form {
			onSale := tinoleaf.NewToggle(&p.OnSale).Label("Đang khuyến mãi").Default(false)
			if staticDisabledTarget {
				onSale = onSale.Disabled()
			}
			return tinoleaf.NewForm().
				Section(
					tinoleaf.NewSection("Cơ bản").
						Field(tinoleaf.NewTextInput(&p.Title).Label("Tiêu đề").Required()).
						Field(tinoleaf.NewTextarea(&p.Note).Label("Ghi chú")).
						Field(onSale).
						Field(tinoleaf.NewMoneyInput(&p.SalePrice).Label("Giá khuyến mãi").
							DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false))).
						Field(tinoleaf.NewTextInput(&p.DiscountCode).Label("Mã giảm giá").
							Default("NONE").
							DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false))).
						Field(tinoleaf.NewSelect(&p.Status).Label("Trạng thái").
							Option("new", "Mới").
							Option("done", "Xong").
							Default("new")),
				).
				Section(
					tinoleaf.NewSection("JSON").
						Field(tinoleaf.NewJSONInput(&p.Specs).Label("Thuộc tính").Rows(8)).
						Field(tinoleaf.NewJSONInput(&p.RawJSON).Label("JSON chuỗi").Rows(6).
							DisabledWhen(tinoleaf.WhenEq(&p.Status, "done"))).
						Field(tinoleaf.NewJSONInput(&p.RawMsg).Label("JSON thô").Rows(6)),
				)
		},
		Infolist: func(p *V17Item) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().
				Section(
					tinoleaf.NewInfolistSection("Chi tiết").
						Entry(tinoleaf.NewTextEntry(&p.Title).Label("Tiêu đề")).
						Entry(tinoleaf.NewJSONEntry(&p.Specs).Label("Thuộc tính").Placeholder("Trống")).
						Entry(tinoleaf.NewJSONEntry(&p.RawJSON).Label("JSON chuỗi")).
						Entry(tinoleaf.NewJSONEntry(&p.RawMsg).Label("JSON thô")),
				)
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v17CreateInput) (*V17Item, error) {
			status := "new"
			if in.Status != nil && *in.Status != "" {
				status = *in.Status
			}
			item := V17Item{
				Title:        in.Title,
				Note:         in.Note,
				OnSale:       in.OnSale,
				SalePrice:    in.SalePrice,
				DiscountCode: in.DiscountCode,
				Status:       status,
				Specs:        toJSONPtr(in.Specs),
				RawJSON:      in.RawJSON,
				RawMsg:       toRawMsgPtr(in.RawMsg),
			}
			if err := model.Create(ctx, &item); err != nil {
				return nil, err
			}
			return &item, nil
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, item *V17Item, in v17UpdateInput) error {
			if in.Title.Present {
				item.Title = in.Title.Value
			}
			if in.Note.Present {
				item.Note = in.Note.Value
			}
			if in.OnSale.Present {
				item.OnSale = in.OnSale.Value
			}
			if in.SalePrice.Present {
				item.SalePrice = in.SalePrice.Value
			}
			if in.DiscountCode.Present {
				item.DiscountCode = in.DiscountCode.Value
			}
			if in.Status.Present {
				item.Status = in.Status.Value
			}
			if in.Specs.Present {
				item.Specs = toJSONPtr(in.Specs.Value)
			}
			if in.RawJSON.Present {
				item.RawJSON = in.RawJSON.Value
			}
			if in.RawMsg.Present {
				item.RawMsg = toRawMsgPtr(in.RawMsg.Value)
			}
			return model.Save(ctx, item)
		}),
	}
}

func v17Client(t *testing.T, panel *tinoleaf.Panel[User]) (*laraveltest.Client, *laraveltest.Client, *User) {
	t.Helper()
	c := newApp(t, panel)
	admin := makeUser(t, c, "admin@example.vn", true, false)
	return c, c.ActingAs(admin), admin
}

func strPtr(s string) *string { return &s }
func i64Ptr(n int64) *int64   { return &n }

func TestV17TextColumnLimitAndFullData(t *testing.T) {
	res := v17Resource(false, true)
	widget := tinoleaf.NewTableWidget("ghi-chu-moi", res, 5, func(p *V17Item) []tinoleaf.Column {
		return []tinoleaf.Column{
			tinoleaf.NewTextColumn(&p.Title).Label("Tiêu đề"),
			tinoleaf.NewTextColumn(&p.Note).Label("Ghi chú").Limit(20),
		}
	}).Title("Ghi chú mới")
	panel := adminPanel().Resource(res).Widget(widget)
	c, a, _ := v17Client(t, panel)

	longNote := "Giao buổi sáng trước 9 giờ, gọi điện trước khi tới cổng số 3 giúp khách nhé."
	item := V17Item{Title: "Đơn 1", Note: strPtr(longNote), Status: "new"}
	if err := model.Create(c.Context(), &item); err != nil {
		t.Fatal(err)
	}

	// Schema carries limit: 20.
	schemaRes := a.Get("/admin/_schema?page=v17-items").AssertOK()
	assertSchema(t, "Page", schemaRes.Body)
	if !strings.Contains(schemaRes.Body, `"limit":20`) {
		t.Fatalf("schema missing limit:20: %s", schemaRes.Body)
	}

	// _rows returns the full untruncated text.
	rowsRes := a.Get("/admin/_rows/v17-items").AssertOK()
	assertSchema(t, "Rows", rowsRes.Body)
	if !strings.Contains(rowsRes.Body, longNote) {
		t.Fatalf("_rows truncated note: %s", rowsRes.Body)
	}

	// TableWidget returns the full untruncated text.
	widgetRes := a.Get("/admin/_widgets/ghi-chu-moi").AssertOK()
	assertSchema(t, "TableWidgetData", widgetRes.Body)
	if !strings.Contains(widgetRes.Body, longNote) {
		t.Fatalf("widget truncated note: %s", widgetRes.Body)
	}

	// CSV export returns the full untruncated text.
	csvRes := a.Get("/admin/_export/v17-items").AssertOK()
	if !strings.Contains(csvRes.Body, longNote) {
		t.Fatalf("CSV export truncated note: %s", csvRes.Body)
	}
}

func TestV17DisabledWhenCreateUpdateAndPermissions(t *testing.T) {
	res := v17Resource(false, true)
	panel := adminPanel().Resource(res)
	c, a, _ := v17Client(t, panel)

	// 1. Create with on_sale=false (from default, omitted): sale_price stripped, discount_code uses default "NONE".
	created := a.PostJSON("/admin/_records/v17-items", map[string]any{
		"title":         "Sản phẩm A",
		"sale_price":    99000,
		"discount_code": "HACK",
	}).AssertStatus(201)
	assertSchema(t, "Saved", created.Body)
	var saved tinoschema.Saved
	if err := jsonUnmarshal(created.Body, &saved); err != nil {
		t.Fatal(err)
	}
	idA, _ := strconv.ParseInt(saved.Key, 10, 64)
	recA, err := model.Query[V17Item]().Find(c.Context(), idA)
	if err != nil {
		t.Fatal(err)
	}
	if recA.SalePrice != nil {
		t.Fatalf("locked sale_price should be nil on create, got %d", *recA.SalePrice)
	}
	if recA.DiscountCode == nil || *recA.DiscountCode != "NONE" {
		t.Fatalf("locked discount_code should fall back to default NONE, got %v", recA.DiscountCode)
	}

	// 2. Create with on_sale=true: condition false -> both values saved.
	createdB := a.PostJSON("/admin/_records/v17-items", map[string]any{
		"title":         "Sản phẩm B",
		"on_sale":       true,
		"sale_price":    55000,
		"discount_code": "SALE55",
	}).AssertStatus(201)
	var savedB tinoschema.Saved
	_ = jsonUnmarshal(createdB.Body, &savedB)
	idB, _ := strconv.ParseInt(savedB.Key, 10, 64)
	recB, err := model.Query[V17Item]().Find(c.Context(), idB)
	if err != nil {
		t.Fatal(err)
	}
	if recB.SalePrice == nil || *recB.SalePrice != 55000 || recB.DiscountCode == nil || *recB.DiscountCode != "SALE55" {
		t.Fatalf("unlocked create failed: %+v", recB)
	}

	// 3. Update when condition true: existing values preserved even when client sends new ones.
	seed := V17Item{
		Title:        "Sản phẩm C",
		OnSale:       false,
		SalePrice:    i64Ptr(88000),
		DiscountCode: strPtr("GIU_NGUYEN"),
		Status:       "done",
	}
	if err := model.Create(c.Context(), &seed); err != nil {
		t.Fatal(err)
	}
	seedKey := strconv.FormatInt(seed.ID, 10)
	// Also sends malformed JSON for raw_json which is locked because status == "done" -> ignored, NOT 422.
	a.PatchJSON("/admin/_records/v17-items/"+seedKey, map[string]any{
		"sale_price":    12000,
		"discount_code": "BI_BO",
		"raw_json":      "{not valid json",
	}).AssertOK()
	afterLocked, err := model.Query[V17Item]().Find(c.Context(), seed.ID)
	if err != nil {
		t.Fatal(err)
	}
	if afterLocked.SalePrice == nil || *afterLocked.SalePrice != 88000 {
		t.Fatalf("locked update overwrote sale_price: %v", afterLocked.SalePrice)
	}
	if afterLocked.DiscountCode == nil || *afterLocked.DiscountCode != "GIU_NGUYEN" {
		t.Fatalf("locked update overwrote discount_code: %v", afterLocked.DiscountCode)
	}

	// 4. Update changing target in the SAME request (on_sale: false -> true): condition becomes false -> saved.
	a.PatchJSON("/admin/_records/v17-items/"+seedKey, map[string]any{
		"on_sale":       true,
		"sale_price":    42000,
		"discount_code": "MO_KHOA",
	}).AssertOK()
	afterUnlocked, err := model.Query[V17Item]().Find(c.Context(), seed.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !afterUnlocked.OnSale || afterUnlocked.SalePrice == nil || *afterUnlocked.SalePrice != 42000 || afterUnlocked.DiscountCode == nil || *afterUnlocked.DiscountCode != "MO_KHOA" {
		t.Fatalf("same-request unlock failed: %+v", afterUnlocked)
	}
}

func TestV17DisabledWhenIgnoresStaticallyDisabledTargetAnd403Before422(t *testing.T) {
	// Target on_sale is statically disabled: client cannot flip it in merged state to unlock sale_price.
	res := v17Resource(true, true)
	panel := adminPanel().Resource(res)
	c, a, _ := v17Client(t, panel)

	seed := V17Item{Title: "Khoá tĩnh", OnSale: false, SalePrice: i64Ptr(77000), Status: "new"}
	if err := model.Create(c.Context(), &seed); err != nil {
		t.Fatal(err)
	}
	seedKey := strconv.FormatInt(seed.ID, 10)
	a.PatchJSON("/admin/_records/v17-items/"+seedKey, map[string]any{
		"on_sale":    true,
		"sale_price": 11000,
	}).AssertOK()
	got, err := model.Query[V17Item]().Find(c.Context(), seed.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.SalePrice == nil || *got.SalePrice != 77000 {
		t.Fatalf("statically disabled target was allowed to unlock sale_price: %v", got.SalePrice)
	}
	// The statically disabled field itself is not written either, on update or on create.
	if got.OnSale {
		t.Fatal("a value sent for the statically disabled on_sale was written on update")
	}
	created := a.PostJSON("/admin/_records/v17-items", map[string]any{"title": "Khoá tĩnh mới", "on_sale": true}).
		AssertStatus(201)
	var saved tinoschema.Saved
	if err := jsonUnmarshal(created.Body, &saved); err != nil {
		t.Fatal(err)
	}
	newID, _ := strconv.ParseInt(saved.Key, 10, 64)
	fresh, err := model.Query[V17Item]().Find(c.Context(), newID)
	if err != nil {
		t.Fatal(err)
	}
	if fresh.OnSale {
		t.Fatal("a value sent for the statically disabled on_sale was written on create")
	}

	// 403 before 422: user without write permission gets 403 even with invalid JSON & missing required title.
	viewer := makeUser(t, c, "viewer@example.vn", true, false)
	v := c.ActingAs(viewer)
	v.PostJSON("/admin/_records/v17-items", map[string]any{"specs": "{invalid"}).AssertForbidden()
	v.PatchJSON("/admin/_records/v17-items/"+seedKey, map[string]any{"specs": "{invalid"}).AssertForbidden()
}

func TestV17JSONFieldAndEntryAcrossTypes(t *testing.T) {
	res := v17Resource(false, true)
	panel := adminPanel().Resource(res)
	c, a, _ := v17Client(t, panel)

	// Equal-length alphabetical keys ("a", "b") serialize identically across SQLite, PostgreSQL JSONB, and MySQL JSON.
	inputPretty := "{\n    \"a\":   1,\n    \"b\":   \"Táo\"\n}"
	wantPretty := "{\n  \"a\": 1,\n  \"b\": \"Táo\"\n}"

	created := a.PostJSON("/admin/_records/v17-items", map[string]any{
		"title":    "JSON đủ kiểu",
		"specs":    inputPretty,
		"raw_json": inputPretty,
		"raw_msg":  inputPretty,
	}).AssertStatus(201)
	var saved tinoschema.Saved
	_ = jsonUnmarshal(created.Body, &saved)
	id, _ := strconv.ParseInt(saved.Key, 10, 64)

	// Stored value in raw_json has user whitespace stripped (compact JSON).
	stored, err := model.Query[V17Item]().Find(c.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if stored.RawJSON == nil || *stored.RawJSON != `{"a":1,"b":"Táo"}` {
		t.Fatalf("expected compact stored JSON, got %v", stored.RawJSON)
	}

	// GET _records returns 2-space indented JSON string for all 3 column types.
	recRes := a.Get("/admin/_records/v17-items/" + saved.Key).AssertOK()
	assertSchema(t, "Record", recRes.Body)
	var rec map[string]any
	if err := jsonUnmarshal(recRes.Body, &rec); err != nil {
		t.Fatal(err)
	}
	data := rec["data"].(map[string]any)
	for _, col := range []string{"specs", "raw_json", "raw_msg"} {
		if data[col] != wantPretty {
			t.Fatalf("_records data[%s] = %#v, want %#v", col, data[col], wantPretty)
		}
	}

	// GET _infolist returns 2-space indented JSON string for all 3 column types.
	infoRes := a.Get("/admin/_infolist/v17-items/" + saved.Key).AssertOK()
	assertSchema(t, "InfolistRecord", infoRes.Body)
	var info map[string]any
	if err := jsonUnmarshal(infoRes.Body, &info); err != nil {
		t.Fatal(err)
	}
	infoData := info["data"].(map[string]any)
	for _, col := range []string{"specs", "raw_json", "raw_msg"} {
		if infoData[col] != wantPretty {
			t.Fatalf("_infolist data[%s] = %#v, want %#v", col, infoData[col], wantPretty)
		}
	}

	// Clearing via empty / whitespace string stores null and reads back as null.
	a.PatchJSON("/admin/_records/v17-items/"+saved.Key, map[string]any{
		"specs":    "   ",
		"raw_json": "",
		"raw_msg":  nil,
	}).AssertOK()
	clearedRes := a.Get("/admin/_records/v17-items/" + saved.Key).AssertOK()
	var cleared map[string]any
	_ = jsonUnmarshal(clearedRes.Body, &cleared)
	clearedData := cleared["data"].(map[string]any)
	for _, col := range []string{"specs", "raw_json", "raw_msg"} {
		if clearedData[col] != nil {
			t.Fatalf("expected null after clearing %s, got %#v", col, clearedData[col])
		}
	}

	// Syntax error -> 422 in Vietnamese with line & column.
	badRes := a.PostJSON("/admin/_records/v17-items", map[string]any{
		"title": "Lỗi cú pháp",
		"specs": "{\n  \"a\": \n}",
	}).AssertStatus(422)
	assertSchema(t, "ValidationError", badRes.Body)
	if !strings.Contains(badRes.Body, "Nội dung JSON không hợp lệ ở dòng ") || !strings.Contains(badRes.Body, `"specs"`) {
		t.Fatalf("expected Vietnamese JSON syntax error on specs, got: %s", badRes.Body)
	}

	// Oversize (> 65536 bytes) -> 422 in Vietnamese.
	oversize := `{"a":"` + strings.Repeat("x", tinoleaf.MaxJSONBytes) + `"}`
	bigRes := a.PostJSON("/admin/_records/v17-items", map[string]any{
		"title": "Quá cỡ",
		"specs": oversize,
	}).AssertStatus(422)
	assertSchema(t, "ValidationError", bigRes.Body)
	if !strings.Contains(bigRes.Body, "Nội dung JSON tối đa 65536 byte.") {
		t.Fatalf("expected Vietnamese oversize JSON error, got: %s", bigRes.Body)
	}
}

func TestV17JSONFieldEnglishAndRequired(t *testing.T) {
	res := &tinoleaf.Resource[V17Item, User]{
		Slug:        "v17-items",
		Label:       "item",
		PluralLabel: "Items",
		Query:       func(context.Context, *User) *model.Builder[V17Item] { return model.Query[V17Item]() },
		CanViewAny:  func(context.Context, *User) error { return nil },
		CanView:     func(*V17Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(context.Context, *User) error { return nil },
		CanUpdate:   func(*V17Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanDelete:   func(*V17Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(p *V17Item) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Title))
		},
		Form: func(p *V17Item) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Title).Required()).
				Field(tinoleaf.NewJSONInput(&p.Specs).Required())
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v17RequiredJSONInput) (*V17Item, error) {
			s := in.Specs
			item := V17Item{Title: in.Title, Specs: toJSONPtr(&s), Status: "new"}
			if err := model.Create(ctx, &item); err != nil {
				return nil, err
			}
			return &item, nil
		}),
	}
	panel := adminPanel().Locale(tinoleaf.En).Resource(res)
	_, a, _ := v17Client(t, panel)

	// Empty string on required JSON field -> 422 on specs.
	emptyRes := a.PostJSON("/admin/_records/v17-items", map[string]any{
		"title": "Empty required",
		"specs": "   ",
	}).AssertStatus(422)
	assertSchema(t, "ValidationError", emptyRes.Body)
	if !strings.Contains(emptyRes.Body, `"specs"`) {
		t.Fatalf("expected 422 on required blank specs, got: %s", emptyRes.Body)
	}

	// Syntax error -> English message.
	badRes := a.PostJSON("/admin/_records/v17-items", map[string]any{
		"title": "Bad",
		"specs": "{\"a\":}",
	}).AssertStatus(422)
	if !strings.Contains(badRes.Body, "Invalid JSON at line ") {
		t.Fatalf("expected English JSON syntax error, got: %s", badRes.Body)
	}

	// Oversize -> English message.
	bigRes := a.PostJSON("/admin/_records/v17-items", map[string]any{
		"title": "Big",
		"specs": `{"a":"` + strings.Repeat("y", tinoleaf.MaxJSONBytes) + `"}`,
	}).AssertStatus(422)
	if !strings.Contains(bigRes.Body, "JSON content may be at most 65536 bytes.") {
		t.Fatalf("expected English oversize JSON error, got: %s", bigRes.Body)
	}

	// Valid required JSON succeeds.
	a.PostJSON("/admin/_records/v17-items", map[string]any{
		"title": "Valid",
		"specs": `{"a": 1}`,
	}).AssertStatus(201)
}

func TestV17FilterDefaultsAndEmptyFilterParams(t *testing.T) {
	res := v17Resource(false, true)
	panel := adminPanel().Resource(res)
	c, a, _ := v17Client(t, panel)

	for _, item := range []V17Item{
		{Title: "Mới + Sale", Status: "new", OnSale: true},
		{Title: "Xong + Thường", Status: "done", OnSale: false},
	} {
		it := item
		if err := model.Create(c.Context(), &it); err != nil {
			t.Fatal(err)
		}
	}

	// Schema emits defaults on both select and ternary filters.
	schemaRes := a.Get("/admin/_schema?page=v17-items").AssertOK()
	assertSchema(t, "Page", schemaRes.Body)
	if !strings.Contains(schemaRes.Body, `"default":"new"`) || !strings.Contains(schemaRes.Body, `"default":true`) {
		t.Fatalf("schema missing filter defaults: %s", schemaRes.Body)
	}

	// Server does NOT auto-apply defaults when filter params are absent.
	allRows := a.Get("/admin/_rows/v17-items").AssertOK()
	if !strings.Contains(allRows.Body, "Mới + Sale") || !strings.Contains(allRows.Body, "Xong + Thường") {
		t.Fatalf("server auto-applied filter defaults: %s", allRows.Body)
	}

	// Empty filter[name]= skips filtering for both select and ternary (200, not 422).
	emptyRows := a.Get("/admin/_rows/v17-items?filter[status]=&filter[on_sale]=").AssertOK()
	if !strings.Contains(emptyRows.Body, "Mới + Sale") || !strings.Contains(emptyRows.Body, "Xong + Thường") {
		t.Fatalf("empty filter params did not return all rows: %s", emptyRows.Body)
	}
	emptyCSV := a.Get("/admin/_export/v17-items?filter[status]=&filter[on_sale]=").AssertOK()
	if !strings.Contains(emptyCSV.Body, "Mới + Sale") || !strings.Contains(emptyCSV.Body, "Xong + Thường") {
		t.Fatalf("empty filter params on CSV export did not return all rows: %s", emptyCSV.Body)
	}

	// Explicit filter params still filter properly.
	filtered := a.Get("/admin/_rows/v17-items?filter[status]=done&filter[on_sale]=false").AssertOK()
	if strings.Contains(filtered.Body, "Mới + Sale") || !strings.Contains(filtered.Body, "Xong + Thường") {
		t.Fatalf("explicit filter did not match: %s", filtered.Body)
	}
}

func TestV17TableWidgetQueryNarrowingAndIsolatedError(t *testing.T) {
	res := v17Resource(false, true)
	cols := func(p *V17Item) []tinoleaf.Column {
		return []tinoleaf.Column{
			tinoleaf.NewTextColumn(&p.Title).Label("Tiêu đề"),
			tinoleaf.NewTextColumn(&p.Status).Label("Trạng thái"),
		}
	}
	pendingWidget := tinoleaf.NewTableWidget("don-cho", res, 10, cols).
		Title("Chờ xử lý").
		Query(func(q *model.Builder[V17Item], _ *User) *model.Builder[V17Item] {
			return q.Where("status", "=", "new")
		})
	orWidget := tinoleaf.NewTableWidget("or-scope", res, 10, cols).
		Title("Hoặc trạng thái").
		Query(func(q *model.Builder[V17Item], _ *User) *model.Builder[V17Item] {
			return q.Where("status", "=", "new").OrWhere("status", "=", "done")
		})
	brokenSQLWidget := tinoleaf.NewTableWidget("loi-sql", res, 5, cols).
		Title("Lỗi SQL").
		Query(func(q *model.Builder[V17Item], _ *User) *model.Builder[V17Item] {
			return q.Where("cot_khong_ton_tai", "=", 1)
		})
	nilQueryWidget := tinoleaf.NewTableWidget("loi-nil", res, 5, cols).
		Title("Lỗi nil").
		Query(func(*model.Builder[V17Item], *User) *model.Builder[V17Item] {
			return nil
		})

	panel := adminPanel().Resource(res).Widget(pendingWidget).Widget(orWidget).Widget(brokenSQLWidget).Widget(nilQueryWidget)
	c, a, _ := v17Client(t, panel)

	now := time.Now().UTC()
	for _, item := range []V17Item{
		{Title: "Khớp mới", Status: "new"},
		{Title: "Đã xong", Status: "done"},
		{Title: "Ngoài phạm vi", Status: "new"},                    // excluded by Resource.Query(user)
		{Title: "Ngoài phạm vi", Status: "done"},                   // must not leak through OrWhere
		{Title: "Trong thùng rác", Status: "new", DeletedAt: &now}, // excluded by soft delete
		{Title: "Thùng rác xong", Status: "done", DeletedAt: &now}, // must not leak through OrWhere
	} {
		it := item
		if err := model.Create(c.Context(), &it); err != nil {
			t.Fatal(err)
		}
	}

	resOK := a.Get("/admin/_widgets/don-cho").AssertOK()
	assertSchema(t, "TableWidgetData", resOK.Body)
	if !strings.Contains(resOK.Body, "Khớp mới") {
		t.Fatalf("missing matching row: %s", resOK.Body)
	}
	for _, forbidden := range []string{"Đã xong", "Ngoài phạm vi", "Trong thùng rác", "Thùng rác xong"} {
		if strings.Contains(resOK.Body, forbidden) {
			t.Fatalf("widget leaked %q: %s", forbidden, resOK.Body)
		}
	}

	// OrWhere inside Query stays parenthesized under Resource.Query(user) and soft-delete live filter.
	resOr := a.Get("/admin/_widgets/or-scope").AssertOK()
	assertSchema(t, "TableWidgetData", resOr.Body)
	for _, expected := range []string{"Khớp mới", "Đã xong"} {
		if !strings.Contains(resOr.Body, expected) {
			t.Fatalf("or-scope missing %q: %s", expected, resOr.Body)
		}
	}
	for _, forbidden := range []string{"Ngoài phạm vi", "Trong thùng rác", "Thùng rác xong"} {
		if strings.Contains(resOr.Body, forbidden) {
			t.Fatalf("or-scope leaked %q via OrWhere: %s", forbidden, resOr.Body)
		}
	}

	// Errors in widget query stay isolated 500s.
	a.Get("/admin/_widgets/loi-sql").AssertStatus(500)
	a.Get("/admin/_widgets/loi-nil").AssertStatus(500)
}

func TestV17HiddenInNavigation(t *testing.T) {
	var badgeCalls atomic.Int32
	visible := v17Resource(false, true)
	hiddenA := &tinoleaf.Resource[Product, User]{
		Slug:               "hidden-a",
		Label:              "ẩn A",
		PluralLabel:        "Ẩn A",
		HiddenInNavigation: true,
		Query:              func(context.Context, *User) *model.Builder[Product] { return model.Query[Product]() },
		CanViewAny:         func(_ context.Context, u *User) error { return auth.Allow(u.Email == "admin@example.vn") },
		CanView:            func(*Product) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:          func(context.Context, *User) error { return nil },
		CanUpdate:          func(*Product) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanDelete:          func(*Product) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		NavigationBadge: func(context.Context, *User) (int64, error) {
			badgeCalls.Add(1)
			return 42, nil
		},
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Name))
		},
	}
	hiddenB := &tinoleaf.Resource[Category, User]{
		Slug:               "hidden-b",
		Label:              "ẩn B",
		PluralLabel:        "Ẩn B",
		HiddenInNavigation: true,
		Query:              func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny:         func(_ context.Context, u *User) error { return auth.Allow(u.Email == "admin@example.vn") },
		CanView:            func(*Category) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:          func(context.Context, *User) error { return nil },
		CanUpdate:          func(*Category) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanDelete:          func(*Category) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name))
		},
	}

	panel := adminPanel().
		NavigationGroup("Chính").
		Resource(visible).
		Resource(hiddenA).
		NavigationGroup("Nhóm chỉ ẩn").
		Resource(hiddenB)
	c, a, _ := v17Client(t, panel)

	// Menu omits hidden resources, drops empty group, and never calls NavigationBadge on hidden resource.
	dash := a.Get("/admin/_schema").AssertOK()
	assertSchema(t, "Page", dash.Body)
	page := pageOf(t, dash.Body)
	if len(page.Navigation) != 2 ||
		page.Navigation[0].Label != "" || len(page.Navigation[0].Items) != 1 || page.Navigation[0].Items[0].Page != "" ||
		page.Navigation[1].Label != "Chính" || len(page.Navigation[1].Items) != 1 || page.Navigation[1].Items[0].Page != "v17-items" {
		t.Fatalf("unexpected navigation: %#v", page.Navigation)
	}
	if badgeCalls.Load() != 0 {
		t.Fatalf("NavigationBadge called %d times on hidden resource", badgeCalls.Load())
	}

	// Direct schema access still respects policy: 200 with permission, 403 without permission.
	hiddenSchema := a.Get("/admin/_schema?page=hidden-a").AssertOK()
	assertSchema(t, "Page", hiddenSchema.Body)

	viewer := makeUser(t, c, "viewer@example.vn", true, false)
	v := c.ActingAs(viewer)
	v.Get("/admin/_schema?page=hidden-a").AssertForbidden()
}

func TestV17BootChecks(t *testing.T) {
	type bootItem struct {
		ID        int64
		Title     string
		Note      string
		OnSale    bool
		SalePrice int64
		Status    string
		Weight    float64
		Allergens db.JSON[[]string]
		Specs     *db.JSON[stdjson.RawMessage]
		Cover     *string
		Tags      []Category `model:"belongs_to_many"`
	}

	baseRes := func() *tinoleaf.Resource[bootItem, User] {
		return &tinoleaf.Resource[bootItem, User]{
			Slug:        "boot-items",
			Label:       "item",
			PluralLabel: "Items",
			Query:       func(context.Context, *User) *model.Builder[bootItem] { return model.Query[bootItem]() },
			CanViewAny:  func(context.Context, *User) error { return nil },
			CanView:     func(*bootItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanCreate:   func(context.Context, *User) error { return nil },
			CanUpdate:   func(*bootItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanDelete:   func(*bootItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			Table: func(p *bootItem) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Title))
			},
			Form: func(p *bootItem) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.Title))
			},
		}
	}

	cases := map[string]struct {
		build func() *tinoleaf.Panel[User]
		want  string
	}{
		"text column limit 0": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(p *bootItem) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Title).Limit(0))
				}
				return adminPanel().Resource(r)
			},
			want: "Limit(0) must be between 1 and 500",
		},
		"text column limit 501": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(p *bootItem) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Title).Limit(501))
				}
				return adminPanel().Resource(r)
			},
			want: "Limit(501) must be between 1 and 500",
		},
		"text column lines 1": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(p *bootItem) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Title).Lines(1))
				}
				return adminPanel().Resource(r)
			},
			want: "Lines(1) must be between 2 and 4",
		},
		"text column lines 5": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(p *bootItem) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Title).Lines(5))
				}
				return adminPanel().Resource(r)
			},
			want: "Lines(5) must be between 2 and 4",
		},
		"text column min width 79": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(p *bootItem) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Title).MinWidth(79))
				}
				return adminPanel().Resource(r)
			},
			want: "MinWidth(79) must be between 80 and 600",
		},
		"text column min width 601": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(p *bootItem) *tinoleaf.Table {
					return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Title).MinWidth(601))
				}
				return adminPanel().Resource(r)
			},
			want: "MinWidth(601) must be between 80 and 600",
		},
		"table widget column limit out of range": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				w := tinoleaf.NewTableWidget("bad-limit", r, 5, func(p *bootItem) []tinoleaf.Column {
					return []tinoleaf.Column{tinoleaf.NewTextColumn(&p.Title).Limit(501)}
				})
				return adminPanel().Resource(r).Widget(w)
			},
			want: "Limit(501) must be between 1 and 500",
		},
		"select filter default not in static options": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(p *bootItem) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&p.Title)).
						Filter(tinoleaf.NewSelectFilter(&p.Status).Option("on", "On").Default("ghost"))
				}
				return adminPanel().Resource(r)
			},
			want: `Default("ghost") is not among its static options`,
		},
		"json rows below 4": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewJSONInput(&p.Specs).Rows(3))
				}
				return adminPanel().Resource(r)
			},
			want: "Rows(3) must be between 4 and 30",
		},
		"json rows above 30": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewJSONInput(&p.Specs).Rows(31))
				}
				return adminPanel().Resource(r)
			},
			want: "Rows(31) must be between 4 and 30",
		},
		"json invalid default": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewJSONInput(&p.Specs).Default("{bad"))
				}
				return adminPanel().Resource(r)
			},
			want: "Default is not valid JSON",
		},
		"json input unsupported column type": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewJSONInput(&p.SalePrice))
				}
				return adminPanel().Resource(r)
			},
			want: "unsupported column type",
		},
		"json entry unsupported column type": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Infolist = func(p *bootItem) *tinoleaf.Infolist {
					return tinoleaf.NewInfolist().Entry(tinoleaf.NewJSONEntry(&p.SalePrice))
				}
				return adminPanel().Resource(r)
			},
			want: "unsupported column type",
		},
		"disabled_when target not in form": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewMoneyInput(&p.SalePrice).DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false)))
				}
				return adminPanel().Resource(r)
			},
			want: "not a field in this form",
		},
		"disabled_when self target": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewTextInput(&p.Title).DisabledWhen(tinoleaf.WhenBlank(&p.Title)))
				}
				return adminPanel().Resource(r)
			},
			want: "cannot target itself",
		},
		"disabled_when chaining": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewToggle(&p.OnSale)).
						Field(tinoleaf.NewTextInput(&p.Note).DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false))).
						Field(tinoleaf.NewMoneyInput(&p.SalePrice).DisabledWhen(tinoleaf.WhenBlank(&p.Note)))
				}
				return adminPanel().Resource(r)
			},
			want: "chaining is not supported",
		},
		"disabled_when eq on multi-value field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewMultiSelect(&p.Allergens).Option("nut", "Nut")).
						Field(tinoleaf.NewTextInput(&p.Note).DisabledWhen(tinoleaf.WhenEq(&p.Allergens, "nut")))
				}
				return adminPanel().Resource(r)
			},
			want: "not a single-value field",
		},
		"disabled_when type mismatch on toggle": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewToggle(&p.OnSale)).
						Field(tinoleaf.NewTextInput(&p.Note).DisabledWhen(tinoleaf.WhenEq(&p.OnSale, "false")))
				}
				return adminPanel().Resource(r)
			},
			want: "pass a boolean",
		},
		"disabled_when type mismatch on money": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewMoneyInput(&p.SalePrice)).
						Field(tinoleaf.NewTextInput(&p.Note).DisabledWhen(tinoleaf.WhenEq(&p.SalePrice, "0")))
				}
				return adminPanel().Resource(r)
			},
			want: "pass a number",
		},
		"disabled_when value not in static select options": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewSelect(&p.Status).Option("new", "New").Option("done", "Done")).
						Field(tinoleaf.NewTextInput(&p.Note).DisabledWhen(tinoleaf.WhenIn(&p.Status, "new", "ghost")))
				}
				return adminPanel().Resource(r)
			},
			want: "not among its static options",
		},
		"disabled_when empty in values": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewSelect(&p.Status).Option("new", "New")).
						Field(tinoleaf.NewTextInput(&p.Note).DisabledWhen(tinoleaf.WhenIn[string, string](&p.Status)))
				}
				return adminPanel().Resource(r)
			},
			want: "needs 1 to 50 values",
		},
		"disabled_when non-finite float": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewNumberInput(&p.Weight)).
						Field(tinoleaf.NewTextInput(&p.Note).DisabledWhen(tinoleaf.WhenEq(&p.Weight, math.NaN())))
				}
				return adminPanel().Resource(r)
			},
			want: "non-finite number",
		},
		"disabled_when on file upload": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewToggle(&p.OnSale)).
						Field(tinoleaf.NewFileUpload(&p.Cover).Image().DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false)))
				}
				return adminPanel().Resource(r)
			},
			want: "FileUpload",
		},
		"disabled_when on belongs_to_many multi_select": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Form = func(p *bootItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewToggle(&p.OnSale)).
						Field(tinoleaf.NewMultiSelectRelation("tag_ids", "tags", func(c *Category) *string { return &c.Name }).
							DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false)))
				}
				return adminPanel().Resource(categoriesResource(true)).Resource(r)
			},
			want: "belongs_to_many",
		},
		"disabled_when in action dialog targeting missing field": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(p *bootItem) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&p.Title)).
						Action(
							tinoleaf.NewAction[bootItem, User]("approve", "Approve").
								CanRun(func(*bootItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } }).
								Field(tinoleaf.NewInputText("reason", "Reason").DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false))).
								Handle(func(tinoleaf.ActionContext[User], *bootItem) (tinoleaf.ActionOutcome, error) {
									return tinoleaf.ActionSuccess("ok"), nil
								}),
						)
				}
				return adminPanel().Resource(r)
			},
			want: "not a field in this form",
		},
		"disabled_when in header action dialog using typed pointer": {
			build: func() *tinoleaf.Panel[User] {
				r := baseRes()
				r.Table = func(p *bootItem) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&p.Title)).
						HeaderAction(
							tinoleaf.NewHeaderAction[User]("sync", "Sync").
								CanRun(func(context.Context, *User) error { return nil }).
								Field(tinoleaf.NewInputText("reason", "Reason").DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false))).
								Handle(func(tinoleaf.ActionContext[User]) (tinoleaf.ActionOutcome, error) {
									return tinoleaf.ActionSuccess("ok"), nil
								}),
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

	// Valid DisabledWhen in relation manager form and action dialog passes boot check (opened in 0.2.2).
	cats := categoriesResource(true)
	prods := productsResource()
	cats.Relations = []tinoleaf.RelationOf[Category, User]{
		tinoleaf.NewHasMany[Category, Product, User]("products", prods, func(p *Product) any { return &p.CategoryID }).
			Title("Products").
			Table(func(p *Product) *tinoleaf.Table {
				return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Name))
			}).
			Form(func(p *Product) *tinoleaf.Form {
				return tinoleaf.NewForm().
					Field(tinoleaf.NewToggle(&p.Visible)).
					Field(tinoleaf.NewTextInput(&p.Name).DisabledWhen(tinoleaf.WhenEq(&p.Visible, false)))
			}),
	}
	if err := panelError(t, adminPanel().Resource(cats).Resource(prods)); err != nil {
		t.Fatalf("valid disabled_when in relation manager form failed boot check: %v", err)
	}

	// Valid cross-tab DisabledWhen and WhenFilled on multi-value/json field passes boot check.
	validRes := baseRes()
	validRes.Form = func(p *bootItem) *tinoleaf.Form {
		return tinoleaf.NewForm().Tabs(
			tinoleaf.NewTab("a", "A").Section(
				tinoleaf.NewSection("One").
					Field(tinoleaf.NewToggle(&p.OnSale)).
					Field(tinoleaf.NewMultiSelect(&p.Allergens).Option("nut", "Nut")).
					Field(tinoleaf.NewJSONInput(&p.Specs)),
			),
			tinoleaf.NewTab("b", "B").Section(
				tinoleaf.NewSection("Two").
					Field(tinoleaf.NewMoneyInput(&p.SalePrice).DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false))).
					Field(tinoleaf.NewTextInput(&p.Note).DisabledWhen(tinoleaf.WhenFilled(&p.Allergens))).
					Field(tinoleaf.NewTextInput(&p.Title).DisabledWhen(tinoleaf.WhenBlank(&p.Specs))),
			),
		)
	}
	if err := panelError(t, adminPanel().Resource(validRes)); err != nil {
		t.Fatalf("valid cross-tab disabled_when failed boot check: %v", err)
	}
}

type v17UniqueCreateInput struct {
	Title     string  `json:"title"`
	OnSale    bool    `json:"on_sale"`
	SalePrice *int64  `json:"sale_price"`
	Specs     *string `json:"specs"`
}

func (f *v17UniqueCreateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Title, rule.Required, model.Unique[V17Item]()),
		rule.Field(&f.SalePrice, rule.Min(0)),
	)
}

type v17UniqueUpdateInput struct {
	Title     validation.Sometimes[string]  `json:"title"`
	OnSale    validation.Sometimes[bool]    `json:"on_sale"`
	SalePrice validation.Sometimes[*int64]  `json:"sale_price"`
	Specs     validation.Sometimes[*string] `json:"specs"`
}

func (f *v17UniqueUpdateInput) Rules(r *web.Request) (validation.Rules, error) {
	return validation.For(f,
		rule.Field(&f.Title, rule.Required, model.Unique[V17Item]().Ignore(r.PathValue("key"))),
		rule.Field(&f.SalePrice, rule.Min(0)),
	), nil
}

func TestV17RewriteJSONRequestPreservesAppScope(t *testing.T) {
	res := v17Resource(false, true)
	res.Create = tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v17UniqueCreateInput) (*V17Item, error) {
		item := V17Item{
			Title:     in.Title,
			OnSale:    in.OnSale,
			SalePrice: in.SalePrice,
			Status:    "new",
			Specs:     toJSONPtr(in.Specs),
		}
		if err := model.Create(ctx, &item); err != nil {
			return nil, err
		}
		return &item, nil
	})
	res.Update = tinoleaf.UpdateWith(func(ctx context.Context, _ *User, item *V17Item, in v17UniqueUpdateInput) error {
		if in.Title.Present {
			item.Title = in.Title.Value
		}
		if in.OnSale.Present {
			item.OnSale = in.OnSale.Value
		}
		if in.SalePrice.Present {
			item.SalePrice = in.SalePrice.Value
		}
		if in.Specs.Present {
			item.Specs = toJSONPtr(in.Specs.Value)
		}
		return model.Save(ctx, item)
	})
	_, as, _ := v17Client(t, adminPanel().Resource(res))

	// Create triggers rewriteJSONRequest (locked sale_price stripped + JSON specs compacted)
	// while running DB-backed model.Unique validation.
	created := as.PostJSON("/admin/_records/v17-items", map[string]any{
		"title":      "Bánh độc bản",
		"on_sale":    false,
		"sale_price": 12000,
		"specs":      "{\n  \"size\": \"M\"\n}",
	}).AssertStatus(201)
	var saved tinoschema.Saved
	if err := jsonUnmarshal(created.Body, &saved); err != nil {
		t.Fatal(err)
	}
	id := saved.Key

	// Duplicate title triggers model.Unique 422 even after rewriteJSONRequest.
	dup := as.PostJSON("/admin/_records/v17-items", map[string]any{
		"title":      "Bánh độc bản",
		"on_sale":    false,
		"sale_price": 9000,
		"specs":      `{"size":"L"}`,
	}).AssertStatus(422)
	var dupBody map[string]any
	if err := jsonUnmarshal(dup.Body, &dupBody); err != nil {
		t.Fatal(err)
	}
	if _, ok := dupBody["errors"].(map[string]any)["title"]; !ok {
		t.Fatalf("expected unique 422 on title, got %#v", dupBody)
	}

	// Update keeps its own title via r.PathValue("key") Ignore while rewriting JSON + ignoring locked sale_price.
	as.PatchJSON("/admin/_records/v17-items/"+id, map[string]any{
		"title":      "Bánh độc bản",
		"on_sale":    false,
		"sale_price": 5000,
		"specs":      `{ "size": "XL" }`,
	}).AssertOK()

	got := as.Get("/admin/_records/v17-items/" + id).AssertOK()
	var rec map[string]any
	if err := jsonUnmarshal(got.Body, &rec); err != nil {
		t.Fatal(err)
	}
	data := rec["data"].(map[string]any)
	if data["sale_price"] != nil {
		t.Fatalf("locked sale_price should stay nil, got %#v", data["sale_price"])
	}
	if data["specs"] != "{\n  \"size\": \"XL\"\n}" {
		t.Fatalf("unexpected specs: %#v", data["specs"])
	}
}
