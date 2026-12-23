package tinoleaf

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"go.laravel.com/date"

	"github.com/tinovn/tinoleaf/go/internal/schematest"
	"github.com/tinovn/tinoleaf/go/schema"
)

type infolistCustomer struct {
	ID   int64
	Name string
}

type infolistOrder struct {
	ID                 int64
	Code               string
	CustomerID         *int64
	Status             string
	Paid               bool
	PlacedAt           time.Time
	ItemsCount         int32
	Total              int64
	SecretInternalNote string
}

func loadFixtureMap(t *testing.T, name string) map[string]any {
	t.Helper()
	path := filepath.Join(schematest.SchemaDir(), "fixtures", name+".json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read fixture %s: %v", name, err)
	}
	return decodeJSONValue(t, raw).(map[string]any)
}

func TestCompiledInfolistMatchesAllKindsFixture(t *testing.T) {
	fixture := loadAllKindsFixture(t)
	proto := new(builderItem)

	il := NewInfolist().
		Columns(2).
		Section(
			NewInfolistSection("All entries").
				Description("One of each.").
				Columns(2).
				Entry(NewTextEntry(&proto.Title).Mono().Copyable().Placeholder("Untitled").URL(func(*builderItem) string { return "/admin/items/1/download" }).Download()).
				Entry(NewNumberEntry(&proto.Weight).Decimals(2).Suffix("kg")).
				Entry(NewMoneyEntry(&proto.Amount).Currency("USD").Decimals(2).InWords()).
				Entry(NewBadgeEntry(&proto.State).Option("on", "On", schema.ColorSuccess)).
				Entry(NewBooleanEntry(&proto.Enabled).TrueLabel("Yes").FalseLabel("No")).
				Entry(NewDateEntry(&proto.DueOn).Label("Due").ColumnSpanFull().Lunar()).
				Entry(NewJSONEntry(&proto.Metadata).ColumnSpanFull().Placeholder("Empty")),
		).
		Section(
			NewInfolistSection("Meta").
				Aside().
				Entry(NewDateEntry(&proto.StartsAt).Label("Starts")),
		)

	compiled, err := compileInfolist(il, resolver{proto: reflect.ValueOf(proto), where: "items infolist"})
	if err != nil {
		t.Fatalf("compileInfolist: %v", err)
	}
	raw, got := marshalAndCheck(t, "Infolist", compiled.schema)
	// page.all-kinds.json also carries the v1.5 image entry, whose builder is tested separately, and the v1.21 app
	// entry, which has no Go builder.
	want := fixture["infolist"].(map[string]any)
	for _, secAny := range want["sections"].([]any) {
		sec := secAny.(map[string]any)
		kept := make([]any, 0)
		for _, entAny := range sec["entries"].([]any) {
			m := entAny.(map[string]any)
			if m["type"] != "image" && m["type"] != "app" {
				kept = append(kept, m)
			}
		}
		sec["entries"] = kept
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("compiled infolist mismatch\nwant: %#v\ngot:  %#v\njson: %s", want, got, raw)
	}
}

func TestCompiledInfolistMatchesShopOrderViewFixture(t *testing.T) {
	fixture := loadFixtureMap(t, "page.shop-order-view")
	proto := new(infolistOrder)
	customerName := func(c *infolistCustomer) *string { return &c.Name }

	il := NewInfolist().
		Columns(2).
		Section(
			NewInfolistSection("Thông tin đơn hàng").
				Columns(2).
				Entry(NewTextEntry(&proto.Code).Label("Mã đơn").Mono().Copyable()).
				Entry(NewTextEntry(&proto.CustomerID).Label("Khách hàng").Relationship(customerName).Placeholder("Khách lẻ")).
				Entry(
					NewBadgeEntry(&proto.Status).
						Label("Trạng thái").
						Option("new", "Chờ xử lý", schema.ColorWarning).
						Option("ship", "Đang giao", schema.ColorInfo).
						Option("done", "Hoàn tất", schema.ColorSuccess).
						Option("cancel", "Đã huỷ", schema.ColorDanger),
				).
				Entry(NewBooleanEntry(&proto.Paid).Label("Thanh toán").TrueLabel("Đã thanh toán").FalseLabel("Chưa thanh toán")).
				Entry(NewDateEntry(&proto.PlacedAt).Label("Đặt lúc").ColumnSpanFull()),
		).
		Section(
			NewInfolistSection("Giá trị đơn").
				Aside().
				Entry(NewNumberEntry(&proto.ItemsCount).Label("Số món").Suffix("món")).
				Entry(NewMoneyEntry(&proto.Total).Label("Tổng tiền")),
		)

	compiled, err := compileInfolist(il, resolver{proto: reflect.ValueOf(proto), where: "orders infolist"})
	if err != nil {
		t.Fatalf("compileInfolist: %v", err)
	}
	raw, got := marshalAndCheck(t, "Infolist", compiled.schema)
	want := fixture["infolist"]
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("compiled order infolist mismatch\nwant: %#v\ngot:  %#v\njson: %s", want, got, raw)
	}
}

