package tinoleaf_test

// Phase 10: Optimistic concurrency checks (Resource.ConflictCheck, schema/v1 1.19).
// Covers:
//  1. Boot check forbidding reserved _expected_version form field name.
//  2. Default off (ConflictCheck: false) backward compatibility + idempotent reads + omitted Row._version on read-only rows.
//  3. All 4 write paths (PATCH _records, PATCH _cell, single-record POST _action, has_many _relations),
//     soft compatibility when _expected_version is omitted, and belongs_to_many + Repeater version rotation.
//  4. Security ordering (404 out-of-scope and 403 !CanUpdate / !CanRun / trashed strictly beat 409 and 422)
//     and 409 RecordConflictError redaction (!CanView, visible_when, sensitive_fields, out-of-scope belongs_to
//     masked to null + belongs_to_many filtered by TargetResource.Query(user)).
//  5. Same-second rapid updates (MySQL DATETIME(0) immunity) and concurrent goroutine FOR UPDATE serialization.

import (
	"context"
	stdjson "encoding/json"
	json "encoding/json/v2"
	"fmt"
	"net/http"
	"net/url"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/mysql"
	"go.laravel.com/db/postgres"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/inertia"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

const (
	conflictAdminEmail  = "conflict-admin@example.vn"
	conflictStaffEmail  = "conflict-staff@example.vn"
	conflictViewerEmail = "conflict-viewer@example.vn"
	conflictBlindEmail  = "conflict-blind@example.vn"
)

func conflictRole(u *User) string {
	switch u.Email {
	case conflictAdminEmail:
		return "admin"
	case conflictStaffEmail:
		return "staff"
	case conflictViewerEmail:
		return "viewer"
	case conflictBlindEmail:
		return "blind_editor"
	default:
		return "customer"
	}
}

func canUseConflictPanel(_ context.Context, u *User) error {
	r := conflictRole(u)
	return auth.Allow(r == "admin" || r == "staff" || r == "viewer" || r == "blind_editor")
}

type patchConflictItemInput struct {
	CategoryID validation.Sometimes[int64]              `json:"category_id"`
	Name       validation.Sometimes[string]             `json:"name"`
	Price      validation.Sometimes[int64]              `json:"price"`
	Stock      validation.Sometimes[int]                `json:"stock"`
	OnSale     validation.Sometimes[bool]               `json:"on_sale"`
	PromoNote  validation.Sometimes[*string]            `json:"promo_note"`
	Items      validation.Sometimes[stdjson.RawMessage] `json:"items"`
	APIToken   validation.Sometimes[*string]            `json:"api_token"`
	TagIDs     validation.Sometimes[[]string]           `json:"tag_ids"`
}

func (in *patchConflictItemInput) Rules() validation.Rules {
	return validation.For(
		in,
		rule.Field(&in.Name, rule.Required, rule.Max(120)),
		rule.Field(&in.Price, rule.Required, rule.Min(0)),
	)
}

type patchConflictSliceInput struct {
	CakeID validation.Sometimes[int64]  `json:"cake_id"`
	Label  validation.Sometimes[string] `json:"label"`
}

func (in *patchConflictSliceInput) Rules() validation.Rules {
	return validation.For(in, rule.Field(&in.Label, rule.Required, rule.Max(80)))
}

type patchPlainCakeInput struct {
	Name validation.Sometimes[string] `json:"name"`
}

func (in *patchPlainCakeInput) Rules() validation.Rules {
	return validation.For(in, rule.Field(&in.Name, rule.Required))
}

func conflictCategoryResource() *tinoleaf.Resource[Category, User] {
	isAdm := func(_ context.Context, u *User) error { return auth.Allow(conflictRole(u) == "admin") }
	return &tinoleaf.Resource[Category, User]{
		Slug:        "categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
		},
		Form: func(c *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		Query: func(_ context.Context, u *User) *model.Builder[Category] {
			if conflictRole(u) == "staff" {
				return model.Query[Category]().Where("categories.name", "!=", "Nội bộ")
			}
			return model.Query[Category]()
		},
		CanViewAny: func(_ context.Context, u *User) error {
			r := conflictRole(u)
			return auth.Allow(r == "admin" || r == "staff")
		},
		CanView:   func(*Category) auth.Ability[User] { return isAdm },
		CanCreate: isAdm,
		CanUpdate: func(*Category) auth.Ability[User] { return isAdm },
		CanDelete: func(*Category) auth.Ability[User] { return isAdm },
	}
}

func conflictTagResource() *tinoleaf.Resource[CellTag, User] {
	isAdm := func(_ context.Context, u *User) error { return auth.Allow(conflictRole(u) == "admin") }
	return &tinoleaf.Resource[CellTag, User]{
		Slug:        "tags",
		Icon:        tinoschema.IconTag,
		Label:       "nhãn",
		PluralLabel: "Nhãn",
		Table: func(t *CellTag) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&t.Name).Label("Tên"))
		},
		Form: func(t *CellTag) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&t.Name).Label("Tên").Required())
		},
		Query: func(_ context.Context, u *User) *model.Builder[CellTag] {
			if conflictRole(u) == "staff" {
				return model.Query[CellTag]().Where("cell_tags.name", "!=", "Bí mật")
			}
			return model.Query[CellTag]()
		},
		CanViewAny: func(_ context.Context, u *User) error {
			r := conflictRole(u)
			return auth.Allow(r == "admin" || r == "staff")
		},
		CanView:   func(*CellTag) auth.Ability[User] { return isAdm },
		CanCreate: isAdm,
		CanUpdate: func(*CellTag) auth.Ability[User] { return isAdm },
		CanDelete: func(*CellTag) auth.Ability[User] { return isAdm },
	}
}

