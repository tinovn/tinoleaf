package schema_test

import (
	"bytes"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"go/ast"
	"go/parser"
	"go/token"
	"io"
	"maps"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/tinovn/tinoleaf/go/internal/schematest"
	"github.com/tinovn/tinoleaf/go/schema"
)

// exactNumber keeps the exact textual digits of a JSON number so comparisons catch float64 rounding.
type exactNumber string

func decodeExactJSON(t *testing.T, data []byte) any {
	t.Helper()
	dec := jsontext.NewDecoder(bytes.NewReader(data))
	v, err := readExactValue(dec)
	if err != nil {
		t.Fatalf("decode JSON: %v\nbody: %s", err, data)
	}
	if _, err := dec.ReadToken(); err != io.EOF {
		t.Fatalf("trailing data after JSON value: %v", err)
	}
	return v
}

func readExactValue(dec *jsontext.Decoder) (any, error) {
	switch dec.PeekKind() {
	case '{':
		if _, err := dec.ReadToken(); err != nil {
			return nil, err
		}
		obj := make(map[string]any)
		for dec.PeekKind() != '}' {
			k, err := dec.ReadToken()
			if err != nil {
				return nil, err
			}
			key := k.String()
			v, err := readExactValue(dec)
			if err != nil {
				return nil, err
			}
			obj[key] = v
		}
		if _, err := dec.ReadToken(); err != nil {
			return nil, err
		}
		return obj, nil
	case '[':
		if _, err := dec.ReadToken(); err != nil {
			return nil, err
		}
		arr := make([]any, 0)
		for dec.PeekKind() != ']' {
			v, err := readExactValue(dec)
			if err != nil {
				return nil, err
			}
			arr = append(arr, v)
		}
		if _, err := dec.ReadToken(); err != nil {
			return nil, err
		}
		return arr, nil
	case '0':
		raw, err := dec.ReadValue()
		if err != nil {
			return nil, err
		}
		return exactNumber(raw), nil
	case '"':
		tok, err := dec.ReadToken()
		if err != nil {
			return nil, err
		}
		return tok.String(), nil
	case 't', 'f':
		tok, err := dec.ReadToken()
		if err != nil {
			return nil, err
		}
		return tok.Bool(), nil
	case 'n':
		if _, err := dec.ReadToken(); err != nil {
			return nil, err
		}
		return nil, nil
	default:
		tok, err := dec.ReadToken()
		return tok, err
	}
}

// defOf maps a fixture filename to its $defs name: validation-error.login.json -> ValidationError.
func defOf(file string) string {
	kebab, _, _ := strings.Cut(strings.TrimSuffix(file, ".json"), ".")
	var b strings.Builder
	for part := range strings.SplitSeq(kebab, "-") {
		if part == "" {
			continue
		}
		b.WriteString(strings.ToUpper(part[:1]) + part[1:])
	}
	return b.String()
}

func roundTripFixture[T any](t *testing.T, def string, raw []byte) {
	t.Helper()
	var val T
	if err := json.Unmarshal(raw, &val); err != nil {
		t.Fatalf("unmarshal into %s failed: %v", def, err)
	}
	back, err := json.Marshal(&val)
	if err != nil {
		t.Fatalf("marshal %s failed: %v", def, err)
	}
	if err := schematest.Check(def, back); err != nil {
		t.Fatalf("re-marshaled %s fails JSON Schema: %v\nbody: %s", def, err, back)
	}
	wantVal := decodeExactJSON(t, raw)
	gotVal := decodeExactJSON(t, back)
	if !reflect.DeepEqual(gotVal, wantVal) {
		t.Fatalf("%s round-trip changed JSON value\nwant: %#v\ngot:  %#v\nmarshaled: %s", def, wantVal, gotVal, back)
	}
}

