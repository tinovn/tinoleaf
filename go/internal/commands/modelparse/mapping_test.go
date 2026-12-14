package modelparse_test

import (
	"path/filepath"
	"testing"

	"github.com/tinovn/tinoleaf/go/internal/commands/modelparse"
)

func TestMapShopModels(t *testing.T) {
	shopDir := filepath.Join("testdata", "shop")

	type expectedField struct {
		name string
		want modelparse.Mapping
	}

	tests := []struct {
		model  string
		fields []expectedField
	}{
		{
			model: "Product",
			fields: []expectedField{
				{"ID", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
				{"CategoryID", modelparse.Mapping{Input: modelparse.InputSelectRelation, Column: modelparse.ColumnTextRelation}},
				{"Name", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText, Searchable: true}},
				{"SKU", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText, Searchable: true, Unique: true}},
				{"Price", modelparse.Mapping{Input: modelparse.InputMoney, Column: modelparse.ColumnMoney}},
				{"ComparePrice", modelparse.Mapping{Input: modelparse.InputMoney, Column: modelparse.ColumnMoney}},
				{"Stock", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
				{"IsVisible", modelparse.Mapping{Input: modelparse.InputToggle, Column: modelparse.ColumnToggle}},
				{"Description", modelparse.Mapping{Input: modelparse.InputTextarea, Column: modelparse.ColumnNone, MaxLength: 10000}},
				{"CreatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"UpdatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"Category", modelparse.Mapping{Skip: "không phải cột"}},
			},
		},
		{
			model: "Order",
			fields: []expectedField{
				{"ID", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
				{"Code", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText, Searchable: true, Unique: true}},
				{"CustomerID", modelparse.Mapping{Input: modelparse.InputSelectRelation, Column: modelparse.ColumnTextRelation}},
				{"ItemsCount", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
				{"Total", modelparse.Mapping{Input: modelparse.InputMoney, Column: modelparse.ColumnMoney}},
				{"Status", modelparse.Mapping{Skip: "kiểu OrderStatus chưa hỗ trợ"}},
				{"PlacedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"CreatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"UpdatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"Customer", modelparse.Mapping{Skip: "không phải cột"}},
			},
		},
		{
			model: "Customer",
			fields: []expectedField{
				{"ID", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
				{"Name", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText, Searchable: true}},
				{"Email", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText, Searchable: true, Unique: true}},
				{"Phone", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText}},
				{"Tier", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText}},
				{"CreatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"UpdatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"Orders", modelparse.Mapping{Skip: "không phải cột"}},
			},
		},
		{
			model: "Category",
			fields: []expectedField{
				{"ID", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
				{"Name", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText, Searchable: true}},
				{"Slug", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText, Searchable: true, Unique: true}},
				{"CreatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"UpdatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"Products", modelparse.Mapping{Skip: "không phải cột"}},
			},
		},
		{
			model: "User",
			fields: []expectedField{
				{"ID", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
				{"Name", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText, Searchable: true}},
				{"Email", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText, Searchable: true, Unique: true}},
				{"EmailVerifiedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"Password", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText}},
				{"RememberToken", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText}},
				{"IsAdmin", modelparse.Mapping{Input: modelparse.InputToggle, Column: modelparse.ColumnToggle}},
				{"CreatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
				{"UpdatedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
			},
		},
	}

	for _, tc := range tests {
		t.Run(tc.model, func(t *testing.T) {
			m := mustParse(t, shopDir, tc.model)
			if len(m.Fields) != len(tc.fields) {
				t.Fatalf("%s has %d fields, test covers %d", tc.model, len(m.Fields), len(tc.fields))
			}
			for i, want := range tc.fields {
				f := m.Fields[i]
				if f.Name != want.name {
					t.Fatalf("Fields[%d].Name = %q, want %q", i, f.Name, want.name)
				}
				got := modelparse.Map(m, f)
				if got != want.want {
					t.Errorf("%s.%s:\ngot:  %+v\nwant: %+v", tc.model, f.Name, got, want.want)
				}
			}
		})
	}
}