func conflictAdjustStockAction() tinoleaf.RecordAction[CellItem, User] {
	return tinoleaf.NewAction[CellItem, User]("adjust-stock", "Cộng kho").
		CanRun(func(*CellItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				r := conflictRole(u)
				return auth.Allow(r == "admin" || r == "staff" || r == "blind_editor")
			}
		}).
		Handle(func(ctx tinoleaf.ActionContext[User], rec *CellItem) (tinoleaf.ActionOutcome, error) {
			rec.Stock += 5
			if err := model.Save(ctx, rec); err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			return tinoleaf.ActionSuccess("Đã cộng kho"), nil
		})
}

func conflictItemResource() *tinoleaf.Resource[CellItem, User] {
	act := conflictAdjustStockAction()
	return &tinoleaf.Resource[CellItem, User]{
		Slug:          "items",
		Icon:          tinoschema.IconCube,
		Label:         "mặt hàng",
		PluralLabel:   "Mặt hàng",
		ConflictCheck: true,
		SoftDelete:    func(p *CellItem) **time.Time { return &p.DeletedAt },
		Table: func(p *CellItem) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên").Editable()).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").Editable()).
				Column(tinoleaf.NewNumberColumn(&p.Stock).Label("Tồn kho").Editable()).
				ViewAction().
				EditAction().
				DeleteAction().
				RestoreAction().
				Action(act)
		},
		Form: func(p *CellItem) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
				Field(
					tinoleaf.NewSelect(&p.CategoryID).
						Label("Danh mục").
						Relationship(func(c *Category) *string { return &c.Name }).
						Required(),
				).
				Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá").Required()).
				Field(tinoleaf.NewNumberInput(&p.Stock).Label("Tồn kho").Min(0)).
				Field(tinoleaf.NewToggle(&p.OnSale).Label("Khuyến mãi")).
				Field(
					tinoleaf.NewTextInput(&p.PromoNote).
						Label("Ghi chú KM").
						VisibleWhen(tinoleaf.WhenEq(&p.OnSale, true)),
				).
				Field(
					tinoleaf.NewRepeater(&p.Items).
						Label("Quy cách").
						Field(tinoleaf.NewInputText("label", "Nhãn").Required()),
				).
				Field(tinoleaf.NewTextInput(&p.APIToken).Label("API Token")).
				Field(
					tinoleaf.NewMultiSelectRelation("tag_ids", "cell_tags", func(t *CellTag) *string { return &t.Name }).
						Label("Nhãn"),
				)
		},
		Infolist: func(p *CellItem) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().
				Entry(tinoleaf.NewTextEntry(&p.Name).Label("Tên")).
				Entry(tinoleaf.NewMoneyEntry(&p.Price).Label("Giá"))
		},
		HeaderActions: []tinoleaf.RecordAction[CellItem, User]{act},
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, rec *CellItem, in patchConflictItemInput) error {
			if v, ok := in.CategoryID.Get(); ok {
				rec.CategoryID = v
			}
			if v, ok := in.Name.Get(); ok {
				rec.Name = v
			}
			if v, ok := in.Price.Get(); ok {
				rec.Price = v
			}
			if v, ok := in.Stock.Get(); ok {
				rec.Stock = v
			}
			if v, ok := in.OnSale.Get(); ok {
				rec.OnSale = v
			}
			if v, ok := in.PromoNote.Get(); ok {
				rec.PromoNote = v
			}
			if v, ok := in.APIToken.Get(); ok {
				rec.APIToken = v
			}
			if v, ok := in.Items.Get(); ok {
				if len(v) == 0 || string(v) == "null" {
					rec.Items = nil
				} else {
					wrapped := db.NewJSON(v)
					rec.Items = &wrapped
				}
			}
			return model.Save(ctx, rec)
		}),
		Query: func(_ context.Context, u *User) *model.Builder[CellItem] {
			if conflictRole(u) == "staff" {
				return model.Query[CellItem]().Where("cell_items.owner_id", "=", u.ID)
			}
			return model.Query[CellItem]()
		},
		CanViewAny: canUseConflictPanel,
		CanView: func(*CellItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				r := conflictRole(u)
				return auth.Allow(r == "admin" || r == "staff" || r == "viewer")
			}
		},
		CanCreate: func(_ context.Context, u *User) error {
			r := conflictRole(u)
			return auth.Allow(r == "admin" || r == "staff")
		},
		CanUpdate: func(*CellItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error {
				r := conflictRole(u)
				return auth.Allow(r == "admin" || r == "staff" || r == "blind_editor")
			}
		},
		CanDelete: func(*CellItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(conflictRole(u) == "admin") }
		},
	}
}

func conflictSliceResource() *tinoleaf.Resource[Slice, User] {
	allowWrite := func(_ context.Context, u *User) error {
		r := conflictRole(u)
		return auth.Allow(r == "admin" || r == "staff")
	}
	return &tinoleaf.Resource[Slice, User]{
		Slug:          "slices",
		Icon:          tinoschema.IconCube,
		Label:         "miếng bánh",
		PluralLabel:   "Miếng bánh",
		ConflictCheck: true,
		Table: func(s *Slice) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&s.Label).Label("Nhãn")).
				EditAction()
		},
		Form: func(s *Slice) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&s.Label).Label("Nhãn").Required())
		},
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, rec *Slice, in patchConflictSliceInput) error {
			if v, ok := in.Label.Get(); ok {
				rec.Label = v
			}
			return model.Save(ctx, rec)
		}),
		Query:      func(context.Context, *User) *model.Builder[Slice] { return model.Query[Slice]() },
		CanViewAny: canUseConflictPanel,
		CanView:    func(*Slice) auth.Ability[User] { return allowWrite },
		CanCreate:  allowWrite,
		CanUpdate:  func(*Slice) auth.Ability[User] { return allowWrite },
		CanDelete:  func(*Slice) auth.Ability[User] { return allowWrite },
	}
}

