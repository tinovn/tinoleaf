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

	// 2. Seeded BK-0142 record returns 2 option_groups with locked group & value.
	recRes := as.GetJSON("/admin/_records/products/" + cakeKey).AssertOK()
	assertSchema(t, "Record", recRes)
	var rec tinoschema.Record
	if err := json.Unmarshal([]byte(recRes.Body), &rec); err != nil {
		t.Fatal(err)
	}
	groups, ok := rec.Data["option_groups"].AsRepeaterItems()
	if !ok || len(groups) != 2 {
		t.Fatalf("seeded BK-0142 option_groups = %s, want 2 items", rec.Data["option_groups"].Raw())
	}
	if string(groups[0]["locked"].Raw()) != "true" {
		t.Fatalf("seeded first group must be locked, got %s", groups[0]["locked"].Raw())
	}

	// 3. Removing locked group fails with 422; adding a new group & value stamps incremental g_1 / v_1 codes.
	as.PatchJSON("/admin/_records/products/"+cakeKey, map[string]any{
		"option_groups": []map[string]any{
			{"code": "color", "name": "Màu sắc", "display": "swatch", "swatch_note": "Đỏ"},
		},
	}).AssertStatus(422)

	as.PatchJSON("/admin/_records/products/"+cakeKey, map[string]any{
		"option_groups": []map[string]any{
			{
				"code":    "size",
				"name":    "Kích cỡ",
				"display": "buttons",
				"values": []map[string]any{
					{"code": "20cm", "label": "20 cm (đã có đơn hàng dùng)"},
					{"code": "24cm", "label": "24 cm (gia đình)"},
					{"label": "28 cm (tiệc lớn)"},
				},
			},
			{
				"code":        "color",
				"name":        "Màu sắc",
				"display":     "swatch",
				"swatch_note": "Đỏ dâu tây, Xanh rêu lá dứa",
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
	if len(groupsAfter) != 3 {
		t.Fatalf("expected 3 groups after update, got %d", len(groupsAfter))
	}
	if string(groupsAfter[2]["code"].Raw()) != `"g_1"` {
		t.Fatalf("new group code = %s, want \"g_1\"", groupsAfter[2]["code"].Raw())
	}
	sizeVals, _ := groupsAfter[0]["values"].AsRepeaterItems()
	if len(sizeVals) != 3 || string(sizeVals[2]["code"].Raw()) != `"v_1"` {
		t.Fatalf("new size value code = %s, want \"v_1\"", groupsAfter[0]["values"].Raw())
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