func TestEveryFixtureRoundTripsAndPassesSchema(t *testing.T) {
	dir := filepath.Join(schematest.SchemaDir(), "fixtures")
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var files []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".json") {
			files = append(files, e.Name())
		}
	}
	if len(files) < 20 {
		t.Fatalf("expected at least 20 fixtures, got %d", len(files))
	}

	for _, name := range files {
		t.Run(name, func(t *testing.T) {
			raw, err := os.ReadFile(filepath.Join(dir, name))
			if err != nil {
				t.Fatal(err)
			}
			def := defOf(name)
			if err := schematest.Check(def, raw); err != nil {
				t.Fatalf("fixture fails $defs/%s: %v", def, err)
			}
			switch def {
			case "Boot":
				roundTripFixture[schema.Boot](t, def, raw)
			case "Page":
				roundTripFixture[schema.Page](t, def, raw)
			case "Rows":
				roundTripFixture[schema.Rows](t, def, raw)
			case "Record":
				roundTripFixture[schema.Record](t, def, raw)
			case "Saved":
				roundTripFixture[schema.Saved](t, def, raw)
			case "Options":
				roundTripFixture[schema.Options](t, def, raw)
			case "ActionResult":
				roundTripFixture[schema.ActionResult](t, def, raw)
			case "Me":
				roundTripFixture[schema.Me](t, def, raw)
			case "Error":
				roundTripFixture[schema.Error](t, def, raw)
			case "ValidationError":
				roundTripFixture[schema.ValidationError](t, def, raw)
			case "StatsData":
				roundTripFixture[schema.StatsData](t, def, raw)
			case "TableWidgetData":
				roundTripFixture[schema.TableWidgetData](t, def, raw)
			case "LoginRequest":
				roundTripFixture[schema.LoginRequest](t, def, raw)
			case "BulkActionRequest":
				roundTripFixture[schema.BulkActionRequest](t, def, raw)
			case "RecordInput":
				roundTripFixture[schema.RecordInput](t, def, raw)
			default:
				t.Fatalf("no Go type mapped for $defs/%s", def)
			}
		})
	}
}

type schemaDoc struct {
	Defs map[string]schemaDef `json:"$defs"`
}

type schemaDef struct {
	Enum       []any                 `json:"enum"`
	OneOf      []schemaRef           `json:"oneOf"`
	Properties map[string]schemaProp `json:"properties"`
}

type schemaRef struct {
	Ref string `json:"$ref"`
}

type schemaProp struct {
	Const any   `json:"const"`
	Enum  []any `json:"enum"`
}

func stringEnum(t *testing.T, items []any) []string {
	t.Helper()
	out := make([]string, 0, len(items))
	for _, item := range items {
		s, ok := item.(string)
		if !ok {
			t.Fatalf("expected string enum item, got %T (%v)", item, item)
		}
		out = append(out, s)
	}
	return out
}

func loadSchemaDoc(t *testing.T) schemaDoc {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "tinoleaf.schema.json"))
	if err != nil {
		t.Fatal(err)
	}
	var doc schemaDoc
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	return doc
}