func plainCakeWithSlicesResource(slicesRes *tinoleaf.Resource[Slice, User]) *tinoleaf.Resource[Cake, User] {
	allowWrite := func(_ context.Context, u *User) error {
		r := conflictRole(u)
		return auth.Allow(r == "admin" || r == "staff")
	}
	return &tinoleaf.Resource[Cake, User]{
		Slug:        "cakes",
		Icon:        tinoschema.IconCube,
		Label:       "bánh",
		PluralLabel: "Bánh",
		Table: func(c *Cake) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên").Editable()).
				ViewAction().
				EditAction()
		},
		Form: func(c *Cake) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		Infolist: func(c *Cake) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
		},
		Relations: []tinoleaf.RelationOf[Cake, User]{
			tinoleaf.NewHasMany[Cake, Slice, User]("slices", slicesRes, func(s *Slice) any { return &s.CakeID }).
				Title("Miếng bánh").
				Form(func(s *Slice) *tinoleaf.Form {
					return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&s.Label).Label("Nhãn").Required())
				}),
		},
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, rec *Cake, in patchPlainCakeInput) error {
			if v, ok := in.Name.Get(); ok {
				rec.Name = v
			}
			return model.Save(ctx, rec)
		}),
		Query:      func(context.Context, *User) *model.Builder[Cake] { return model.Query[Cake]() },
		CanViewAny: canUseConflictPanel,
		CanView:    func(*Cake) auth.Ability[User] { return canUseConflictPanel },
		CanCreate:  allowWrite,
		CanUpdate:  func(*Cake) auth.Ability[User] { return allowWrite },
		CanDelete:  func(*Cake) auth.Ability[User] { return allowWrite },
	}
}

func newConflictPanel() *tinoleaf.Panel[User] {
	slicesRes := conflictSliceResource()
	return tinoleaf.NewPanel[User]("admin").
		Access(canUseConflictPanel).
		LoginGuard(func(u *User) bool { return !u.IsLocked }).
		Resource(conflictItemResource()).
		Resource(conflictTagResource()).
		Resource(conflictCategoryResource()).
		Resource(plainCakeWithSlicesResource(slicesRes)).
		Resource(slicesRes)
}

func seedConflictItem(t *testing.T, ctx context.Context, catID int64, ownerID *int64) CellItem {
	t.Helper()
	note := "Giảm 20% nội bộ"
	tok := "sk_live_secret_999"
	rawItems := db.NewJSON(stdjson.RawMessage(`[{"label":"Gói 250g"}]`))
	item := CellItem{
		CategoryID: catID,
		Name:       "Cà phê rang xay",
		Branch:     "hn",
		Price:      180_000,
		Stock:      10,
		Status:     "active",
		OnSale:     false,
		PromoNote:  &note,
		Items:      &rawItems,
		APIToken:   &tok,
		OwnerID:    ownerID,
	}
	if err := model.Create(ctx, &item); err != nil {
		t.Fatal(err)
	}
	return item
}

func TestPanelCheckRejectsReservedExpectedVersionField(t *testing.T) {
	type BadModel struct {
		ID              int64  `json:"id"`
		ExpectedVersion string `json:"_expected_version" db:"_expected_version"`
	}
	allow := func(context.Context, *User) error { return auth.Allow(true) }
	badRes := &tinoleaf.Resource[BadModel, User]{
		Slug:        "bad-items",
		Icon:        tinoschema.IconCube,
		Label:       "mục",
		PluralLabel: "Mục",
		Table: func(m *BadModel) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.ExpectedVersion).Label("V"))
		},
		Form: func(m *BadModel) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&m.ExpectedVersion).Label("V"))
		},
		Query:      func(context.Context, *User) *model.Builder[BadModel] { return model.Query[BadModel]() },
		CanViewAny: allow,
		CanView:    func(*BadModel) auth.Ability[User] { return allow },
		CanCreate:  allow,
		CanUpdate:  func(*BadModel) auth.Ability[User] { return allow },
		CanDelete:  func(*BadModel) auth.Ability[User] { return allow },
	}
	p := tinoleaf.NewPanel[User]("admin").Access(allow).Resource(badRes)
	checkPanelError(t, p, "_expected_version")
}

func TestConflictDefaultOffAndReadIdempotency(t *testing.T) {
	c := newApp(t, newConflictPanel())
	ctx := c.Context()
	admin := makeUser(t, c, conflictAdminEmail, true, false)
	viewer := makeUser(t, c, conflictViewerEmail, true, false)

	cat := Category{Name: "Cà phê"}
	if err := model.Create(ctx, &cat); err != nil {
		t.Fatal(err)
	}
	cake := Cake{Name: "Bánh su"}
	if err := model.Create(ctx, &cake); err != nil {
		t.Fatal(err)
	}
	item := seedConflictItem(t, ctx, cat.ID, nil)

	asAdmin := c.ActingAs(admin)
	asViewer := c.ActingAs(viewer)

	cakeRec := asAdmin.Get(fmt.Sprintf("/admin/_records/cakes/%d", cake.ID)).AssertOK()
	assertSchema(t, "Record", cakeRec.Body)
	var cakeMap map[string]any
	if err := json.Unmarshal([]byte(cakeRec.Body), &cakeMap); err != nil {
		t.Fatal(err)
	}
	if _, hasVer := cakeMap["version"]; hasVer {
		t.Fatalf("ConflictCheck=false Record must omit version: %s", cakeRec.Body)
	}

	cakeInfo := asAdmin.Get(fmt.Sprintf("/admin/_infolist/cakes/%d", cake.ID)).AssertOK()
	assertSchema(t, "InfolistRecord", cakeInfo.Body)
	var infoMap map[string]any
	_ = json.Unmarshal([]byte(cakeInfo.Body), &infoMap)
	if _, hasVer := infoMap["version"]; hasVer {
		t.Fatalf("ConflictCheck=false InfolistRecord must omit version: %s", cakeInfo.Body)
	}

	cakeRows := asAdmin.Get("/admin/_rows/cakes").AssertOK()
	assertSchema(t, "Rows", cakeRows.Body)
	var rowsMap struct {
		Data []map[string]any `json:"data"`
	}
	_ = json.Unmarshal([]byte(cakeRows.Body), &rowsMap)
	if _, hasVer := rowsMap.Data[0]["_version"]; hasVer {
		t.Fatalf("ConflictCheck=false Row must omit _version: %s", cakeRows.Body)
	}

	// ConflictCheck=true: consecutive reads emit identical version, and read-only viewer omits Row._version.
	r1 := asAdmin.Get(fmt.Sprintf("/admin/_records/items/%d", item.ID)).AssertOK()
	r2 := asAdmin.Get(fmt.Sprintf("/admin/_records/items/%d", item.ID)).AssertOK()
	assertSchema(t, "Record", r1.Body)
	var rec1, rec2 tinoschema.Record
	_ = json.Unmarshal([]byte(r1.Body), &rec1)
	_ = json.Unmarshal([]byte(r2.Body), &rec2)
	if rec1.Version == "" || rec1.Version != rec2.Version {
		t.Fatalf("expected non-empty idempotent version, got %q and %q", rec1.Version, rec2.Version)
	}

	vRows := asViewer.Get("/admin/_rows/items").AssertOK()
	_ = json.Unmarshal([]byte(vRows.Body), &rowsMap)
	if _, hasVer := rowsMap.Data[0]["_version"]; hasVer {
		t.Fatalf("read-only viewer row must omit _version: %s", vRows.Body)
	}
}

