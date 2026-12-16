package feature_test

// Shop integration tests covering Tinoleaf 0.2.3 / schema v1.9 features:
// 1. Dependent options (show_if_group, show_if_value) inside Products' option_groups Repeater,
//    POST _options filtering, seeded BK-0142 link to g_1 / v_2, and 422 save re-validation.
// 2. Order code TextColumn.URL pointing to /admin/orders/{id} (and plain text in CSV export).
// 3. Product view page TextEntry.URL(..).Download() pointing to /admin/_files/products/{id}/image_path.

import (
	json "encoding/json/v2"
	"fmt"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestShopV19ProductDependentOptions(t *testing.T) {
	c := tests.New(t)
	c.Seed("database")
	boss := admin(c)
	as := c.ActingAs(&boss)

	cake, err := model.Query[models.Product]().WhereEq("sku", "BK-0142").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	cakeKey := strconv.FormatInt(cake.ID, 10)

	// 1. Edit schema emits options_from_server and depends_on inside option_groups.
	editSchema := as.GetJSON("/admin/_schema?page=products/" + cakeKey + "/edit").AssertOK()
	assertSchema(t, "Page", editSchema)
	for _, want := range []string{
		`"name":"show_if_group"`,
		`"name":"show_if_value"`,
		`"options_from_server":true`,
		`"depends_on":["show_if_group"]`,
	} {
		if !strings.Contains(editSchema.Body, want) {
			t.Fatalf("products edit schema missing %s:\n%s", want, editSchema.Body)
		}
	}

	// 2. Seeded BK-0142 group[1] carries show_if_group: "g_1" and show_if_value: "v_2".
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
	if string(groups[1]["show_if_group"].Raw()) != `"g_1"` || string(groups[1]["show_if_value"].Raw()) != `"v_2"` {
		t.Fatalf("seeded BK-0142 group[1] = %v, want show_if_group=g_1 and show_if_value=v_2", groups[1])
	}

	formOptionGroups := []map[string]any{
		{
			"code":    "g_1",
			"name":    "Kích cỡ",
			"display": "buttons",
			"values": []map[string]any{
				{"code": "v_1", "label": "S (16 cm)"},
				{"code": "v_2", "label": "M (20 cm)"},
				{"code": "v_3", "label": "L (24 cm)"},
			},
		},
		{
			"code":          "g_2",
			"name":          "Màu kem phủ",
			"display":       "swatch",
			"show_if_group": "g_1",
			"show_if_value": "v_2",
			"swatch_note":   "Màu thực phẩm tự nhiên",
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
	}

	// 3. POST _options for show_if_group lists ONLY preceding groups.
	opt0 := as.PostJSON("/admin/_options/products/option_groups.show_if_group", map[string]any{
		"record":     cakeKey,
		"form":       map[string]any{"option_groups": formOptionGroups},
		"item":       formOptionGroups[0],
		"item_index": []int{0},
	}).AssertOK()
	assertSchema(t, "Options", opt0)
	var choices0 tinoschema.Options
	_ = json.Unmarshal([]byte(opt0.Body), &choices0)
	if len(choices0.Data) != 0 {
		t.Fatalf("item[0] show_if_group = %#v, want empty", choices0.Data)
	}

	opt1 := as.PostJSON("/admin/_options/products/option_groups.show_if_group", map[string]any{
		"record":     cakeKey,
		"form":       map[string]any{"option_groups": formOptionGroups},
		"item":       formOptionGroups[1],
		"item_index": []int{1},
		"q":          "kich co",
	}).AssertOK()
	assertSchema(t, "Options", opt1)
	var choices1 tinoschema.Options
	_ = json.Unmarshal([]byte(opt1.Body), &choices1)
	if len(choices1.Data) != 1 || choices1.Data[0].Value != "g_1" || choices1.Data[0].Label != "Kích cỡ" {
		t.Fatalf("item[1] show_if_group = %#v, want [g_1 Kích cỡ]", choices1.Data)
	}

	// 4. POST _options for show_if_value lists values of the selected preceding group.
	valOpt := as.PostJSON("/admin/_options/products/option_groups.show_if_value", map[string]any{
		"record":     cakeKey,
		"form":       map[string]any{"option_groups": formOptionGroups},
		"item":       formOptionGroups[1],
		"item_index": []int{1},
		"q":          "20 cm",
	}).AssertOK()
	assertSchema(t, "Options", valOpt)
	var valChoices tinoschema.Options
	_ = json.Unmarshal([]byte(valOpt.Body), &valChoices)
	if len(valChoices.Data) != 1 || valChoices.Data[0].Value != "v_2" {
		t.Fatalf("item[1] show_if_value q='20 cm' = %#v, want [v_2]", valChoices.Data)
	}

	// 5. Save re-validation rejects pointing to a later group or a value from another group (422).
	badGroup := as.PatchJSON("/admin/_records/products/"+cakeKey, map[string]any{
		"option_groups": []map[string]any{
			formOptionGroups[0],
			{
				"code":          "g_2",
				"name":          "Màu kem phủ",
				"display":       "swatch",
				"show_if_group": "g_3",
				"show_if_value": "v_4",
			},
			formOptionGroups[2],
		},
	}).AssertStatus(422)
	assertSchema(t, "ValidationError", badGroup)
	if !strings.Contains(badGroup.Body, `"option_groups.1.show_if_group"`) {
		t.Fatalf("expected error on option_groups.1.show_if_group, got:\n%s", badGroup.Body)
	}

	badValue := as.PatchJSON("/admin/_records/products/"+cakeKey, map[string]any{
		"option_groups": []map[string]any{
			formOptionGroups[0],
			{
				"code":          "g_2",
				"name":          "Màu kem phủ",
				"display":       "swatch",
				"show_if_group": "g_1",
				"show_if_value": "v_4",
			},
			formOptionGroups[2],
		},
	}).AssertStatus(422)
	assertSchema(t, "ValidationError", badValue)
	if !strings.Contains(badValue.Body, `"option_groups.1.show_if_value"`) {
		t.Fatalf("expected error on option_groups.1.show_if_value, got:\n%s", badValue.Body)
	}

	// 6. Valid dependent selection saves cleanly (200) and persists.
	as.PatchJSON("/admin/_records/products/"+cakeKey, map[string]any{
		"option_groups": []map[string]any{
			formOptionGroups[0],
			{
				"code":          "g_2",
				"name":          "Màu kem phủ",
				"display":       "swatch",
				"show_if_group": "g_1",
				"show_if_value": "v_3",
				"swatch_note":   "Màu thực phẩm tự nhiên",
			},
			formOptionGroups[2],
		},
	}).AssertOK()

	afterRes := as.GetJSON("/admin/_records/products/" + cakeKey).AssertOK()
	var afterRec tinoschema.Record
	_ = json.Unmarshal([]byte(afterRes.Body), &afterRec)
	afterGroups, _ := afterRec.Data["option_groups"].AsRepeaterItems()
	if string(afterGroups[1]["show_if_value"].Raw()) != `"v_3"` {
		t.Fatalf("saved show_if_value = %s, want \"v_3\"", afterGroups[1]["show_if_value"].Raw())
	}
}

func TestShopV19OrderCodeLinkAndProductDownloadEntry(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk("local"))
	c.Seed("database")
	boss := admin(c)
	as := c.ActingAs(&boss)

	// 1. Orders table schema emits link: "page" on code, _rows emits _urls.code, CSV stays plain text.
	ordersSchema := as.GetJSON("/admin/_schema?page=orders").AssertOK()
	assertSchema(t, "Page", ordersSchema)
	if !strings.Contains(ordersSchema.Body, `"name":"code"`) || !strings.Contains(ordersSchema.Body, `"link":"page"`) {
		t.Fatalf("orders table schema missing link:page on code:\n%s", ordersSchema.Body)
	}

	ordersRowsRes := as.GetJSON("/admin/_rows/orders?per_page=10").AssertOK()
	assertSchema(t, "Rows", ordersRowsRes)
	var orderRows tinoschema.Rows
	if err := json.Unmarshal([]byte(ordersRowsRes.Body), &orderRows); err != nil {
		t.Fatal(err)
	}
	if len(orderRows.Data) == 0 {
		t.Fatalf("expected seeded orders")
	}
	first := orderRows.Data[0]
	wantOrderURL := "/admin/orders/" + first.Key
	if first.URLs["code"] != wantOrderURL {
		t.Fatalf("order row _urls.code = %q, want %q", first.URLs["code"], wantOrderURL)
	}

	csvRes := as.Get("/admin/_export/orders").AssertOK()
	if strings.Contains(csvRes.Body, "/admin/orders/") {
		t.Fatalf("orders CSV export must not contain link URLs")
	}

	// 2. Product view page schema emits link: "download" on Tải ảnh gốc, _infolist emits _urls.image_path,
	//    and the URL serves the stored image file; a product without image omits _urls.
	cake, err := model.Query[models.Product]().WhereEq("sku", "BK-0142").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	cakeKey := strconv.FormatInt(cake.ID, 10)
	viewSchema := as.GetJSON("/admin/_schema?page=products/" + cakeKey).AssertOK()
	assertSchema(t, "Page", viewSchema)
	if !strings.Contains(viewSchema.Body, `"label":"Tải ảnh gốc"`) || !strings.Contains(viewSchema.Body, `"link":"download"`) {
		t.Fatalf("product view schema missing download entry:\n%s", viewSchema.Body)
	}

	infoRes := as.GetJSON("/admin/_infolist/products/" + cakeKey).AssertOK()
	assertSchema(t, "InfolistRecord", infoRes)
	var info tinoschema.InfolistRecord
	if err := json.Unmarshal([]byte(infoRes.Body), &info); err != nil {
		t.Fatal(err)
	}
	wantImgURL := fmt.Sprintf("/admin/_files/products/%s/image_path", cakeKey)
	if info.URLs["image_path"] != wantImgURL {
		t.Fatalf("BK-0142 infolist _urls.image_path = %q, want %q", info.URLs["image_path"], wantImgURL)
	}
	as.Get(wantImgURL).AssertOK().AssertHeader("Content-Type", "image/webp")

	noImg, err := model.Query[models.Product]().WhereEq("sku", "BK-0036").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	noImgInfo := as.GetJSON("/admin/_infolist/products/" + strconv.FormatInt(noImg.ID, 10)).AssertOK()
	assertSchema(t, "InfolistRecord", noImgInfo)
	if strings.Contains(noImgInfo.Body, `"_urls"`) {
		t.Fatalf("product without image must omit _urls, got:\n%s", noImgInfo.Body)
	}
}