func TestAllKindsFixtureCoversEverySchemaNodeType(t *testing.T) {
	doc := loadSchemaDoc(t)

	// Collect every $defs entry with properties.type.const so no new tagged def can be overlooked.
	constDefs := make(map[string]string)
	for defName, def := range doc.Defs {
		if prop, ok := def.Properties["type"]; ok {
			if tag, ok := prop.Const.(string); ok && tag != "" {
				constDefs[defName] = tag
			}
		}
	}

	// Map each union variant and action enum to its prefix:tag key.
	schemaTypes := make(map[string]bool)
	seenConstDefs := make(map[string]bool)
	unions := []struct {
		def    string
		prefix string
	}{
		{"Column", "column"},
		{"Filter", "filter"},
		{"Field", "field"},
		{"Widget", "widget"},
	}
	for _, u := range unions {
		def, ok := doc.Defs[u.def]
		if !ok {
			t.Fatalf("schema missing $defs/%s", u.def)
		}
		for _, ref := range def.OneOf {
			target := strings.TrimPrefix(ref.Ref, "#/$defs/")
			tag, ok := constDefs[target]
			if !ok {
				t.Fatalf("$defs/%s variant %s has no properties.type.const", u.def, target)
			}
			seenConstDefs[target] = true
			schemaTypes[u.prefix+":"+tag] = true
		}
	}
	for defName := range constDefs {
		if !seenConstDefs[defName] {
			t.Fatalf("$defs/%s defines properties.type.const=%q but is not checked by this test", defName, constDefs[defName])
		}
	}
	for _, action := range []struct {
		def    string
		prefix string
	}{
		{"RowAction", "action"},
		{"BulkAction", "bulk_action"},
	} {
		for _, tag := range stringEnum(t, doc.Defs[action.def].Properties["type"].Enum) {
			schemaTypes[action.prefix+":"+tag] = true
		}
	}

	// Read page.all-kinds.json into schema.Page and verify every Go concrete type appears.
	raw, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", "page.all-kinds.json"))
	if err != nil {
		t.Fatal(err)
	}
	var page schema.Page
	if err := json.Unmarshal(raw, &page); err != nil {
		t.Fatalf("unmarshal page.all-kinds.json: %v", err)
	}

	gotTypes := make(map[string]bool)
	if page.Table != nil {
		for _, col := range page.Table.Columns {
			switch col.(type) {
			case schema.TextColumn:
				gotTypes["column:text"] = true
			case schema.NumberColumn:
				gotTypes["column:number"] = true
			case schema.MoneyColumn:
				gotTypes["column:money"] = true
			case schema.BadgeColumn:
				gotTypes["column:badge"] = true
			case schema.ToggleColumn:
				gotTypes["column:toggle"] = true
			case schema.DateColumn:
				gotTypes["column:date"] = true
			default:
				t.Fatalf("unexpected Column type %T", col)
			}
		}
		for _, flt := range page.Table.Filters {
			switch flt.(type) {
			case schema.SelectFilter:
				gotTypes["filter:select"] = true
			case schema.TernaryFilter:
				gotTypes["filter:ternary"] = true
			default:
				t.Fatalf("unexpected Filter type %T", flt)
			}
		}
		for _, act := range page.Table.Actions {
			gotTypes["action:"+string(act.Type)] = true
		}
		for _, act := range page.Table.BulkActions {
			gotTypes["bulk_action:"+string(act.Type)] = true
		}
	}
	if page.Form != nil {
		for _, sec := range page.Form.Sections {
			for _, fld := range sec.Fields {
				switch fld.(type) {
				case schema.TextField:
					gotTypes["field:text"] = true
				case schema.TextareaField:
					gotTypes["field:textarea"] = true
				case schema.SelectField:
					gotTypes["field:select"] = true
				case schema.ToggleField:
					gotTypes["field:toggle"] = true
				case schema.NumberField:
					gotTypes["field:number"] = true
				case schema.MoneyField:
					gotTypes["field:money"] = true
				case schema.DateField:
					gotTypes["field:date"] = true
				case schema.DatetimeField:
					gotTypes["field:datetime"] = true
				default:
					t.Fatalf("unexpected Field type %T", fld)
				}
			}
		}
	}
	for _, w := range page.Widgets {
		switch w.(type) {
		case schema.StatsWidget:
			gotTypes["widget:stats"] = true
		case schema.TableWidget:
			gotTypes["widget:table"] = true
		default:
			t.Fatalf("unexpected Widget type %T", w)
		}
	}

	if !maps.Equal(gotTypes, schemaTypes) {
		want := slices.Sorted(maps.Keys(schemaTypes))
		got := slices.Sorted(maps.Keys(gotTypes))
		t.Fatalf("node types mismatch\nschema: %v\ngo:     %v", want, got)
	}
}