func TestEntryBuilderDefaultsAndPanics(t *testing.T) {
	var item builderItem

	cases := []struct {
		schemaDef string
		entry     Entry
		name      nodeName
		want      map[string]any
	}{
		{
			schemaDef: "TextEntry",
			entry:     NewTextEntry(&item.Title),
			name:      nodeName{Name: "title", Label: "Title"},
			want:      map[string]any{"type": "text", "name": "title", "label": "Title"},
		},
		{
			schemaDef: "NumberEntry",
			entry:     NewNumberEntry(&item.Stock),
			name:      nodeName{Name: "stock", Label: "Stock"},
			want:      map[string]any{"type": "number", "name": "stock", "label": "Stock"},
		},
		{
			schemaDef: "MoneyEntry",
			entry:     NewMoneyEntry(&item.Amount),
			name:      nodeName{Name: "amount", Label: "Amount"},
			want:      map[string]any{"type": "money", "name": "amount", "label": "Amount", "currency": "VND"},
		},
		{
			schemaDef: "BooleanEntry",
			entry:     NewBooleanEntry(&item.EnabledOpt),
			name:      nodeName{Name: "enabled", Label: "Enabled"},
			want:      map[string]any{"type": "boolean", "name": "enabled", "label": "Enabled"},
		},
		{
			schemaDef: "DateEntry",
			entry:     NewDateEntry(&item.DueOnOpt),
			name:      nodeName{Name: "due_on", Label: "Due on"},
			want:      map[string]any{"type": "date", "name": "due_on", "label": "Due on", "format": "date"},
		},
		{
			schemaDef: "DateEntry",
			entry:     NewDateEntry(&item.PublishedAt),
			name:      nodeName{Name: "published_at", Label: "Published at"},
			want:      map[string]any{"type": "date", "name": "published_at", "label": "Published at", "format": "datetime"},
		},
	}

	for _, tc := range cases {
		node := tc.entry.entryDef().build(tc.name)
		raw, got := marshalAndCheck(t, tc.schemaDef, node)
		if !reflect.DeepEqual(got, tc.want) {
			t.Fatalf("%s mismatch\nwant: %#v\ngot:  %#v\njson: %s", tc.schemaDef, tc.want, got, raw)
		}
	}

	// Table.ViewAction emits {"type": "view"}.
	tbl := NewTable().Column(NewTextColumn(&item.Title)).ViewAction().EditAction().DeleteAction()
	ct, err := compileTable(tbl, resolver{proto: reflect.ValueOf(&item), where: "items table"})
	if err != nil {
		t.Fatalf("compileTable: %v", err)
	}
	raw, got := marshalAndCheck(t, "Table", ct.schema)
	wantActions := []any{
		map[string]any{"type": "view"},
		map[string]any{"type": "edit"},
		map[string]any{"type": "delete"},
	}
	if !reflect.DeepEqual(got.(map[string]any)["actions"], wantActions) {
		t.Fatalf("table actions mismatch\nwant: %#v\ngot:  %#v\njson: %s", wantActions, got.(map[string]any)["actions"], raw)
	}

	// Nil pointer panics for every entry constructor.
	nilCases := map[string]func(){
		"NewTextEntry":    func() { NewTextEntry((*string)(nil)) },
		"NewNumberEntry":  func() { NewNumberEntry((*int64)(nil)) },
		"NewMoneyEntry":   func() { NewMoneyEntry((*int64)(nil)) },
		"NewBadgeEntry":   func() { NewBadgeEntry((*string)(nil)) },
		"NewBooleanEntry": func() { NewBooleanEntry((*bool)(nil)) },
		"NewDateEntry":    func() { NewDateEntry((*date.Date)(nil)) },
		"NewJSONEntry":    func() { NewJSONEntry((*string)(nil)) },
	}
	for name, fn := range nilCases {
		t.Run("panic/"+name, func(t *testing.T) {
			assertPanicsContaining(t, "&p.Name", fn)
		})
	}
}