func TestMapOddModel(t *testing.T) {
	oddDir := filepath.Join("testdata", "odd")
	m := mustParse(t, oddDir, "Odd")

	expected := []struct {
		name string
		want modelparse.Mapping
	}{
		{"ID", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
		{"Timestamps", modelparse.Mapping{Skip: "không phải cột"}},
		{"AuditMeta", modelparse.Mapping{Skip: "không phải cột"}},
		{"unexported", modelparse.Mapping{Skip: "không phải cột"}},
		{"Ignored", modelparse.Mapping{Skip: "không phải cột"}},
		{"Renamed", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText}},
		{"WithDefault", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText}},
		{"RenamedDefault", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
		{"Hidden", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText}},
		{"RawBytes", modelparse.Mapping{Skip: "kiểu []byte chưa hỗ trợ"}},
		{"Meta", modelparse.Mapping{Skip: "kiểu map[string]any chưa hỗ trợ"}},
		{"Level", modelparse.Mapping{Skip: "kiểu Priority chưa hỗ trợ"}},
		{"DueOn", modelparse.Mapping{Input: modelparse.InputDate, Column: modelparse.ColumnDate}},
		{"StartsOn", modelparse.Mapping{Input: modelparse.InputDate, Column: modelparse.ColumnDate}},
		{"PublishedAt", modelparse.Mapping{Input: modelparse.InputDateTime, Column: modelparse.ColumnDate}},
		{"Views", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
		{"Rate", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
		{"FloatPrice", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
		{"FeeVND", modelparse.Mapping{Input: modelparse.InputMoney, Column: modelparse.ColumnMoney}},
		{"Amount", modelparse.Mapping{Input: modelparse.InputMoney, Column: modelparse.ColumnMoney}},
		{"ShippingAmount", modelparse.Mapping{Input: modelparse.InputMoney, Column: modelparse.ColumnMoney}},
		{"GrandTotal", modelparse.Mapping{Input: modelparse.InputMoney, Column: modelparse.ColumnMoney}},
		{"VND", modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}},
		{"Notes", modelparse.Mapping{Input: modelparse.InputTextarea, Column: modelparse.ColumnNone, MaxLength: 10000}},
		{"Body", modelparse.Mapping{Input: modelparse.InputTextarea, Column: modelparse.ColumnNone, MaxLength: 10000}},
		{"CreatorID", modelparse.Mapping{Input: modelparse.InputSelectRelation, Column: modelparse.ColumnTextRelation}},
		{"Author", modelparse.Mapping{Skip: "không phải cột"}},
		{"ReviewerEmail", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText}},
		{"Reviewer", modelparse.Mapping{Skip: "không phải cột"}},
		{"Ghost", modelparse.Mapping{Skip: "không phải cột"}},
		{"ItemsCount", modelparse.Mapping{Skip: "không phải cột"}},
		{"Documented", modelparse.Mapping{Input: modelparse.InputText, Column: modelparse.ColumnText}},
	}

	if len(m.Fields) != len(expected) {
		t.Fatalf("Odd has %d fields, test covers %d", len(m.Fields), len(expected))
	}
	for i, tc := range expected {
		f := m.Fields[i]
		if f.Name != tc.name {
			t.Fatalf("Fields[%d].Name = %q, want %q", i, f.Name, tc.name)
		}
		got := modelparse.Map(m, f)
		if got != tc.want {
			t.Errorf("Odd.%s:\ngot:  %+v\nwant: %+v", f.Name, got, tc.want)
		}
	}
}