func TestIconsAndColorsMatchJSONSchema(t *testing.T) {
	doc := loadSchemaDoc(t)

	wantIcons := stringEnum(t, doc.Defs["Icon"].Enum)
	gotIcons := make([]string, 0, len(schema.AllIcons()))
	for _, icon := range schema.AllIcons() {
		raw, err := json.Marshal(icon)
		if err != nil {
			t.Fatal(err)
		}
		var decoded schema.Icon
		if err := json.Unmarshal(raw, &decoded); err != nil {
			t.Fatal(err)
		}
		if decoded != icon {
			t.Fatalf("icon round-trip mismatch: %q != %q", decoded, icon)
		}
		gotIcons = append(gotIcons, string(icon))
	}
	if !slices.Equal(gotIcons, wantIcons) {
		t.Fatalf("AllIcons mismatch\nwant: %v\ngot:  %v", wantIcons, gotIcons)
	}

	wantColors := stringEnum(t, doc.Defs["Color"].Enum)
	gotColors := make([]string, 0, len(schema.AllColors()))
	for _, color := range schema.AllColors() {
		raw, err := json.Marshal(color)
		if err != nil {
			t.Fatal(err)
		}
		var decoded schema.Color
		if err := json.Unmarshal(raw, &decoded); err != nil {
			t.Fatal(err)
		}
		if decoded != color {
			t.Fatalf("color round-trip mismatch: %q != %q", decoded, color)
		}
		gotColors = append(gotColors, string(color))
	}
	if !slices.Equal(gotColors, wantColors) {
		t.Fatalf("AllColors mismatch\nwant: %v\ngot:  %v", wantColors, gotColors)
	}

	// Verify declared Go constants in package schema have no missing or extra Icon/Color constants.
	fset := token.NewFileSet()
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	constIcons := make(map[string]bool)
	constColors := make(map[string]bool)
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".go") || strings.HasSuffix(e.Name(), "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fset, e.Name(), nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, decl := range file.Decls {
			gen, ok := decl.(*ast.GenDecl)
			if !ok || gen.Tok != token.CONST {
				continue
			}
			for _, spec := range gen.Specs {
				vs := spec.(*ast.ValueSpec)
				ident, ok := vs.Type.(*ast.Ident)
				if !ok || (ident.Name != "Icon" && ident.Name != "Color") {
					continue
				}
				for i, name := range vs.Names {
					if !name.IsExported() {
						continue
					}
					lit, ok := vs.Values[i].(*ast.BasicLit)
					if !ok || lit.Kind != token.STRING {
						t.Fatalf("constant %s has non-string value", name.Name)
					}
					val, err := strconv.Unquote(lit.Value)
					if err != nil {
						t.Fatal(err)
					}
					if ident.Name == "Icon" {
						if constIcons[val] {
							t.Fatalf("duplicate Icon constant value %q", val)
						}
						constIcons[val] = true
					} else {
						if constColors[val] {
							t.Fatalf("duplicate Color constant value %q", val)
						}
						constColors[val] = true
					}
				}
			}
		}
	}

	wantIconSet := make(map[string]bool, len(wantIcons))
	for _, v := range wantIcons {
		wantIconSet[v] = true
	}
	if !maps.Equal(constIcons, wantIconSet) {
		t.Fatalf("Icon constants do not match schema\nwant: %v\ngot:  %v",
			slices.Sorted(maps.Keys(wantIconSet)), slices.Sorted(maps.Keys(constIcons)))
	}

	wantColorSet := make(map[string]bool, len(wantColors))
	for _, v := range wantColors {
		wantColorSet[v] = true
	}
	if !maps.Equal(constColors, wantColorSet) {
		t.Fatalf("Color constants do not match schema\nwant: %v\ngot:  %v",
			slices.Sorted(maps.Keys(wantColorSet)), slices.Sorted(maps.Keys(constColors)))
	}
}