func TestFormConflictPreservesBothEditsAndSurvivesSameSecondUpdates(t *testing.T) {
	c := newApp(t, newConflictPanel())
	ctx := c.Context()
	admin := makeUser(t, c, conflictAdminEmail, true, false)
	cat := Category{Name: "Cà phê"}
	if err := model.Create(ctx, &cat); err != nil {
		t.Fatal(err)
	}
	item := seedConflictItem(t, ctx, cat.ID, nil)
	asAdmin := c.ActingAs(admin)
	recURL := fmt.Sprintf("/admin/_records/items/%d", item.ID)

	var initial tinoschema.Record
	_ = json.Unmarshal([]byte(asAdmin.Get(recURL).AssertOK().Body), &initial)
	vA := initial.Version

	// Session B updates price immediately (same second on MySQL DATETIME(0)).
	asAdmin.PatchJSON(recURL, map[string]any{"price": 195_000, "_expected_version": vA}).AssertOK()

	var afterB tinoschema.Record
	_ = json.Unmarshal([]byte(asAdmin.Get(recURL).AssertOK().Body), &afterB)
	vB := afterB.Version
	if vB == "" || vB == vA {
		t.Fatalf("version must rotate after same-second update: vA=%q vB=%q", vA, vB)
	}

	// Session A patches name with stale vA -> 409 RecordConflictError.
	res409 := asAdmin.PatchJSON(recURL, map[string]any{"name": "Cà phê Đặc biệt", "_expected_version": vA})
	res409.AssertStatus(http.StatusConflict)
	assertSchema(t, "RecordConflictError", res409.Body)
	var conflict tinoschema.RecordConflictError
	if err := json.Unmarshal([]byte(res409.Body), &conflict); err != nil {
		t.Fatal(err)
	}
	if conflict.CurrentVersion != vB {
		t.Fatalf("current_version = %q, want %q", conflict.CurrentVersion, vB)
	}
	if !slices.Equal(conflict.ChangedFields, []string{"price"}) {
		t.Fatalf("changed_fields = %v, want [price]", conflict.ChangedFields)
	}

	stored, err := model.Find[CellItem](ctx, item.ID)
	if err != nil {
		t.Fatal(err)
	}
	if stored.Name != "Cà phê rang xay" || stored.Price != 195_000 {
		t.Fatalf("DB mutated on 409: %+v", stored)
	}

	// Session A overwrites with vB and only its dirty field `name` -> both edits survive.
	asAdmin.PatchJSON(recURL, map[string]any{"name": "Cà phê Đặc biệt", "_expected_version": vB}).AssertOK()
	finalRec, err := model.Find[CellItem](ctx, item.ID)
	if err != nil {
		t.Fatal(err)
	}
	if finalRec.Price != 195_000 || finalRec.Name != "Cà phê Đặc biệt" {
		t.Fatalf("expected merged price=195000 and name='Cà phê Đặc biệt', got %+v", finalRec)
	}

	// Malformed _expected_version -> 422 on _expected_version.
	badRes := asAdmin.PatchJSON(recURL, map[string]any{"name": "X", "_expected_version": "bad-token"})
	badRes.AssertStatus(http.StatusUnprocessableEntity)
	assertSchema(t, "ValidationError", badRes.Body)
}

