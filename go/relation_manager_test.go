package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/internal/schematest"
	"github.com/tinovn/tinoleaf/go/schema"
)

type relCustomer struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

type relOrder struct {
	ID         int64     `json:"id"`
	CustomerID int64     `json:"customer_id"`
	Code       string    `json:"code"`
	Total      int64     `json:"total"`
	Status     string    `json:"status"`
	PlacedAt   time.Time `json:"placed_at"`
}

type relProduct struct {
	ID   int64    `json:"id"`
	Name string   `json:"name"`
	SKU  string   `json:"sku"`
	Tags []relTag `json:"tags,omitzero" model:"belongs_to_many"`
}

type relTag struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Slug string `json:"slug"`
}

func relOrderResource() *Resource[relOrder, checkUser] {
	return &Resource[relOrder, checkUser]{
		Slug:        "orders",
		Icon:        schema.IconClipboard,
		Label:       "đơn hàng",
		PluralLabel: "Đơn hàng",
		Table: func(o *relOrder) *Table {
			return NewTable().
				Column(NewTextColumn(&o.Code).Label("Mã đơn").Mono().Searchable().Sortable()).
				Column(NewMoneyColumn(&o.Total).Label("Tổng").Sortable())
		},
		Query: func(context.Context, *checkUser) *model.Builder[relOrder] {
			return model.Query[relOrder]()
		},
		CanViewAny: allow,
		CanView:    allowRecord[relOrder],
		CanCreate:  allow,
		CanUpdate:  allowRecord[relOrder],
		CanDelete:  allowRecord[relOrder],
	}
}

func relTagResource() *Resource[relTag, checkUser] {
	return &Resource[relTag, checkUser]{
		Slug:        "tags",
		Icon:        schema.IconTag,
		Label:       "nhãn",
		PluralLabel: "Nhãn",
		Table: func(t *relTag) *Table {
			return NewTable().
				Column(NewTextColumn(&t.Name).Label("Tên nhãn").Searchable().Sortable()).
				Column(NewTextColumn(&t.Slug).Label("Định danh").Mono()).
				DefaultSort(&t.Name, Asc).
				EmptyState("Chưa gắn nhãn nào", "Bấm Thêm nhãn để gắn nhãn cho sản phẩm này.")
		},
		Query: func(context.Context, *checkUser) *model.Builder[relTag] {
			return model.Query[relTag]()
		},
		CanViewAny: allow,
		CanView:    allowRecord[relTag],
		CanCreate:  allow,
		CanUpdate:  allowRecord[relTag],
		CanDelete:  allowRecord[relTag],
	}
}

func relCustomerResource(relations ...RelationOf[relCustomer, checkUser]) *Resource[relCustomer, checkUser] {
	return &Resource[relCustomer, checkUser]{
		Slug:        "customers",
		Icon:        schema.IconUsers,
		Label:       "khách hàng",
		PluralLabel: "Khách hàng",
		Table: func(c *relCustomer) *Table {
			return NewTable().Column(NewTextColumn(&c.Name).Label("Họ và tên"))
		},
		Query: func(context.Context, *checkUser) *model.Builder[relCustomer] {
			return model.Query[relCustomer]()
		},
		CanViewAny: allow,
		CanView:    allowRecord[relCustomer],
		CanCreate:  allow,
		CanUpdate:  allowRecord[relCustomer],
		CanDelete:  allowRecord[relCustomer],
		Relations:  relations,
	}
}

func relProductResource(relations ...RelationOf[relProduct, checkUser]) *Resource[relProduct, checkUser] {
	return &Resource[relProduct, checkUser]{
		Slug:        "products",
		Icon:        schema.IconCube,
		Label:       "sản phẩm",
		PluralLabel: "Sản phẩm",
		Table: func(p *relProduct) *Table {
			return NewTable().Column(NewTextColumn(&p.Name).Label("Tên sản phẩm"))
		},
		Query: func(context.Context, *checkUser) *model.Builder[relProduct] {
			return model.Query[relProduct]()
		},
		CanViewAny: allow,
		CanView:    allowRecord[relProduct],
		CanCreate:  allow,
		CanUpdate:  allowRecord[relProduct],
		CanDelete:  allowRecord[relProduct],
		Relations:  relations,
	}
}