func TestMapRulesExhaustive(t *testing.T) {
	textareaNames := []string{
		"description", "content", "body", "note", "notes",
		"summary", "bio", "address", "details",
	}
	for _, col := range textareaNames {
		got := modelparse.Map(nil, modelparse.Field{Name: col, Column: col, Type: "string", Kind: modelparse.KindString})
		want := modelparse.Mapping{Input: modelparse.InputTextarea, Column: modelparse.ColumnNone, MaxLength: 10000}
		if got != want {
			t.Errorf("textarea %q: got %+v, want %+v", col, got, want)
		}
	}

	searchableCases := []struct {
		col    string
		unique bool
	}{
		{"name", false},
		{"title", false},
		{"label", false},
		{"code", true},
		{"sku", true},
		{"email", true},
		{"slug", true},
	}
	for _, tc := range searchableCases {
		got := modelparse.Map(nil, modelparse.Field{Name: tc.col, Column: tc.col, Type: "string", Kind: modelparse.KindString})
		want := modelparse.Mapping{
			Input:      modelparse.InputText,
			Column:     modelparse.ColumnText,
			Searchable: true,
			Unique:     tc.unique,
		}
		if got != want {
			t.Errorf("searchable %q: got %+v, want %+v", tc.col, got, want)
		}
	}

	moneyNames := []string{"price", "amount", "total", "unit_price", "tax_amount", "sub_total", "fee_vnd"}
	for _, col := range moneyNames {
		for _, kind := range []modelparse.Kind{modelparse.KindInt, modelparse.KindUint} {
			got := modelparse.Map(nil, modelparse.Field{Name: col, Column: col, Kind: kind})
			want := modelparse.Mapping{Input: modelparse.InputMoney, Column: modelparse.ColumnMoney}
			if got != want {
				t.Errorf("money (%q, kind=%d): got %+v, want %+v", col, kind, got, want)
			}
		}
		gotFloat := modelparse.Map(nil, modelparse.Field{Name: col, Column: col, Type: "float64", Kind: modelparse.KindFloat})
		wantNum := modelparse.Mapping{Input: modelparse.InputNumber, Column: modelparse.ColumnNumber}
		if gotFloat != wantNum {
			t.Errorf("float %q: got %+v, want %+v", col, gotFloat, wantNum)
		}
	}
}

func TestTitleColumn(t *testing.T) {
	shopDir := filepath.Join("testdata", "shop")
	oddDir := filepath.Join("testdata", "odd")

	tests := []struct {
		name     string
		model    *modelparse.Model
		wantName string
		wantOK   bool
	}{
		{name: "Category -> Name", model: mustParse(t, shopDir, "Category"), wantName: "Name", wantOK: true},
		{name: "Customer -> Name", model: mustParse(t, shopDir, "Customer"), wantName: "Name", wantOK: true},
		{name: "Product -> Name", model: mustParse(t, shopDir, "Product"), wantName: "Name", wantOK: true},
		{name: "Order -> Code", model: mustParse(t, shopDir, "Order"), wantName: "Code", wantOK: true},
		{name: "User -> Name", model: mustParse(t, shopDir, "User"), wantName: "Name", wantOK: true},
		{name: "Author -> Label", model: mustParse(t, oddDir, "Author"), wantName: "Label", wantOK: true},
		{name: "PtrTable -> Title beats earlier Email", model: mustParse(t, oddDir, "PtrTable"), wantName: "Title", wantOK: true},
		{name: "CustomTable -> none", model: mustParse(t, oddDir, "CustomTable"), wantOK: false},
		{name: "nil model -> none", model: nil, wantOK: false},
		{
			name: "skips non-string and non-column candidates",
			model: &modelparse.Model{
				Name: "Synthetic",
				Fields: []modelparse.Field{
					{Name: "Name", Column: "name", Type: "int64", Kind: modelparse.KindInt},
					{Name: "Title", Column: "", Type: "string", Kind: modelparse.KindString},
					{Name: "Slug", Column: "slug", Type: "string", Kind: modelparse.KindString},
					{Name: "SKU", Column: "sku", Type: "string", Kind: modelparse.KindString},
				},
			},
			wantName: "SKU",
			wantOK:   true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := modelparse.TitleColumn(tc.model)
			if ok != tc.wantOK {
				t.Fatalf("TitleColumn ok = %v, want %v (field=%+v)", ok, tc.wantOK, got)
			}
			if ok && got.Name != tc.wantName {
				t.Errorf("TitleColumn.Name = %q, want %q", got.Name, tc.wantName)
			}
		})
	}
}
