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
	if strings.HasPrefix(file, "widget-data.chart-") {
		return "ChartWidgetData"
	}
	if strings.HasPrefix(file, "global-search.") {
		return "GlobalSearchResponse"
	}
	if strings.HasPrefix(file, "notifications-list.") {
		return "NotificationsListResponse"
	}
	if strings.HasPrefix(file, "table-preference.") {
		return "TablePreferencePayload"
	}
	if strings.HasPrefix(file, "saved-views-list.") {
		return "SavedViewsListResponse"
	}
	if strings.HasPrefix(file, "tab-counts.") {
		return "TabCountsResponse"
	}
	if file == "error.record-conflict.json" {
		return "RecordConflictError"
	}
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
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".json") && e.Name() != "vn-validation-vectors.json" {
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
			case "Form":
				roundTripFixture[schema.Form](t, def, raw)
			case "Rows":
				roundTripFixture[schema.Rows](t, def, raw)
			case "Record":
				roundTripFixture[schema.Record](t, def, raw)
			case "InfolistRecord":
				roundTripFixture[schema.InfolistRecord](t, def, raw)
			case "Saved":
				roundTripFixture[schema.Saved](t, def, raw)
			case "Options":
				roundTripFixture[schema.Options](t, def, raw)
			case "OptionsRequest":
				roundTripFixture[schema.OptionsRequest](t, def, raw)
			case "ActionResult":
				roundTripFixture[schema.ActionResult](t, def, raw)
			case "ActionRequest":
				roundTripFixture[schema.ActionRequest](t, def, raw)
			case "Me":
				roundTripFixture[schema.Me](t, def, raw)
			case "Error":
				roundTripFixture[schema.Error](t, def, raw)
			case "ValidationError":
				roundTripFixture[schema.ValidationError](t, def, raw)
			case "RecordConflictError":
				roundTripFixture[schema.RecordConflictError](t, def, raw)
			case "StatsData":
				roundTripFixture[schema.StatsData](t, def, raw)
			case "TableWidgetData":
				roundTripFixture[schema.TableWidgetData](t, def, raw)
			case "ChartWidgetData":
				roundTripFixture[schema.ChartWidgetData](t, def, raw)
			case "LoginRequest":
				roundTripFixture[schema.LoginRequest](t, def, raw)
			case "ForgotPasswordRequest":
				roundTripFixture[schema.ForgotPasswordRequest](t, def, raw)
			case "ResetPasswordRequest":
				roundTripFixture[schema.ResetPasswordRequest](t, def, raw)
			case "BulkActionRequest":
				roundTripFixture[schema.BulkActionRequest](t, def, raw)
			case "ReorderRequest":
				roundTripFixture[schema.ReorderRequest](t, def, raw)
			case "RecordInput":
				roundTripFixture[schema.RecordInput](t, def, raw)
			case "AttachRequest":
				roundTripFixture[schema.AttachRequest](t, def, raw)
			case "DetachRequest":
				roundTripFixture[schema.DetachRequest](t, def, raw)
			case "CsvImportResult":
				roundTripFixture[schema.CSVImportResult](t, def, raw)
			case "CsvImportFailed":
				roundTripFixture[schema.CSVImportFailed](t, def, raw)
			case "GlobalSearchResponse":
				roundTripFixture[schema.GlobalSearchResponse](t, def, raw)
			case "FileItem":
				roundTripFixture[schema.FileItem](t, def, raw)
			case "NotificationsListResponse":
				roundTripFixture[schema.NotificationsListResponse](t, def, raw)
			case "NotificationsUnreadCount":
				roundTripFixture[schema.NotificationsUnreadCount](t, def, raw)
			case "LoginChallengeResponse":
				roundTripFixture[schema.LoginChallengeResponse](t, def, raw)
			case "TwoFactorSetupResponse":
				roundTripFixture[schema.TwoFactorSetupResponse](t, def, raw)
			case "RecoveryCodesResponse":
				roundTripFixture[schema.RecoveryCodesResponse](t, def, raw)
			case "SessionsResponse":
				roundTripFixture[schema.SessionsResponse](t, def, raw)
			case "ContextChoices":
				roundTripFixture[schema.ContextChoices](t, def, raw)
			case "FilterQuery":
				roundTripFixture[schema.FilterQuery](t, def, raw)
			case "TablePreferencePayload":
				roundTripFixture[schema.TablePreferencePayload](t, def, raw)
			case "CellUpdateRequest":
				roundTripFixture[schema.CellUpdateRequest](t, def, raw)
			case "SavedViewsListResponse":
				roundTripFixture[schema.SavedViewsListResponse](t, def, raw)
			case "TabCountsResponse":
				roundTripFixture[schema.TabCountsResponse](t, def, raw)
			case "ListKpisData":
				roundTripFixture[schema.ListKPIsData](t, def, raw)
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
	Ref        string                `json:"$ref"`
	Properties map[string]schemaProp `json:"properties"`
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
		{"Entry", "entry"},
		{"Widget", "widget"},
		{"CustomPageBlock", "custom_page_block"},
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
	for _, action := range []struct {
		def    string
		prefix string
	}{
		{"RowAction", "action"},
		{"BulkAction", "bulk_action"},
	} {
		def, ok := doc.Defs[action.def]
		if !ok {
			t.Fatalf("schema missing $defs/%s", action.def)
		}
		for _, branch := range def.OneOf {
			if branch.Ref != "" {
				target := strings.TrimPrefix(branch.Ref, "#/$defs/")
				tag, ok := constDefs[target]
				if !ok {
					t.Fatalf("$defs/%s variant %s has no properties.type.const", action.def, target)
				}
				seenConstDefs[target] = true
				schemaTypes[action.prefix+":"+tag] = true
			} else {
				for _, tag := range stringEnum(t, branch.Properties["type"].Enum) {
					schemaTypes[action.prefix+":"+tag] = true
				}
			}
		}
	}
	if secItemDef, ok := doc.Defs["SectionItem"]; ok {
		for _, branch := range secItemDef.OneOf {
			target := strings.TrimPrefix(branch.Ref, "#/$defs/")
			if tag, ok := constDefs[target]; ok {
				seenConstDefs[target] = true
				schemaTypes["section_item:"+tag] = true
			}
		}
	}
	for defName := range constDefs {
		if !seenConstDefs[defName] {
			t.Fatalf("$defs/%s defines properties.type.const=%q but is not checked by this test", defName, constDefs[defName])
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

	// Only Rust builds month filters, so they stand in a fixture of their own.
	raw, err = os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", "page.row-extras.json"))
	if err != nil {
		t.Fatal(err)
	}
	var extras schema.Page
	if err := json.Unmarshal(raw, &extras); err != nil {
		t.Fatalf("unmarshal page.row-extras.json: %v", err)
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
			case schema.ImageColumn:
				gotTypes["column:image"] = true
			default:
				t.Fatalf("unexpected Column type %T", col)
			}
		}
		for _, flt := range append(page.Table.Filters, extras.Table.Filters...) {
			switch flt.(type) {
			case schema.MonthFilter:
				gotTypes["filter:month"] = true
			case schema.SelectFilter:
				gotTypes["filter:select"] = true
			case schema.TernaryFilter:
				gotTypes["filter:ternary"] = true
			case schema.DateRangeFilter:
				gotTypes["filter:date_range"] = true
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
	recordField := func(fld schema.Field) {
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
		case schema.MultiSelectField:
			gotTypes["field:multi_select"] = true
		case schema.CheckboxListField:
			gotTypes["field:checkbox_list"] = true
		case schema.RadioField:
			gotTypes["field:radio"] = true
		case schema.TagsField:
			gotTypes["field:tags"] = true
		case schema.FileUploadField:
			gotTypes["field:file_upload"] = true
		case schema.JSONField:
			gotTypes["field:json"] = true
		case schema.RepeaterField:
			gotTypes["field:repeater"] = true
		default:
			t.Fatalf("unexpected Field type %T", fld)
		}
	}
	recordSection := func(sec schema.Section) {
		for _, fld := range sec.Fields {
			recordField(fld)
		}
		for _, item := range sec.Items {
			switch v := item.(type) {
			case schema.Fieldset:
				gotTypes["section_item:fieldset"] = true
				for _, fld := range v.Fields {
					recordField(fld)
				}
			case schema.Field:
				recordField(v)
			default:
				t.Fatalf("unexpected SectionItem type %T", item)
			}
		}
	}
	if page.Form != nil {
		for _, sec := range page.Form.Sections {
			recordSection(sec)
		}
		if len(page.Form.Tabs) == 0 {
			t.Fatalf("page.all-kinds.json must cover form.tabs")
		}
		for _, tab := range page.Form.Tabs {
			for _, sec := range tab.Sections {
				recordSection(sec)
			}
		}
	}
	if page.Infolist != nil {
		for _, sec := range page.Infolist.Sections {
			for _, ent := range sec.Entries {
				switch ent.(type) {
				case schema.TextEntry:
					gotTypes["entry:text"] = true
				case schema.NumberEntry:
					gotTypes["entry:number"] = true
				case schema.MoneyEntry:
					gotTypes["entry:money"] = true
				case schema.BadgeEntry:
					gotTypes["entry:badge"] = true
				case schema.BooleanEntry:
					gotTypes["entry:boolean"] = true
				case schema.DateEntry:
					gotTypes["entry:date"] = true
				case schema.ImageEntry:
					gotTypes["entry:image"] = true
				case schema.JSONEntry:
					gotTypes["entry:json"] = true
				case schema.AppEntry:
					gotTypes["entry:app"] = true
				default:
					t.Fatalf("unexpected Entry type %T", ent)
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
		case schema.ChartWidget:
			gotTypes["widget:chart"] = true
		default:
			t.Fatalf("unexpected Widget type %T", w)
		}
	}
	for _, blk := range page.Blocks {
		switch blk.(type) {
		case schema.CustomPageWidgetGroup:
			gotTypes["custom_page_block:widgets"] = true
		case schema.CustomPageTableBlock:
			gotTypes["custom_page_block:table"] = true
		case schema.CustomPageFormBlock:
			gotTypes["custom_page_block:form"] = true
		case schema.CustomPageAppBlock:
			gotTypes["custom_page_block:app"] = true
		default:
			t.Fatalf("unexpected CustomPageBlock type %T", blk)
		}
	}
	if page.Table == nil || page.Table.CSVExport == nil || page.Table.CSVImport == nil {
		t.Fatalf("page.all-kinds.json must cover table.csv_export and table.csv_import")
	}
	relKinds := make(map[schema.RelationKind]bool)
	for _, rel := range page.Relations {
		relKinds[rel.Kind] = true
	}
	if !relKinds[schema.RelationKindHasMany] || !relKinds[schema.RelationKindBelongsToMany] {
		t.Fatalf("page.all-kinds.json must cover both relation kinds, got %v", relKinds)
	}
	if page.GlobalSearch == nil {
		t.Fatalf("page.all-kinds.json must cover global_search")
	}
	if len(page.Panels) < 2 {
		t.Fatalf("page.all-kinds.json must cover panels with at least 2 entries, got %d", len(page.Panels))
	}
	if page.Notifications == nil {
		t.Fatalf("page.all-kinds.json must cover notifications")
	}
	var hasLimit, hasSelectDefault, hasTernaryDefault, hasDisabledWhen bool
	var hasTableReorderable, hasVisibleWhen, hasNestedRepeater bool
	var hasColumnLink, hasEntryLink, hasSelectServerOptions, hasMultiSelectServerOptions bool
	var hasChromeColor, hasLoginScene, hasRowLinkAction, hasHeaderLinkAction, hasEmptyStateAction bool
	if page.Panel.Brand.ChromeColor != "" {
		hasChromeColor = true
	}
	if page.Panel.Brand.LoginScene {
		hasLoginScene = true
	}
	if page.Table != nil {
		if page.Table.Reorderable {
			hasTableReorderable = true
		}
		if page.Table.EmptyState != nil && page.Table.EmptyState.Action != nil {
			hasEmptyStateAction = true
		}
		for _, act := range page.Table.Actions {
			if act.Custom != nil && act.Custom.Link && act.Custom.NewTab {
				hasRowLinkAction = true
			}
		}
		for _, col := range page.Table.Columns {
			if tc, ok := col.(schema.TextColumn); ok {
				if tc.Limit > 0 {
					hasLimit = true
				}
				if tc.Link != "" {
					hasColumnLink = true
				}
			}
		}
		for _, flt := range page.Table.Filters {
			switch f := flt.(type) {
			case schema.SelectFilter:
				if f.Default != "" {
					hasSelectDefault = true
				}
			case schema.TernaryFilter:
				if f.Default != nil {
					hasTernaryDefault = true
				}
			}
		}
	}
	if page.Infolist != nil {
		for _, sec := range page.Infolist.Sections {
			for _, ent := range sec.Entries {
				if te, ok := ent.(schema.TextEntry); ok && te.Link != "" {
					hasEntryLink = true
				}
			}
		}
	}
	if page.Form != nil {
		for _, sec := range page.Form.Sections {
			for _, fld := range sec.Fields {
				switch f := fld.(type) {
				case schema.SelectField:
					if f.OptionsFromServer && len(f.DependsOn) > 0 {
						hasSelectServerOptions = true
					}
				case schema.MultiSelectField:
					if f.OptionsFromServer && len(f.DependsOn) > 0 {
						hasMultiSelectServerOptions = true
					}
				case schema.TextareaField:
					if f.DisabledWhen != nil {
						hasDisabledWhen = true
					}
					if f.VisibleWhen != nil {
						hasVisibleWhen = true
					}
				case schema.JSONField:
					if f.DisabledWhen != nil {
						hasDisabledWhen = true
					}
					if f.VisibleWhen != nil {
						hasVisibleWhen = true
					}
				case schema.RepeaterField:
					if f.VisibleWhen != nil {
						hasVisibleWhen = true
					}
					for _, sub := range f.Fields {
						if nested, ok := sub.(schema.RepeaterField); ok {
							hasNestedRepeater = true
							if nested.VisibleWhen != nil {
								hasVisibleWhen = true
							}
						}
					}
				}
			}
		}
	}
	if !hasLimit || !hasSelectDefault || !hasTernaryDefault || !hasDisabledWhen {
		t.Fatalf("page.all-kinds.json must cover v1.7 fields: limit=%v selectDefault=%v ternaryDefault=%v disabledWhen=%v",
			hasLimit, hasSelectDefault, hasTernaryDefault, hasDisabledWhen)
	}
	if !hasTableReorderable || !hasVisibleWhen || !hasNestedRepeater {
		t.Fatalf("page.all-kinds.json must cover v1.8 fields: tableReorderable=%v visibleWhen=%v nestedRepeater=%v",
			hasTableReorderable, hasVisibleWhen, hasNestedRepeater)
	}
	if !hasColumnLink || !hasEntryLink || !hasSelectServerOptions || !hasMultiSelectServerOptions {
		t.Fatalf("page.all-kinds.json must cover v1.9 fields: columnLink=%v entryLink=%v selectServerOptions=%v multiSelectServerOptions=%v",
			hasColumnLink, hasEntryLink, hasSelectServerOptions, hasMultiSelectServerOptions)
	}
	for _, act := range page.Actions {
		if act.Link && act.URL != "" {
			hasHeaderLinkAction = true
		}
	}
	if !hasChromeColor || !hasRowLinkAction || !hasHeaderLinkAction || !hasEmptyStateAction {
		t.Fatalf("page.all-kinds.json must cover v1.10 fields: chromeColor=%v rowLinkAction=%v headerLinkAction=%v emptyStateAction=%v",
			hasChromeColor, hasRowLinkAction, hasHeaderLinkAction, hasEmptyStateAction)
	}
	if !hasLoginScene {
		t.Fatalf("page.all-kinds.json must cover v1.11 Brand.login_scene")
	}
	if page.Cluster == nil || len(page.Cluster.Sections) == 0 {
		t.Fatalf("page.all-kinds.json must cover v1.12 Page.cluster")
	}
	if !page.Panel.CompactTopbar || page.Panel.Brand.LoginHero == nil || page.Panel.ContextPicker == nil {
		t.Fatalf("page.all-kinds.json must cover v1.13 fields: compactTopbar=%v loginHero=%v contextPicker=%v",
			page.Panel.CompactTopbar, page.Panel.Brand.LoginHero != nil, page.Panel.ContextPicker != nil)
	}
	var hasEditableCol bool
	for _, col := range page.Table.Columns {
		if mc, ok := col.(schema.MoneyColumn); ok && mc.Editable != nil {
			hasEditableCol = true
		}
	}
	if !hasEditableCol {
		t.Fatalf("page.all-kinds.json must cover v1.15 editable columns")
	}
	if len(page.Table.Tabs) == 0 || page.Table.DefaultTab == "" || page.Table.SavedViews == nil {
		t.Fatalf("page.all-kinds.json must cover v1.16 shortcuts fields: tabs=%d defaultTab=%q savedViews=%v",
			len(page.Table.Tabs), page.Table.DefaultTab, page.Table.SavedViews != nil)
	}
	var hasMoneySummaries, hasNumberSummaries bool
	for _, col := range page.Table.Columns {
		switch c := col.(type) {
		case schema.MoneyColumn:
			if len(c.Summaries) > 0 {
				hasMoneySummaries = true
			}
		case schema.NumberColumn:
			if len(c.Summaries) > 0 {
				hasNumberSummaries = true
			}
		}
	}
	if !hasMoneySummaries || !hasNumberSummaries {
		t.Fatalf("page.all-kinds.json must cover v1.17 column summaries: money=%v number=%v", hasMoneySummaries, hasNumberSummaries)
	}
	var hasMaskedCol, hasMoneyColInWords, hasDateColLunar, hasPhoneField, hasMoneyFieldInWords, hasDateFieldLunar, hasDatetimeFieldLunar, hasMoneyEntryInWords, hasDateEntryLunar, hasDonutChart bool
	for _, col := range page.Table.Columns {
		switch c := col.(type) {
		case schema.TextColumn:
			if c.Masked {
				hasMaskedCol = true
			}
		case schema.MoneyColumn:
			if c.InWords {
				hasMoneyColInWords = true
			}
		case schema.DateColumn:
			if c.Lunar {
				hasDateColLunar = true
			}
		}
	}
	for _, sec := range page.Form.Sections {
		for _, fld := range sec.Fields {
			switch f := fld.(type) {
			case schema.TextField:
				if f.VNFormat == schema.VNTextFormatPhone && f.PhoneE164 {
					hasPhoneField = true
				}
			case schema.MoneyField:
				if f.InWords {
					hasMoneyFieldInWords = true
				}
			case schema.DateField:
				if f.Lunar {
					hasDateFieldLunar = true
				}
			case schema.DatetimeField:
				if f.Lunar {
					hasDatetimeFieldLunar = true
				}
			}
		}
	}
	for _, sec := range page.Infolist.Sections {
		for _, ent := range sec.Entries {
			switch e := ent.(type) {
			case schema.MoneyEntry:
				if e.InWords {
					hasMoneyEntryInWords = true
				}
			case schema.DateEntry:
				if e.Lunar {
					hasDateEntryLunar = true
				}
			}
		}
	}
	for _, w := range page.Widgets {
		if c, ok := w.(schema.ChartWidget); ok && c.Variant == schema.ChartVariantDonut && c.TableView && c.CSVDownload {
			hasDonutChart = true
		}
	}
	if !hasMaskedCol || !hasMoneyColInWords || !hasDateColLunar || !page.Table.CSVExport.CanExportUnmasked || !hasPhoneField || !hasMoneyFieldInWords || !hasDateFieldLunar || !hasDatetimeFieldLunar || !hasMoneyEntryInWords || !hasDateEntryLunar || !hasDonutChart {
		t.Fatalf("page.all-kinds.json must cover v1.19 fields: masked=%v moneyCol=%v dateCol=%v csvUnmasked=%v phone=%v moneyField=%v dateField=%v datetimeField=%v moneyEntry=%v dateEntry=%v donut=%v",
			hasMaskedCol, hasMoneyColInWords, hasDateColLunar, page.Table.CSVExport.CanExportUnmasked, hasPhoneField, hasMoneyFieldInWords, hasDateFieldLunar, hasDatetimeFieldLunar, hasMoneyEntryInWords, hasDateEntryLunar, hasDonutChart)
	}

	var hasTextNoCount, hasTextareaNoCount, hasSelectKeep, hasRadioButtons, hasUploadNoHint bool
	for _, sec := range page.Form.Sections {
		for _, fld := range sec.Fields {
			switch f := fld.(type) {
			case schema.TextField:
				if f.NoCharacterCount {
					hasTextNoCount = true
				}
			case schema.TextareaField:
				if f.NoCharacterCount {
					hasTextareaNoCount = true
				}
			case schema.SelectField:
				if f.KeepOnCreateAnother {
					hasSelectKeep = true
				}
			case schema.RadioField:
				if f.Buttons && f.KeepOnCreateAnother {
					for _, opt := range f.Options {
						if opt.Icon != "" && opt.Color != "" {
							hasRadioButtons = true
						}
					}
				}
			case schema.FileUploadField:
				if f.NoConstraintsHint {
					hasUploadNoHint = true
				}
			}
		}
	}
	if !page.Table.QuickView || page.ListKPIs == nil || !page.Form.CreateAnother || !page.Form.NoUnsavedWarning || !page.Form.NoFloatingSaveBar || !hasTextNoCount || !hasTextareaNoCount || !hasSelectKeep || !hasRadioButtons || !hasUploadNoHint {
		t.Fatalf("page.all-kinds.json must cover v1.20 fields: quickView=%v listKPIs=%v createAnother=%v noWarn=%v noFloat=%v textNoCount=%v textareaNoCount=%v selectKeep=%v radioButtons=%v uploadNoHint=%v",
			page.Table.QuickView, page.ListKPIs != nil, page.Form.CreateAnother, page.Form.NoUnsavedWarning, page.Form.NoFloatingSaveBar, hasTextNoCount, hasTextareaNoCount, hasSelectKeep, hasRadioButtons, hasUploadNoHint)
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
		for _, omitted := range []string{"widgets", "relations", "global_search", "panels", "notifications", "cluster", "description", "blocks"} {
			if _, exists := obj[omitted]; exists {
				t.Fatalf("expected %s omitted when unset, got %#v", omitted, obj[omitted])
			}
		}
		tbl := obj["table"].(map[string]any)
		cols, ok := tbl["columns"].([]any)
		if !ok || len(cols) != 0 {
			t.Fatalf("expected table.columns=[], got %#v", tbl["columns"])
		}
		for _, omitted := range []string{"filters", "actions", "bulk_actions", "default_sort", "per_page", "empty_state", "soft_deletes", "csv_export", "csv_import", "reorderable", "advanced_filters"} {
			if _, exists := tbl[omitted]; exists {
				t.Fatalf("expected table.%s omitted, got %#v", omitted, tbl[omitted])
			}
		}
		meta := obj["page"].(map[string]any)
		if _, exists := meta["trashed"]; exists {
			t.Fatalf("expected page.trashed omitted when false, got %#v", meta["trashed"])
		}
		frm := obj["form"].(map[string]any)
		if _, exists := frm["tabs"]; exists {
			t.Fatalf("expected form.tabs omitted when empty, got %#v", frm["tabs"])
		}
		secs := frm["sections"].([]any)
		sec0 := secs[0].(map[string]any)
		flds, ok := sec0["fields"].([]any)
		if !ok || len(flds) != 0 {
			t.Fatalf("expected form.sections[0].fields=[], got %#v", sec0["fields"])
		}
		for _, omitted := range []string{"aside", "columns", "items"} {
			if _, exists := sec0[omitted]; exists {
				t.Fatalf("expected section.%s omitted when unset, got %#v", omitted, sec0[omitted])
			}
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
		for _, omitted := range []string{"sortable", "searchable", "hide_below", "description", "mono", "copyable", "limit"} {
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

	t.Run("FieldValue handles scalars, string arrays, and rejects invalid values", func(t *testing.T) {
		const bigInt = int64(9007199254740993)
		rec := schema.Record{
			Key: "1",
			Data: map[string]schema.FieldValue{
				"big":   schema.Int(bigInt).FieldValue(),
				"tags":  schema.Strings([]string{"Ghi chữ", "Nến"}),
				"empty": schema.Strings(nil),
				"null":  schema.Null().FieldValue(),
			},
			Can: schema.RowCan{Update: true, Delete: false},
		}
		raw, err := json.Marshal(rec)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Record", raw)
		var decoded schema.Record
		if err := json.Unmarshal(raw, &decoded); err != nil {
			t.Fatal(err)
		}
		if got := string(decoded.Data["big"].Raw()); got != "9007199254740993" {
			t.Fatalf("large integer precision lost: got %q", got)
		}
		tags, ok := decoded.Data["tags"].AsStrings()
		if !ok || !slices.Equal(tags, []string{"Ghi chữ", "Nến"}) {
			t.Fatalf("tags = %v (ok=%v)", tags, ok)
		}
		empty, ok := decoded.Data["empty"].AsStrings()
		if !ok || len(empty) != 0 {
			t.Fatalf("empty = %v (ok=%v)", empty, ok)
		}
		if s, ok := decoded.Data["null"].AsScalar(); !ok || !s.IsNull() {
			t.Fatalf("expected null scalar, got %v %v", s, ok)
		}
		var bad schema.FieldValue
		if err := json.Unmarshal([]byte(`[1, 2]`), &bad); err == nil {
			t.Fatalf("expected FieldValue to reject non-string array")
		}
		if err := json.Unmarshal([]byte(`{"a": 1}`), &bad); err == nil {
			t.Fatalf("expected FieldValue to reject JSON object")
		}
	})

	t.Run("Infolist and RowCan omit unset optional keys", func(t *testing.T) {
		inf := schema.Infolist{
			Sections: []schema.InfolistSection{{}},
		}
		raw, err := json.Marshal(inf)
		if err != nil {
			t.Fatal(err)
		}
		obj := decodeExactJSON(t, raw).(map[string]any)
		if _, exists := obj["columns"]; exists {
			t.Fatalf("expected infolist.columns omitted, got %#v", obj["columns"])
		}
		sec0 := obj["sections"].([]any)[0].(map[string]any)
		if entries, ok := sec0["entries"].([]any); !ok || len(entries) != 0 {
			t.Fatalf("expected entries=[], got %#v", sec0["entries"])
		}
		canRaw, err := json.Marshal(schema.RowCan{Update: true, Delete: false})
		if err != nil {
			t.Fatal(err)
		}
		canObj := decodeExactJSON(t, canRaw).(map[string]any)
		for _, omitted := range []string{"view", "restore", "force_delete", "trashed", "actions"} {
			if _, exists := canObj[omitted]; exists {
				t.Fatalf("expected RowCan.%s omitted, got %#v", omitted, canObj[omitted])
			}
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

	t.Run("Section and Form emit expected JSON shapes and empty ones fail JSON Schema", func(t *testing.T) {
		plainSec := schema.Section{
			Title:  "Thông tin",
			Fields: schema.Fields{schema.TextField{Name: "name", Label: "Tên", Span: schema.FieldSpanFull}},
		}
		plainRaw, err := json.Marshal(plainSec)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Section", plainRaw)
		plainObj := decodeExactJSON(t, plainRaw).(map[string]any)
		if _, exists := plainObj["items"]; exists {
			t.Fatalf("expected plain Section to omit items, got %#v", plainObj["items"])
		}
		roundTripFixture[schema.Section](t, "Section", plainRaw)

		fsSec := schema.Section{
			Title:   "Chi tiết",
			Columns: 3,
			Items: schema.SectionItems{
				schema.TextField{Name: "name", Label: "Tên", Span: schema.FieldSpan2},
				schema.Fieldset{
					Title:   "Giá & Kho",
					Columns: 3,
					Fields:  schema.Fields{schema.TextField{Name: "sku", Label: "SKU", Span: schema.FieldSpan1}},
				},
			},
		}
		fsRaw, err := json.Marshal(fsSec)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Section", fsRaw)
		fsObj := decodeExactJSON(t, fsRaw).(map[string]any)
		if flds, ok := fsObj["fields"].([]any); !ok || len(flds) != 0 {
			t.Fatalf("expected fieldset Section to emit fields=[], got %#v", fsObj["fields"])
		}
		roundTripFixture[schema.Section](t, "Section", fsRaw)

		plainForm := schema.Form{Columns: 2, Sections: []schema.Section{plainSec}}
		plainFormRaw, err := json.Marshal(plainForm)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Form", plainFormRaw)
		plainFormObj := decodeExactJSON(t, plainFormRaw).(map[string]any)
		if _, exists := plainFormObj["tabs"]; exists {
			t.Fatalf("expected plain Form to omit tabs, got %#v", plainFormObj["tabs"])
		}
		roundTripFixture[schema.Form](t, "Form", plainFormRaw)

		tabForm := schema.Form{
			Columns: 3,
			Tabs: []schema.FormTab{
				{ID: "thong-tin", Label: "Thông tin", Icon: schema.IconCube, Sections: []schema.Section{fsSec}},
			},
		}
		tabFormRaw, err := json.Marshal(tabForm)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Form", tabFormRaw)
		tabFormObj := decodeExactJSON(t, tabFormRaw).(map[string]any)
		if secs, ok := tabFormObj["sections"].([]any); !ok || len(secs) != 0 {
			t.Fatalf("expected tabbed Form to emit sections=[], got %#v", tabFormObj["sections"])
		}
		roundTripFixture[schema.Form](t, "Form", tabFormRaw)

		for _, badSec := range []string{`{}`, `{"fields":[]}`, `{"fields":[],"items":[]}`} {
			if err := schematest.Check("Section", []byte(badSec)); err == nil {
				t.Fatalf("expected JSON Schema to reject empty Section %s", badSec)
			}
		}
		for _, badForm := range []string{`{}`, `{"sections":[]}`, `{"sections":[],"tabs":[]}`} {
			if err := schematest.Check("Form", []byte(badForm)); err == nil {
				t.Fatalf("expected JSON Schema to reject empty Form %s", badForm)
			}
		}
	})

	t.Run("FieldSpan marshals full and 1..4 and rejects invalid values", func(t *testing.T) {
		for _, tc := range []struct {
			span schema.FieldSpan
			want string
		}{
			{schema.FieldSpanFull, `"full"`},
			{schema.FieldSpan1, `1`},
			{schema.FieldSpan2, `2`},
			{schema.FieldSpan3, `3`},
			{schema.FieldSpan4, `4`},
		} {
			raw, err := json.Marshal(tc.span)
			if err != nil {
				t.Fatalf("marshal %q: %v", tc.span, err)
			}
			if string(raw) != tc.want {
				t.Fatalf("marshal %q = %s, want %s", tc.span, raw, tc.want)
			}
			var got schema.FieldSpan
			if err := json.Unmarshal(raw, &got); err != nil {
				t.Fatalf("unmarshal %s: %v", raw, err)
			}
			if got != tc.span {
				t.Fatalf("unmarshal %s = %q, want %q", raw, got, tc.span)
			}
		}
		for _, bad := range []string{`0`, `5`, `1.5`, `"half"`, `true`, `null`} {
			var got schema.FieldSpan
			if err := json.Unmarshal([]byte(bad), &got); err == nil {
				t.Fatalf("expected FieldSpan to reject %s, got %q", bad, got)
			}
		}
	})

	t.Run("Soft-delete actions and Fieldset tag round-trip", func(t *testing.T) {
		for _, act := range []schema.RowAction{
			{Type: schema.RowActionRestore},
			{Type: schema.RowActionForceDelete},
		} {
			raw, err := json.Marshal(act)
			if err != nil {
				t.Fatal(err)
			}
			roundTripFixture[schema.RowAction](t, "RowAction", raw)
		}
		for _, act := range []schema.BulkAction{
			{Type: schema.BulkActionRestore},
			{Type: schema.BulkActionForceDelete},
		} {
			raw, err := json.Marshal(act)
			if err != nil {
				t.Fatal(err)
			}
			roundTripFixture[schema.BulkAction](t, "BulkAction", raw)
		}
		var badFS schema.Fieldset
		if err := json.Unmarshal([]byte(`{"type":"text","title":"Giá","fields":[]}`), &badFS); err == nil {
			t.Fatal("expected Fieldset to reject non-fieldset type tag")
		}
	})

	t.Run("v1.4 types round-trip, omit unset optionals, and reject invalid JSON Schema shapes", func(t *testing.T) {
		attachRaw, err := json.Marshal(schema.AttachRequest{ID: "42"})
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.AttachRequest](t, "AttachRequest", attachRaw)

		detachRaw, err := json.Marshal(schema.DetachRequest{IDs: []string{"1", "2"}})
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.DetachRequest](t, "DetachRequest", detachRaw)

		expRaw, err := json.Marshal(schema.CSVExportSpec{MaxRows: 10000})
		if err != nil {
			t.Fatal(err)
		}
		expObj := decodeExactJSON(t, expRaw).(map[string]any)
		if _, exists := expObj["filename"]; exists {
			t.Fatalf("expected CSVExportSpec.filename omitted, got %#v", expObj["filename"])
		}
		roundTripFixture[schema.CSVExportSpec](t, "CsvExportSpec", expRaw)

		impRaw, err := json.Marshal(schema.CSVImportSpec{
			MaxRows: 1000,
			MaxKB:   2048,
			Columns: []schema.CSVImportColumn{
				{Name: "sku", Label: "SKU", Required: true},
				{Name: "stock", Label: "Tồn kho"},
			},
		})
		if err != nil {
			t.Fatal(err)
		}
		impCols := decodeExactJSON(t, impRaw).(map[string]any)["columns"].([]any)
		if _, exists := impCols[1].(map[string]any)["required"]; exists {
			t.Fatalf("expected optional CSVImportColumn.required omitted when false")
		}
		roundTripFixture[schema.CSVImportSpec](t, "CsvImportSpec", impRaw)

		cfgRaw, err := json.Marshal(schema.GlobalSearchConfig{})
		if err != nil {
			t.Fatal(err)
		}
		if string(cfgRaw) != `{}` {
			t.Fatalf("expected empty GlobalSearchConfig to marshal as {}, got %s", cfgRaw)
		}
		roundTripFixture[schema.GlobalSearchConfig](t, "GlobalSearchConfig", cfgRaw)

		emptySearchRaw, err := json.Marshal(schema.GlobalSearchResponse{})
		if err != nil {
			t.Fatal(err)
		}
		if string(emptySearchRaw) != `{"hits":[]}` {
			t.Fatalf("expected zero GlobalSearchResponse to marshal as {\"hits\":[]}, got %s", emptySearchRaw)
		}
		roundTripFixture[schema.GlobalSearchResponse](t, "GlobalSearchResponse", emptySearchRaw)

		hitRaw, err := json.Marshal(schema.GlobalSearchHit{
			Resource:      "products",
			ResourceLabel: "Sản phẩm",
			Key:           "1",
			Title:         "Bánh mì",
			Href:          "/admin/products/1/edit",
		})
		if err != nil {
			t.Fatal(err)
		}
		hitObj := decodeExactJSON(t, hitRaw).(map[string]any)
		for _, omitted := range []string{"icon", "subtitle"} {
			if _, exists := hitObj[omitted]; exists {
				t.Fatalf("expected GlobalSearchHit.%s omitted, got %#v", omitted, hitObj[omitted])
			}
		}
		roundTripFixture[schema.GlobalSearchHit](t, "GlobalSearchHit", hitRaw)

		relRaw, err := json.Marshal(schema.RelationManager{
			Name:     "tags",
			Kind:     schema.RelationKindBelongsToMany,
			Title:    "Nhãn",
			Resource: schema.ResourceMeta{Slug: "tags", Label: "Nhãn", SingularLabel: "nhãn"},
			Can:      schema.RelationCan{Attach: true, Detach: true},
			Table: schema.Table{
				Columns: schema.Columns{schema.TextColumn{Name: "name", Label: "Tên"}},
			},
		})
		if err != nil {
			t.Fatal(err)
		}
		relObj := decodeExactJSON(t, relRaw).(map[string]any)
		for _, omitted := range []string{"icon", "form"} {
			if _, exists := relObj[omitted]; exists {
				t.Fatalf("expected RelationManager.%s omitted, got %#v", omitted, relObj[omitted])
			}
		}
		roundTripFixture[schema.RelationManager](t, "RelationManager", relRaw)

		ids101 := make([]string, 101)
		for i := range ids101 {
			ids101[i] = strconv.Itoa(i + 1)
		}
		badDetach101, err := json.Marshal(schema.DetachRequest{IDs: ids101})
		if err != nil {
			t.Fatal(err)
		}
		hits21 := make([]schema.GlobalSearchHit, 21)
		for i := range hits21 {
			k := strconv.Itoa(i + 1)
			hits21[i] = schema.GlobalSearchHit{
				Resource:      "products",
				ResourceLabel: "Sản phẩm",
				Key:           k,
				Title:         "Item " + k,
				Href:          "/admin/products/" + k,
			}
		}
		badSearch21, err := json.Marshal(schema.GlobalSearchResponse{Hits: hits21})
		if err != nil {
			t.Fatal(err)
		}

		rejectCases := []struct {
			def  string
			body []byte
			why  string
		}{
			{"DetachRequest", []byte(`{"ids":[]}`), "0 keys"},
			{"DetachRequest", badDetach101, "101 keys"},
			{"CsvImportResult", []byte(`{"imported":1,"notification":{"status":"success","title":"OK"},"row_errors":[]}`), "row_errors present"},
			{"CsvImportResult", []byte(`{"imported":0,"notification":{"status":"success","title":"OK"}}`), "imported 0"},
			{"CsvImportFailed", []byte(`{"message":"Lỗi","row_errors":[],"total_errors":1}`), "empty row_errors"},
			{"CsvImportFailed", []byte(`{"message":"Lỗi","row_errors":[{"line":1,"errors":{"sku":["Sai"]}}],"total_errors":1}`), "header line 1"},
			{"GlobalSearchResponse", badSearch21, "21 hits"},
			{"GlobalSearchHit", []byte(`{"resource":"products","resource_label":"SP","icon":"bogus","key":"1","title":"A","href":"/admin/products/1"}`), "unknown icon"},
		}
		for _, tc := range rejectCases {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.5 types round-trip, omit unset optionals, and reject invalid JSON Schema shapes", func(t *testing.T) {
		uploadRaw, err := json.Marshal(schema.FileUploadField{
			Name:   "document",
			Label:  "Tài liệu",
			MaxKB:  2048,
			Accept: []string{"application/pdf"},
		})
		if err != nil {
			t.Fatal(err)
		}
		uploadObj := decodeExactJSON(t, uploadRaw).(map[string]any)
		for _, omitted := range []string{"required", "disabled", "hint", "placeholder", "span", "default", "image", "multiple", "max_files"} {
			if _, exists := uploadObj[omitted]; exists {
				t.Fatalf("expected FileUploadField.%s omitted, got %#v", omitted, uploadObj[omitted])
			}
		}
		roundTripFixture[schema.FileUploadField](t, "FileUploadField", uploadRaw)

		imgColRaw, err := json.Marshal(schema.ImageColumn{Name: "image_path", Label: "Ảnh"})
		if err != nil {
			t.Fatal(err)
		}
		imgColObj := decodeExactJSON(t, imgColRaw).(map[string]any)
		for _, omitted := range []string{"sortable", "searchable", "hide_below", "rounded"} {
			if _, exists := imgColObj[omitted]; exists {
				t.Fatalf("expected ImageColumn.%s omitted, got %#v", omitted, imgColObj[omitted])
			}
		}
		roundTripFixture[schema.ImageColumn](t, "ImageColumn", imgColRaw)

		imgEntryRaw, err := json.Marshal(schema.ImageEntry{Name: "image_path", Label: "Ảnh đại diện"})
		if err != nil {
			t.Fatal(err)
		}
		imgEntryObj := decodeExactJSON(t, imgEntryRaw).(map[string]any)
		for _, omitted := range []string{"multiple", "span"} {
			if _, exists := imgEntryObj[omitted]; exists {
				t.Fatalf("expected ImageEntry.%s omitted, got %#v", omitted, imgEntryObj[omitted])
			}
		}
		roundTripFixture[schema.ImageEntry](t, "ImageEntry", imgEntryRaw)

		fileRaw, err := json.Marshal(schema.FileItem{Value: "upload:tok123", URL: "/admin/_uploads/tok123"})
		if err != nil {
			t.Fatal(err)
		}
		fileObj := decodeExactJSON(t, fileRaw).(map[string]any)
		for _, omitted := range []string{"name", "mime", "size"} {
			if _, exists := fileObj[omitted]; exists {
				t.Fatalf("expected FileItem.%s omitted, got %#v", omitted, fileObj[omitted])
			}
		}
		roundTripFixture[schema.FileItem](t, "FileItem", fileRaw)

		zeroSize := int64(0)
		zeroFileRaw, err := json.Marshal(schema.FileItem{
			Value: "docs/empty.txt",
			URL:   "/admin/_files/docs/1/file",
			Size:  &zeroSize,
		})
		if err != nil {
			t.Fatal(err)
		}
		zeroFileObj := decodeExactJSON(t, zeroFileRaw).(map[string]any)
		if zeroFileObj["size"] != exactNumber("0") {
			t.Fatalf("expected FileItem.size=0 preserved, got %#v", zeroFileObj["size"])
		}
		roundTripFixture[schema.FileItem](t, "FileItem", zeroFileRaw)

		rowNoMediaRaw, err := json.Marshal(schema.Row{
			Key: "1",
			Can: schema.RowCan{Update: true, Delete: false},
		})
		if err != nil {
			t.Fatal(err)
		}
		rowNoMediaObj := decodeExactJSON(t, rowNoMediaRaw).(map[string]any)
		if _, exists := rowNoMediaObj["media"]; exists {
			t.Fatalf("expected Row.media omitted when empty, got %#v", rowNoMediaObj["media"])
		}
		roundTripFixture[schema.Row](t, "Row", rowNoMediaRaw)

		rowWithMediaRaw, err := json.Marshal(schema.Row{
			Key:    "1",
			Can:    schema.RowCan{Update: true, Delete: false},
			Media:  map[string]string{"image_path": "/admin/_files/products/1/image_path"},
			Values: map[string]schema.Scalar{"name": schema.String("Bánh kem")},
		})
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.Row](t, "Row", rowWithMediaRaw)

		recNoFilesRaw, err := json.Marshal(schema.Record{
			Key:  "1",
			Data: map[string]schema.FieldValue{},
			Can:  schema.RowCan{Update: true, Delete: false},
		})
		if err != nil {
			t.Fatal(err)
		}
		recNoFilesObj := decodeExactJSON(t, recNoFilesRaw).(map[string]any)
		if _, exists := recNoFilesObj["files"]; exists {
			t.Fatalf("expected Record.files omitted when empty, got %#v", recNoFilesObj["files"])
		}
		roundTripFixture[schema.Record](t, "Record", recNoFilesRaw)

		linkRaw, err := json.Marshal(schema.PanelLink{ID: "warehouse", Name: "Bếp & Kho", Path: "/warehouse"})
		if err != nil {
			t.Fatal(err)
		}
		linkObj := decodeExactJSON(t, linkRaw).(map[string]any)
		if _, exists := linkObj["current"]; exists {
			t.Fatalf("expected PanelLink.current omitted when false, got %#v", linkObj["current"])
		}
		roundTripFixture[schema.PanelLink](t, "PanelLink", linkRaw)

		notifCfgRaw, err := json.Marshal(schema.NotificationsConfig{})
		if err != nil {
			t.Fatal(err)
		}
		if string(notifCfgRaw) != `{"unread_count":0}` {
			t.Fatalf("expected zero NotificationsConfig to marshal as {\"unread_count\":0}, got %s", notifCfgRaw)
		}
		roundTripFixture[schema.NotificationsConfig](t, "NotificationsConfig", notifCfgRaw)

		notifItemRaw, err := json.Marshal(schema.PanelNotificationItem{
			ID:        "n-1",
			Status:    schema.NotificationInfo,
			Title:     "Thông báo",
			Read:      false,
			CreatedAt: "2026-12-16T08:00:00+07:00",
		})
		if err != nil {
			t.Fatal(err)
		}
		notifItemObj := decodeExactJSON(t, notifItemRaw).(map[string]any)
		for _, omitted := range []string{"body", "href"} {
			if _, exists := notifItemObj[omitted]; exists {
				t.Fatalf("expected PanelNotificationItem.%s omitted, got %#v", omitted, notifItemObj[omitted])
			}
		}
		if readVal, ok := notifItemObj["read"].(bool); !ok || readVal {
			t.Fatalf("expected PanelNotificationItem.read=false emitted, got %#v", notifItemObj["read"])
		}
		roundTripFixture[schema.PanelNotificationItem](t, "PanelNotificationItem", notifItemRaw)

		emptyNotifsRaw, err := json.Marshal(schema.NotificationsListResponse{})
		if err != nil {
			t.Fatal(err)
		}
		if string(emptyNotifsRaw) != `{"unread_count":0,"items":[]}` {
			t.Fatalf("expected zero NotificationsListResponse to marshal with empty items, got %s", emptyNotifsRaw)
		}
		roundTripFixture[schema.NotificationsListResponse](t, "NotificationsListResponse", emptyNotifsRaw)

		unreadRaw, err := json.Marshal(schema.NotificationsUnreadCount{})
		if err != nil {
			t.Fatal(err)
		}
		if string(unreadRaw) != `{"unread_count":0}` {
			t.Fatalf("expected zero NotificationsUnreadCount to marshal as {\"unread_count\":0}, got %s", unreadRaw)
		}
		roundTripFixture[schema.NotificationsUnreadCount](t, "NotificationsUnreadCount", unreadRaw)

		items51 := make([]schema.PanelNotificationItem, 51)
		for i := range items51 {
			k := strconv.Itoa(i + 1)
			items51[i] = schema.PanelNotificationItem{
				ID:        "n-" + k,
				Status:    schema.NotificationInfo,
				Title:     "Thông báo " + k,
				Read:      true,
				CreatedAt: "2026-12-16T08:00:00+07:00",
			}
		}
		badNotifs51, err := json.Marshal(schema.NotificationsListResponse{UnreadCount: 0, Items: items51})
		if err != nil {
			t.Fatal(err)
		}

		rejectCases := []struct {
			def  string
			body []byte
			why  string
		}{
			{"FileUploadField", []byte(`{"type":"file_upload","name":"photo","label":"Ảnh","max_kb":20481,"accept":["image/png"]}`), "max_kb above 20480"},
			{"FileUploadField", []byte(`{"type":"file_upload","name":"photo","label":"Ảnh","max_kb":0,"accept":["image/png"]}`), "max_kb below 1"},
			{"FileUploadField", []byte(`{"type":"file_upload","name":"photo","label":"Ảnh","max_kb":1024,"max_files":21,"accept":["image/png"]}`), "max_files above 20"},
			{"FileUploadField", []byte(`{"type":"file_upload","name":"photo","label":"Ảnh","max_kb":1024,"accept":[]}`), "empty accept"},
			{"FileUploadField", []byte(`{"type":"file_upload","name":"photo","label":"Ảnh","max_kb":1024,"accept":["image/png"],"help":"old"}`), "unknown help field"},
			{"FileUploadField", []byte(`{"type":"file_upload","name":"photo","label":"Ảnh","max_kb":1024,"accept":["image/png"],"column_span":2}`), "unknown column_span field"},
			{"ImageColumn", []byte(`{"type":"image","name":"photo","label":"Ảnh","rounded":"lg"}`), "invalid rounded"},
			{"FileItem", []byte(`{"value":"products/a.png","url":"https://cdn.example/a.png"}`), "url not starting with /"},
			{"Row", []byte(`{"_key":"1","_can":{"update":true,"delete":false},"media":{"image_path":"https://cdn.example/a.png"}}`), "row media url not starting with /"},
			{"Page", []byte(`{"schema":1,"panel":{"id":"admin","path":"/admin","brand":{"name":"Shop"},"locale":"vi","timezone":"Asia/Ho_Chi_Minh"},"navigation":[],"page":{"kind":"dashboard","title":"Tổng quan","can":{"create":false,"update":false,"delete":false}},"panels":[{"id":"admin","name":"Shop","path":"/admin","current":true}]}`), "panels with 1 item"},
			{"PanelLink", []byte(`{"id":"admin","name":"Shop","path":"https://evil.example/admin"}`), "panel path not relative"},
			{"NotificationsConfig", []byte(`{"unread_count":0,"poll_seconds":29}`), "poll_seconds below 30"},
			{"NotificationsConfig", []byte(`{"unread_count":0,"poll_seconds":301}`), "poll_seconds above 300"},
			{"NotificationsListResponse", badNotifs51, "51 items"},
			{"PanelNotificationItem", []byte(`{"id":"n-1","status":"info","title":"A","href":"https://evil.example/x","read":false,"created_at":"2026-12-16T08:00:00+07:00"}`), "href starting with https://"},
			{"PanelNotificationItem", []byte(`{"id":"n-1","tone":"info","title":"A","read":false,"created_at":"2026-12-16T08:00:00+07:00"}`), "tone instead of status"},
			{"NotificationsUnreadCount", []byte(`{"unread_count":-1}`), "negative unread_count"},
		}
		for _, tc := range rejectCases {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.7 types round-trip, omit unset optionals, and reject invalid JSON Schema shapes", func(t *testing.T) {
		colLimitRaw, err := json.Marshal(schema.TextColumn{Name: "note", Label: "Ghi chú", Limit: 40})
		if err != nil {
			t.Fatal(err)
		}
		colLimitObj := decodeExactJSON(t, colLimitRaw).(map[string]any)
		if colLimitObj["limit"] != exactNumber("40") {
			t.Fatalf("expected TextColumn.limit=40, got %#v", colLimitObj["limit"])
		}
		roundTripFixture[schema.TextColumn](t, "TextColumn", colLimitRaw)

		selNoDefRaw, err := json.Marshal(schema.SelectFilter{Name: "status", Label: "Trạng thái"})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, selNoDefRaw).(map[string]any)["default"]; exists {
			t.Fatalf("expected unset SelectFilter.default omitted")
		}
		roundTripFixture[schema.SelectFilter](t, "SelectFilter", selNoDefRaw)

		selDefRaw, err := json.Marshal(schema.SelectFilter{Name: "status", Label: "Trạng thái", Default: "pending"})
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.SelectFilter](t, "SelectFilter", selDefRaw)

		ternNoDefRaw, err := json.Marshal(schema.TernaryFilter{Name: "paid", Label: "Thanh toán"})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, ternNoDefRaw).(map[string]any)["default"]; exists {
			t.Fatalf("expected nil TernaryFilter.default omitted")
		}
		roundTripFixture[schema.TernaryFilter](t, "TernaryFilter", ternNoDefRaw)

		falseVal := false
		ternFalseRaw, err := json.Marshal(schema.TernaryFilter{Name: "paid", Label: "Thanh toán", Default: &falseVal})
		if err != nil {
			t.Fatal(err)
		}
		ternFalseObj := decodeExactJSON(t, ternFalseRaw).(map[string]any)
		if v, ok := ternFalseObj["default"].(bool); !ok || v {
			t.Fatalf("expected TernaryFilter.default=false, got %#v", ternFalseObj["default"])
		}
		roundTripFixture[schema.TernaryFilter](t, "TernaryFilter", ternFalseRaw)

		// FieldCondition & ConditionValue exact-byte round-trip (integers stay exact integers).
		condCases := []struct {
			cond schema.FieldCondition
			want string
		}{
			{
				schema.FieldCondition{Field: "on_sale", Op: schema.ConditionOpEq, Value: schema.ConditionBool(false)},
				`{"field":"on_sale","op":"eq","value":false}`,
			},
			{
				schema.FieldCondition{Field: "price", Op: schema.ConditionOpNeq, Value: schema.ConditionInt(0)},
				`{"field":"price","op":"neq","value":0}`,
			},
			{
				schema.FieldCondition{Field: "big_id", Op: schema.ConditionOpEq, Value: schema.ConditionInt(9007199254740993)},
				`{"field":"big_id","op":"eq","value":9007199254740993}`,
			},
			{
				schema.FieldCondition{Field: "ratio", Op: schema.ConditionOpEq, Value: schema.ConditionFloat(2.5)},
				`{"field":"ratio","op":"eq","value":2.5}`,
			},
			{
				schema.FieldCondition{
					Field:  "status",
					Op:     schema.ConditionOpIn,
					Values: []schema.ConditionValue{schema.ConditionString("archived"), schema.ConditionInt(1), schema.ConditionBool(true)},
				},
				`{"field":"status","op":"in","values":["archived",1,true]}`,
			},
			{
				schema.FieldCondition{
					Field:  "status",
					Op:     schema.ConditionOpNotIn,
					Values: []schema.ConditionValue{schema.ConditionString("archived"), schema.ConditionString("hidden")},
				},
				`{"field":"status","op":"not_in","values":["archived","hidden"]}`,
			},
			{
				schema.FieldCondition{Field: "note", Op: schema.ConditionOpFilled},
				`{"field":"note","op":"filled"}`,
			},
			{
				schema.FieldCondition{Field: "note", Op: schema.ConditionOpBlank},
				`{"field":"note","op":"blank"}`,
			},
		}
		for _, tc := range condCases {
			raw, err := json.Marshal(tc.cond)
			if err != nil {
				t.Fatalf("marshal %+v: %v", tc.cond, err)
			}
			if string(raw) != tc.want {
				t.Fatalf("FieldCondition marshal = %s, want %s", raw, tc.want)
			}
			roundTripFixture[schema.FieldCondition](t, "FieldCondition", raw)
		}
		for _, badVal := range []string{`null`, `[1]`, `{"a":1}`} {
			var cv schema.ConditionValue
			if err := json.Unmarshal([]byte(badVal), &cv); err == nil {
				t.Fatalf("expected ConditionValue to reject %s", badVal)
			}
		}
		if _, err := json.Marshal(schema.ConditionValue{}); err == nil {
			t.Fatalf("expected zero ConditionValue to fail direct marshal")
		}
		if _, err := json.Marshal(schema.ConditionFloat(math.NaN())); err == nil {
			t.Fatalf("expected non-finite ConditionFloat to fail marshal")
		}

		jsonFieldRaw, err := json.Marshal(schema.JSONField{Name: "specs", Label: "Thuộc tính kỹ thuật"})
		if err != nil {
			t.Fatal(err)
		}
		jsonFieldObj := decodeExactJSON(t, jsonFieldRaw).(map[string]any)
		for _, omitted := range []string{"required", "disabled", "disabled_when", "hint", "placeholder", "span", "default", "rows"} {
			if _, exists := jsonFieldObj[omitted]; exists {
				t.Fatalf("expected JSONField.%s omitted, got %#v", omitted, jsonFieldObj[omitted])
			}
		}
		roundTripFixture[schema.JSONField](t, "JsonField", jsonFieldRaw)

		jsonEntryRaw, err := json.Marshal(schema.JSONEntry{Name: "specs", Label: "Thuộc tính kỹ thuật"})
		if err != nil {
			t.Fatal(err)
		}
		jsonEntryObj := decodeExactJSON(t, jsonEntryRaw).(map[string]any)
		for _, omitted := range []string{"span", "placeholder"} {
			if _, exists := jsonEntryObj[omitted]; exists {
				t.Fatalf("expected JSONEntry.%s omitted, got %#v", omitted, jsonEntryObj[omitted])
			}
		}
		roundTripFixture[schema.JSONEntry](t, "JsonEntry", jsonEntryRaw)

		vals51 := make([]schema.ConditionValue, 51)
		for i := range vals51 {
			vals51[i] = schema.ConditionString(strconv.Itoa(i + 1))
		}
		badIn51, err := json.Marshal(schema.FieldCondition{Field: "status", Op: schema.ConditionOpIn, Values: vals51})
		if err != nil {
			t.Fatal(err)
		}

		v17Rejects := []struct {
			def  string
			body []byte
			why  string
		}{
			{"TextColumn", []byte(`{"type":"text","name":"note","label":"Ghi chú","limit":0}`), "limit below 1"},
			{"TextColumn", []byte(`{"type":"text","name":"note","label":"Ghi chú","limit":501}`), "limit above 500"},
			{"FieldCondition", []byte(`{"field":"on_sale","op":"eq"}`), "eq missing value"},
			{"FieldCondition", []byte(`{"field":"on_sale","op":"neq","value":false,"values":[false]}`), "neq with values"},
			{"FieldCondition", []byte(`{"field":"status","op":"in","value":"archived"}`), "in with value instead of values"},
			{"FieldCondition", []byte(`{"field":"status","op":"in","values":[]}`), "in with empty values"},
			{"FieldCondition", []byte(`{"field":"status","op":"not_in","value":"a","values":["a"]}`), "not_in with value"},
			{"FieldCondition", badIn51, "in with 51 values"},
			{"FieldCondition", []byte(`{"field":"note","op":"filled","value":true}`), "filled with value"},
			{"FieldCondition", []byte(`{"field":"note","op":"blank","values":[""]}`), "blank with values"},
			{"FieldCondition", []byte(`{"field":"status","op":"contains","value":"x"}`), "unknown op"},
			{"FieldCondition", []byte(`{"field":"status","op":"eq","value":null}`), "null value"},
			{"JsonField", []byte(`{"type":"json","name":"specs","label":"Thuộc tính","rows":3}`), "rows below 4"},
			{"JsonField", []byte(`{"type":"json","name":"specs","label":"Thuộc tính","rows":31}`), "rows above 30"},
			{"JsonEntry", []byte(`{"type":"json","name":"specs","label":"Thuộc tính","mono":true}`), "JsonEntry with mono"},
			{"JsonEntry", []byte(`{"type":"json","name":"specs","label":"Thuộc tính","copyable":true}`), "JsonEntry with copyable"},
			{"TernaryFilter", []byte(`{"type":"ternary","name":"paid","label":"Thanh toán","default":"false"}`), "TernaryFilter default string"},
			{"SelectFilter", []byte(`{"type":"select","name":"status","label":"Trạng thái","default":true}`), "SelectFilter default bool"},
		}
		for _, tc := range v17Rejects {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.8 types round-trip, omit unset optionals, and reject invalid JSON Schema shapes", func(t *testing.T) {
		leafLabel := schema.TextField{Name: "label", Label: "Nhãn", Required: true, MaxLength: 40}

		minRepRaw, err := json.Marshal(schema.RepeaterField{
			Name:   "items",
			Label:  "Danh sách",
			Fields: schema.Fields{leafLabel},
		})
		if err != nil {
			t.Fatal(err)
		}
		minRepObj := decodeExactJSON(t, minRepRaw).(map[string]any)
		for _, omitted := range []string{
			"required", "disabled", "disabled_when", "visible_when", "hint", "placeholder", "span",
			"default", "add_label", "item_key", "item_label", "lock_field", "reorderable",
			"collapsible", "cloneable", "min_items", "max_items", "columns",
		} {
			if _, exists := minRepObj[omitted]; exists {
				t.Fatalf("expected RepeaterField.%s omitted, got %#v", omitted, minRepObj[omitted])
			}
		}
		roundTripFixture[schema.RepeaterField](t, "RepeaterField", minRepRaw)

		zero := 0
		nestedRep := schema.RepeaterField{
			Name:  "values",
			Label: "Giá trị",
			VisibleWhen: &schema.FieldCondition{
				Field:  "display",
				Op:     schema.ConditionOpIn,
				Values: []schema.ConditionValue{schema.ConditionString("buttons"), schema.ConditionString("dropdown")},
			},
			Span:        schema.FieldSpanFull,
			Fields:      schema.Fields{leafLabel},
			AddLabel:    "Thêm giá trị",
			ItemKey:     "code",
			ItemLabel:   "label",
			LockField:   "locked",
			Reorderable: true,
			MinItems:    &zero,
			MaxItems:    30,
			Columns:     2,
			Default: []schema.RepeaterItem{
				{"label": schema.String("20 cm").FieldValue()},
			},
		}
		nestedRepRaw, err := json.Marshal(nestedRep)
		if err != nil {
			t.Fatal(err)
		}
		nestedRepObj := decodeExactJSON(t, nestedRepRaw).(map[string]any)
		if nestedRepObj["min_items"] != exactNumber("0") {
			t.Fatalf("expected RepeaterField.min_items=0 preserved, got %#v", nestedRepObj["min_items"])
		}
		roundTripFixture[schema.RepeaterField](t, "RepeaterField", nestedRepRaw)

		// Table.reorderable omitted when false, present when true.
		plainTblRaw, err := json.Marshal(schema.Table{
			Columns: schema.Columns{schema.TextColumn{Name: "name", Label: "Tên"}},
		})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, plainTblRaw).(map[string]any)["reorderable"]; exists {
			t.Fatalf("expected unset Table.reorderable omitted")
		}
		roundTripFixture[schema.Table](t, "Table", plainTblRaw)

		reorderTblRaw, err := json.Marshal(schema.Table{
			Columns:     schema.Columns{schema.TextColumn{Name: "name", Label: "Tên"}},
			Reorderable: true,
		})
		if err != nil {
			t.Fatal(err)
		}
		if v, ok := decodeExactJSON(t, reorderTblRaw).(map[string]any)["reorderable"].(bool); !ok || !v {
			t.Fatalf("expected Table.reorderable=true, got %s", reorderTblRaw)
		}
		roundTripFixture[schema.Table](t, "Table", reorderTblRaw)

		// ReorderRequest round-trip.
		reorderReqRaw, err := json.Marshal(schema.ReorderRequest{Keys: []string{"12", "7", "19"}})
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.ReorderRequest](t, "ReorderRequest", reorderReqRaw)

		// ActionResult omits empty FillForm and round-trips populated FillForm with 2-level repeater + exact big int.
		emptyResRaw, err := json.Marshal(schema.ActionResult{
			Notification: schema.Notification{Status: schema.NotificationSuccess, Title: "Đã lưu"},
		})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, emptyResRaw).(map[string]any)["fill_form"]; exists {
			t.Fatalf("expected empty ActionResult.fill_form omitted")
		}
		roundTripFixture[schema.ActionResult](t, "ActionResult", emptyResRaw)

		rawFillAction := []byte(`{"notification":{"status":"success","title":"Đã điền"},"fill_form":{"big_id":9007199254740993,"option_groups":[{"code":"size","locked":true,"name":"Kích cỡ","values":[{"code":"20cm","label":"20 cm","locked":true}]},{"name":"Mới","values":[]}]}}`)
		roundTripFixture[schema.ActionResult](t, "ActionResult", rawFillAction)

		// FieldValue handles 2-level RepeaterItem arrays byte-for-byte, preserves big integers, and rejects invalid shapes.
		rawRecord := []byte(`{"key":"1","data":{"big":9007199254740993,"empty_list":[],"option_groups":[{"code":"size","locked":true,"name":"Kích cỡ","tags":["moi"],"values":[{"code":"s","label":"Nhỏ","locked":true,"price":15000}]},{"name":"Trống","values":[]}],"ratio":2.5,"note":null},"can":{"update":true,"delete":false}}`)
		roundTripFixture[schema.Record](t, "Record", rawRecord)
		var decodedRec schema.Record
		if err := json.Unmarshal(rawRecord, &decodedRec); err != nil {
			t.Fatal(err)
		}
		if _, ok := decodedRec.Data["option_groups"].AsStrings(); ok {
			t.Fatalf("expected AsStrings to return false for repeater item array")
		}
		groups, ok := decodedRec.Data["option_groups"].AsRepeaterItems()
		if !ok || len(groups) != 2 {
			t.Fatalf("AsRepeaterItems = %d (ok=%v), want 2", len(groups), ok)
		}
		subVals, ok := groups[0]["values"].AsRepeaterItems()
		if !ok || len(subVals) != 1 || string(subVals[0]["price"].Raw()) != "15000" {
			t.Fatalf("nested repeater values mismatch: %#v (ok=%v)", subVals, ok)
		}
		if emptyItems, ok := decodedRec.Data["empty_list"].AsRepeaterItems(); !ok || len(emptyItems) != 0 {
			t.Fatalf("expected empty_list AsRepeaterItems to return empty slice, got %v (ok=%v)", emptyItems, ok)
		}
		if _, ok := schema.Strings([]string{"a"}).AsRepeaterItems(); ok {
			t.Fatalf("expected AsRepeaterItems to return false for string array")
		}
		builtFV := schema.RepeaterItems([]schema.RepeaterItem{
			{
				"code":   schema.String("size").FieldValue(),
				"locked": schema.Bool(true).FieldValue(),
				"values": schema.RepeaterItems([]schema.RepeaterItem{
					{"label": schema.String("Nhỏ").FieldValue()},
				}),
			},
		})
		schematest.Assert(t, "FieldValue", builtFV.Raw())

		rawRecordInput := []byte(`{"option_groups":[{"name":"Kích cỡ","values":[{"label":"Nhỏ"}]}],"tags":["a","b"],"empty":[]}`)
		roundTripFixture[schema.RecordInput](t, "RecordInput", rawRecordInput)

		for _, badFV := range []string{
			`{"a":1}`,
			`[1,2]`,
			`[null]`,
			`["a",null]`,
			`["a",{"label":"S"}]`,
			`[{"label":"S"},null]`,
			`[{"nested":{"bad":true}}]`,
			`[{"bad":[1,2]}]`,
		} {
			var fv schema.FieldValue
			if err := json.Unmarshal([]byte(badFV), &fv); err == nil {
				t.Fatalf("expected FieldValue to reject %s", badFV)
			}
		}

		// Required JSON Schema rejection cases for v1.8.
		keys201 := make([]string, 201)
		for i := range keys201 {
			keys201[i] = strconv.Itoa(i + 1)
		}
		badReorder201, err := json.Marshal(schema.ReorderRequest{Keys: keys201})
		if err != nil {
			t.Fatal(err)
		}
		thirtyOneFields := make(schema.Fields, 31)
		for i := range thirtyOneFields {
			thirtyOneFields[i] = schema.TextField{Name: "f_" + strconv.Itoa(i+1), Label: "F"}
		}
		badRep31, err := json.Marshal(schema.RepeaterField{Name: "items", Label: "Mục", Fields: thirtyOneFields})
		if err != nil {
			t.Fatal(err)
		}

		const oneSub = `[{"type":"text","name":"label","label":"Nhãn"}]`
		v18Rejects := []struct {
			def  string
			body []byte
			why  string
		}{
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục"}`), "repeater missing fields"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":[]}`), "repeater empty fields"},
			{"RepeaterField", badRep31, "repeater >30 fields"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"max_items":0}`), "max_items 0"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"max_items":201}`), "max_items 201"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"min_items":-1}`), "min_items -1"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"min_items":201}`), "min_items 201"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"columns":0}`), "columns 0"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"columns":5}`), "columns 5"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"reorderable":false}`), "repeater reorderable false"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"collapsible":false}`), "repeater collapsible false"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"cloneable":false}`), "repeater cloneable false"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"placeholder":"Không được có"}`), "repeater placeholder"},
			{"Table", []byte(`{"columns":[{"type":"text","name":"name","label":"Tên"}],"reorderable":false}`), "table reorderable false"},
			{"TextField", []byte(`{"type":"text","name":"note","label":"Ghi chú","visible_when":{"field":"status","value":"archived"}}`), "visible_when missing op on TextField"},
			{"RepeaterField", []byte(`{"type":"repeater","name":"items","label":"Mục","fields":` + oneSub + `,"visible_when":{"field":"status"}}`), "visible_when missing op on RepeaterField"},
			{"ReorderRequest", []byte(`{"keys":[]}`), "empty ReorderRequest"},
			{"ReorderRequest", []byte(`{"keys":["1","2","1"]}`), "duplicate keys in ReorderRequest"},
			{"ReorderRequest", badReorder201, "201 keys in ReorderRequest"},
			{"ActionResult", []byte(`{"notification":{"status":"success","title":"OK"},"fill_form":[]}`), "fill_form array"},
			{"ActionResult", []byte(`{"notification":{"status":"success","title":"OK"},"fill_form":"text"}`), "fill_form string"},
			{"ActionResult", []byte(`{"notification":{"status":"success","title":"OK"},"fill_form":null}`), "fill_form null"},
			{"ActionResult", []byte(`{"notification":{"status":"success","title":"OK"},"fill_form":{"1bad":"x"}}`), "fill_form invalid FieldName key"},
			{"ActionResult", []byte(`{"notification":{"status":"success","title":"OK"},"fill_form":{"specs":{"nested":1}}}`), "fill_form invalid FieldValue"},
		}
		for _, tc := range v18Rejects {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.9 types round-trip, omit unset optionals, and reject invalid JSON Schema shapes", func(t *testing.T) {
		// SelectField and MultiSelectField omit options_from_server and depends_on when zero, and round-trip when set.
		plainSel := schema.SelectField{Name: "category_id", Label: "Danh mục"}
		plainSelRaw, err := json.Marshal(plainSel)
		if err != nil {
			t.Fatal(err)
		}
		plainSelObj := decodeExactJSON(t, plainSelRaw).(map[string]any)
		for _, omitted := range []string{"options_from_server", "depends_on"} {
			if _, exists := plainSelObj[omitted]; exists {
				t.Fatalf("plain SelectField must omit %s, got %s", omitted, plainSelRaw)
			}
		}
		schematest.Assert(t, "SelectField", plainSelRaw)
		roundTripFixture[schema.SelectField](t, "SelectField", plainSelRaw)

		depSel := schema.SelectField{
			Name:              "show_if_value",
			Label:             "Hiện khi chọn giá trị",
			Searchable:        true,
			OptionsFromServer: true,
			DependsOn:         []string{"show_if_group"},
		}
		depSelRaw, err := json.Marshal(depSel)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "SelectField", depSelRaw)
		roundTripFixture[schema.SelectField](t, "SelectField", depSelRaw)

		plainMulti := schema.MultiSelectField{Name: "tag_ids", Label: "Thẻ"}
		plainMultiRaw, err := json.Marshal(plainMulti)
		if err != nil {
			t.Fatal(err)
		}
		plainMultiObj := decodeExactJSON(t, plainMultiRaw).(map[string]any)
		for _, omitted := range []string{"options_from_server", "depends_on"} {
			if _, exists := plainMultiObj[omitted]; exists {
				t.Fatalf("plain MultiSelectField must omit %s, got %s", omitted, plainMultiRaw)
			}
		}
		schematest.Assert(t, "MultiSelectField", plainMultiRaw)
		roundTripFixture[schema.MultiSelectField](t, "MultiSelectField", plainMultiRaw)

		depMulti := schema.MultiSelectField{
			Name:              "allowed_values",
			Label:             "Giá trị cho phép",
			Searchable:        true,
			MinItems:          1,
			MaxItems:          5,
			OptionsFromServer: true,
			DependsOn:         []string{"show_if_group", "display"},
		}
		depMultiRaw, err := json.Marshal(depMulti)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "MultiSelectField", depMultiRaw)
		roundTripFixture[schema.MultiSelectField](t, "MultiSelectField", depMultiRaw)

		// OptionsRequest minimal omits all optionals (and nil Form marshals as {}), while populated preserves exact digits and empty Item {}.
		minReq := schema.OptionsRequest{}
		minReqRaw, err := json.Marshal(minReq)
		if err != nil {
			t.Fatal(err)
		}
		minReqObj := decodeExactJSON(t, minReqRaw).(map[string]any)
		if len(minReqObj) != 1 || minReqObj["form"] == nil {
			t.Fatalf("minimal OptionsRequest should only have form:{}, got %s", minReqRaw)
		}
		schematest.Assert(t, "OptionsRequest", minReqRaw)
		roundTripFixture[schema.OptionsRequest](t, "OptionsRequest", minReqRaw)

		fullReq := schema.OptionsRequest{
			Record: "1",
			Action: "assign-variant",
			Form: map[string]jsontext.Value{
				"name":   jsontext.Value(`"Bánh kem dâu"`),
				"big_id": jsontext.Value(`9007199254740993`),
				"nested": jsontext.Value(`{"a":[1,true,null]}`),
			},
			Item:      map[string]jsontext.Value{},
			ItemIndex: []int{2, 0},
			Q:         "dâu",
		}
		fullReqRaw, err := json.Marshal(fullReq)
		if err != nil {
			t.Fatal(err)
		}
		fullReqObj := decodeExactJSON(t, fullReqRaw).(map[string]any)
		if _, exists := fullReqObj["item"]; !exists {
			t.Fatalf("non-nil empty Item must serialize as item:{}, got %s", fullReqRaw)
		}
		schematest.Assert(t, "OptionsRequest", fullReqRaw)
		roundTripFixture[schema.OptionsRequest](t, "OptionsRequest", fullReqRaw)

		// Options now accepts 51..200 choices (POST _options cap) and rejects 201.
		choices51 := make([]schema.Choice, 51)
		for i := range choices51 {
			choices51[i] = schema.Choice{Value: strconv.Itoa(i + 1), Label: "Mục " + strconv.Itoa(i+1)}
		}
		opts51Raw, err := json.Marshal(schema.Options{Data: choices51})
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Options", opts51Raw)
		roundTripFixture[schema.Options](t, "Options", opts51Raw)

		choices200 := make([]schema.Choice, 200)
		for i := range choices200 {
			choices200[i] = schema.Choice{Value: strconv.Itoa(i + 1), Label: "Mục"}
		}
		opts200Raw, err := json.Marshal(schema.Options{Data: choices200})
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Options", opts200Raw)

		choices201 := append(choices200, schema.Choice{Value: "201", Label: "Thừa"})
		opts201Raw, err := json.Marshal(schema.Options{Data: choices201})
		if err != nil {
			t.Fatal(err)
		}

		// TextColumn.Link and TextEntry.Link omit when unset and round-trip for page / download.
		plainColRaw, err := json.Marshal(schema.TextColumn{Name: "code", Label: "Mã"})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, plainColRaw).(map[string]any)["link"]; exists {
			t.Fatalf("TextColumn without link must omit link, got %s", plainColRaw)
		}
		plainEntRaw, err := json.Marshal(schema.TextEntry{Name: "code", Label: "Mã"})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, plainEntRaw).(map[string]any)["link"]; exists {
			t.Fatalf("TextEntry without link must omit link, got %s", plainEntRaw)
		}
		for _, link := range []schema.TextLink{schema.TextLinkPage, schema.TextLinkDownload} {
			colRaw, err := json.Marshal(schema.TextColumn{Name: "code", Label: "Mã", Mono: true, Link: link})
			if err != nil {
				t.Fatal(err)
			}
			schematest.Assert(t, "TextColumn", colRaw)
			roundTripFixture[schema.TextColumn](t, "TextColumn", colRaw)

			entRaw, err := json.Marshal(schema.TextEntry{Name: "original_image", Label: "Ảnh gốc", Link: link})
			if err != nil {
				t.Fatal(err)
			}
			schematest.Assert(t, "TextEntry", entRaw)
			roundTripFixture[schema.TextEntry](t, "TextEntry", entRaw)
		}

		// Row._urls and InfolistRecord._urls omit when empty and round-trip with valid URLs (including "/" and 2048 chars).
		maxURL := "/" + strings.Repeat("a", 2047)
		rowNoURLsRaw, err := json.Marshal(schema.Row{
			Key:    "1",
			Can:    schema.RowCan{Update: true},
			Values: map[string]schema.Scalar{"code": schema.String("10482")},
		})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, rowNoURLsRaw).(map[string]any)["_urls"]; exists {
			t.Fatalf("Row without URLs must omit _urls, got %s", rowNoURLsRaw)
		}
		schematest.Assert(t, "Row", rowNoURLsRaw)
		roundTripFixture[schema.Row](t, "Row", rowNoURLsRaw)

		rowURLsRaw, err := json.Marshal(schema.Row{
			Key:    "1",
			Can:    schema.RowCan{View: true, Update: true},
			URLs:   map[string]string{"code": "/admin/orders/1", "root": "/", "long_url": maxURL},
			Values: map[string]schema.Scalar{"code": schema.String("10482")},
		})
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Row", rowURLsRaw)
		roundTripFixture[schema.Row](t, "Row", rowURLsRaw)

		infoNoURLsRaw, err := json.Marshal(schema.InfolistRecord{
			Key:  "1",
			Data: map[string]schema.Scalar{"name": schema.String("Bánh")},
			Can:  schema.RowCan{View: true},
		})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, infoNoURLsRaw).(map[string]any)["_urls"]; exists {
			t.Fatalf("InfolistRecord without URLs must omit _urls, got %s", infoNoURLsRaw)
		}
		schematest.Assert(t, "InfolistRecord", infoNoURLsRaw)
		roundTripFixture[schema.InfolistRecord](t, "InfolistRecord", infoNoURLsRaw)

		infoURLsRaw, err := json.Marshal(schema.InfolistRecord{
			Key:  "1",
			Data: map[string]schema.Scalar{"original_image": schema.String("banh.jpg")},
			URLs: map[string]string{"original_image": "/admin/_files/products/1/image_path", "customer.name": maxURL},
			Can:  schema.RowCan{View: true, Update: true},
		})
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "InfolistRecord", infoURLsRaw)
		roundTripFixture[schema.InfolistRecord](t, "InfolistRecord", infoURLsRaw)

		// Required JSON Schema rejection cases for v1.9.
		deps11 := `["f_1","f_2","f_3","f_4","f_5","f_6","f_7","f_8","f_9","f_10","f_11"]`
		q101 := strings.Repeat("a", 101)
		url2049 := "/" + strings.Repeat("a", 2048)

		type rejectCase struct {
			def  string
			body []byte
			why  string
		}
		v19Rejects := []rejectCase{
			{"SelectField", []byte(`{"type":"select","name":"v","label":"V","options_from_server":false}`), "SelectField options_from_server false"},
			{"SelectField", []byte(`{"type":"select","name":"v","label":"V","options_from_server":true,"depends_on":[]}`), "SelectField empty depends_on"},
			{"SelectField", []byte(`{"type":"select","name":"v","label":"V","options_from_server":true,"depends_on":` + deps11 + `}`), "SelectField 11 depends_on"},
			{"SelectField", []byte(`{"type":"select","name":"v","label":"V","options_from_server":true,"depends_on":["a","a"]}`), "SelectField duplicate depends_on"},
			{"MultiSelectField", []byte(`{"type":"multi_select","name":"v","label":"V","options_from_server":false}`), "MultiSelectField options_from_server false"},
			{"MultiSelectField", []byte(`{"type":"multi_select","name":"v","label":"V","options_from_server":true,"depends_on":[]}`), "MultiSelectField empty depends_on"},
			{"MultiSelectField", []byte(`{"type":"multi_select","name":"v","label":"V","options_from_server":true,"depends_on":` + deps11 + `}`), "MultiSelectField 11 depends_on"},
			{"OptionsRequest", []byte(`{"q":"dâu"}`), "OptionsRequest missing form"},
			{"OptionsRequest", []byte(`{"form":[]}`), "OptionsRequest non-object form"},
			{"OptionsRequest", []byte(`{"form":{},"item_index":[]}`), "OptionsRequest empty item_index"},
			{"OptionsRequest", []byte(`{"form":{},"item_index":[0,1,2]}`), "OptionsRequest 3 item_index elements"},
			{"OptionsRequest", []byte(`{"form":{},"item_index":[-1]}`), "OptionsRequest negative item_index"},
			{"OptionsRequest", []byte(`{"form":{},"q":"` + q101 + `"}`), "OptionsRequest q > 100 chars"},
			{"OptionsRequest", []byte(`{"form":{},"extra":true}`), "OptionsRequest unknown property"},
			{"Options", opts201Raw, "Options > 200 choices"},
			{"TextColumn", []byte(`{"type":"text","name":"code","label":"Mã","link":"other"}`), "TextColumn link other"},
			{"TextEntry", []byte(`{"type":"text","name":"code","label":"Mã","link":"other"}`), "TextEntry link other"},
			{"Row", []byte(`{"_key":"1","_can":{"update":true,"delete":false},"_urls":{"1bad":"/ok"}}`), "Row _urls invalid FieldName key"},
			{"InfolistRecord", []byte(`{"key":"1","data":{},"_urls":{"1bad":"/ok"},"can":{"update":true,"delete":false}}`), "InfolistRecord _urls invalid FieldName key"},
		}
		badURLs := []struct {
			url string
			why string
		}{
			{"javascript:alert(1)", "javascript scheme"},
			{"//evil.example", "protocol-relative URL"},
			{"/a\\b", "backslash in URL"},
			{"/a b", "space in URL"},
			{"https://user:pass@x", "external URL with user info"},
			{"", "empty URL"},
			{"/a\tb", "tab in URL"},
			{"/a\nb", "newline in URL"},
			{"/a\x00b", "null control char in URL"},
			{"/a\x7fb", "DEL control char in URL"},
			{url2049, "URL > 2048 chars"},
		}
		for _, bu := range badURLs {
			quoted, err := json.Marshal(bu.url)
			if err != nil {
				t.Fatal(err)
			}
			v19Rejects = append(v19Rejects,
				rejectCase{
					"Row",
					[]byte(`{"_key":"1","_can":{"update":true,"delete":false},"_urls":{"code":` + string(quoted) + `}}`),
					"Row _urls " + bu.why,
				},
				rejectCase{
					"InfolistRecord",
					[]byte(`{"key":"1","data":{},"_urls":{"code":` + string(quoted) + `},"can":{"update":true,"delete":false}}`),
					"InfolistRecord _urls " + bu.why,
				},
			)
		}
		for _, tc := range v19Rejects {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.10 types round-trip, omit unset optionals, and reject invalid JSON Schema shapes", func(t *testing.T) {
		// Brand omits chrome_color when empty and round-trips when set.
		plainBrandRaw, err := json.Marshal(schema.Brand{Name: "Tiệm bánh Lá", Color: "#0f766e"})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, plainBrandRaw).(map[string]any)["chrome_color"]; exists {
			t.Fatalf("Brand without ChromeColor must omit chrome_color, got %s", plainBrandRaw)
		}
		schematest.Assert(t, "Brand", plainBrandRaw)
		roundTripFixture[schema.Brand](t, "Brand", plainBrandRaw)

		chromeBrandRaw, err := json.Marshal(schema.Brand{
			Name:        "Bếp & Kho",
			Color:       "#0f766e",
			ChromeColor: "#134e4a",
		})
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Brand", chromeBrandRaw)
		roundTripFixture[schema.Brand](t, "Brand", chromeBrandRaw)

		// CustomAction omits link/url/new_tab when unset and round-trips link actions via CustomAction and RowAction.
		plainActRaw, err := json.Marshal(schema.CustomAction{
			Name:  "confirm-order",
			Label: "Xác nhận",
			Icon:  schema.IconCheck,
			Color: schema.ColorSuccess,
		})
		if err != nil {
			t.Fatal(err)
		}
		plainActObj := decodeExactJSON(t, plainActRaw).(map[string]any)
		for _, omitted := range []string{"link", "url", "new_tab"} {
			if _, exists := plainActObj[omitted]; exists {
				t.Fatalf("plain CustomAction must omit %s, got %s", omitted, plainActRaw)
			}
		}
		schematest.Assert(t, "CustomAction", plainActRaw)
		roundTripFixture[schema.CustomAction](t, "CustomAction", plainActRaw)

		headerLinkRaw, err := json.Marshal(schema.CustomAction{
			Name:  "view-category",
			Label: "Xem danh mục",
			Icon:  schema.IconTag,
			Link:  true,
			URL:   "/admin/categories/1/edit",
		})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, headerLinkRaw).(map[string]any)["new_tab"]; exists {
			t.Fatalf("header link CustomAction without NewTab must omit new_tab, got %s", headerLinkRaw)
		}
		schematest.Assert(t, "CustomAction", headerLinkRaw)
		roundTripFixture[schema.CustomAction](t, "CustomAction", headerLinkRaw)

		rowLinkRaw, err := json.Marshal(schema.RowAction{
			Type: schema.RowActionCustom,
			Custom: &schema.CustomAction{
				Name:   "view-customer",
				Label:  "Xem khách hàng",
				Icon:   schema.IconUser,
				Link:   true,
				NewTab: true,
			},
		})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, rowLinkRaw).(map[string]any)["url"]; exists {
			t.Fatalf("row link RowAction without URL must omit url, got %s", rowLinkRaw)
		}
		schematest.Assert(t, "RowAction", rowLinkRaw)
		roundTripFixture[schema.RowAction](t, "RowAction", rowLinkRaw)

		// Row._action_urls omits when empty and round-trips with valid slug -> safe relative URLs.
		maxURL := "/" + strings.Repeat("a", 2047)
		rowNoActionURLsRaw, err := json.Marshal(schema.Row{
			Key:    "1",
			Can:    schema.RowCan{Update: true},
			Values: map[string]schema.Scalar{"code": schema.String("10482")},
		})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, rowNoActionURLsRaw).(map[string]any)["_action_urls"]; exists {
			t.Fatalf("Row without ActionURLs must omit _action_urls, got %s", rowNoActionURLsRaw)
		}
		schematest.Assert(t, "Row", rowNoActionURLsRaw)
		roundTripFixture[schema.Row](t, "Row", rowNoActionURLsRaw)

		rowActionURLsRaw, err := json.Marshal(schema.Row{
			Key: "1",
			Can: schema.RowCan{
				View:    true,
				Update:  true,
				Actions: map[string]bool{"view-customer": true},
			},
			ActionURLs: map[string]string{
				"view-customer": "/admin/customers/1",
				"root":          "/",
				"long-link":     maxURL,
			},
			Values: map[string]schema.Scalar{"code": schema.String("10482")},
		})
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Row", rowActionURLsRaw)
		roundTripFixture[schema.Row](t, "Row", rowActionURLsRaw)

		// EmptyState omits action when nil and round-trips EmptyStateAction (60-char label, 2048-char URL).
		plainEmptyRaw, err := json.Marshal(schema.EmptyState{Title: "Chưa có dữ liệu"})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, plainEmptyRaw).(map[string]any)["action"]; exists {
			t.Fatalf("EmptyState without Action must omit action, got %s", plainEmptyRaw)
		}
		schematest.Assert(t, "EmptyState", plainEmptyRaw)
		roundTripFixture[schema.EmptyState](t, "EmptyState", plainEmptyRaw)

		emptyWithActionRaw, err := json.Marshal(schema.EmptyState{
			Title:       "Sản phẩm chưa có nhãn",
			Description: "Gắn nhãn để lọc sản phẩm nhanh hơn.",
			Action: &schema.EmptyStateAction{
				Label: strings.Repeat("a", 60),
				URL:   maxURL,
			},
		})
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "EmptyState", emptyWithActionRaw)
		roundTripFixture[schema.EmptyState](t, "EmptyState", emptyWithActionRaw)

		// Required JSON Schema rejection cases for v1.10.
		label61 := strings.Repeat("a", 61)
		url2049 := "/" + strings.Repeat("a", 2048)

		type rejectCase struct {
			def  string
			body []byte
			why  string
		}
		v110Rejects := []rejectCase{
			{"Brand", []byte(`{"name":"Shop","chrome_color":"#12345"}`), "chrome_color 5 hex digits"},
			{"Brand", []byte(`{"name":"Shop","chrome_color":"blue"}`), "chrome_color named color"},
			{"Brand", []byte(`{"name":"Shop","chrome_color":"#12345g"}`), "chrome_color invalid hex char"},
			{"Brand", []byte(`{"name":"Shop","chrome_color":"#1234567"}`), "chrome_color 7 hex digits"},
			{"CustomAction", []byte(`{"type":"custom","name":"go","label":"Đi","link":false}`), "CustomAction link false"},
			{"CustomAction", []byte(`{"type":"custom","name":"go","label":"Đi","new_tab":false}`), "CustomAction new_tab false"},
			{"CustomAction", []byte(`{"type":"custom","name":"go","label":"Đi","link":true,"new_tab":false}`), "CustomAction link true with new_tab false"},
			{"CustomAction", []byte(`{"type":"custom","name":"go","label":"Đi","link":true,"fields":[{"type":"text","name":"note","label":"Ghi chú"}]}`), "CustomAction link with fields"},
			{"CustomAction", []byte(`{"type":"custom","name":"go","label":"Đi","link":true,"confirm":{"kind":"confirm","title":"Xác nhận?"}}`), "CustomAction link with confirm"},
			{"CustomAction", []byte(`{"type":"custom","name":"go","label":"Đi","url":"/admin/tags"}`), "CustomAction url without link"},
			{"CustomAction", []byte(`{"type":"custom","name":"go","label":"Đi","new_tab":true}`), "CustomAction new_tab without link"},
			{"Row", []byte(`{"_key":"1","_can":{"update":true,"delete":false},"_action_urls":{"Bad_Slug":"/admin/x"}}`), "Row _action_urls invalid Slug key"},
			{"Row", []byte(`{"_key":"1","_can":{"update":true,"delete":false},"_action_urls":{"-bad":"/admin/x"}}`), "Row _action_urls leading hyphen key"},
			{"EmptyStateAction", []byte(`{"url":"/admin/tags"}`), "EmptyStateAction missing label"},
			{"EmptyStateAction", []byte(`{"label":"","url":"/admin/tags"}`), "EmptyStateAction empty label"},
			{"EmptyStateAction", []byte(`{"label":"` + label61 + `","url":"/admin/tags"}`), "EmptyStateAction label 61 chars"},
			{"EmptyStateAction", []byte(`{"label":"Xem danh sách nhãn"}`), "EmptyStateAction missing url"},
			{"EmptyStateAction", []byte(`{"label":"Xem danh sách nhãn","url":"/admin/tags","new_tab":true}`), "EmptyStateAction unknown property"},
		}
		badURLs := []struct {
			url string
			why string
		}{
			{"javascript:alert(1)", "javascript scheme"},
			{"//evil.example", "protocol-relative URL"},
			{"/a\\b", "backslash in URL"},
			{"/a b", "space in URL"},
			{"http://x", "absolute http URL"},
			{"", "empty URL"},
			{"/a\tb", "tab in URL"},
			{"/a\nb", "newline in URL"},
			{"/a\x00b", "null control char in URL"},
			{"/a\x7fb", "DEL control char in URL"},
			{url2049, "URL > 2048 chars"},
		}
		for _, bu := range badURLs {
			quoted, err := json.Marshal(bu.url)
			if err != nil {
				t.Fatal(err)
			}
			v110Rejects = append(v110Rejects,
				rejectCase{
					"CustomAction",
					[]byte(`{"type":"custom","name":"go","label":"Đi","link":true,"url":` + string(quoted) + `}`),
					"CustomAction url " + bu.why,
				},
				rejectCase{
					"Row",
					[]byte(`{"_key":"1","_can":{"update":true,"delete":false},"_action_urls":{"view-customer":` + string(quoted) + `}}`),
					"Row _action_urls " + bu.why,
				},
				rejectCase{
					"EmptyStateAction",
					[]byte(`{"label":"Xem","url":` + string(quoted) + `}`),
					"EmptyStateAction url " + bu.why,
				},
			)
		}
		for _, tc := range v110Rejects {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.11 Brand.login_scene round-trips, omits false, and rejects invalid shapes", func(t *testing.T) {
		plainRaw, err := json.Marshal(schema.Brand{Name: "Tiệm bánh Lá", LogoURL: "/images/logo.svg"})
		if err != nil {
			t.Fatal(err)
		}
		if _, exists := decodeExactJSON(t, plainRaw).(map[string]any)["login_scene"]; exists {
			t.Fatalf("Brand without LoginScene must omit login_scene, got %s", plainRaw)
		}
		schematest.Assert(t, "Brand", plainRaw)
		roundTripFixture[schema.Brand](t, "Brand", plainRaw)

		sceneRaw, err := json.Marshal(schema.Brand{
			Name:       "Tiệm bánh Lá",
			LogoURL:    "/images/logo.svg",
			LoginScene: true,
		})
		if err != nil {
			t.Fatal(err)
		}
		if got := decodeExactJSON(t, sceneRaw).(map[string]any)["login_scene"]; got != true {
			t.Fatalf("Brand with LoginScene must emit login_scene=true, got %s", sceneRaw)
		}
		schematest.Assert(t, "Brand", sceneRaw)
		roundTripFixture[schema.Brand](t, "Brand", sceneRaw)

		bootRaw, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", "boot.shop-login-scene.json"))
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Boot", bootRaw)
		roundTripFixture[schema.Boot](t, "Boot", bootRaw)

		for _, tc := range []struct {
			body []byte
			why  string
		}{
			{[]byte(`{"name":"Shop","login_scene":false}`), "login_scene false"},
			{[]byte(`{"name":"Shop","login_scene":"true"}`), "login_scene string"},
			{[]byte(`{"name":"Shop","login_scene":null}`), "login_scene null"},
		} {
			if err := schematest.Check("Brand", tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/Brand to reject %s", tc.why)
			}
		}
	})

	t.Run("v1.12 cluster round-trips, omits optionals, and rejects invalid shapes", func(t *testing.T) {
		minCluster := schema.ClusterNav{
			Slug:  "cai-dat",
			Label: "Cài đặt",
			Sections: []schema.ClusterSection{
				{
					Items: []schema.NavItem{
						{Label: "Nhãn", Page: "tags"},
					},
				},
			},
		}
		minRaw, err := json.Marshal(minCluster)
		if err != nil {
			t.Fatal(err)
		}
		minObj := decodeExactJSON(t, minRaw).(map[string]any)
		if _, exists := minObj["icon"]; exists {
			t.Fatalf("ClusterNav without Icon must omit icon, got %s", minRaw)
		}
		minSec := minObj["sections"].([]any)[0].(map[string]any)
		if _, exists := minSec["label"]; exists {
			t.Fatalf("ClusterSection without Label must omit label, got %s", minRaw)
		}
		schematest.Assert(t, "ClusterNav", minRaw)
		roundTripFixture[schema.ClusterNav](t, "ClusterNav", minRaw)

		badge := 3
		fullCluster := schema.ClusterNav{
			Slug:  "cai-dat",
			Label: "Cài đặt",
			Icon:  schema.IconGear,
			Sections: []schema.ClusterSection{
				{
					Label: "Phân loại",
					Items: []schema.NavItem{
						{Label: "Nhãn", Page: "tags", Icon: schema.IconTag, Badge: &badge},
					},
				},
				{
					Label: "Cửa hàng",
					Items: []schema.NavItem{
						{Label: "Nhân viên", Page: "staff", Icon: schema.IconUsers},
					},
				},
			},
		}
		fullRaw, err := json.Marshal(fullCluster)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "ClusterNav", fullRaw)
		roundTripFixture[schema.ClusterNav](t, "ClusterNav", fullRaw)

		rootPage := schema.Page{
			Schema: schema.SchemaVersion,
			Panel: schema.PanelInfo{
				ID:       "admin",
				Path:     "/admin",
				Brand:    schema.Brand{Name: "Tiệm bánh Lá"},
				Locale:   schema.LocaleVi,
				Timezone: "Asia/Ho_Chi_Minh",
			},
			Navigation: []schema.NavGroup{},
			Page: schema.PageMeta{
				Kind:  schema.PageKindCluster,
				Title: "Cài đặt",
			},
			Cluster: &fullCluster,
		}
		rootPageRaw, err := json.Marshal(rootPage)
		if err != nil {
			t.Fatal(err)
		}
		rootPageObj := decodeExactJSON(t, rootPageRaw).(map[string]any)
		if got := rootPageObj["page"].(map[string]any)["kind"]; got != "cluster" {
			t.Fatalf("PageKindCluster must marshal as cluster, got %#v", got)
		}
		schematest.Assert(t, "Page", rootPageRaw)
		roundTripFixture[schema.Page](t, "Page", rootPageRaw)

		for _, name := range []string{
			"page.shop-categories-list-in-cluster.json",
			"page.shop-cluster-root.json",
		} {
			raw, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", name))
			if err != nil {
				t.Fatal(err)
			}
			schematest.Assert(t, "Page", raw)
			roundTripFixture[schema.Page](t, "Page", raw)
		}

		longSlug := strings.Repeat("a", 65)
		for _, tc := range []struct {
			def  string
			body []byte
			why  string
		}{
			{"ClusterNav", []byte(`{"slug":"cai-dat","label":"Cài đặt"}`), "ClusterNav missing sections"},
			{"ClusterNav", []byte(`{"slug":"cai-dat","label":"Cài đặt","sections":[]}`), "ClusterNav empty sections"},
			{"ClusterNav", []byte(`{"slug":"cai-dat","label":"Cài đặt","sections":[{"label":"Phân loại","items":[]}]}`), "ClusterNav with empty ClusterSection.items"},
			{"ClusterSection", []byte(`{"label":"Phân loại","items":[]}`), "ClusterSection empty items"},
			{"ClusterSection", []byte(`{"label":"","items":[{"label":"Nhãn","page":"tags"}]}`), "ClusterSection empty label"},
			{"ClusterSection", []byte(`{"items":[{"label":"Nhãn","page":"tags"}],"extra":true}`), "ClusterSection unknown key"},
			{"ClusterNav", []byte(`{"slug":"Cai_Dat","label":"Cài đặt","sections":[{"items":[{"label":"Nhãn","page":"tags"}]}]}`), "ClusterNav.slug with uppercase and underscore"},
			{"ClusterNav", []byte(`{"slug":"-cai-dat","label":"Cài đặt","sections":[{"items":[{"label":"Nhãn","page":"tags"}]}]}`), "ClusterNav.slug starting with hyphen"},
			{"ClusterNav", []byte(`{"slug":"","label":"Cài đặt","sections":[{"items":[{"label":"Nhãn","page":"tags"}]}]}`), "ClusterNav.slug empty"},
			{"ClusterNav", []byte(`{"slug":"` + longSlug + `","label":"Cài đặt","sections":[{"items":[{"label":"Nhãn","page":"tags"}]}]}`), "ClusterNav.slug exceeding maxLength 64"},
			{"ClusterNav", []byte(`{"slug":"cai-dat","label":"","sections":[{"items":[{"label":"Nhãn","page":"tags"}]}]}`), "ClusterNav empty label"},
			{"ClusterNav", []byte(`{"slug":"cai-dat","label":"Cài đặt","icon":"not-an-icon","sections":[{"items":[{"label":"Nhãn","page":"tags"}]}]}`), "ClusterNav unknown icon"},
			{"ClusterNav", []byte(`{"slug":"cai-dat","label":"Cài đặt","sections":[{"items":[{"label":"Nhãn","page":"tags"}]}],"extra":true}`), "ClusterNav unknown key"},
			{"PageMeta", []byte(`{"kind":"unknown","title":"X","can":{"create":false,"update":false,"delete":false}}`), "PageMeta unknown kind"},
		} {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.13 compact_topbar, login_hero, and context_picker round-trip and reject invalid shapes", func(t *testing.T) {
		minHeroRaw, err := json.Marshal(schema.LoginHero{ImageURL: "/images/hero.svg"})
		if err != nil {
			t.Fatal(err)
		}
		minHeroObj := decodeExactJSON(t, minHeroRaw).(map[string]any)
		for _, omitted := range []string{"label", "title", "text"} {
			if _, exists := minHeroObj[omitted]; exists {
				t.Fatalf("LoginHero must omit unset %s, got %s", omitted, minHeroRaw)
			}
		}
		schematest.Assert(t, "LoginHero", minHeroRaw)
		roundTripFixture[schema.LoginHero](t, "LoginHero", minHeroRaw)

		nullChoicesRaw, err := json.Marshal(schema.ContextChoices{
			Value:    nil,
			AllLabel: "Tất cả cửa hàng",
			Options: []schema.ContextOption{
				{Value: "quan-1", Label: "Tiệm bánh Quận 1"},
			},
		})
		if err != nil {
			t.Fatal(err)
		}
		nullChoicesObj := decodeExactJSON(t, nullChoicesRaw).(map[string]any)
		if val, exists := nullChoicesObj["value"]; !exists || val != nil {
			t.Fatalf("ContextChoices with nil Value must marshal value=null, got %s", nullChoicesRaw)
		}
		schematest.Assert(t, "ContextChoices", nullChoicesRaw)
		roundTripFixture[schema.ContextChoices](t, "ContextChoices", nullChoicesRaw)

		selected := "quan-1"
		selectedChoicesRaw, err := json.Marshal(schema.ContextChoices{
			Value: &selected,
		})
		if err != nil {
			t.Fatal(err)
		}
		selectedObj := decodeExactJSON(t, selectedChoicesRaw).(map[string]any)
		if _, exists := selectedObj["all_label"]; exists {
			t.Fatalf("ContextChoices without AllLabel must omit all_label, got %s", selectedChoicesRaw)
		}
		if opts, ok := selectedObj["options"].([]any); !ok || len(opts) != 0 {
			t.Fatalf("ContextChoices nil Options must marshal as [], got %s", selectedChoicesRaw)
		}
		schematest.Assert(t, "ContextChoices", selectedChoicesRaw)
		roundTripFixture[schema.ContextChoices](t, "ContextChoices", selectedChoicesRaw)

		for _, tc := range []struct {
			name string
			def  string
		}{
			{"boot.shop-compact.json", "Boot"},
			{"boot.shop-appearance.json", "Boot"},
			{"context-choices.json", "ContextChoices"},
		} {
			raw, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", tc.name))
			if err != nil {
				t.Fatal(err)
			}
			schematest.Assert(t, tc.def, raw)
		}

		for _, tc := range []struct {
			def  string
			body []byte
			why  string
		}{
			{"PanelInfo", []byte(`{"id":"admin","path":"/admin","brand":{"name":"Shop"},"locale":"vi","timezone":"Asia/Ho_Chi_Minh","compact_topbar":false}`), "compact_topbar false"},
			{"LoginHero", []byte(`{"image_url":"//evil.example/hero.svg"}`), "protocol-relative image_url"},
			{"LoginHero", []byte(`{"image_url":"/hero.svg","label":""}`), "empty LoginHero label"},
			{"ContextPickerRef", []byte(`{"label":"","endpoint":"/ctx"}`), "empty ContextPickerRef label"},
			{"ContextPickerRef", []byte(`{"label":"Đơn vị","endpoint":"https://evil.example/ctx"}`), "non-relative ContextPickerRef endpoint"},
			{"ContextChoices", []byte(`{"value":null,"options":[]}`), "null value without all_label"},
			{"ContextOption", []byte(`{"value":"","label":"Mục"}`), "empty ContextOption value"},
		} {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.14 custom page blocks round-trip and reject invalid shapes", func(t *testing.T) {
		raw, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", "page.shop-shift-ops-custom.json"))
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Page", raw)
		roundTripFixture[schema.Page](t, "Page", raw)

		formBlk := schema.CustomPageFormBlock{
			ID:      "handover-note",
			Title:   "Sổ bàn giao ca",
			Form:    schema.Form{Sections: []schema.Section{{Fields: schema.Fields{schema.TextField{Name: "note", Label: "Ghi chú"}}}}},
			CanSave: false,
		}
		blkRaw, err := json.Marshal(formBlk)
		if err != nil {
			t.Fatal(err)
		}
		blkObj := decodeExactJSON(t, blkRaw).(map[string]any)
		if canSave, exists := blkObj["can_save"]; !exists || canSave != false {
			t.Fatalf("CustomPageFormBlock must emit can_save=false, got %s", blkRaw)
		}
		schematest.Assert(t, "CustomPageBlock", blkRaw)

		var blocks schema.CustomPageBlocks
		if err := json.Unmarshal([]byte(`[{"type":"unknown_blk","id":"x"}]`), &blocks); err == nil || !strings.Contains(err.Error(), "unknown_blk") {
			t.Fatalf("expected error naming unknown_blk, got %v", err)
		}

		for _, tc := range []struct {
			def  string
			body []byte
			why  string
		}{
			{"CustomPageWidgetGroup", []byte(`{"type":"widgets","id":"kpis","widgets":[]}`), "empty widgets array"},
			{"CustomPageWidgetGroup", []byte(`{"type":"widgets","id":"kpis","title":"","widgets":[{"type":"stats","id":"s1"}]}`), "empty group title"},
			{"CustomPageTableBlock", []byte(`{"type":"table","id":"BAD_ID","title":"Đơn","resource":"orders","table":{"columns":[]}}`), "invalid slug"},
			{"CustomPageFormBlock", []byte(`{"type":"form","id":"note","title":"Sổ","form":{"sections":[]}}`), "missing can_save"},
		} {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.15 inline cell editing types round-trip and reject invalid shapes", func(t *testing.T) {
		zero := 0.0
		spec := schema.EditableCellSpec{
			Kind:     schema.EditableCellMoney,
			Required: true,
			Min:      &zero,
		}
		specRaw, err := json.Marshal(spec)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "EditableCellSpec", specRaw)
		roundTripFixture[schema.EditableCellSpec](t, "EditableCellSpec", specRaw)

		reqNull := schema.CellUpdateRequest{Column: "note", Value: schema.Null()}
		reqNullRaw, err := json.Marshal(reqNull)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "CellUpdateRequest", reqNullRaw)
		roundTripFixture[schema.CellUpdateRequest](t, "CellUpdateRequest", reqNullRaw)

		for _, bad := range [][]byte{
			[]byte(`{"column":"price"}`),
			[]byte(`{"value":100}`),
			[]byte(`{"column":"price","value":[1,2]}`),
			[]byte(`{"column":"price","value":{"a":1}}`),
			[]byte(`{"column":"price","value":100,"extra":true}`),
		} {
			var got schema.CellUpdateRequest
			if err := json.Unmarshal(bad, &got); err == nil {
				t.Fatalf("expected CellUpdateRequest unmarshal to reject %s", bad)
			}
		}

		var badSpec schema.EditableCellSpec
		if err := json.Unmarshal([]byte(`{"kind":"text","required":false}`), &badSpec); err == nil {
			t.Fatal("expected EditableCellSpec unmarshal to reject required=false")
		}

		for _, tc := range []struct {
			def  string
			body []byte
			why  string
		}{
			{"EditableCellSpec", []byte(`{"kind":"date"}`), "unsupported EditableCellKind"},
			{"EditableCellSpec", []byte(`{"kind":"text","required":false}`), "required=false"},
			{"EditableCellSpec", []byte(`{"kind":"number","step":0}`), "step=0"},
			{"EditableCellSpec", []byte(`{"kind":"text","max_length":0}`), "max_length=0"},
			{"EditableCellSpec", []byte(`{"kind":"select","options":[]}`), "empty options"},
			{"EditableCellSpec", []byte(`{"kind":"text","extra":true}`), "unknown property"},
			{"CellUpdateRequest", []byte(`{"column":"price"}`), "missing value"},
			{"CellUpdateRequest", []byte(`{"column":"1bad","value":10}`), "invalid FieldName"},
			{"CellUpdateRequest", []byte(`{"column":"price","value":["a"]}`), "array value"},
			{"CellUpdateRequest", []byte(`{"column":"price","value":10,"extra":true}`), "unknown property"},
			{"RowCan", []byte(`{"update":true,"delete":false,"editable_columns":[]}`), "empty editable_columns"},
		} {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
		}
	})

	t.Run("v1.15 DateRangeFilter, FilterQuery, and table customizable round-trip and reject invalid shapes", func(t *testing.T) {
		raw, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", "page.shop-orders-advanced-filters.json"))
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "Page", raw)
		roundTripFixture[schema.Page](t, "Page", raw)

		fqRaw, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", "filter-query.orders.json"))
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "FilterQuery", fqRaw)
		roundTripFixture[schema.FilterQuery](t, "FilterQuery", fqRaw)

		drRaw, err := json.Marshal(schema.DateRangeFilter{Name: "placed_at", Label: "Ngày đặt", Presets: true})
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "DateRangeFilter", drRaw)
		roundTripFixture[schema.DateRangeFilter](t, "DateRangeFilter", drRaw)
		for _, tc := range []struct {
			name string
			def  string
		}{
			{"page.shop-orders-customizable.json", "Page"},
			{"table-preference.orders.json", "TablePreferencePayload"},
		} {
			raw, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", tc.name))
			if err != nil {
				t.Fatal(err)
			}
			schematest.Assert(t, tc.def, raw)
		}

		for _, tc := range []struct {
			def  string
			body []byte
			why  string
		}{
			{"DateRangeFilter", []byte(`{"type":"date_range","name":"placed_at","label":"Ngày đặt","default_from":"22/12/2026"}`), "non-ISO date"},
			{"DateRangeFilter", []byte(`{"type":"date_range","name":"placed_at","label":"Ngày đặt","presets":false}`), "presets=false"},
			{"FilterQuery", []byte(`{"match":"all","rules":[]}`), "empty rules"},
			{"FilterQuery", []byte(`{"match":"xor","rules":[{"field":"total","op":"gt","value":0}]}`), "unknown match"},
			{"TableCustomizableSpec", []byte(`{"persisted":false}`), "persisted false"},
			{"TableCustomizableSpec", []byte(`{"locked_columns":[]}`), "empty locked_columns"},
			{"TableCustomizableSpec", []byte(`{"default_hidden_columns":[]}`), "empty default_hidden_columns"},
			{"TableCustomizableSpec", []byte(`{"default_density":"dense"}`), "invalid default_density"},
			{"TablePreferencePayload", []byte(`{"column_order":["code"],"hidden_columns":[],"density":"wide"}`), "invalid density"},
			{"TablePreferencePayload", []byte(`{"column_order":["code","code"],"hidden_columns":[],"density":"default"}`), "duplicate column_order"},
			{"TablePreferencePayload", []byte(`{"column_order":["code"],"hidden_columns":[],"density":"default","extra":true}`), "additionalProperties"},
		} {
			if err := schematest.Check(tc.def, tc.body); err == nil {
				t.Fatalf("expected JSON Schema $defs/%s to reject %s", tc.def, tc.why)
			}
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
		if err := json.Unmarshal([]byte(`[{"type":"geo_fence","name":"at","label":"At"}]`), &filters); err == nil || !strings.Contains(err.Error(), "geo_fence") {
			t.Fatalf("expected error naming geo_fence, got %v", err)
		}
		var fields schema.Fields
		if err := json.Unmarshal([]byte(`[{"type":"file","name":"photo","label":"Photo"}]`), &fields); err == nil || !strings.Contains(err.Error(), "file") {
			t.Fatalf("expected error naming file, got %v", err)
		}
		var widgets schema.Widgets
		if err := json.Unmarshal([]byte(`[{"type":"calendar","id":"rev"}]`), &widgets); err == nil || !strings.Contains(err.Error(), "calendar") {
			t.Fatalf("expected error naming calendar, got %v", err)
		}
		var secItems schema.SectionItems
		if err := json.Unmarshal([]byte(`[{"type":"file","name":"photo","label":"Photo"}]`), &secItems); err == nil || !strings.Contains(err.Error(), "file") {
			t.Fatalf("expected error naming file, got %v", err)
		}
		var entries schema.Entries
		if err := json.Unmarshal([]byte(`[{"type":"sparkline","name":"trend","label":"Xu hướng"}]`), &entries); err == nil || !strings.Contains(err.Error(), "sparkline") {
			t.Fatalf("expected error naming sparkline, got %v", err)
		}
		var rowAct schema.RowAction
		if err := json.Unmarshal([]byte(`{"type":"archive"}`), &rowAct); err == nil || !strings.Contains(err.Error(), "archive") {
			t.Fatalf("expected error naming archive, got %v", err)
		}
		var bulkAct schema.BulkAction
		if err := json.Unmarshal([]byte(`{"type":"bulk_archive"}`), &bulkAct); err == nil || !strings.Contains(err.Error(), "bulk_archive") {
			t.Fatalf("expected error naming bulk_archive, got %v", err)
		}
		var customAct schema.CustomAction
		if err := json.Unmarshal([]byte(`{"type":"edit","name":"x","label":"X"}`), &customAct); err == nil || !strings.Contains(err.Error(), "edit") {
			t.Fatalf("expected error naming edit, got %v", err)
		}
	})
}

func TestV119ContractRoundTrip(t *testing.T) {
	const ver = "v1:8f3c1e09b2a44d719c6e5a013b8f24d9"

	t.Run("minimal RecordConflictError omits optional fields", func(t *testing.T) {
		val := schema.RecordConflictError{
			Message:        "Bản ghi đã thay đổi.",
			CurrentVersion: ver,
		}
		raw, err := json.Marshal(val)
		if err != nil {
			t.Fatal(err)
		}
		if err := schematest.Check("RecordConflictError", raw); err != nil {
			t.Fatalf("schema check failed: %v\n%s", err, raw)
		}
		roundTripFixture[schema.RecordConflictError](t, "RecordConflictError", raw)
	})

	t.Run("versioned Record, InfolistRecord, Row, CellUpdateRequest, ActionRequest", func(t *testing.T) {
		rec := schema.Record{
			Key:     "1",
			Data:    map[string]schema.FieldValue{"name": schema.ScalarValue(schema.String("Cà phê"))},
			Can:     schema.RowCan{Update: true, Delete: false},
			Version: ver,
		}
		recRaw, err := json.Marshal(rec)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.Record](t, "Record", recRaw)

		info := schema.InfolistRecord{
			Key:     "1",
			Data:    map[string]schema.Scalar{"name": schema.String("Cà phê")},
			Can:     schema.RowCan{View: true, Update: true, Delete: false},
			Version: ver,
		}
		infoRaw, err := json.Marshal(info)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.InfolistRecord](t, "InfolistRecord", infoRaw)

		row := schema.Row{
			Key:     "1",
			Can:     schema.RowCan{Update: true, Delete: false},
			Version: ver,
			Values:  map[string]schema.Scalar{"name": schema.String("Cà phê")},
		}
		rowRaw, err := json.Marshal(row)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.Row](t, "Row", rowRaw)

		cell := schema.CellUpdateRequest{
			Column:          "price",
			Value:           schema.Int(195000),
			ExpectedVersion: ver,
		}
		cellRaw, err := json.Marshal(cell)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.CellUpdateRequest](t, "CellUpdateRequest", cellRaw)

		var badCell schema.CellUpdateRequest
		if err := json.Unmarshal([]byte(`{"column":"price","value":100,"expected_version":null}`), &badCell); err == nil {
			t.Fatal("expected CellUpdateRequest to reject null expected_version")
		}

		act := schema.ActionRequest{
			Key:             "1",
			ExpectedVersion: ver,
		}
		actRaw, err := json.Marshal(act)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.ActionRequest](t, "ActionRequest", actRaw)
	})

	t.Run("VnTextFormat enum matches JSON Schema", func(t *testing.T) {
		doc := loadSchemaDoc(t)
		want := stringEnum(t, doc.Defs["VnTextFormat"].Enum)
		got := []string{
			string(schema.VNTextFormatTaxCode),
			string(schema.VNTextFormatEnterpriseTaxCode),
			string(schema.VNTextFormatCCCD),
			string(schema.VNTextFormatPhone),
			string(schema.VNTextFormatPhoneWithLandline),
		}
		if !slices.Equal(got, want) {
			t.Fatalf("VnTextFormat mismatch: got %v, want %v", got, want)
		}
	})

	t.Run("ChartWidget donut and Stat sparkline round-trip", func(t *testing.T) {
		donut := schema.ChartWidget{
			ID:          "orders-by-status",
			Title:       "Tỷ trọng đơn",
			Span:        schema.WidgetSpanSide,
			Variant:     schema.ChartVariantDonut,
			Format:      schema.ChartValueFormatNumber,
			TableView:   true,
			CSVDownload: true,
		}
		donutRaw, err := json.Marshal(donut)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.ChartWidget](t, "ChartWidget", donutRaw)

		stat := schema.Stat{
			Label:     "Doanh thu",
			Value:     140570000,
			Format:    schema.StatFormatMoney,
			Currency:  "VND",
			Sparkline: []float64{12500000, 18400000, 28000000},
		}
		statRaw, err := json.Marshal(stat)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.Stat](t, "Stat", statRaw)
	})
}

func TestV120ContractRoundTrip(t *testing.T) {
	t.Run("P11 form and field flags", func(t *testing.T) {
		frm := schema.Form{
			Columns: 2,
			Sections: []schema.Section{
				{
					Title: "Sản phẩm",
					Fields: schema.Fields{
						schema.RadioField{
							Name:                "display_mode",
							Label:               "Kiểu hiển thị",
							Buttons:             true,
							KeepOnCreateAnother: true,
							Options: []schema.ChoiceWithDescription{
								{
									Value:       "featured",
									Label:       "Nổi bật",
									Description: "Ưu tiên đầu danh sách",
									Icon:        schema.IconCrown,
									Color:       schema.ColorWarning,
								},
							},
						},
						schema.FileUploadField{
							Name:              "photos",
							Label:             "Ảnh",
							MaxKB:             5120,
							Accept:            []string{"image/jpeg", "image/png"},
							NoConstraintsHint: true,
						},
					},
				},
			},
			CreateAnother:     true,
			NoUnsavedWarning:  true,
			NoFloatingSaveBar: true,
		}
		raw, err := json.Marshal(frm)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.Form](t, "Form", raw)
	})

	t.Run("P14 list KPIs spec and data", func(t *testing.T) {
		dec := 1
		spec := schema.ListKPIsSpec{
			Items: []schema.ListKPISpec{
				{
					ID:        "pending",
					Label:     "Chờ xử lý",
					Format:    schema.StatFormatNumber,
					Icon:      schema.IconClock,
					Color:     schema.ColorWarning,
					FilterTab: "pending",
				},
				{
					ID:       "cancel-rate",
					Label:    "Tỷ lệ huỷ",
					Format:   schema.StatFormatPercent,
					Decimals: &dec,
				},
			},
			Charts: []schema.ChartWidget{
				{
					ID:      "orders-trend",
					Title:   "Xu hướng",
					Variant: schema.ChartVariantLine,
					Format:  schema.ChartValueFormatNumber,
				},
			},
			ChartsLabel: "Xem biểu đồ chi tiết",
		}
		specRaw, err := json.Marshal(spec)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.ListKPIsSpec](t, "ListKpisSpec", specRaw)

		zero := 0.0
		data := schema.ListKPIsData{
			Items: []schema.ListKPIItemData{
				{ID: "pending", Value: &zero, Note: "Hôm nay: +3"},
				{ID: "cancel-rate", Error: true},
			},
		}
		dataRaw, err := json.Marshal(data)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.ListKPIsData](t, "ListKpisData", dataRaw)
	})

	t.Run("P15 infolist record quick view fields", func(t *testing.T) {
		rec := schema.InfolistRecord{
			Key:   "1",
			Data:  map[string]schema.Scalar{"name": schema.String("Lan Nguyễn")},
			Can:   schema.RowCan{View: true, Update: true},
			Title: "Lan Nguyễn",
			Actions: []schema.CustomAction{
				{
					Name:  "upgrade-vip",
					Label: "Nâng hạng",
					Icon:  schema.IconCrown,
					Color: schema.ColorSuccess,
				},
			},
		}
		raw, err := json.Marshal(rec)
		if err != nil {
			t.Fatal(err)
		}
		roundTripFixture[schema.InfolistRecord](t, "InfolistRecord", raw)
	})

	t.Run("JSON Schema rejects invalid v1.20 payloads", func(t *testing.T) {
		invalid := []struct {
			def  string
			body string
		}{
			{"Form", `{"sections":[{"fields":[{"type":"text","name":"a","label":"A"}]}],"create_another":false}`},
			{"RadioField", `{"type":"radio","name":"r","label":"R","options":[{"value":"a","label":"A"}],"buttons":false}`},
			{"FileUploadField", `{"type":"file_upload","name":"f","label":"F","max_kb":1024,"accept":["image/png"],"keep_on_create_another":true}`},
			{"Table", `{"columns":[{"type":"text","name":"a","label":"A"}],"quick_view":false}`},
			{"ListKpiItemData", `{"id":"pending"}`},
			{"ListKpiItemData", `{"id":"pending","value":1,"error":true}`},
			{"ListKpiItemData", `{"id":"pending","note":"x","error":true}`},
			{"ListKpisData", `{"items":[]}`},
		}
		for _, tc := range invalid {
			if err := schematest.Check(tc.def, []byte(tc.body)); err == nil {
				t.Errorf("expected $defs/%s to reject %s", tc.def, tc.body)
			}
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