func TestZeroValues(t *testing.T) {
	t.Run("Page empty required slices marshal as empty arrays", func(t *testing.T) {
		page := schema.Page{
			Schema: schema.SchemaVersion,
			Panel: schema.PanelInfo{
				ID:       "admin",
				Path:     "/admin",
				Brand:    schema.Brand{Name: "Shop"},
				Locale:   schema.LocaleVi,
				Timezone: "Asia/Ho_Chi_Minh",
			},
			Page: schema.PageMeta{
				Kind:  schema.PageKindList,
				Title: "Empty",
			},
			Table: &schema.Table{},
			Form: &schema.Form{
				Sections: []schema.Section{{}},
			},
		}
		raw, err := json.Marshal(page)
		if err != nil {
			t.Fatal(err)
		}
		obj := decodeExactJSON(t, raw).(map[string]any)
		nav, ok := obj["navigation"].([]any)
		if !ok || len(nav) != 0 {
			t.Fatalf("expected navigation=[], got %#v", obj["navigation"])
		}
		if _, exists := obj["widgets"]; exists {
			t.Fatalf("expected widgets omitted when empty, got %#v", obj["widgets"])
		}
		tbl := obj["table"].(map[string]any)
		cols, ok := tbl["columns"].([]any)
		if !ok || len(cols) != 0 {
			t.Fatalf("expected table.columns=[], got %#v", tbl["columns"])
		}
		for _, omitted := range []string{"filters", "actions", "bulk_actions", "default_sort", "per_page", "empty_state"} {
			if _, exists := tbl[omitted]; exists {
				t.Fatalf("expected table.%s omitted, got %#v", omitted, tbl[omitted])
			}
		}
		frm := obj["form"].(map[string]any)
		secs := frm["sections"].([]any)
		sec0 := secs[0].(map[string]any)
		flds, ok := sec0["fields"].([]any)
		if !ok || len(flds) != 0 {
			t.Fatalf("expected form.sections[0].fields=[], got %#v", sec0["fields"])
		}
		if _, exists := sec0["aside"]; exists {
			t.Fatalf("expected section.aside omitted when false, got %#v", sec0["aside"])
		}
	})

	t.Run("TextColumn omits false flags and unset optional keys", func(t *testing.T) {
		col := schema.TextColumn{
			Name:     "name",
			Label:    "Tên",
			Sortable: false,
		}
		raw, err := json.Marshal(col)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "TextColumn", raw)
		obj := decodeExactJSON(t, raw).(map[string]any)
		if obj["type"] != "text" {
			t.Fatalf("expected type=text, got %#v", obj["type"])
		}
		for _, omitted := range []string{"sortable", "searchable", "hide_below", "description", "mono", "copyable"} {
			if _, exists := obj[omitted]; exists {
				t.Fatalf("expected %s omitted, got %#v", omitted, obj[omitted])
			}
		}
	})

	t.Run("Rows with nil From and To marshals null and empty data array", func(t *testing.T) {
		rows := schema.Rows{
			CurrentPage: 1,
			LastPage:    1,
			PerPage:     25,
		}
		raw, err := json.Marshal(rows)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Rows", raw)
		obj := decodeExactJSON(t, raw).(map[string]any)
		if from, exists := obj["from"]; !exists || from != nil {
			t.Fatalf("expected from=null, exists=%v val=%#v", exists, from)
		}
		if to, exists := obj["to"]; !exists || to != nil {
			t.Fatalf("expected to=null, exists=%v val=%#v", exists, to)
		}
		data, ok := obj["data"].([]any)
		if !ok || len(data) != 0 {
			t.Fatalf("expected data=[], got %#v", obj["data"])
		}
		for _, omitted := range []string{"path", "first_page_url", "last_page_url", "next_page_url", "prev_page_url", "links"} {
			if _, exists := obj[omitted]; exists {
				t.Fatalf("expected %s omitted, got %#v", omitted, obj[omitted])
			}
		}
	})

	t.Run("Scalar preserves exact large integers and rejects non-scalars", func(t *testing.T) {
		const bigInt = int64(9007199254740993) // 2^53 + 1, not exact in float64
		row := schema.Row{
			Key: "1",
			Can: schema.RowCan{Update: true, Delete: false},
			Values: map[string]schema.Scalar{
				"big":    schema.Int(bigInt),
				"ratio":  schema.Float(2.5),
				"label":  schema.String("Bánh"),
				"active": schema.Bool(true),
				"empty":  schema.Null(),
			},
		}
		raw, err := json.Marshal(row)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Row", raw)
		var decoded schema.Row
		if err := json.Unmarshal(raw, &decoded); err != nil {
			t.Fatal(err)
		}
		if got := string(decoded.Values["big"].Raw()); got != "9007199254740993" {
			t.Fatalf("large integer precision lost: got %q", got)
		}
		if !decoded.Values["empty"].IsNull() {
			t.Fatalf("expected empty to be null")
		}
		var bad schema.Scalar
		if err := json.Unmarshal([]byte(`[1, 2]`), &bad); err == nil {
			t.Fatalf("expected Scalar to reject JSON array")
		}
		if err := json.Unmarshal([]byte(`{"a": 1}`), &bad); err == nil {
			t.Fatalf("expected Scalar to reject JSON object")
		}
		if _, err := json.Marshal(schema.Float(math.NaN())); err == nil {
			t.Fatalf("expected non-finite Float Scalar to fail marshaling")
		}
	})

	t.Run("Field defaults keep false and 0 while omitting unset", func(t *testing.T) {
		toggle := schema.ToggleField{Name: "on", Label: "On", Default: schema.Bool(false)}
		raw, err := json.Marshal(toggle)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "ToggleField", raw)
		obj := decodeExactJSON(t, raw).(map[string]any)
		if v, ok := obj["default"].(bool); !ok || v {
			t.Fatalf("expected default=false, got %#v", obj["default"])
		}

		num := schema.NumberField{Name: "stock", Label: "Stock", Default: schema.Int(0)}
		raw, err = json.Marshal(num)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "NumberField", raw)
		obj = decodeExactJSON(t, raw).(map[string]any)
		if obj["default"] != exactNumber("0") {
			t.Fatalf("expected default=0, got %#v", obj["default"])
		}

		unset := schema.ToggleField{Name: "on", Label: "On"}
		raw, err = json.Marshal(unset)
		if err != nil {
			t.Fatal(err)
		}
		obj = decodeExactJSON(t, raw).(map[string]any)
		if _, exists := obj["default"]; exists {
			t.Fatalf("expected unset default omitted, got %#v", obj["default"])
		}
	})

	t.Run("PaginatorLink keeps explicit null page and omits absent page", func(t *testing.T) {
		var withoutPage schema.PaginatorLink
		if err := json.Unmarshal([]byte(`{"url":null,"label":"Previous","active":false}`), &withoutPage); err != nil {
			t.Fatal(err)
		}
		back, err := json.Marshal(withoutPage)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "PaginatorLink", back)
		obj := decodeExactJSON(t, back).(map[string]any)
		if _, exists := obj["page"]; exists {
			t.Fatalf("expected absent page to stay omitted, got %#v", obj["page"])
		}

		built := schema.PaginatorLink{Label: "Next"}
		back, err = json.Marshal(built)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "PaginatorLink", back)
		obj = decodeExactJSON(t, back).(map[string]any)
		if pageVal, exists := obj["page"]; !exists || pageVal != nil {
			t.Fatalf("expected Go-constructed PaginatorLink to emit page=null, exists=%v val=%#v", exists, pageVal)
		}
	})
}