func TestCellCustomActionJoinsRepeaterAndHasManyRelationsDetectConflicts(t *testing.T) {
	c := newApp(t, newConflictPanel())
	ctx := c.Context()
	admin := makeUser(t, c, conflictAdminEmail, true, false)
	cat := Category{Name: "Cà phê"}
	_ = model.Create(ctx, &cat)
	tag1 := CellTag{Name: "Bán chạy"}
	tag2 := CellTag{Name: "Mới về"}
	_ = model.Create(ctx, &tag1)
	_ = model.Create(ctx, &tag2)
	item := seedConflictItem(t, ctx, cat.ID, nil)
	asAdmin := c.ActingAs(admin)

	// 1. Inline cell edit (PATCH /_cell): 409 contains ONLY the edited cell.
	var rows struct {
		Data []struct {
			Version string `json:"_version"`
		} `json:"data"`
	}
	_ = json.Unmarshal([]byte(asAdmin.Get("/admin/_rows/items").AssertOK().Body), &rows)
	v0 := rows.Data[0].Version

	cellURL := fmt.Sprintf("/admin/_records/items/%d/_cell", item.ID)
	asAdmin.PatchJSON(cellURL, map[string]any{"column": "price", "value": 210_000, "expected_version": v0}).AssertOK()

	cellConflict := asAdmin.PatchJSON(cellURL, map[string]any{"column": "price", "value": 220_000, "expected_version": v0})
	cellConflict.AssertStatus(http.StatusConflict)
	assertSchema(t, "RecordConflictError", cellConflict.Body)
	var cellErr map[string]any
	_ = json.Unmarshal([]byte(cellConflict.Body), &cellErr)
	curData := cellErr["current_data"].(map[string]any)
	if len(curData) != 1 || curData["price"] != float64(210_000) {
		t.Fatalf("cell 409 current_data must contain only price=210000, got %v", curData)
	}

	// 2. Single-record custom action (POST /_action): 409 blocks closure execution.
	var info tinoschema.InfolistRecord
	_ = json.Unmarshal([]byte(asAdmin.Get(fmt.Sprintf("/admin/_infolist/items/%d", item.ID)).AssertOK().Body), &info)
	v1 := info.Version

	actConflict := asAdmin.PostJSON("/admin/_action/items/adjust-stock", map[string]any{
		"key":              fmt.Sprint(item.ID),
		"expected_version": v0,
	})
	actConflict.AssertStatus(http.StatusConflict)
	assertSchema(t, "RecordConflictError", actConflict.Body)
	found, _ := model.Find[CellItem](ctx, item.ID)
	if found.Stock != 10 {
		t.Fatalf("action ran on 409: stock=%d", found.Stock)
	}

	asAdmin.PostJSON("/admin/_action/items/adjust-stock", map[string]any{
		"key":              fmt.Sprint(item.ID),
		"expected_version": v1,
	}).AssertOK()
	found, _ = model.Find[CellItem](ctx, item.ID)
	if found.Stock != 15 {
		t.Fatalf("expected stock=15 after valid action, got %d", found.Stock)
	}

	// 3. belongs_to_many & Repeater updates rotate version without changing scalar columns.
	recURL := fmt.Sprintf("/admin/_records/items/%d", item.ID)
	var beforeTags, afterTags, afterRep tinoschema.Record
	_ = json.Unmarshal([]byte(asAdmin.Get(recURL).AssertOK().Body), &beforeTags)
	asAdmin.PatchJSON(recURL, map[string]any{"tag_ids": []string{fmt.Sprint(tag1.ID), fmt.Sprint(tag2.ID)}}).AssertOK()
	_ = json.Unmarshal([]byte(asAdmin.Get(recURL).AssertOK().Body), &afterTags)
	if beforeTags.Version == afterTags.Version {
		t.Fatalf("pivot update must rotate version: %q", afterTags.Version)
	}

	asAdmin.PatchJSON(recURL, map[string]any{
		"items": []map[string]any{{"label": "Gói 500g"}, {"label": "Hộp 1kg"}},
	}).AssertOK()
	_ = json.Unmarshal([]byte(asAdmin.Get(recURL).AssertOK().Body), &afterRep)
	if afterTags.Version == afterRep.Version {
		t.Fatalf("repeater update must rotate version: %q", afterRep.Version)
	}

	// 4. has_many child relation (PATCH /_relations/cakes/{id}/slices/_records/{child_id}).
	cake := Cake{Name: "Bánh kem"}
	_ = model.Create(ctx, &cake)
	sl := Slice{CakeID: cake.ID, Label: "Miếng 1"}
	_ = model.Create(ctx, &sl)

	relRows := asAdmin.Get(fmt.Sprintf("/admin/_relations/cakes/%d/slices/_rows", cake.ID)).AssertOK()
	_ = json.Unmarshal([]byte(relRows.Body), &rows)
	vSlice := rows.Data[0].Version
	if vSlice == "" {
		t.Fatalf("expected _version on editable has_many row: %s", relRows.Body)
	}

	relPatch := fmt.Sprintf("/admin/_relations/cakes/%d/slices/_records/%d", cake.ID, sl.ID)
	asAdmin.PatchJSON(relPatch, map[string]any{"label": "Miếng 1B", "_expected_version": vSlice}).AssertOK()
	rel409 := asAdmin.PatchJSON(relPatch, map[string]any{"label": "Miếng 1C", "_expected_version": vSlice})
	rel409.AssertStatus(http.StatusConflict)
	assertSchema(t, "RecordConflictError", rel409.Body)
}