func TestInfolistPanelChecks(t *testing.T) {
	cases := map[string]struct {
		panel *Panel[checkUser]
		want  string
	}{
		"view action without infolist": {
			panel: panel().Resource(products(func(p *checkProduct) *Table {
				return plainTable(p).ViewAction()
			})),
			want: "ViewAction",
		},
		"view action with empty infolist": {
			panel: panel().Resource(func() *Resource[checkProduct, checkUser] {
				r := products(func(p *checkProduct) *Table { return plainTable(p).ViewAction() })
				r.Infolist = func(*checkProduct) *Infolist { return NewInfolist() }
				return r
			}()),
			want: "no Infolist",
		},
		"infolist columns out of range": {
			panel: panel().Resource(func() *Resource[checkProduct, checkUser] {
				r := products(plainTable)
				r.Infolist = func(p *checkProduct) *Infolist {
					return NewInfolist().Columns(4).Entry(NewTextEntry(&p.Name))
				}
				return r
			}()),
			want: "Columns(4) must be 1, 2 or 3",
		},
		"section columns out of range": {
			panel: panel().Resource(func() *Resource[checkProduct, checkUser] {
				r := products(plainTable)
				r.Infolist = func(p *checkProduct) *Infolist {
					return NewInfolist().Section(NewInfolistSection("Main").Columns(5).Entry(NewTextEntry(&p.Name)))
				}
				return r
			}()),
			want: "Columns(5) must be 1, 2 or 3",
		},
		"empty infolist section": {
			panel: panel().Resource(func() *Resource[checkProduct, checkUser] {
				r := products(plainTable)
				r.Infolist = func(p *checkProduct) *Infolist {
					return NewInfolist().Section(NewInfolistSection("Empty"))
				}
				return r
			}()),
			want: `section 1 ("Empty") has no entry`,
		},
		"infolist relation without resource": {
			panel: panel().Resource(func() *Resource[checkProduct, checkUser] {
				r := products(func(p *checkProduct) *Table { return plainTable(p).ViewAction() })
				r.Infolist = func(p *checkProduct) *Infolist {
					return NewInfolist().Entry(
						NewTextEntry(&p.CategoryID).Relationship(func(c *checkCategory) *string { return &c.Name }),
					)
				}
				return r
			}()),
			want: "no resource for `tinoleaf.checkCategory`",
		},
	}

	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := tc.panel.check()
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}

	// Valid panel with ViewAction, Infolist, and registered related resource passes.
	validRes := products(func(p *checkProduct) *Table { return plainTable(p).ViewAction() })
	validRes.Infolist = func(p *checkProduct) *Infolist {
		return NewInfolist().Columns(2).Entry(
			NewTextEntry(&p.CategoryID).Relationship(func(c *checkCategory) *string { return &c.Name }),
		)
	}
	rts, err := panel().Resource(categories()).Resource(validRes).check()
	if err != nil {
		t.Fatalf("valid infolist panel failed check: %v", err)
	}
	if rts[0].meta().infolistSchema() != nil {
		t.Fatalf("categories without Infolist should return nil infolistSchema()")
	}
	if rts[1].meta().infolistSchema() == nil {
		t.Fatalf("products with Infolist should return non-nil infolistSchema()")
	}
}

func TestProjectInfolistDataAndViewPage(t *testing.T) {
	proto := new(infolistOrder)
	customerName := func(c *infolistCustomer) *string { return &c.Name }
	il := NewInfolist().
		Columns(2).
		Section(
			NewInfolistSection("Đơn hàng").
				Entry(NewTextEntry(&proto.Code).Label("Mã đơn").Mono().Copyable()).
				Entry(NewTextEntry(&proto.CustomerID).Label("Khách hàng").Relationship(customerName)).
				Entry(NewBadgeEntry(&proto.Status).Label("Trạng thái").Option("new", "Chờ xử lý", schema.ColorWarning)).
				Entry(NewMoneyEntry(&proto.Total).Label("Tổng tiền")),
		)
	compiled, err := compileInfolist(il, resolver{proto: reflect.ValueOf(proto), where: "orders infolist"})
	if err != nil {
		t.Fatalf("compileInfolist: %v", err)
	}

	cid := int64(7)
	rec := infolistOrder{
		ID:                 1,
		Code:               "10482",
		CustomerID:         &cid,
		Status:             "new",
		Total:              450_000,
		SecretInternalNote: "must not leak",
	}
	related := map[string]map[string]schema.Scalar{
		"customer.name": {"7": schema.String("Lan Nguyễn")},
	}
	data := projectInfolistData(reflect.ValueOf(rec), compiled.entries, related)
	if _, leaked := data["secret_internal_note"]; leaked {
		t.Fatalf("undeclared field leaked into infolist data: %#v", data)
	}
	if _, leaked := data["customer_id"]; leaked {
		t.Fatalf("raw foreign key leaked into infolist data: %#v", data)
	}
	if got := scalarText(data["customer.name"]); got != "Lan Nguyễn" {
		t.Fatalf("customer.name = %q, want Lan Nguyễn", got)
	}

	record := schema.InfolistRecord{
		Key:  "1",
		Data: data,
		Can:  schema.RowCan{View: true, Update: true, Delete: true},
	}
	marshalAndCheck(t, "InfolistRecord", record)

	// Null foreign key produces null scalar.
	rec.CustomerID = nil
	dataNull := projectInfolistData(reflect.ValueOf(rec), compiled.entries, related)
	if !dataNull["customer.name"].IsNull() {
		t.Fatalf("nil customer_id should produce null scalar, got %s", dataNull["customer.name"].Raw())
	}

	// viewPage produces a schema-valid Page with kind "view".
	p := panel()
	meta := &resourceMeta{slug: "orders", label: "đơn hàng", pluralLabel: "Đơn hàng"}
	nav := []schema.NavGroup{{Items: []schema.NavItem{{Label: "Đơn hàng", Page: "orders"}}}}
	page := p.viewPage(nav, meta, "1", "10482", schema.Can{Update: true, Delete: true}, compiled.schema, nil)
	raw, got := marshalAndCheck(t, "Page", page)
	if got.(map[string]any)["page"].(map[string]any)["kind"] != "view" {
		t.Fatalf("expected page.kind = view, got %s", raw)
	}
}