func TestUnknownNodeTypeFailsNamingTheType(t *testing.T) {
	t.Run("unknown column chart", func(t *testing.T) {
		var cols schema.Columns
		err := json.Unmarshal([]byte(`[{"type":"chart","name":"rev","label":"Revenue"}]`), &cols)
		if err == nil {
			t.Fatal("expected error reading column with type chart")
		}
		if !strings.Contains(err.Error(), "chart") {
			t.Fatalf("error %q does not name unknown type \"chart\"", err.Error())
		}
	})

	t.Run("unknown column inside Table", func(t *testing.T) {
		var tbl schema.Table
		err := json.Unmarshal([]byte(`{"columns":[{"type":"chart","name":"rev","label":"Revenue"}]}`), &tbl)
		if err == nil {
			t.Fatal("expected error reading table with chart column")
		}
		if !strings.Contains(err.Error(), "chart") {
			t.Fatalf("error %q does not name unknown type \"chart\"", err.Error())
		}
	})

	t.Run("mismatched type on concrete column", func(t *testing.T) {
		var col schema.TextColumn
		err := json.Unmarshal([]byte(`{"type":"chart","name":"rev","label":"Revenue"}`), &col)
		if err == nil || !strings.Contains(err.Error(), "chart") {
			t.Fatalf("expected error naming chart, got %v", err)
		}
	})

	t.Run("unknown filter, field, widget", func(t *testing.T) {
		var filters schema.Filters
		if err := json.Unmarshal([]byte(`[{"type":"date_range","name":"at","label":"At"}]`), &filters); err == nil || !strings.Contains(err.Error(), "date_range") {
			t.Fatalf("expected error naming date_range, got %v", err)
		}
		var fields schema.Fields
		if err := json.Unmarshal([]byte(`[{"type":"file","name":"photo","label":"Photo"}]`), &fields); err == nil || !strings.Contains(err.Error(), "file") {
			t.Fatalf("expected error naming file, got %v", err)
		}
		var widgets schema.Widgets
		if err := json.Unmarshal([]byte(`[{"type":"chart","id":"rev"}]`), &widgets); err == nil || !strings.Contains(err.Error(), "chart") {
			t.Fatalf("expected error naming chart, got %v", err)
		}
	})
}

func TestEveryExportedIdentifierIsDocumented(t *testing.T) {
	fset := token.NewFileSet()
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".go") || strings.HasSuffix(e.Name(), "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fset, e.Name(), nil, parser.ParseComments)
		if err != nil {
			t.Fatal(err)
		}
		for _, decl := range file.Decls {
			switch d := decl.(type) {
			case *ast.FuncDecl:
				if !d.Name.IsExported() {
					continue
				}
				if d.Recv != nil && len(d.Recv.List) > 0 {
					recv := d.Recv.List[0].Type
					if star, ok := recv.(*ast.StarExpr); ok {
						recv = star.X
					}
					if ident, ok := recv.(*ast.Ident); ok && !ident.IsExported() {
						continue
					}
				}
				if d.Doc == nil {
					t.Errorf("%s: exported func/method %s has no doc comment", e.Name(), d.Name.Name)
				}
			case *ast.GenDecl:
				for _, spec := range d.Specs {
					switch s := spec.(type) {
					case *ast.TypeSpec:
						if s.Name.IsExported() && s.Doc == nil && d.Doc == nil {
							t.Errorf("%s: exported type %s has no doc comment", e.Name(), s.Name.Name)
						}
					case *ast.ValueSpec:
						for _, name := range s.Names {
							if name.IsExported() && s.Doc == nil && d.Doc == nil {
								t.Errorf("%s: exported value %s has no doc comment", e.Name(), name.Name)
							}
						}
					}
				}
			}
		}
	}
}
