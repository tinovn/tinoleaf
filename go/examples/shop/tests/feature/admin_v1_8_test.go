package feature_test

// Shop integration tests covering Tinoleaf 0.2.2 / schema v1.8 features:
// 1. Repeater (2-level option_groups on Products) with server-owned lock_field, item_key code assignment, and JSONEntry read.
// 2. Form-level visible_when on Product.HiddenReason when Product.IsVisible == false.
// 3. Table Reorderable on Categories and has_many Category -> Products with BeforeReorder out-of-stock guard.
// 4. ActionOutcome.FillForm on Products' "draft-description" page header action.

import (
	json "encoding/json/v2"
	"slices"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestShopV18ProductRepeaterVisibleWhenAndFillForm(t *testing.T) {
	c := tests.New(t)
	c.Seed("database")
	boss := admin(c)
	as := c.ActingAs(&boss)

	cake, err := model.Query[models.Product]().WhereEq("sku", "BK-0142").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	cakeKey := strconv.FormatInt(cake.ID, 10)

	// 1. Edit page schema includes option_groups Repeater, hidden_reason visible_when, and draft-description header action.
	editSchema := as.GetJSON("/admin/_schema?page=products/" + cakeKey + "/edit").AssertOK()
	assertSchema(t, "Page", editSchema)
	for _, want := range []string{
		`"type":"repeater"`,
		`"name":"option_groups"`,
		`"item_key":"code"`,
		`"lock_field":"locked"`,
		`"name":"hidden_reason"`,
		`"visible_when":{"field":"is_visible","op":"eq","value":false}`,
		`"name":"draft-description"`,
	} {
		if !strings.Contains(editSchema.Body, want) {
			t.Fatalf("products edit schema missing %s:\n%s", want, editSchema.Body)
		}
	}

	// 2. Seeded 0.2.2 option_groups match Rust Shop: BK-0142 (3 groups), BK-0023 (2 groups),
	//    QT-0035 (1 group), BK-0036 (none).
	recRes := as.GetJSON("/admin/_records/products/" + cakeKey).AssertOK()
	assertSchema(t, "Record", recRes)
	var rec tinoschema.Record
	if err := json.Unmarshal([]byte(recRes.Body), &rec); err != nil {
		t.Fatal(err)
	}
	groups, ok := rec.Data["option_groups"].AsRepeaterItems()
	if !ok || len(groups) != 3 {
		t.Fatalf("seeded BK-0142 option_groups = %s, want 3 items", rec.Data["option_groups"].Raw())
	}
	if string(groups[0]["code"].Raw()) != `"g_1"` || string(groups[0]["locked"].Raw()) != "true" || string(groups[0]["name"].Raw()) != `"Kích cỡ"` {
		t.Fatalf("seeded BK-0142 group[0] = %v, want locked g_1 Kích cỡ", groups[0])
	}
	g1Vals, ok := groups[0]["values"].AsRepeaterItems()
	if !ok || len(g1Vals) != 3 || string(g1Vals[0]["code"].Raw()) != `"v_1"` || string(g1Vals[0]["locked"].Raw()) != "true" || string(g1Vals[0]["label"].Raw()) != `"S (16 cm)"` {
		t.Fatalf("seeded BK-0142 g_1 values = %s, want 3 values starting with locked v_1 S (16 cm)", groups[0]["values"].Raw())
	}
	if string(groups[1]["code"].Raw()) != `"g_2"` || string(groups[1]["name"].Raw()) != `"Màu kem phủ"` || string(groups[1]["display"].Raw()) != `"swatch"` {
		t.Fatalf("seeded BK-0142 group[1] = %v, want g_2 Màu kem phủ swatch", groups[1])
	}
	if string(groups[2]["code"].Raw()) != `"g_3"` || string(groups[2]["name"].Raw()) != `"Màu sắc hộp"` || string(groups[2]["display"].Raw()) != `"dropdown"` {
		t.Fatalf("seeded BK-0142 group[2] = %v, want g_3 Màu sắc hộp dropdown", groups[2])
	}
	g3Vals, ok := groups[2]["values"].AsRepeaterItems()
	if !ok || len(g3Vals) != 3 || string(g3Vals[0]["code"].Raw()) != `"v_4"` || string(g3Vals[2]["code"].Raw()) != `"v_6"` {
		t.Fatalf("seeded BK-0142 g_3 values = %s, want v_4..v_6", groups[2]["values"].Raw())
	}

	loadSeededOptionGroups := func(sku string) []map[string]any {
		t.Helper()
		p, err := model.Query[models.Product]().WhereEq("sku", sku).First(c.Context())
		if err != nil {
			t.Fatalf("load seeded %s: %v", sku, err)
		}
		if p.OptionGroups == nil {
			return nil
		}
		var items []map[string]any
		if err := json.Unmarshal(p.OptionGroups.V, &items); err != nil {
			t.Fatalf("unmarshal %s option_groups: %v", sku, err)
		}
		return items
	}
	chocoGroups := loadSeededOptionGroups("BK-0023")
	if len(chocoGroups) != 2 || chocoGroups[0]["code"] != "g_1" || chocoGroups[0]["locked"] != true || chocoGroups[1]["code"] != "g_2" || chocoGroups[1]["display"] != "swatch" {
		t.Fatalf("seeded BK-0023 option_groups = %#v, want g_1 (locked) + g_2 (swatch)", chocoGroups)
	}
	giftGroups := loadSeededOptionGroups("QT-0035")
	if len(giftGroups) != 1 || giftGroups[0]["code"] != "g_1" || giftGroups[0]["locked"] != false || giftGroups[0]["name"] != "Màu sắc" || giftGroups[0]["display"] != "buttons" {
		t.Fatalf("seeded QT-0035 option_groups = %#v, want unlocked g_1 Màu sắc buttons", giftGroups)
	}
	if matchaGroups := loadSeededOptionGroups("BK-0036"); matchaGroups != nil {
		t.Fatalf("seeded BK-0036 option_groups = %#v, want nil", matchaGroups)
	}

	// 3. Removing locked group g_1 fails with 422; adding a new value to g_1 and a new group
	//    stamps incremental g_4 and global v_7 / v_8 across all groups (matching Rust).
	delLocked := as.PatchJSON("/admin/_records/products/"+cakeKey, map[string]any{
		"option_groups": []map[string]any{
			{"code": "g_2", "name": "Màu kem phủ", "display": "swatch", "swatch_note": "Màu thực phẩm tự nhiên"},
		},
	}).AssertStatus(422)
	if !strings.Contains(delLocked.Body, "Không xoá được «Kích cỡ» vì đã khoá.") {
		t.Fatalf("expected locked-group error message, got %s", delLocked.Body)
	}

	as.PatchJSON("/admin/_records/products/"+cakeKey, map[string]any{
		"option_groups": []map[string]any{
			{
				"code":    "g_1",
				"name":    "Kích cỡ",
				"display": "buttons",
				"values": []map[string]any{
					{"code": "v_1", "label": "S (16 cm)"},
					{"code": "v_2", "label": "M (20 cm)"},
					{"code": "v_3", "label": "L (24 cm)"},
					{"label": "XL (28 cm)"},
				},
			},
			{
				"code":        "g_2",
				"name":        "Màu kem phủ",
				"display":     "swatch",
				"swatch_note": "Màu thực phẩm tự nhiên — nhóm Kích cỡ đã có đơn hàng dùng nên được khoá.",
			},
			{
				"code":    "g_3",
				"name":    "Màu sắc hộp",
				"display": "dropdown",
				"values": []map[string]any{
					{"code": "v_4", "label": "Đỏ"},
					{"code": "v_5", "label": "Xanh rêu"},
					{"code": "v_6", "label": "Kem sữa"},
				},
			},
			{
				"name":    "Lời chúc",
				"display": "dropdown",
				"values": []map[string]any{
					{"label": "Chúc mừng sinh nhật"},
				},
			},
		},
	}).AssertOK()

	updatedRec := as.GetJSON("/admin/_records/products/" + cakeKey).AssertOK()
	var recAfter tinoschema.Record
	_ = json.Unmarshal([]byte(updatedRec.Body), &recAfter)
	groupsAfter, _ := recAfter.Data["option_groups"].AsRepeaterItems()
	if len(groupsAfter) != 4 {
		t.Fatalf("expected 4 groups after update, got %d", len(groupsAfter))
	}
	if string(groupsAfter[3]["code"].Raw()) != `"g_4"` {
		t.Fatalf("new group code = %s, want \"g_4\"", groupsAfter[3]["code"].Raw())
	}
	sizeVals, _ := groupsAfter[0]["values"].AsRepeaterItems()
	if len(sizeVals) != 4 || string(sizeVals[3]["code"].Raw()) != `"v_7"` {
		t.Fatalf("new size value code = %s, want \"v_7\"", groupsAfter[0]["values"].Raw())
	}
	wishVals, _ := groupsAfter[3]["values"].AsRepeaterItems()
	if len(wishVals) != 1 || string(wishVals[0]["code"].Raw()) != `"v_8"` {
		t.Fatalf("new group value code = %s, want \"v_8\"", groupsAfter[3]["values"].Raw())
	}

	// Creating a product with multiple new groups stamps g_1 / g_2 and global v_1 / v_2 / v_3.
	created := as.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh kem thử mã v18",
		"sku":         "BK-V18-01",
		"price":       380_000,
		"category_id": cake.CategoryID,
		"is_visible":  true,
		"option_groups": []map[string]any{
			{
				"code":    "client_fake",
				"locked":  true,
				"name":    "Kích cỡ",
				"display": "buttons",
				"values": []map[string]any{
					{"label": "S"},
					{"label": "M"},
				},
			},
			{
				"name":    "Hộp bánh",
				"display": "dropdown",
				"values": []map[string]any{
					{"label": "Đỏ"},
				},
			},
		},
	}).AssertStatus(201)
	var createdSaved tinoschema.Saved
	if err := json.Unmarshal([]byte(created.Body), &createdSaved); err != nil {
		t.Fatal(err)
	}
	createdRec := as.GetJSON("/admin/_records/products/" + createdSaved.Key).AssertOK()
	var createdData tinoschema.Record
	if err := json.Unmarshal([]byte(createdRec.Body), &createdData); err != nil {
		t.Fatal(err)
	}
	createdGroups, _ := createdData.Data["option_groups"].AsRepeaterItems()
	if len(createdGroups) != 2 || string(createdGroups[0]["code"].Raw()) != `"g_1"` || string(createdGroups[0]["locked"].Raw()) != "false" || string(createdGroups[1]["code"].Raw()) != `"g_2"` {
		t.Fatalf("created option_groups = %s, want g_1 (unlocked) and g_2", createdData.Data["option_groups"].Raw())
	}
	cVals0, _ := createdGroups[0]["values"].AsRepeaterItems()
	cVals1, _ := createdGroups[1]["values"].AsRepeaterItems()
	if len(cVals0) != 2 || string(cVals0[0]["code"].Raw()) != `"v_1"` || string(cVals0[1]["code"].Raw()) != `"v_2"` || len(cVals1) != 1 || string(cVals1[0]["code"].Raw()) != `"v_3"` {
		t.Fatalf("created option_groups values = %s, want global v_1, v_2, v_3", createdData.Data["option_groups"].Raw())
	}

	// 4. Form-level visible_when on hidden_reason:
	//    While is_visible=true, submitted hidden_reason is ignored; turning is_visible=false saves it.
	as.PatchJSON("/admin/_records/products/"+cakeKey, map[string]any{
		"is_visible":    true,
		"hidden_reason": "should-be-ignored",
	}).AssertOK()
	pVisible, _ := model.Find[models.Product](c.Context(), cake.ID)
	if pVisible.HiddenReason != nil {
		t.Fatalf("hidden_reason while visible must stay nil, got %q", *pVisible.HiddenReason)
	}
	as.PatchJSON("/admin/_records/products/"+cakeKey, map[string]any{
		"is_visible":    false,
		"hidden_reason": "Tạm hết dâu Đà Lạt",
	}).AssertOK()
	pHidden, _ := model.Find[models.Product](c.Context(), cake.ID)
	if pHidden.HiddenReason == nil || *pHidden.HiddenReason != "Tạm hết dâu Đà Lạt" {
		t.Fatalf("hidden_reason while hidden = %v, want \"Tạm hết dâu Đà Lạt\"", pHidden.HiddenReason)
	}

	// 5. Page header action draft-description returns fill_form.description without mutating DB.
	origDesc := ""
	if pHidden.Description != nil {
		origDesc = *pHidden.Description
	}
	actRes := as.PostJSON("/admin/_action/products/draft-description", map[string]any{
		"key": cakeKey,
	}).AssertOK()
	assertSchema(t, "ActionResult", actRes)
	var outcome tinoschema.ActionResult
	if err := json.Unmarshal([]byte(actRes.Body), &outcome); err != nil {
		t.Fatal(err)
	}
	descRaw := string(outcome.FillForm["description"].Raw())
	if !strings.Contains(descRaw, "Bánh kem dâu 20 cm") || !strings.Contains(descRaw, "Bánh kem") {
		t.Fatalf("fill_form.description = %s, want product name & category name", descRaw)
	}
	pAfterAction, _ := model.Find[models.Product](c.Context(), cake.ID)
	if pAfterAction.Description == nil || *pAfterAction.Description != origDesc {
		t.Fatalf("draft-description must not save to DB directly")
	}
}

