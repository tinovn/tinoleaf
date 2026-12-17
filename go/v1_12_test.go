package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

// v1.12 menu cluster tests: navigation placement and badge sum, Page.cluster on list/create/edit/view
// (and omitted outside cluster), HiddenInNavigation inside a cluster, cluster root _schema + HTML shell,
// access gating, and every boot check rule.

type v12NamedInput struct {
	Name string `json:"name"`
}

func v12AllowAll(context.Context, *User) error { return nil }
func v12AllowOwner(_ context.Context, u *User) error {
	return auth.Allow(u.Email == "owner@example.vn")
}
func v12AllowAdminOrOwner(_ context.Context, u *User) error {
	return auth.Allow(u.Email == "owner@example.vn" || u.Email == "manager@example.vn")
}

func v12CategoryResource(canViewAny auth.Ability[User], badge func(context.Context, *User) (int64, error)) *tinoleaf.Resource[Category, User] {
	return &tinoleaf.Resource[Category, User]{
		Slug:        "categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).
				ViewAction().EditAction().DeleteAction()
		},
		Form: func(c *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		Infolist: func(c *Category) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
		},
		Query:           func(context.Context, *User) *model.Builder[Category] { return model.Query[Category]() },
		CanViewAny:      canViewAny,
		CanView:         func(*Category) auth.Ability[User] { return canViewAny },
		CanCreate:       canViewAny,
		CanUpdate:       func(*Category) auth.Ability[User] { return canViewAny },
		CanDelete:       func(*Category) auth.Ability[User] { return canViewAny },
		NavigationBadge: badge,
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v12NamedInput) (*Category, error) {
			c := Category{Name: in.Name}
			return &c, model.Create(ctx, &c)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, c *Category, in v12NamedInput) error {
			c.Name = in.Name
			return nil
		}),
	}
}

func v12CakeResource(slug, plural string, canViewAny auth.Ability[User], hidden bool, badge func(context.Context, *User) (int64, error)) *tinoleaf.Resource[Cake, User] {
	return &tinoleaf.Resource[Cake, User]{
		Slug:               slug,
		Icon:               tinoschema.IconLayers,
		Label:              "bánh",
		PluralLabel:        plural,
		HiddenInNavigation: hidden,
		Table: func(c *Cake) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).ViewAction().EditAction()
		},
		Form: func(c *Cake) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		Infolist: func(c *Cake) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên"))
		},
		Query:           func(context.Context, *User) *model.Builder[Cake] { return model.Query[Cake]() },
		CanViewAny:      canViewAny,
		CanView:         func(*Cake) auth.Ability[User] { return canViewAny },
		CanCreate:       canViewAny,
		CanUpdate:       func(*Cake) auth.Ability[User] { return canViewAny },
		CanDelete:       func(*Cake) auth.Ability[User] { return canViewAny },
		NavigationBadge: badge,
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v12NamedInput) (*Cake, error) {
			m := Cake{Name: in.Name}
			return &m, model.Create(ctx, &m)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, m *Cake, in v12NamedInput) error {
			m.Name = in.Name
			return nil
		}),
	}
}

func v12ComboResource(slug, plural string, canViewAny auth.Ability[User], badge func(context.Context, *User) (int64, error)) *tinoleaf.Resource[Combo, User] {
	return &tinoleaf.Resource[Combo, User]{
		Slug:        slug,
		Icon:        tinoschema.IconUsers,
		Label:       "combo",
		PluralLabel: plural,
		Table: func(c *Combo) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên"))
		},
		Query:           func(context.Context, *User) *model.Builder[Combo] { return model.Query[Combo]() },
		CanViewAny:      canViewAny,
		CanView:         func(*Combo) auth.Ability[User] { return canViewAny },
		CanCreate:       canViewAny,
		CanUpdate:       func(*Combo) auth.Ability[User] { return canViewAny },
		CanDelete:       func(*Combo) auth.Ability[User] { return canViewAny },
		NavigationBadge: badge,
	}
}

