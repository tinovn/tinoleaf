package feature_test

// Shop integration tests covering Tinoleaf 0.2.7 / schema v1.12 menu clusters:
// - Admin panel moves Categories ("Hàng hoá") and Staff ("Cửa hàng") under the "cai-dat" ("Cài đặt", gear) cluster,
//   closing "Hàng hoá" into its own untitled NavGroup in navigation while keeping Tags hidden in navigation.
// - Owner sees both cluster sections; non-owner admin sees only "Hàng hoá" (empty "Cửa hàng" dropped).
// - Cluster root page (_schema?page=cai-dat) returns kind="cluster", HTML shell (/admin/cai-dat) returns 200,
//   and panel access gates return 401/403.

import (
	json "encoding/json/v2"
	"html"
	"reflect"
	"strconv"
	"strings"
	"testing"

	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
	"github.com/tinovn/tinoleaf/go/internal/schematest"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestShopV112SettingsClusterOwnerAndManager(t *testing.T) {
	c := tests.New(t)
	owner := staffMember(c, "owner")
	boss := admin(c)
	user := shopper(c)

	cakes := category(t, c, "Bánh kem", "banh-kem")
	cakesID := strconv.FormatInt(cakes.ID, 10)
	_ = product(t, c, cakes, "Bánh kem dâu", "BK-1201", 390_000, 10)

	// 1. Owner: navigation places Cài đặt in its own untitled NavGroup after Hàng hoá;
	//    categories, tags, and staff do not appear directly in top-level navigation.
	asOwner := c.ActingAs(&owner)
	rootRes := asOwner.GetJSON("/admin/_schema?page=cai-dat").AssertOK()
	assertSchema(t, "Page", rootRes)
	assertSecurityHeaders(t, rootRes)

	var root tinoschema.Page
	if err := json.Unmarshal([]byte(rootRes.Body), &root); err != nil {
		t.Fatal(err)
	}
	if root.Page.Kind != tinoschema.PageKindCluster || root.Page.Title != "Cài đặt" ||
		root.Page.Can != (tinoschema.Can{}) || root.Page.Resource != nil ||
		root.Table != nil || root.Form != nil || root.Infolist != nil {
		t.Fatalf("unexpected cai-dat root page: %+v", root.Page)
	}

	zero := 0
	wantNav := []tinoschema.NavGroup{
		{Items: []tinoschema.NavItem{{Label: "Tổng quan", Page: "", Icon: tinoschema.IconGauge}}},
		{Label: "Bán hàng", Items: []tinoschema.NavItem{
			{Label: "Đơn hàng", Page: "orders", Icon: tinoschema.IconClipboard, Badge: &zero},
			{Label: "Khách hàng", Page: "customers", Icon: tinoschema.IconUsers},
			{Label: "Vận hành ca", Page: "shift-ops", Icon: tinoschema.IconActivity},
		}},
		{Label: "Hàng hoá", Items: []tinoschema.NavItem{
			{Label: "Sản phẩm", Page: "products", Icon: tinoschema.IconCube},
		}},
		{Items: []tinoschema.NavItem{
			{Label: "Cài đặt", Page: "cai-dat", Icon: tinoschema.IconGear},
		}},
	}
	if !reflect.DeepEqual(root.Navigation, wantNav) {
		t.Fatalf("owner navigation mismatch\ngot:  %+v\nwant: %+v", root.Navigation, wantNav)
	}

	wantOwnerCluster := &tinoschema.ClusterNav{
		Slug:  "cai-dat",
		Label: "Cài đặt",
		Icon:  tinoschema.IconGear,
		Sections: []tinoschema.ClusterSection{
			{Label: "Hàng hoá", Items: []tinoschema.NavItem{
				{Label: "Danh mục", Page: "categories", Icon: tinoschema.IconTag},
			}},
			{Label: "Cửa hàng", Items: []tinoschema.NavItem{
				{Label: "Nhân viên", Page: "staff", Icon: tinoschema.IconUsers},
			}},
		},
	}
	if !reflect.DeepEqual(root.Cluster, wantOwnerCluster) {
		t.Fatalf("owner cluster mismatch\ngot:  %+v\nwant: %+v", root.Cluster, wantOwnerCluster)
	}

	// 2. Every page of resources inside cai-dat carries Page.cluster; resources outside omit it.
	for _, pageParam := range []string{"categories", "categories/create", "categories/" + cakesID + "/edit", "staff"} {
		res := asOwner.GetJSON("/admin/_schema?page=" + pageParam).AssertOK()
		assertSchema(t, "Page", res)
		var p tinoschema.Page
		if err := json.Unmarshal([]byte(res.Body), &p); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(p.Cluster, wantOwnerCluster) {
			t.Fatalf("page %q cluster mismatch\ngot:  %+v\nwant: %+v", pageParam, p.Cluster, wantOwnerCluster)
		}
	}
	for _, pageParam := range []string{"", "products", "tags"} {
		res := asOwner.GetJSON("/admin/_schema?page=" + pageParam).AssertOK()
		assertSchema(t, "Page", res)
		if strings.Contains(res.Body, `"cluster"`) {
			t.Fatalf("non-cluster page %q should omit cluster:\n%s", pageParam, res.Body)
		}
	}

	// 3. Non-owner admin sees only the "Hàng hoá" section (Categories); empty "Cửa hàng" section is dropped.
	asBoss := c.ActingAs(&boss)
	wantBossCluster := &tinoschema.ClusterNav{
		Slug:  "cai-dat",
		Label: "Cài đặt",
		Icon:  tinoschema.IconGear,
		Sections: []tinoschema.ClusterSection{
			{Label: "Hàng hoá", Items: []tinoschema.NavItem{
				{Label: "Danh mục", Page: "categories", Icon: tinoschema.IconTag},
			}},
		},
	}
	for _, pageParam := range []string{"cai-dat", "categories"} {
		res := asBoss.GetJSON("/admin/_schema?page=" + pageParam).AssertOK()
		assertSchema(t, "Page", res)
		var p tinoschema.Page
		if err := json.Unmarshal([]byte(res.Body), &p); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(p.Cluster, wantBossCluster) {
			t.Fatalf("boss page %q cluster mismatch\ngot:  %+v\nwant: %+v", pageParam, p.Cluster, wantBossCluster)
		}
	}
	asBoss.GetJSON("/admin/_schema?page=staff").AssertForbidden()

	// 4. Access gating on _schema?page=cai-dat and SPA HTML shell at /admin/cai-dat.
	c.GetJSON("/admin/_schema?page=cai-dat").AssertUnauthorized()
	c.ActingAs(&user).GetJSON("/admin/_schema?page=cai-dat").AssertForbidden()

	shell := c.Get("/admin/cai-dat").AssertOK()
	assertSecurityHeaders(t, shell)
	match := shopBootAttr.FindStringSubmatch(shell.Body)
	if len(match) != 2 {
		t.Fatalf("/admin/cai-dat shell missing data-boot:\n%s", shell.Body)
	}
	schematest.Assert(t, "Boot", []byte(html.UnescapeString(match[1])))
}