func TestHasManyRelationSchemaMatchesCustomerFixture(t *testing.T) {
	orders := relOrderResource()
	customers := relCustomerResource(
		NewHasMany[relCustomer, relOrder, checkUser]("orders", orders, func(o *relOrder) any { return &o.CustomerID }).
			Title("Đơn hàng của khách").
			Icon(schema.IconClipboard).
			Table(func(o *relOrder) *Table {
				return NewTable().
					Column(NewTextColumn(&o.Code).Label("Mã đơn").Mono().Searchable().Sortable()).
					Column(NewMoneyColumn(&o.Total).Label("Tổng").Sortable()).
					Column(
						NewBadgeColumn(&o.Status).
							Label("Trạng thái").
							Option("new", "Chờ xử lý", schema.ColorWarning).
							Option("paid", "Đã thanh toán", schema.ColorSuccess).
							Option("cancel", "Đã huỷ", schema.ColorDanger),
					).
					Column(NewDateColumn(&o.PlacedAt).Label("Đặt lúc").Sortable()).
					ViewAction().
					EditAction().
					DeleteAction().
					DefaultSort(&o.PlacedAt, Desc)
			}).
			Form(func(o *relOrder) *Form {
				return NewForm().
					Columns(2).
					Section(
						NewSection("Thông tin đơn hàng").
							Field(NewTextInput(&o.Code).Label("Mã đơn").Required().Mono()).
							Field(NewMoneyInput(&o.Total).Label("Tổng").Required()),
					)
			}),
	)

	rts, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).
		Resource(customers).
		Resource(orders).
		check()
	if err != nil {
		t.Fatalf("panel.check() error = %v", err)
	}
	rels := rts[0].meta().relations
	if len(rels) != 1 {
		t.Fatalf("len(relations) = %d, want 1", len(rels))
	}
	rel := rels[0]
	if rel.foreignKey == nil || rel.foreignKey.Name != "customer_id" {
		t.Fatalf("foreignKey = %+v, want customer_id", rel.foreignKey)
	}
	if rel.allowOnView {
		t.Fatalf("allowOnView = true, want false by default")
	}

	got := rel.schema(schema.RelationCan{Create: true})
	raw, err := json.Marshal(got)
	if err != nil {
		t.Fatalf("marshal RelationManager: %v", err)
	}
	schematest.Assert(t, "RelationManager", raw)

	fixtureBytes, err := os.ReadFile(filepath.Join("..", "schema", "v1", "fixtures", "page.shop-customer-relations.json"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	var page schema.Page
	if err := json.Unmarshal(fixtureBytes, &page); err != nil {
		t.Fatalf("unmarshal fixture: %v", err)
	}
	wantRaw, err := json.Marshal(page.Relations[0])
	if err != nil {
		t.Fatalf("marshal fixture relation: %v", err)
	}
	if string(raw) != string(wantRaw) {
		t.Fatalf("schema mismatch:\ngot:  %s\nwant: %s", raw, wantRaw)
	}
}

func TestBelongsToManyRelationSchemaMatchesProductTagsFixture(t *testing.T) {
	tags := relTagResource()
	products := relProductResource(
		NewBelongsToMany[relProduct, relTag, checkUser]("tags", "tags", tags, func(tg *relTag) *string { return &tg.Name }).
			Title("Nhãn sản phẩm").
			AllowOnView(),
	)

	rts, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).
		Resource(products).
		Resource(tags).
		check()
	if err != nil {
		t.Fatalf("panel.check() error = %v", err)
	}
	rels := rts[0].meta().relations
	if len(rels) != 1 {
		t.Fatalf("len(relations) = %d, want 1", len(rels))
	}
	rel := rels[0]
	if rel.relationName != "tags" {
		t.Fatalf("relationName = %q, want tags", rel.relationName)
	}
	if rel.titleColumn == nil || rel.titleColumn.Name != "name" {
		t.Fatalf("titleColumn = %+v, want name", rel.titleColumn)
	}
	if !rel.allowOnView {
		t.Fatalf("allowOnView = false, want true")
	}

	got := rel.schema(schema.RelationCan{Attach: true, Detach: true})
	raw, err := json.Marshal(got)
	if err != nil {
		t.Fatalf("marshal RelationManager: %v", err)
	}
	schematest.Assert(t, "RelationManager", raw)

	fixtureBytes, err := os.ReadFile(filepath.Join("..", "schema", "v1", "fixtures", "page.shop-product-tags.json"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	var page schema.Page
	if err := json.Unmarshal(fixtureBytes, &page); err != nil {
		t.Fatalf("unmarshal fixture: %v", err)
	}
	wantRaw, err := json.Marshal(page.Relations[0])
	if err != nil {
		t.Fatalf("marshal fixture relation: %v", err)
	}
	if string(raw) != string(wantRaw) {
		t.Fatalf("schema mismatch:\ngot:  %s\nwant: %s", raw, wantRaw)
	}
}

func TestRelationDefaultsInheritChildResource(t *testing.T) {
	orders := relOrderResource()
	customers := relCustomerResource(
		NewHasMany[relCustomer, relOrder, checkUser]("orders", orders, func(o *relOrder) any { return &o.CustomerID }),
	)

	rts, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).
		Resource(customers).
		Resource(orders).
		check()
	if err != nil {
		t.Fatalf("panel.check() error = %v", err)
	}
	s := rts[0].meta().relations[0].schema(schema.RelationCan{})
	if s.Title != "Đơn hàng" {
		t.Fatalf("default Title = %q, want Đơn hàng", s.Title)
	}
	if s.Icon != schema.IconClipboard {
		t.Fatalf("default Icon = %q, want clipboard", s.Icon)
	}
	if s.Form != nil {
		t.Fatalf("default Form = %+v, want nil", s.Form)
	}
	if len(s.Table.Columns) != 2 {
		t.Fatalf("default Table columns = %d, want 2", len(s.Table.Columns))
	}
}

func TestPanelCheckRejectsInvalidRelationManagers(t *testing.T) {
	orders := relOrderResource()
	tags := relTagResource()

	t.Run("unregistered child resource", func(t *testing.T) {
		customers := relCustomerResource(
			NewHasMany[relCustomer, relOrder, checkUser]("orders", orders, func(o *relOrder) any { return &o.CustomerID }),
		)
		_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(customers).check()
		if err == nil {
			t.Fatal("expected error for unregistered child resource")
		}
		if !strings.Contains(err.Error(), "not registered") || !strings.Contains(err.Error(), ".Resource(..)") {
			t.Fatalf("error %q should mention unregistered resource and .Resource(..) fix", err.Error())
		}
	})

	t.Run("invalid slug name", func(t *testing.T) {
		customers := relCustomerResource(
			NewHasMany[relCustomer, relOrder, checkUser]("Customer_Orders", orders, func(o *relOrder) any { return &o.CustomerID }),
		)
		_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(customers).Resource(orders).check()
		if err == nil {
			t.Fatal("expected error for invalid relation slug")
		}
		if !strings.Contains(err.Error(), "slug") || !strings.Contains(err.Error(), "Rename") {
			t.Fatalf("error %q should mention slug and fix guidance", err.Error())
		}
	})

	t.Run("duplicate relation name on parent", func(t *testing.T) {
		customers := relCustomerResource(
			NewHasMany[relCustomer, relOrder, checkUser]("orders", orders, func(o *relOrder) any { return &o.CustomerID }),
			NewHasMany[relCustomer, relOrder, checkUser]("orders", orders, func(o *relOrder) any { return &o.CustomerID }),
		)
		_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(customers).Resource(orders).check()
		if err == nil {
			t.Fatal("expected error for duplicate relation name")
		}
		if !strings.Contains(err.Error(), "two relation managers") || !strings.Contains(err.Error(), "unique") {
			t.Fatalf("error %q should mention duplicate name and unique fix", err.Error())
		}
	})

	t.Run("has_many form includes parent foreign key", func(t *testing.T) {
		customers := relCustomerResource(
			NewHasMany[relCustomer, relOrder, checkUser]("orders", orders, func(o *relOrder) any { return &o.CustomerID }).
				Form(func(o *relOrder) *Form {
					return NewForm().
						Field(NewTextInput(&o.Code).Required()).
						Field(NewNumberInput(&o.CustomerID).Label("Khách hàng"))
				}),
		)
		_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(customers).Resource(orders).check()
		if err == nil {
			t.Fatal("expected error when has_many form contains parent foreign key")
		}
		if !strings.Contains(err.Error(), "customer_id") || !strings.Contains(err.Error(), "Remove") {
			t.Fatalf("error %q should mention customer_id and Remove fix", err.Error())
		}
	})

	t.Run("empty title rejected", func(t *testing.T) {
		customers := relCustomerResource(
			NewHasMany[relCustomer, relOrder, checkUser]("orders", orders, func(o *relOrder) any { return &o.CustomerID }).
				Title("   "),
		)
		_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(customers).Resource(orders).check()
		if err == nil {
			t.Fatal("expected error for empty relation title")
		}
		if !strings.Contains(err.Error(), "title") || !strings.Contains(err.Error(), ".Title(..)") {
			t.Fatalf("error %q should mention title and .Title(..) fix", err.Error())
		}
	})

	t.Run("belongs_to_many empty pivot relation rejected", func(t *testing.T) {
		products := relProductResource(
			NewBelongsToMany[relProduct, relTag, checkUser]("tags", " ", tags, func(tg *relTag) *string { return &tg.Name }),
		)
		_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(products).Resource(tags).check()
		if err == nil {
			t.Fatal("expected error for empty pivot relation")
		}
		if !strings.Contains(err.Error(), "pivot relation") {
			t.Fatalf("error %q should mention pivot relation", err.Error())
		}
	})

	t.Run("multi_select in a relation form names a relationship of the child model", func(t *testing.T) {
		customers := relCustomerResource(
			NewHasMany[relCustomer, relOrder, checkUser]("orders", orders, func(o *relOrder) any { return &o.CustomerID }).
				Form(func(o *relOrder) *Form {
					return NewForm().
						Field(NewTextInput(&o.Code).Required()).
						Field(NewMultiSelectRelation("tags", "tags", func(tg *relTag) *string { return &tg.Name }))
				}),
		)
		_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(customers).Resource(orders).Resource(tags).check()
		if err == nil {
			t.Fatal("expected Panel.check to refuse a relationship relOrder does not have")
		}
		if !strings.Contains(err.Error(), "relOrder has no belongs_to_many field") {
			t.Fatalf("error %q should name the missing belongs_to_many field", err.Error())
		}
	})
}