func v12ProductResource(slug, plural string, canViewAny auth.Ability[User]) *tinoleaf.Resource[Product, User] {
	return &tinoleaf.Resource[Product, User]{
		Slug:        slug,
		Icon:        tinoschema.IconCube,
		Label:       "sản phẩm",
		PluralLabel: plural,
		Table: func(p *Product) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&p.Name).Label("Tên")).ViewAction().EditAction()
		},
		Form: func(p *Product) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required())
		},
		Infolist: func(p *Product) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Entry(tinoleaf.NewTextEntry(&p.Name).Label("Tên"))
		},
		Query:      func(context.Context, *User) *model.Builder[Product] { return model.Query[Product]() },
		CanViewAny: canViewAny,
		CanView:    func(*Product) auth.Ability[User] { return canViewAny },
		CanCreate:  canViewAny,
		CanUpdate:  func(*Product) auth.Ability[User] { return canViewAny },
		CanDelete:  func(*Product) auth.Ability[User] { return canViewAny },
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v12NamedInput) (*Product, error) {
			m := Product{Name: in.Name, SKU: "SKU-1", CategoryID: 1, Price: 10_000}
			return &m, model.Create(ctx, &m)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, m *Product, in v12NamedInput) error {
			m.Name = in.Name
			return nil
		}),
	}
}

func v12AlbumResource(slug, plural string, canViewAny auth.Ability[User], badge func(context.Context, *User) (int64, error)) *tinoleaf.Resource[Album, User] {
	return &tinoleaf.Resource[Album, User]{
		Slug:        slug,
		Icon:        tinoschema.IconSliders,
		Label:       "album",
		PluralLabel: plural,
		Table: func(a *Album) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&a.Title).Label("Tiêu đề"))
		},
		Query:           func(context.Context, *User) *model.Builder[Album] { return model.Query[Album]() },
		CanViewAny:      canViewAny,
		CanView:         func(*Album) auth.Ability[User] { return canViewAny },
		CanCreate:       canViewAny,
		CanUpdate:       func(*Album) auth.Ability[User] { return canViewAny },
		CanDelete:       func(*Album) auth.Ability[User] { return canViewAny },
		NavigationBadge: badge,
	}
}