func TestConflictSecurityOrderingAnd409Redaction(t *testing.T) {
	c := newApp(t, newConflictPanel())
	ctx := c.Context()
	admin := makeUser(t, c, conflictAdminEmail, true, false)
	staff := makeUser(t, c, conflictStaffEmail, true, false)
	viewer := makeUser(t, c, conflictViewerEmail, true, false)
	blind := makeUser(t, c, conflictBlindEmail, true, false)

	pubCat := Category{Name: "Cà phê"}
	intCat := Category{Name: "Nội bộ"}
	_ = model.Create(ctx, &pubCat)
	_ = model.Create(ctx, &intCat)
	pubTag := CellTag{Name: "Công khai"}
	secTag := CellTag{Name: "Bí mật"}
	_ = model.Create(ctx, &pubTag)
	_ = model.Create(ctx, &secTag)

	staffItem := seedConflictItem(t, ctx, pubCat.ID, &staff.ID)
	otherItem := seedConflictItem(t, ctx, pubCat.ID, nil)

	staffURL := fmt.Sprintf("/admin/_records/items/%d", staffItem.ID)
	otherURL := fmt.Sprintf("/admin/_records/items/%d", otherItem.ID)

	asAdmin := c.ActingAs(admin)
	asStaff := c.ActingAs(staff)
	asViewer := c.ActingAs(viewer)
	asBlind := c.ActingAs(blind)

	var rec0 tinoschema.Record
	_ = json.Unmarshal([]byte(asStaff.Get(staffURL).AssertOK().Body), &rec0)
	v0 := rec0.Version

	// 1. 404 out-of-scope beats 409 and 422.
	for _, tok := range []string{v0, "malformed-token"} {
		asStaff.PatchJSON(otherURL, map[string]any{"name": "Probe", "_expected_version": tok}).AssertNotFound()
		asStaff.PatchJSON(otherURL+"/_cell", map[string]any{"column": "price", "value": 100, "expected_version": tok}).AssertNotFound()
		asStaff.PostJSON("/admin/_action/items/adjust-stock", map[string]any{"key": fmt.Sprint(otherItem.ID), "expected_version": tok}).AssertNotFound()
	}

	// 2. 403 (!CanUpdate / !CanRun) beats 409 and 422.
	for _, tok := range []string{v0, "malformed-token"} {
		asViewer.PatchJSON(staffURL, map[string]any{"name": "Probe", "_expected_version": tok}).AssertForbidden()
		asViewer.PatchJSON(staffURL+"/_cell", map[string]any{"column": "price", "value": 100, "expected_version": tok}).AssertForbidden()
		asViewer.PostJSON("/admin/_action/items/adjust-stock", map[string]any{"key": fmt.Sprint(staffItem.ID), "expected_version": tok}).AssertForbidden()
	}

	// 3. Admin rotates item to hidden category, hidden + public tag, hidden promo_note, and rotated api_token.
	asAdmin.PatchJSON(staffURL, map[string]any{
		"category_id": intCat.ID,
		"price":       240_000,
		"on_sale":     false,
		"api_token":   "sk_live_rotated_ultra_secret",
		"tag_ids":     []string{fmt.Sprint(pubTag.ID), fmt.Sprint(secTag.ID)},
	}).AssertOK()

	// 4. blind_editor (CanUpdate=true, CanView=false) receives 409 without current_data/labels/changed_fields.
	blindRes := asBlind.PatchJSON(staffURL, map[string]any{"name": "Blind", "_expected_version": v0})
	blindRes.AssertStatus(http.StatusConflict)
	assertSchema(t, "RecordConflictError", blindRes.Body)
	var blindMap map[string]any
	_ = json.Unmarshal([]byte(blindRes.Body), &blindMap)
	for _, forbiddenKey := range []string{"current_data", "current_labels", "current_multi_labels", "changed_fields"} {
		if _, exists := blindMap[forbiddenKey]; exists {
			t.Fatalf("CanView=false leaked %s in 409: %s", forbiddenKey, blindRes.Body)
		}
	}

	blindAct := asBlind.PostJSON("/admin/_action/items/adjust-stock", map[string]any{
		"key":              fmt.Sprint(staffItem.ID),
		"expected_version": v0,
	})
	blindAct.AssertStatus(http.StatusConflict)
	var blindActMap map[string]any
	_ = json.Unmarshal([]byte(blindAct.Body), &blindActMap)
	if _, exists := blindActMap["current_data"]; exists {
		t.Fatalf("CanView=false leaked current_data on action 409: %s", blindAct.Body)
	}

	// 5. staff (CanView=true) receives 409 with visible_when, credential, and out-of-scope relations redacted.
	staffRes := asStaff.PatchJSON(staffURL, map[string]any{"name": "Staff edit", "_expected_version": v0})
	staffRes.AssertStatus(http.StatusConflict)
	assertSchema(t, "RecordConflictError", staffRes.Body)

	var staffMap map[string]any
	_ = json.Unmarshal([]byte(staffRes.Body), &staffMap)
	data := staffMap["current_data"].(map[string]any)
	if _, leaked := data["promo_note"]; leaked {
		t.Fatalf("hidden visible_when field promo_note leaked: %s", staffRes.Body)
	}
	if _, leaked := data["api_token"]; leaked {
		t.Fatalf("credential field api_token leaked: %s", staffRes.Body)
	}
	if v, has := data["category_id"]; !has || v != nil {
		t.Fatalf("out-of-scope category_id must be masked to null, got %v", v)
	}
	if labels, ok := staffMap["current_labels"].(map[string]any); ok && labels["category_id"] != nil {
		t.Fatalf("out-of-scope category_id label leaked: %v", labels)
	}
	tagSlice := data["tag_ids"].([]any)
	if len(tagSlice) != 1 || tagSlice[0] != fmt.Sprint(pubTag.ID) {
		t.Fatalf("out-of-scope tag leaked in tag_ids: %v", tagSlice)
	}

	var parsedConflict tinoschema.RecordConflictError
	_ = json.Unmarshal([]byte(staffRes.Body), &parsedConflict)
	if !slices.Contains(parsedConflict.ChangedFields, "category_id") || !slices.Contains(parsedConflict.ChangedFields, "price") {
		t.Fatalf("expected category_id and price in changed_fields: %v", parsedConflict.ChangedFields)
	}
	if slices.Contains(parsedConflict.ChangedFields, "promo_note") || slices.Contains(parsedConflict.ChangedFields, "api_token") {
		t.Fatalf("redacted field leaked in changed_fields: %v", parsedConflict.ChangedFields)
	}

	// 6. Soft-deleted record rejects stale PATCH _records with 403 (never reviving or returning 409).
	asAdmin.Delete(staffURL).AssertNoContent()
	asStaff.PatchJSON(staffURL, map[string]any{"name": "Revive?", "_expected_version": v0}).AssertForbidden()
}

type patchDepConflictItemInput struct {
	Name       validation.Sometimes[string]   `json:"name"`
	CategoryID validation.Sometimes[int64]    `json:"category_id"`
	OwnerID    validation.Sometimes[*int64]   `json:"owner_id"`
	Branch     validation.Sometimes[string]   `json:"branch"`
	Status     validation.Sometimes[string]   `json:"status"`
	TagIDs     validation.Sometimes[[]string] `json:"tag_ids"`
}

