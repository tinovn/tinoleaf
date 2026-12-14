package modelparse_test

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/tinovn/tinoleaf/go/internal/commands/modelparse"
)

func TestParseShopModels(t *testing.T) {
	shopDir := filepath.Join("testdata", "shop")

	tests := []struct {
		typeName string
		table    string
		methods  []string
		fields   []modelparse.Field
	}{
		{
			typeName: "Product",
			table:    "products",
			fields: []modelparse.Field{
				{Name: "ID", Column: "id", JSON: "id", Type: "int64", Kind: modelparse.KindInt, Key: true},
				{Name: "CategoryID", Column: "category_id", JSON: "category_id", Type: "int64", Kind: modelparse.KindInt},
				{Name: "Name", Column: "name", JSON: "name", Type: "string", Kind: modelparse.KindString},
				{Name: "SKU", Column: "sku", JSON: "sku", Type: "string", Kind: modelparse.KindString},
				{
					Name:   "Price",
					Column: "price",
					JSON:   "price",
					Type:   "int64",
					Kind:   modelparse.KindInt,
					Doc:    "Price is stored in whole dong, with no fractional part.",
				},
				{Name: "ComparePrice", Column: "compare_price", JSON: "compare_price", Type: "*int64", Kind: modelparse.KindInt, Pointer: true},
				{Name: "Stock", Column: "stock", JSON: "stock", Type: "int32", Kind: modelparse.KindInt, Default: true},
				{Name: "IsVisible", Column: "is_visible", JSON: "is_visible", Type: "bool", Kind: modelparse.KindBool},
				{Name: "Description", Column: "description", JSON: "description", Type: "*string", Kind: modelparse.KindString, Pointer: true},
				{Name: "CreatedAt", Column: "created_at", JSON: "created_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "UpdatedAt", Column: "updated_at", JSON: "updated_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "Category", Column: "", JSON: "category", Type: "*Category", Kind: modelparse.KindOther, Pointer: true, Relation: "belongs_to", Target: "Category"},
			},
		},
		{
			typeName: "Order",
			table:    "orders",
			fields: []modelparse.Field{
				{Name: "ID", Column: "id", JSON: "id", Type: "int64", Kind: modelparse.KindInt, Key: true},
				{Name: "Code", Column: "code", JSON: "code", Type: "string", Kind: modelparse.KindString},
				{Name: "CustomerID", Column: "customer_id", JSON: "customer_id", Type: "*int64", Kind: modelparse.KindInt, Pointer: true},
				{Name: "ItemsCount", Column: "items_count", JSON: "items_count", Type: "int32", Kind: modelparse.KindInt},
				{
					Name:   "Total",
					Column: "total",
					JSON:   "total",
					Type:   "int64",
					Kind:   modelparse.KindInt,
					Doc:    "Total is stored in whole dong, with no fractional part.",
				},
				{Name: "Status", Column: "status", JSON: "status", Type: "OrderStatus", Kind: modelparse.KindOther, Default: true},
				{Name: "PlacedAt", Column: "placed_at", JSON: "placed_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "CreatedAt", Column: "created_at", JSON: "created_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "UpdatedAt", Column: "updated_at", JSON: "updated_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "Customer", Column: "", JSON: "customer", Type: "*Customer", Kind: modelparse.KindOther, Pointer: true, Relation: "belongs_to", Target: "Customer"},
			},
		},
		{
			typeName: "Customer",
			table:    "customers",
			fields: []modelparse.Field{
				{Name: "ID", Column: "id", JSON: "id", Type: "int64", Kind: modelparse.KindInt, Key: true},
				{Name: "Name", Column: "name", JSON: "name", Type: "string", Kind: modelparse.KindString},
				{Name: "Email", Column: "email", JSON: "email", Type: "string", Kind: modelparse.KindString},
				{Name: "Phone", Column: "phone", JSON: "phone", Type: "*string", Kind: modelparse.KindString, Pointer: true},
				{
					Name:    "Tier",
					Column:  "tier",
					JSON:    "tier",
					Type:    "string",
					Kind:    modelparse.KindString,
					Default: true,
					Doc:     `Tier is one of "regular" (Thường), "vip" (Thân thiết), or "new" (Mới).`,
				},
				{Name: "CreatedAt", Column: "created_at", JSON: "created_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "UpdatedAt", Column: "updated_at", JSON: "updated_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "Orders", Column: "", JSON: "orders", Type: "[]Order", Kind: modelparse.KindOther, Relation: "has_many", Target: "Order"},
			},
		},
		{
			typeName: "Category",
			table:    "categories",
			fields: []modelparse.Field{
				{Name: "ID", Column: "id", JSON: "id", Type: "int64", Kind: modelparse.KindInt, Key: true},
				{Name: "Name", Column: "name", JSON: "name", Type: "string", Kind: modelparse.KindString},
				{Name: "Slug", Column: "slug", JSON: "slug", Type: "string", Kind: modelparse.KindString},
				{Name: "CreatedAt", Column: "created_at", JSON: "created_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "UpdatedAt", Column: "updated_at", JSON: "updated_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "Products", Column: "", JSON: "products", Type: "[]Product", Kind: modelparse.KindOther, Relation: "has_many", Target: "Product"},
			},
		},
		{
			typeName: "User",
			table:    "users",
			methods:  []string{"AuthIdentifier", "AuthPassword", "AuthRememberToken"},
			fields: []modelparse.Field{
				{Name: "ID", Column: "id", JSON: "id", Type: "int64", Kind: modelparse.KindInt, Key: true},
				{Name: "Name", Column: "name", JSON: "name", Type: "string", Kind: modelparse.KindString},
				{Name: "Email", Column: "email", JSON: "email", Type: "string", Kind: modelparse.KindString},
				{Name: "EmailVerifiedAt", Column: "email_verified_at", JSON: "email_verified_at", Type: "*time.Time", Kind: modelparse.KindTime, Pointer: true},
				{Name: "Password", Column: "password", JSON: "-", Type: "string", Kind: modelparse.KindString},
				{Name: "RememberToken", Column: "remember_token", JSON: "-", Type: "*string", Kind: modelparse.KindString, Pointer: true},
				{Name: "IsAdmin", Column: "is_admin", JSON: "is_admin", Type: "bool", Kind: modelparse.KindBool},
				{Name: "CreatedAt", Column: "created_at", JSON: "created_at", Type: "time.Time", Kind: modelparse.KindTime},
				{Name: "UpdatedAt", Column: "updated_at", JSON: "updated_at", Type: "time.Time", Kind: modelparse.KindTime},
			},
		},
	}

	for _, tc := range tests {
		t.Run(tc.typeName, func(t *testing.T) {
			got, err := modelparse.Parse(shopDir, tc.typeName)
			if err != nil {
				t.Fatalf("Parse(%q, %q) error: %v", shopDir, tc.typeName, err)
			}
			if got.Name != tc.typeName {
				t.Errorf("Name = %q, want %q", got.Name, tc.typeName)
			}
			if got.Table != tc.table {
				t.Errorf("Table = %q, want %q", got.Table, tc.table)
			}
			if !slices.Equal(got.Methods, tc.methods) {
				t.Errorf("Methods = %v, want %v", got.Methods, tc.methods)
			}
			assertFieldsEqual(t, got.Fields, tc.fields)
		})
	}
}

func TestShopForeignKey(t *testing.T) {
	shopDir := filepath.Join("testdata", "shop")

	product := mustParse(t, shopDir, "Product")
	categoryRel := findField(t, product, "Category")
	fk, ok := product.ForeignKey(categoryRel)
	if !ok {
		t.Fatalf("Product.ForeignKey(Category) ok = false, want true")
	}
	if fk.Name != "CategoryID" || fk.Column != "category_id" || fk.Pointer {
		t.Errorf("Product.ForeignKey(Category) = %+v, want CategoryID (non-pointer)", fk)
	}

	order := mustParse(t, shopDir, "Order")
	customerRel := findField(t, order, "Customer")
	fk, ok = order.ForeignKey(customerRel)
	if !ok {
		t.Fatalf("Order.ForeignKey(Customer) ok = false, want true")
	}
	if fk.Name != "CustomerID" || fk.Column != "customer_id" || !fk.Pointer {
		t.Errorf("Order.ForeignKey(Customer) = %+v, want CustomerID (pointer)", fk)
	}

	category := mustParse(t, shopDir, "Category")
	if _, ok := category.ForeignKey(findField(t, category, "Products")); ok {
		t.Error("Category.ForeignKey(Products) ok = true, want false for has_many")
	}
	if _, ok := product.ForeignKey(findField(t, product, "Name")); ok {
		t.Error("Product.ForeignKey(Name) ok = true, want false for non-relation")
	}

	var nilModel *modelparse.Model
	if _, ok := nilModel.ForeignKey(categoryRel); ok {
		t.Error("nil.ForeignKey ok = true, want false")
	}
}

func TestParseOddModel(t *testing.T) {
	oddDir := filepath.Join("testdata", "odd")
	got := mustParse(t, oddDir, "Odd")

	if got.Name != "Odd" {
		t.Errorf("Name = %q, want %q", got.Name, "Odd")
	}
	// odd_test.go defines TableName() returning "wrong_from_test" and must be ignored.
	if got.Table != "odds" {
		t.Errorf("Table = %q, want %q", got.Table, "odds")
	}
	// Rules comes from odd.go; ExtraMethod comes from other.go; TestOnlyMethod in odd_test.go is ignored.
	wantMethods := []string{"Rules", "ExtraMethod"}
	if !slices.Equal(got.Methods, wantMethods) {
		t.Errorf("Methods = %v, want %v", got.Methods, wantMethods)
	}

	wantFields := []modelparse.Field{
		{Name: "ID", Column: "item_id", JSON: "id", Type: "int64", Kind: modelparse.KindInt, Key: true},
		{Name: "Timestamps", Column: "", Type: "Timestamps", Kind: modelparse.KindOther},
		{Name: "AuditMeta", Column: "", Type: "*AuditMeta", Kind: modelparse.KindOther, Pointer: true},
		{Name: "unexported", Column: "", Type: "string", Kind: modelparse.KindString},
		{Name: "Ignored", Column: "", Type: "string", Kind: modelparse.KindString},
		{Name: "Renamed", Column: "other_name", JSON: "renamed", Type: "string", Kind: modelparse.KindString},
		{Name: "WithDefault", Column: "with_default", Type: "string", Kind: modelparse.KindString, Default: true},
		{Name: "RenamedDefault", Column: "custom_count", Type: "int32", Kind: modelparse.KindInt, Default: true},
		{Name: "Hidden", Column: "hidden", JSON: "-", Type: "string", Kind: modelparse.KindString},
		{Name: "RawBytes", Column: "raw_bytes", JSON: "raw_bytes", Type: "[]byte", Kind: modelparse.KindOther},
		{Name: "Meta", Column: "meta", JSON: "meta", Type: "map[string]any", Kind: modelparse.KindOther},
		{Name: "Level", Column: "level", JSON: "level", Type: "Priority", Kind: modelparse.KindOther},
		{Name: "DueOn", Column: "due_on", JSON: "due_on", Type: "*date.Date", Kind: modelparse.KindDate, Pointer: true},
		{Name: "StartsOn", Column: "starts_on", JSON: "starts_on", Type: "date.Date", Kind: modelparse.KindDate},
		{Name: "PublishedAt", Column: "published_at", JSON: "published_at", Type: "*time.Time", Kind: modelparse.KindTime, Pointer: true},
		{Name: "Views", Column: "views", JSON: "views", Type: "uint32", Kind: modelparse.KindUint},
		{Name: "Rate", Column: "rate", JSON: "rate", Type: "float64", Kind: modelparse.KindFloat},
		{Name: "FloatPrice", Column: "price", Type: "float64", Kind: modelparse.KindFloat},
		{Name: "FeeVND", Column: "fee_vnd", JSON: "fee_vnd", Type: "uint64", Kind: modelparse.KindUint},
		{Name: "Amount", Column: "amount", JSON: "amount", Type: "int64", Kind: modelparse.KindInt},
		{Name: "ShippingAmount", Column: "shipping_amount", JSON: "shipping_amount", Type: "int64", Kind: modelparse.KindInt},
		{Name: "GrandTotal", Column: "grand_total", JSON: "grand_total", Type: "int64", Kind: modelparse.KindInt},
		{Name: "VND", Column: "vnd", JSON: "vnd", Type: "int64", Kind: modelparse.KindInt},
		{Name: "Notes", Column: "notes", JSON: "notes", Type: "string", Kind: modelparse.KindString},
		{Name: "Body", Column: "body", JSON: "body", Type: "*string", Kind: modelparse.KindString, Pointer: true},
		{Name: "CreatorID", Column: "creator_id", JSON: "creator_id", Type: "int64", Kind: modelparse.KindInt},
		{Name: "Author", Column: "", JSON: "author", Type: "*Author", Kind: modelparse.KindOther, Pointer: true, Relation: "belongs_to", Target: "Author"},
		{Name: "ReviewerEmail", Column: "reviewer_email", JSON: "reviewer_email", Type: "string", Kind: modelparse.KindString},
		{Name: "Reviewer", Column: "", JSON: "reviewer", Type: "*Author", Kind: modelparse.KindOther, Pointer: true, Relation: "belongs_to", Target: "Author"},
		{Name: "Ghost", Column: "", JSON: "ghost", Type: "*Author", Kind: modelparse.KindOther, Pointer: true, Relation: "belongs_to", Target: "Author"},
		{Name: "ItemsCount", Column: "", JSON: "items_count", Type: "int", Kind: modelparse.KindInt},
		{Name: "Documented", Column: "documented", Type: "string", Kind: modelparse.KindString, Doc: "Documented carries a trimmed doc comment."},
	}
	assertFieldsEqual(t, got.Fields, wantFields)

	fk, ok := got.ForeignKey(findField(t, got, "Author"))
	if !ok || fk.Name != "CreatorID" || fk.Column != "creator_id" {
		t.Errorf("Odd.ForeignKey(Author) = (%+v, %v), want CreatorID (creator_id)", fk, ok)
	}
	fk, ok = got.ForeignKey(findField(t, got, "Reviewer"))
	if !ok || fk.Name != "ReviewerEmail" || fk.Column != "reviewer_email" {
		t.Errorf("Odd.ForeignKey(Reviewer) = (%+v, %v), want ReviewerEmail (reviewer_email)", fk, ok)
	}
	if _, ok := got.ForeignKey(findField(t, got, "Ghost")); ok {
		t.Error("Odd.ForeignKey(Ghost) ok = true, want false when no FK column exists")
	}
}

func TestParseOtherFilesTableNamesAndImports(t *testing.T) {
	oddDir := filepath.Join("testdata", "odd")

	t.Run("second file in dir", func(t *testing.T) {
		author := mustParse(t, oddDir, "Author")
		if author.Table != "authors" {
			t.Errorf("Table = %q, want %q", author.Table, "authors")
		}
		assertFieldsEqual(t, author.Fields, []modelparse.Field{
			{Name: "ID", Column: "id", Type: "int64", Kind: modelparse.KindInt, Key: true},
			{Name: "Label", Column: "label", Type: "string", Kind: modelparse.KindString},
		})
	})

	t.Run("value receiver TableName literal", func(t *testing.T) {
		custom := mustParse(t, oddDir, "CustomTable")
		if custom.Table != "custom_items" {
			t.Errorf("Table = %q, want %q", custom.Table, "custom_items")
		}
		if !slices.Equal(custom.Methods, []string{"TableName"}) {
			t.Errorf("Methods = %v, want [TableName]", custom.Methods)
		}
	})

	t.Run("pointer receiver TableName raw literal", func(t *testing.T) {
		ptr := mustParse(t, oddDir, "PtrTable")
		if ptr.Table != "ptr_items" {
			t.Errorf("Table = %q, want %q", ptr.Table, "ptr_items")
		}
		if !slices.Equal(ptr.Methods, []string{"TableName"}) {
			t.Errorf("Methods = %v, want [TableName]", ptr.Methods)
		}
	})

	t.Run("non-literal TableName falls back to convention", func(t *testing.T) {
		dyn := mustParse(t, oddDir, "DynamicTable")
		if dyn.Table != "dynamic_tables" {
			t.Errorf("Table = %q, want %q", dyn.Table, "dynamic_tables")
		}
		if !slices.Equal(dyn.Methods, []string{"TableName"}) {
			t.Errorf("Methods = %v, want [TableName]", dyn.Methods)
		}
	})

	t.Run("aliased imports and qualified relation targets", func(t *testing.T) {
		aliased := mustParse(t, oddDir, "AliasedTime")
		assertFieldsEqual(t, aliased.Fields, []modelparse.Field{
			{Name: "ID", Column: "id", Type: "int64", Kind: modelparse.KindInt, Key: true},
			{Name: "At", Column: "at", Type: "mytime.Time", Kind: modelparse.KindTime},
			{Name: "On", Column: "on", Type: "mydate.Date", Kind: modelparse.KindDate},
			{Name: "Fake", Column: "fake", Type: "fake.Date", Kind: modelparse.KindOther},
			{Name: "Foreign", Column: "", Type: "*otherpkg.Remote", Kind: modelparse.KindOther, Pointer: true, Relation: "belongs_to", Target: "Remote"},
			{Name: "RemoteList", Column: "", Type: "[]*otherpkg.Item", Kind: modelparse.KindOther, Relation: "has_many", Target: "Item"},
		})
	})
}

func TestParseErrors(t *testing.T) {
	oddDir := filepath.Join("testdata", "odd")
	shopDir := filepath.Join("testdata", "shop")
	missingDir := filepath.Join("testdata", "does_not_exist")

	tests := []struct {
		name     string
		dir      string
		typeName string
	}{
		{name: "enum is not a struct", dir: oddDir, typeName: "Priority"},
		{name: "type alias is not a struct", dir: oddDir, typeName: "NotAStruct"},
		{name: "shop OrderStatus is not a struct", dir: shopDir, typeName: "OrderStatus"},
		{name: "missing type", dir: oddDir, typeName: "DoesNotExist"},
		{name: "type only in _test.go is ignored", dir: oddDir, typeName: "OnlyInTest"},
		{name: "missing directory", dir: missingDir, typeName: "Product"},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, err := modelparse.Parse(tc.dir, tc.typeName)
			if err == nil {
				t.Fatalf("Parse(%q, %q) succeeded, want error", tc.dir, tc.typeName)
			}
			if !strings.Contains(err.Error(), tc.dir) {
				t.Errorf("error %q does not name directory %q", err.Error(), tc.dir)
			}
		})
	}

	t.Run("invalid Go syntax", func(t *testing.T) {
		dir := t.TempDir()
		badFile := filepath.Join(dir, "broken.go")
		if err := os.WriteFile(badFile, []byte("package broken\ntype X struct {\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		_, err := modelparse.Parse(dir, "X")
		if err == nil {
			t.Fatal("Parse on invalid Go succeeded, want error")
		}
		if !strings.Contains(err.Error(), dir) {
			t.Errorf("error %q does not name directory %q", err.Error(), dir)
		}
	})
}

func TestParseAdditionalEdges(t *testing.T) {
	dir := t.TempDir()
	src := `package edge

import "example.com/fake/date"

type Edge struct {
	ID          string
	First, Last string
	DoublePtr   **int64
	ShadowDate  date.Date
	ParentID    string
	Parent      *Edge ` + "`model:\"belongs_to\"`" + `
}
`
	if err := os.WriteFile(filepath.Join(dir, "edge.go"), []byte(src), 0o644); err != nil {
		t.Fatal(err)
	}

	got := mustParse(t, dir, "Edge")
	assertFieldsEqual(t, got.Fields, []modelparse.Field{
		{Name: "ID", Column: "id", Type: "string", Kind: modelparse.KindString, Key: true},
		{Name: "First", Column: "first", Type: "string", Kind: modelparse.KindString},
		{Name: "Last", Column: "last", Type: "string", Kind: modelparse.KindString},
		{Name: "DoublePtr", Column: "double_ptr", Type: "**int64", Kind: modelparse.KindOther, Pointer: true},
		{Name: "ShadowDate", Column: "shadow_date", Type: "date.Date", Kind: modelparse.KindOther},
		{Name: "ParentID", Column: "parent_id", Type: "string", Kind: modelparse.KindString},
		{Name: "Parent", Column: "", Type: "*Edge", Kind: modelparse.KindOther, Pointer: true, Relation: "belongs_to", Target: "Edge"},
	})

	fk, ok := got.ForeignKey(findField(t, got, "Parent"))
	if !ok || fk.Name != "ParentID" {
		t.Errorf("Edge.ForeignKey(Parent) = (%+v, %v), want ParentID", fk, ok)
	}
	wantRel := modelparse.Mapping{Input: modelparse.InputSelectRelation, Column: modelparse.ColumnTextRelation}
	if m := modelparse.Map(got, fk); m != wantRel {
		t.Errorf("Map(Edge, ParentID) = %+v, want %+v", m, wantRel)
	}
	wantSkip := modelparse.Mapping{Skip: "kiểu **int64 chưa hỗ trợ"}
	if m := modelparse.Map(got, findField(t, got, "DoublePtr")); m != wantSkip {
		t.Errorf("Map(Edge, DoublePtr) = %+v, want %+v", m, wantSkip)
	}
}

func mustParse(t *testing.T, dir, typeName string) *modelparse.Model {
	t.Helper()
	m, err := modelparse.Parse(dir, typeName)
	if err != nil {
		t.Fatalf("Parse(%q, %q) unexpected error: %v", dir, typeName, err)
	}
	return m
}

func findField(t *testing.T, m *modelparse.Model, name string) modelparse.Field {
	t.Helper()
	for _, f := range m.Fields {
		if f.Name == name {
			return f
		}
	}
	t.Fatalf("field %q not found on %s", name, m.Name)
	return modelparse.Field{}
}

func assertFieldsEqual(t *testing.T, got, want []modelparse.Field) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("len(Fields) = %d, want %d\ngot:  %+v\nwant: %+v", len(got), len(want), got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("Fields[%d] (%s):\ngot:  %+v\nwant: %+v", i, want[i].Name, got[i], want[i])
		}
	}
}