func TestV112ClusterNavigationBadgesAndPages(t *testing.T) {
	var catBadgeCalls, hiddenBadgeCalls atomic.Int32
	panel := adminPanel().
		NavigationGroup("Hàng hoá").
		Resource(v12ProductResource("products", "Sản phẩm", v12AllowAll)).
		Cluster("cai-dat", "Cài đặt", tinoschema.IconGear).
		// Leading untitled resource before first ClusterSection.
		Resource(v12AlbumResource("general", "Chung", v12AllowAdminOrOwner, func(context.Context, *User) (int64, error) {
			return 2, nil
		})).
		ClusterSection("Phân loại").
		Resource(v12CategoryResource(v12AllowAdminOrOwner, func(context.Context, *User) (int64, error) {
			catBadgeCalls.Add(1)
			return 5, nil
		})).
		// Hidden resource inside the cluster: excluded from submenu and badge sum, yet its pages keep Page.cluster.
		Resource(v12CakeResource("hidden-in-cluster", "Ẩn trong cụm", v12AllowAdminOrOwner, true, func(context.Context, *User) (int64, error) {
			hiddenBadgeCalls.Add(1)
			return 99, nil
		})).
		ClusterSection("Cửa hàng").
		Resource(v12ComboResource("staff", "Nhân viên", v12AllowOwner, func(context.Context, *User) (int64, error) {
			return 3, nil
		})).
		NavigationGroup("Khác").
		Resource(&tinoleaf.Resource[Slice, User]{
			Slug:        "slices",
			Icon:        tinoschema.IconDoc,
			Label:       "miếng",
			PluralLabel: "Miếng bánh",
			Table:       func(s *Slice) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&s.Label)) },
			Query:       func(context.Context, *User) *model.Builder[Slice] { return model.Query[Slice]() },
			CanViewAny:  v12AllowAll,
			CanView:     func(*Slice) auth.Ability[User] { return v12AllowAll },
			CanCreate:   v12AllowAll,
			CanUpdate:   func(*Slice) auth.Ability[User] { return v12AllowAll },
			CanDelete:   func(*Slice) auth.Ability[User] { return v12AllowAll },
		})

	c := newApp(t, panel)
	owner := makeUser(t, c, "owner@example.vn", true, false)
	manager := makeUser(t, c, "manager@example.vn", true, false)
	viewer := makeUser(t, c, "viewer@example.vn", true, false)
	shopper := makeUser(t, c, "shopper@example.vn", false, false)

	cat := Category{Name: "Bánh kem"}
	if err := model.Create(c.Context(), &cat); err != nil {
		t.Fatal(err)
	}
	catID := strconv.FormatInt(cat.ID, 10)
	prod := Product{Name: "Bánh dâu", SKU: "BK-1", CategoryID: cat.ID, Price: 100_000, Visible: true}
	if err := model.Create(c.Context(), &prod); err != nil {
		t.Fatal(err)
	}
	prodID := strconv.FormatInt(prod.ID, 10)
	cake := Cake{Name: "Bánh ẩn"}
	if err := model.Create(c.Context(), &cake); err != nil {
		t.Fatal(err)
	}
	cakeID := strconv.FormatInt(cake.ID, 10)

	// 1. Owner dashboard navigation: cluster closes "Hàng hoá", stands in its own untitled NavGroup
	//    with aggregated badge 2 + 5 + 3 = 10, followed by "Khác"; cluster resources never appear directly.
	asOwner := c.ActingAs(owner)
	dash := pageOf(t, asOwner.Get("/admin/_schema?page=").AssertOK().Body)
	if dash.Cluster != nil {
		t.Fatalf("dashboard should omit cluster, got %+v", dash.Cluster)
	}
	navJSON, _ := json.Marshal(dash.Navigation)
	sameJSON(t, navJSON, []byte(`[
		{"items":[{"label":"Tổng quan","page":"","icon":"gauge"}]},
		{"label":"Hàng hoá","items":[{"label":"Sản phẩm","page":"products","icon":"cube"}]},
		{"items":[{"label":"Cài đặt","page":"cai-dat","icon":"gear","badge":10}]},
		{"label":"Khác","items":[{"label":"Miếng bánh","page":"slices","icon":"doc"}]}
	]`))
	if hiddenBadgeCalls.Load() != 0 {
		t.Fatalf("HiddenInNavigation resource badge called %d times, want 0", hiddenBadgeCalls.Load())
	}

	// 2. Owner on cluster root page: kind=cluster, title="Cài đặt", can all false, 3 sections (untitled + 2 titled).
	catBadgeCalls.Store(0)
	rootRes := asOwner.Get("/admin/_schema?page=cai-dat").AssertOK()
	root := pageOf(t, rootRes.Body)
	if root.Page.Kind != tinoschema.PageKindCluster || root.Page.Title != "Cài đặt" ||
		root.Page.Can != (tinoschema.Can{}) || root.Page.Resource != nil ||
		root.Table != nil || root.Form != nil || root.Infolist != nil {
		t.Fatalf("unexpected cluster root page: %+v", root)
	}
	wantOwnerCluster := []byte(`{
		"slug":"cai-dat",
		"label":"Cài đặt",
		"icon":"gear",
		"sections":[
			{"items":[{"label":"Chung","page":"general","icon":"sliders","badge":2}]},
			{"label":"Phân loại","items":[{"label":"Danh mục","page":"categories","icon":"tag","badge":5}]},
			{"label":"Cửa hàng","items":[{"label":"Nhân viên","page":"staff","icon":"users","badge":3}]}
		]
	}`)
	gotCluster, _ := json.Marshal(root.Cluster)
	sameJSON(t, gotCluster, wantOwnerCluster)
	if catBadgeCalls.Load() != 1 {
		t.Fatalf("NavigationBadge on cluster page evaluated %d times, want 1 (cached across cluster + navigation)", catBadgeCalls.Load())
	}

	// 3. Page.cluster present on list, create, edit, and view of a resource inside the cluster.
	for _, pageParam := range []string{
		"categories",
		"categories/create",
		"categories/" + catID + "/edit",
		"categories/" + catID,
	} {
		p := pageOf(t, asOwner.Get("/admin/_schema?page="+pageParam).AssertOK().Body)
		got, _ := json.Marshal(p.Cluster)
		sameJSON(t, got, wantOwnerCluster)
	}

	// 4. HiddenInNavigation resource inside the cluster keeps Page.cluster on its own pages,
	//    while staying excluded from cluster.sections items.
	for _, pageParam := range []string{
		"hidden-in-cluster",
		"hidden-in-cluster/create",
		"hidden-in-cluster/" + cakeID + "/edit",
		"hidden-in-cluster/" + cakeID,
	} {
		p := pageOf(t, asOwner.Get("/admin/_schema?page="+pageParam).AssertOK().Body)
		got, _ := json.Marshal(p.Cluster)
		sameJSON(t, got, wantOwnerCluster)
	}

	// 5. Resources outside the cluster omit Page.cluster on list, create, edit, and view.
	for _, pageParam := range []string{
		"products",
		"products/create",
		"products/" + prodID + "/edit",
		"products/" + prodID,
	} {
		res := asOwner.Get("/admin/_schema?page=" + pageParam).AssertOK()
		assertSchema(t, "Page", res.Body)
		if strings.Contains(res.Body, `"cluster"`) {
			t.Fatalf("non-cluster page %q should omit cluster: %s", pageParam, res.Body)
		}
	}

	// 6. Manager (cannot view "staff"): "Cửa hàng" section is dropped and cluster badge becomes 2 + 5 = 7.
	asManager := c.ActingAs(manager)
	mgrRoot := pageOf(t, asManager.Get("/admin/_schema?page=cai-dat").AssertOK().Body)
	mgrNav, _ := json.Marshal(mgrRoot.Navigation)
	sameJSON(t, mgrNav, []byte(`[
		{"items":[{"label":"Tổng quan","page":"","icon":"gauge"}]},
		{"label":"Hàng hoá","items":[{"label":"Sản phẩm","page":"products","icon":"cube"}]},
		{"items":[{"label":"Cài đặt","page":"cai-dat","icon":"gear","badge":7}]},
		{"label":"Khác","items":[{"label":"Miếng bánh","page":"slices","icon":"doc"}]}
	]`))
	mgrCluster, _ := json.Marshal(mgrRoot.Cluster)
	sameJSON(t, mgrCluster, []byte(`{
		"slug":"cai-dat",
		"label":"Cài đặt",
		"icon":"gear",
		"sections":[
			{"items":[{"label":"Chung","page":"general","icon":"sliders","badge":2}]},
			{"label":"Phân loại","items":[{"label":"Danh mục","page":"categories","icon":"tag","badge":5}]}
		]
	}`))

	// 7. Viewer (cannot view any resource in cluster): cluster disappears from navigation and root returns 404.
	asViewer := c.ActingAs(viewer)
	viewerDash := pageOf(t, asViewer.Get("/admin/_schema?page=").AssertOK().Body)
	viewerNav, _ := json.Marshal(viewerDash.Navigation)
	sameJSON(t, viewerNav, []byte(`[
		{"items":[{"label":"Tổng quan","page":"","icon":"gauge"}]},
		{"label":"Hàng hoá","items":[{"label":"Sản phẩm","page":"products","icon":"cube"}]},
		{"label":"Khác","items":[{"label":"Miếng bánh","page":"slices","icon":"doc"}]}
	]`))
	notFound := asViewer.Get("/admin/_schema?page=cai-dat").AssertNotFound()
	assertSchema(t, "Error", notFound.Body)

	// 8. Access gating on cluster root page: guest gets 401, non-panel shopper gets 403.
	c.GetJSON("/admin/_schema?page=cai-dat").AssertUnauthorized()
	c.ActingAs(shopper).GetJSON("/admin/_schema?page=cai-dat").AssertForbidden()

	// 9. Sub-paths under a cluster slug return 404.
	for _, bad := range []string{"cai-dat/create", "cai-dat/1", "cai-dat/1/edit"} {
		asOwner.Get("/admin/_schema?page=" + bad).AssertNotFound()
	}

	// 10. HTML shell route GET /admin/cai-dat returns 200 with Boot payload (SPA entry).
	shell := c.Get("/admin/cai-dat").AssertOK()
	bootRaw := extractBootJSON(t, shell.Body)
	assertSchema(t, "Boot", bootRaw)
}