func (in *patchDepConflictItemInput) Rules() validation.Rules {
	return validation.For(in, rule.Field(&in.Name, rule.Required))
}

func TestConflictVisibleWhenOnOutOfScopeRelationshipUsesRealServerValue(t *testing.T) {
	const hiddenCatID int64 = 777
	allowStaffAndAdmin := func(_ context.Context, u *User) error {
		r := conflictRole(u)
		return auth.Allow(r == "admin" || r == "staff")
	}

	depItems := &tinoleaf.Resource[CellItem, User]{
		Slug:          "dep-items",
		Icon:          tinoschema.IconCube,
		Label:         "mục phụ thuộc",
		PluralLabel:   "Mục phụ thuộc",
		ConflictCheck: true,
		Table: func(p *CellItem) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên"))
		},
		Form: func(p *CellItem) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
				// Controlling belongs_to: CategoryResource hides "Nội bộ" (ID 777) from staff.
				Field(tinoleaf.NewSelect(&p.CategoryID).Label("Danh mục điều khiển").Relationship(func(c *Category) *string { return &c.Name })).
				// Dependent relationship: hidden when real category_id == "777". Evaluating on masked null would leak it!
				Field(
					tinoleaf.NewSelect(&p.OwnerID).
						Label("Nhãn phụ thuộc").
						Relationship(func(tag *CellTag) *string { return &tag.Name }).
						VisibleWhen(tinoleaf.WhenNeq(&p.CategoryID, fmt.Sprint(hiddenCatID))),
				).
				// Dependent scalar on belongs_to: hidden when real category_id is filled.
				Field(
					tinoleaf.NewTextInput(&p.Branch).
						Label("Chi nhánh phụ thuộc").
						VisibleWhen(tinoleaf.WhenBlank(&p.CategoryID)),
				).
				// Controlling belongs_to_many: ConflictTagResource hides "Bí mật" from staff.
				Field(tinoleaf.NewMultiSelectRelation("tag_ids", "cell_tags", func(tag *CellTag) *string { return &tag.Name }).Label("Nhãn nối")).
				// Dependent scalar on belongs_to_many: hidden when real tag_ids is non-empty, even if staff sees [].
				Field(
					tinoleaf.NewTextInput(&p.Status).
						Label("Trạng thái phụ thuộc").
						VisibleWhen(tinoleaf.WhenUntypedBlank("tag_ids")),
				)
		},
		Query:      func(_ context.Context, _ *User) *model.Builder[CellItem] { return model.Query[CellItem]() },
		CanViewAny: canUseConflictPanel,
		CanView:    func(*CellItem) auth.Ability[User] { return allowStaffAndAdmin },
		CanCreate:  func(_ context.Context, u *User) error { return auth.Allow(conflictRole(u) == "admin") },
		CanUpdate:  func(*CellItem) auth.Ability[User] { return allowStaffAndAdmin },
		CanDelete: func(*CellItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(conflictRole(u) == "admin") }
		},
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, rec *CellItem, in patchDepConflictItemInput) error {
			if v, ok := in.Name.Get(); ok {
				rec.Name = v
			}
			if v, ok := in.CategoryID.Get(); ok {
				rec.CategoryID = v
			}
			if v, ok := in.OwnerID.Get(); ok {
				rec.OwnerID = v
			}
			if v, ok := in.Branch.Get(); ok {
				rec.Branch = v
			}
			if v, ok := in.Status.Get(); ok {
				rec.Status = v
			}
			return model.Save(ctx, rec)
		}),
	}

	panel := tinoleaf.NewPanel[User]("admin").
		Path("/admin").
		Brand("Tiệm bánh Lá").
		Access(canUseConflictPanel).
		Resource(depItems).
		Resource(conflictCategoryResource()).
		Resource(conflictTagResource())

	c := newApp(t, panel)
	ctx := c.Context()
	admin := makeUser(t, c, conflictAdminEmail, true, false)
	staff := makeUser(t, c, conflictStaffEmail, true, false)

	pubCat := Category{Name: "Cà phê"}
	intCat := Category{Name: "Nội bộ"}
	_ = model.Create(ctx, &pubCat)
	_ = model.Create(ctx, &intCat)
	if _, err := db.From(ctx).Exec(ctx, fmt.Sprintf("UPDATE categories SET id = %d WHERE id = %d", hiddenCatID, intCat.ID)); err != nil {
		t.Fatal(err)
	}
	intCat.ID = hiddenCatID

	pubTag := CellTag{Name: "Công khai"}
	secTag := CellTag{Name: "Bí mật"}
	_ = model.Create(ctx, &pubTag)
	_ = model.Create(ctx, &secTag)

	item := seedConflictItem(t, ctx, pubCat.ID, nil)
	recURL := fmt.Sprintf("/admin/_records/dep-items/%d", item.ID)

	asAdmin := c.ActingAs(admin)
	asStaff := c.ActingAs(staff)

	var rec0 tinoschema.Record
	_ = json.Unmarshal([]byte(asStaff.Get(recURL).AssertOK().Body), &rec0)
	v0 := rec0.Version

	// Admin sets category_id to out-of-scope 777, tag_ids to out-of-scope secTag,
	// and updates dependent owner_id (in-scope pubTag), branch, and status.
	asAdmin.PatchJSON(recURL, map[string]any{
		"category_id": hiddenCatID,
		"owner_id":    pubTag.ID,
		"branch":      "hcm",
		"status":      "vip",
		"tag_ids":     []string{fmt.Sprint(secTag.ID)},
	}).AssertOK()

	res := asStaff.PatchJSON(recURL, map[string]any{"name": "Sửa bởi staff", "_expected_version": v0})
	res.AssertStatus(http.StatusConflict)
	assertSchema(t, "RecordConflictError", res.Body)

	var rawMap map[string]any
	_ = json.Unmarshal([]byte(res.Body), &rawMap)
	data := rawMap["current_data"].(map[string]any)
	if v, has := data["category_id"]; !has || v != nil {
		t.Fatalf("expected masked category_id=null, got %v", v)
	}
	for _, hiddenDep := range []string{"owner_id", "branch", "status"} {
		if _, leaked := data[hiddenDep]; leaked {
			t.Fatalf("dependent field %q hidden by real server value leaked in current_data: %s", hiddenDep, res.Body)
		}
	}
	if labels, ok := rawMap["current_labels"].(map[string]any); ok {
		if labels["category_id"] != nil || labels["owner_id"] != nil {
			t.Fatalf("hidden dependent or out-of-scope label leaked in current_labels: %v", labels)
		}
	}
	var parsed tinoschema.RecordConflictError
	_ = json.Unmarshal([]byte(res.Body), &parsed)
	if !slices.Contains(parsed.ChangedFields, "category_id") {
		t.Fatalf("expected category_id in changed_fields: %v", parsed.ChangedFields)
	}
	for _, hiddenDep := range []string{"owner_id", "branch", "status"} {
		if slices.Contains(parsed.ChangedFields, hiddenDep) {
			t.Fatalf("dependent field %q hidden by real server value leaked in changed_fields: %v", hiddenDep, parsed.ChangedFields)
		}
	}
}