func TestShopV18CategoriesAndRelationReorder(t *testing.T) {
	c := tests.New(t)
	c.Seed("database")
	boss := admin(c)
	as := c.ActingAs(&boss)

	// 1. Categories table is reorderable and initially ordered by position 1..6.
	catSchema := as.GetJSON("/admin/_schema?page=categories").AssertOK()
	assertSchema(t, "Page", catSchema)
	var pg tinoschema.Page
	_ = json.Unmarshal([]byte(catSchema.Body), &pg)
	if pg.Table == nil || !pg.Table.Reorderable {
		t.Fatalf("expected categories table.reorderable = true")
	}

	catRows := as.GetJSON("/admin/_rows/categories").AssertOK()
	var rows tinoschema.Rows
	_ = json.Unmarshal([]byte(catRows.Body), &rows)
	if len(rows.Data) != 6 {
		t.Fatalf("expected 6 categories, got %d", len(rows.Data))
	}
	keys := make([]string, len(rows.Data))
	for i, r := range rows.Data {
		keys[i] = r.Key
	}
	// Move last category to position 1.
	reordered := append([]string{keys[5]}, keys[:5]...)
	as.PostJSON("/admin/_records/categories/_reorder", map[string]any{"keys": reordered}).AssertStatus(204)

	catRowsAfter := as.GetJSON("/admin/_rows/categories").AssertOK()
	var rowsAfter tinoschema.Rows
	_ = json.Unmarshal([]byte(catRowsAfter.Body), &rowsAfter)
	gotKeys := make([]string, len(rowsAfter.Data))
	for i, r := range rowsAfter.Data {
		gotKeys[i] = r.Key
	}
	if !slices.Equal(gotKeys, reordered) {
		t.Fatalf("reordered categories = %v, want %v", gotKeys, reordered)
	}

	// 2. Category "theo-mua" -> has_many "products" is reorderable with visible products seeded first
	//    and BeforeReorder rejecting placing a hidden product (is_visible == false) before a visible one.
	seasonalCat, err := model.Query[models.Category]().WhereEq("slug", "theo-mua").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	seasonalKey := strconv.FormatInt(seasonalCat.ID, 10)
	relRowsRes := as.GetJSON("/admin/_relations/categories/" + seasonalKey + "/products/_rows").AssertOK()
	var relRows tinoschema.Rows
	_ = json.Unmarshal([]byte(relRowsRes.Body), &relRows)
	if len(relRows.Data) != 10 {
		t.Fatalf("expected 10 live products in theo-mua, got %d", len(relRows.Data))
	}
	prodKeys := make([]string, len(relRows.Data))
	firstHiddenIdx := -1
	for i, r := range relRows.Data {
		prodKeys[i] = r.Key
		vis := string(r.Values["is_visible"].Raw()) == "true"
		if !vis && firstHiddenIdx < 0 {
			firstHiddenIdx = i
		}
		if vis && firstHiddenIdx >= 0 {
			t.Fatalf("seeded visible product %s appeared after hidden product at index %d", r.Key, i)
		}
	}
	if firstHiddenIdx != 7 {
		t.Fatalf("expected 7 visible products before 3 hidden products in theo-mua, firstHiddenIdx=%d", firstHiddenIdx)
	}
	hiddenProds, err := model.Query[models.Product]().
		WhereEq("category_id", seasonalCat.ID).
		WhereEq("is_visible", false).
		WhereNull("deleted_at").
		Get(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	const wantHiddenReason = "Hết mùa bán hàng, tạm ẩn khỏi cửa hàng."
	for _, hp := range hiddenProds {
		if hp.HiddenReason == nil || *hp.HiddenReason != wantHiddenReason {
			t.Fatalf("seeded hidden product %s hidden_reason = %v, want %q", hp.SKU, hp.HiddenReason, wantHiddenReason)
		}
	}

	// Attempting to move hidden product before visible ones is blocked with 422 by BeforeReorder!
	badOrder := make([]string, 0, len(prodKeys))
	badOrder = append(badOrder, prodKeys[firstHiddenIdx])
	for i, k := range prodKeys {
		if i != firstHiddenIdx {
			badOrder = append(badOrder, k)
		}
	}
	badRes := as.PostJSON("/admin/_relations/categories/"+seasonalKey+"/products/_reorder", map[string]any{
		"keys": badOrder,
	}).AssertStatus(422)
	if !strings.Contains(badRes.Body, "Sản phẩm đang ẩn phải đứng sau sản phẩm đang hiện.") {
		t.Fatalf("expected Vietnamese hidden-after-visible message, got %s", badRes.Body)
	}

	// Swapping the first two visible products succeeds (204) and persists in _rows.
	goodOrder := slices.Clone(prodKeys)
	goodOrder[0], goodOrder[1] = goodOrder[1], goodOrder[0]
	as.PostJSON("/admin/_relations/categories/"+seasonalKey+"/products/_reorder", map[string]any{
		"keys": goodOrder,
	}).AssertStatus(204)

	relRowsAfterRes := as.GetJSON("/admin/_relations/categories/" + seasonalKey + "/products/_rows").AssertOK()
	var relRowsAfter tinoschema.Rows
	_ = json.Unmarshal([]byte(relRowsAfterRes.Body), &relRowsAfter)
	gotProdKeys := make([]string, len(relRowsAfter.Data))
	for i, r := range relRowsAfter.Data {
		gotProdKeys[i] = r.Key
	}
	if !slices.Equal(gotProdKeys, goodOrder) {
		t.Fatalf("reordered category products = %v, want %v", gotProdKeys, goodOrder)
	}
}