func TestV112ClusterBadgeAbsentErrorAndNoIconAndAllHidden(t *testing.T) {
	// Tests:
	// - Cluster without icon omits "icon" in navigation and Page.cluster.
	// - Cluster whose visible resources have no badge or a failing badge omits "badge" without failing the page.
	// - Cluster where the only accessible resource is HiddenInNavigation omits Page.cluster (valid schema) and returns 404 at root.
	panel := adminPanel().
		Cluster("he-thong", "Hệ thống", "").
		Resource(v12CategoryResource(v12AllowAll, nil)).
		Resource(v12ComboResource("broken-badge", "Lỗi đếm", v12AllowAll, func(context.Context, *User) (int64, error) {
			return 0, errors.New("db hiccup")
		})).
		Cluster("chi-an", "Chỉ ẩn", tinoschema.IconLock).
		Resource(v12CakeResource("secret-tool", "Công cụ ẩn", v12AllowAll, true, nil))

	c := newApp(t, panel)
	boss := makeUser(t, c, "boss@example.vn", true, false)
	a := c.ActingAs(boss)

	// Cluster "he-thong": icon omitted, badge omitted (one nil, one erroring), "chi-an" hidden from navigation.
	rootRes := a.Get("/admin/_schema?page=he-thong").AssertOK()
	root := pageOf(t, rootRes.Body)
	navJSON, _ := json.Marshal(root.Navigation)
	sameJSON(t, navJSON, []byte(`[
		{"items":[{"label":"Tổng quan","page":"","icon":"gauge"}]},
		{"items":[{"label":"Hệ thống","page":"he-thong"}]}
	]`))
	clusterJSON, _ := json.Marshal(root.Cluster)
	sameJSON(t, clusterJSON, []byte(`{
		"slug":"he-thong",
		"label":"Hệ thống",
		"sections":[
			{"items":[
				{"label":"Danh mục","page":"categories","icon":"tag"},
				{"label":"Lỗi đếm","page":"broken-badge","icon":"users"}
			]}
		]
	}`))

	// Cluster "chi-an": all resources are HiddenInNavigation -> root returns 404,
	// and the hidden resource's own page omits Page.cluster so schema minItems: 1 holds.
	a.Get("/admin/_schema?page=chi-an").AssertNotFound()
	hiddenPageRes := a.Get("/admin/_schema?page=secret-tool").AssertOK()
	assertSchema(t, "Page", hiddenPageRes.Body)
	if strings.Contains(hiddenPageRes.Body, `"cluster"`) {
		t.Fatalf("all-hidden cluster resource page should omit cluster: %s", hiddenPageRes.Body)
	}
}