// newRaceApp boots the test application without laraveltest.RefreshDatabase so concurrent HTTP
// requests open genuinely separate pooled database connections and contend on real row locks
// (SELECT ... FOR UPDATE on PostgreSQL 18 / MySQL 8.4, BEGIN IMMEDIATE on file-backed WAL SQLite).
func newRaceApp(t *testing.T, panel tinoleaf.AnyPanel) *laraveltest.Client {
	t.Helper()
	baseURL := testDatabaseURL()
	drivers := []db.Driver{sqlite.Driver, postgres.Driver, mysql.Driver}

	var raceURL string
	if strings.HasPrefix(strings.ToLower(baseURL), "sqlite:") {
		raceURL = "sqlite://" + filepath.Join(t.TempDir(), "conflict_race.sqlite")
	} else {
		u, err := url.Parse(baseURL)
		if err != nil {
			t.Fatal(err)
		}
		const dbName = "tinoleaf_lib_p10_go_race"
		adminConn, err := db.Open(db.Config{URL: baseURL}, drivers...)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := adminConn.Exec(context.Background(), "DROP DATABASE IF EXISTS "+dbName); err != nil {
			_ = adminConn.Close()
			t.Fatal(err)
		}
		if _, err := adminConn.Exec(context.Background(), "CREATE DATABASE "+dbName); err != nil {
			_ = adminConn.Close()
			t.Fatal(err)
		}
		_ = adminConn.Close()

		// Register BEFORE laraveltest.New so LIFO cleanup drops dbName AFTER the client's pool closes.
		t.Cleanup(func() {
			cleanConn, err := db.Open(db.Config{URL: baseURL}, drivers...)
			if err == nil {
				_, _ = cleanConn.Exec(context.Background(), "DROP DATABASE IF EXISTS "+dbName)
				_ = cleanConn.Close()
			}
		})
		u.Path = "/" + dbName
		raceURL = u.String()
	}

	env := map[string]string{
		"DATABASE_URL":  raceURL,
		"BCRYPT_ROUNDS": "4",
		"CACHE_STORE":   "database",
	}
	c := laraveltest.New(t, laravel.Options{
		Drivers:    drivers,
		Migrations: migrations,
		Packages:   []laravel.Package{tinoleaf.New(panel)},
		Middleware: func(m *laravel.Middleware, _ *config.Config) {
			m.Web.Append(auth.Session[User]{}, inertia.Middleware{})
		},
	}, laraveltest.Env(env), laraveltest.FakeDisk("local"))
	c.Command("migrate").AssertSuccessful()
	return c
}

func TestConcurrentRequestsWithSameVersionSerializeViaRowLock(t *testing.T) {
	c := newRaceApp(t, newConflictPanel())
	ctx := c.Context()
	admin := makeUser(t, c, conflictAdminEmail, true, false)
	cat := Category{Name: "Cà phê"}
	if err := model.Create(ctx, &cat); err != nil {
		t.Fatal(err)
	}
	item := seedConflictItem(t, ctx, cat.ID, nil)
	recURL := fmt.Sprintf("/admin/_records/items/%d", item.ID)

	asA := c.ActingAs(admin)
	asB := c.ActingAs(admin)

	for round := range 5 {
		var rec tinoschema.Record
		if err := json.Unmarshal([]byte(asA.Get(recURL).AssertOK().Body), &rec); err != nil {
			t.Fatal(err)
		}
		v := rec.Version
		priceA := int64(310_000 + round*10_000)
		priceB := int64(315_000 + round*10_000)

		var (
			wg       sync.WaitGroup
			start    = make(chan struct{})
			statuses [2]int
		)
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-start
			statuses[0] = asA.PatchJSON(recURL, map[string]any{"price": priceA, "_expected_version": v}).Status
		}()
		go func() {
			defer wg.Done()
			<-start
			statuses[1] = asB.PatchJSON(recURL, map[string]any{"price": priceB, "_expected_version": v}).Status
		}()
		close(start)
		wg.Wait()

		got := statuses[:]
		slices.Sort(got)
		if got[0] != http.StatusOK || got[1] != http.StatusConflict {
			t.Fatalf("round %d: concurrent updates with identical _expected_version got statuses %v, want [200 409]", round, got)
		}

		stored, err := model.Find[CellItem](ctx, item.ID)
		if err != nil {
			t.Fatal(err)
		}
		if stored.Price != priceA && stored.Price != priceB {
			t.Fatalf("round %d: unexpected stored price %d", round, stored.Price)
		}
	}
}