func TestV112ClusterBootChecks(t *testing.T) {
	cat := func(slug string) *tinoleaf.Resource[Category, User] {
		r := v12CategoryResource(v12AllowAll, nil)
		r.Slug = slug
		return r
	}
	prod := func(slug string) *tinoleaf.Resource[Product, User] {
		return v12ProductResource(slug, "Sản phẩm", v12AllowAll)
	}
	base := func() *tinoleaf.Panel[User] {
		return tinoleaf.NewPanel[User]("admin").Access(viewPanel)
	}

	cases := []struct {
		name  string
		panel *tinoleaf.Panel[User]
		want  string
	}{
		{
			name:  "empty cluster slug",
			panel: base().Cluster("", "Cài đặt", tinoschema.IconGear).Resource(cat("categories")),
			want:  "cluster slug `` must use lowercase letters, digits and `-`",
		},
		{
			name:  "uppercase cluster slug",
			panel: base().Cluster("CaiDat", "Cài đặt", tinoschema.IconGear).Resource(cat("categories")),
			want:  "cluster slug `CaiDat` must use lowercase letters, digits and `-`",
		},
		{
			name:  "leading hyphen cluster slug",
			panel: base().Cluster("-cai-dat", "Cài đặt", tinoschema.IconGear).Resource(cat("categories")),
			want:  "cluster slug `-cai-dat` must use lowercase letters, digits and `-`",
		},
		{
			name:  "too long cluster slug",
			panel: base().Cluster(strings.Repeat("a", 65), "Cài đặt", tinoschema.IconGear).Resource(cat("categories")),
			want:  "must use lowercase letters, digits and `-`",
		},
		{
			name:  "reserved cluster slug profile even without Profile()",
			panel: base().Cluster("profile", "Hồ sơ", tinoschema.IconUser).Resource(cat("categories")),
			want:  "cluster slug `profile` is a reserved panel page",
		},
		{
			name:  "reserved cluster slug login",
			panel: base().Cluster("login", "Đăng nhập", tinoschema.IconLock).Resource(cat("categories")),
			want:  "cluster slug `login` is a reserved panel page",
		},
		{
			name:  "reserved cluster slug logout",
			panel: base().Cluster("logout", "Đăng xuất", tinoschema.IconLock).Resource(cat("categories")),
			want:  "cluster slug `logout` is a reserved panel page",
		},
		{
			name:  "reserved underscore prefix cluster slug",
			panel: base().Cluster("_settings", "Cài đặt", tinoschema.IconGear).Resource(cat("categories")),
			want:  "cluster slug `_settings` is reserved",
		},
		{
			name:  "cluster slug collides with resource before it",
			panel: base().Resource(prod("cai-dat")).Cluster("cai-dat", "Cài đặt", tinoschema.IconGear).Resource(cat("categories")),
			want:  "cluster slug `cai-dat` collides with resource `cai-dat`",
		},
		{
			name:  "cluster slug collides with resource inside it",
			panel: base().Cluster("categories", "Danh mục", tinoschema.IconTag).Resource(cat("categories")),
			want:  "cluster slug `categories` collides with resource `categories`",
		},
		{
			name: "duplicate cluster slug",
			panel: base().
				Cluster("cai-dat", "Cài đặt 1", tinoschema.IconGear).Resource(cat("categories")).
				Cluster("cai-dat", "Cài đặt 2", tinoschema.IconGear).Resource(prod("products")),
			want: "two clusters use the slug `cai-dat`",
		},
		{
			name:  "empty cluster at end of panel",
			panel: base().Cluster("cai-dat", "Cài đặt", tinoschema.IconGear),
			want:  "cluster `cai-dat` has no resource",
		},
		{
			name:  "empty cluster closed by NavigationGroup",
			panel: base().Cluster("cai-dat", "Cài đặt", tinoschema.IconGear).NavigationGroup("Hàng hoá").Resource(cat("categories")),
			want:  "cluster `cai-dat` has no resource",
		},
		{
			name:  "empty cluster closed by another Cluster",
			panel: base().Cluster("mot", "Một", tinoschema.IconGear).Cluster("hai", "Hai", tinoschema.IconGear).Resource(cat("categories")),
			want:  "cluster `mot` has no resource",
		},
		{
			name:  "empty cluster with section only",
			panel: base().Cluster("cai-dat", "Cài đặt", tinoschema.IconGear).ClusterSection("Trống"),
			want:  "cluster `cai-dat` has no resource",
		},
		{
			name:  "ClusterSection at start of panel",
			panel: base().ClusterSection("Mồ côi").Resource(cat("categories")),
			want:  `ClusterSection("Mồ côi") called outside a cluster`,
		},
		{
			name:  "ClusterSection after NavigationGroup",
			panel: base().NavigationGroup("Hàng hoá").ClusterSection("Lạc").Resource(cat("categories")),
			want:  `ClusterSection("Lạc") called outside a cluster`,
		},
		{
			name: "ClusterSection after NavigationGroup closed a cluster",
			panel: base().
				Cluster("cai-dat", "Cài đặt", tinoschema.IconGear).Resource(cat("categories")).
				NavigationGroup("Hàng hoá").
				ClusterSection("Lạc").Resource(prod("products")),
			want: `ClusterSection("Lạc") called outside a cluster`,
		},
		{
			name:  "empty cluster label",
			panel: base().Cluster("cai-dat", "   ", tinoschema.IconGear).Resource(cat("categories")),
			want:  "cluster `cai-dat` label cannot be empty",
		},
		{
			name:  "empty cluster section label",
			panel: base().Cluster("cai-dat", "Cài đặt", tinoschema.IconGear).ClusterSection(" \t ").Resource(cat("categories")),
			want:  "cluster `cai-dat` section label cannot be empty",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := laravel.New(laravel.Options{
				Config:   laraveltest.Config(),
				Env:      config.NewEnv(nil),
				Packages: []laravel.Package{tinoleaf.New(tc.panel)},
			})
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}
}
