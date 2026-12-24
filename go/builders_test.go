package tinoleaf

import (
	"bytes"
	"context"
	stdjson "encoding/json"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"go/ast"
	"go/parser"
	"go/token"
	"maps"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/db"

	"github.com/tinovn/tinoleaf/go/internal/schematest"
	"github.com/tinovn/tinoleaf/go/schema"
)

// Compile-time type checks (lines that MUST NOT compile if uncommented):
//
//	NewMoneyColumn(&p.Name)      // string does not satisfy IntegerValue
//	NewToggleColumn(&p.Stock)    // int64 does not satisfy BoolValue
//	NewDatePicker(&p.CreatedAt)  // time.Time does not satisfy DateValue
//	NewDateTimePicker(&p.DueOn)  // date.Date does not satisfy DateTimeValue
//	NewMoneyInput(&p.Weight)     // float64 does not satisfy IntegerValue
//	NewTextInput(&p.Stock)       // int64 does not satisfy TextValue
//	NewTernaryFilter(&p.State)   // string does not satisfy BoolValue
//	NewMultiSelect(&p.Stock)     // int64 does not satisfy StringListValue
//	NewCheckboxList(&p.Stock)    // int64 does not satisfy StringListValue
//	NewTagsInput(&p.Stock)       // int64 does not satisfy StringListValue

type builderOwner struct {
	ID   int64
	Name string
}

type builderTag struct {
	ID   int64
	Name string
}

type builderItem struct {
	ID             int64
	Title          string
	Subtitle       string
	Phone          string
	Weight         float64
	WeightOpt      *float64
	Amount         int64
	CompareAtPrice *int64
	Stock          int64
	State          string
	SubState       string
	Enabled        bool
	EnabledOpt     *bool
	DueOn          date.Date
	DueOnOpt       *date.Date
	OwnerID        int64
	Notes          string
	NotesOpt       *string
	StartsAt       time.Time
	PublishedAt    *time.Time
	Allergens      db.JSON[[]string]
	RelatedCodes   db.JSON[[]string]
	Channels       []string
	Tier           string
	ServingOptions *db.JSON[[]string]
	Summary        string
	Priority       int64
	Reference      string
	TabNote        string
	CreatedAt      time.Time
	Metadata       *stdjson.RawMessage
	OptionGroups   *stdjson.RawMessage
	Position       int32
	Tags           []builderTag `model:"belongs_to_many"`
}

type builderProduct struct {
	ID             int64
	Name           string
	SKU            string
	Price          int64
	CompareAtPrice *int64
	Stock          int64
	ServingOptions *db.JSON[[]string]
	Visible        bool
	PublishedAt    *time.Time
}

func decodeJSONValue(t *testing.T, raw []byte) any {
	t.Helper()
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatalf("decode JSON: %v\nbody: %s", err, raw)
	}
	return v
}

func marshalAndCheck(t *testing.T, def string, node any) ([]byte, any) {
	t.Helper()
	raw, err := json.Marshal(node)
	if err != nil {
		t.Fatalf("marshal %s: %v", def, err)
	}
	if err := schematest.Check(def, raw); err != nil {
		t.Fatalf("%s fails JSON Schema $defs/%s: %v\nbody: %s", def, def, err, raw)
	}
	return raw, decodeJSONValue(t, raw)
}

func loadAllKindsFixture(t *testing.T) map[string]any {
	t.Helper()
	path := filepath.Join(schematest.SchemaDir(), "fixtures", "page.all-kinds.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	return decodeJSONValue(t, raw).(map[string]any)
}

func TestAllKindsFixtureNodes(t *testing.T) {
	fixture := loadAllKindsFixture(t)
	tableFixture := fixture["table"].(map[string]any)
	// page.all-kinds.json also carries v1.5 image column (tested separately) and v1.15
	// form-enriched editable specs (tested in inline_cell_edit_test.go); compare standalone builders here.
	var wantColumns []any
	for _, item := range tableFixture["columns"].([]any) {
		m := maps.Clone(item.(map[string]any))
		if m["type"] != "image" {
			delete(m, "editable")
			wantColumns = append(wantColumns, m)
		}
	}
	wantFilters := tableFixture["filters"].([]any)
	formFixture := fixture["form"].(map[string]any)
	wantFields := formFixture["sections"].([]any)[0].(map[string]any)["fields"].([]any)

	var item builderItem
	ownerName := func(o *builderOwner) *string { return &o.Name }
	noopOptions := func(context.Context, *OptionsContext[checkUser]) ([]schema.Choice, error) { return nil, nil }

	columnCases := []struct {
		schemaDef string
		builder   Column
		name      nodeName
	}{
		{
			schemaDef: "TextColumn",
			builder: NewTextColumn(&item.Title).
				Sortable().
				Searchable().
				HideBelow(schema.BreakpointMd).
				Description(&item.Subtitle).
				Mono().
				Copyable().
				Limit(60).
				URL(func(*builderItem) string { return "/admin/items/1" }),
			name: nodeName{Name: "title", Label: "Title", Description: "subtitle"},
		},
		{
			schemaDef: "TextColumn",
			builder:   NewTextColumn(&item.Phone).HideBelow(schema.BreakpointXl).Mono().MaskVNPhone(),
			name:      nodeName{Name: "phone", Label: "Phone"},
		},
		{
			schemaDef: "NumberColumn",
			builder:   NewNumberColumn(&item.Weight).Decimals(2).Suffix("kg").Sum().Min().Max(),
			name:      nodeName{Name: "weight", Label: "Weight"},
		},
		{
			schemaDef: "MoneyColumn",
			builder:   NewMoneyColumn(&item.Amount).Currency("USD").Decimals(2).Sum().Avg().InWords(),
			name:      nodeName{Name: "amount", Label: "Amount"},
		},
		{
			schemaDef: "BadgeColumn",
			builder:   NewBadgeColumn(&item.State).Option("on", "On", schema.ColorSuccess),
			name:      nodeName{Name: "state", Label: "State"},
		},
		{
			schemaDef: "ToggleColumn",
			builder:   NewToggleColumn(&item.Enabled),
			name:      nodeName{Name: "enabled", Label: "Enabled"},
		},
		{
			schemaDef: "DateColumn",
			builder:   NewDateColumn(&item.DueOn).Label("Due").Lunar(),
			name:      nodeName{Name: "due_on", Label: "Due on"},
		},
	}

	if len(columnCases) != len(wantColumns) {
		t.Fatalf("column count mismatch: got %d cases, fixture has %d", len(columnCases), len(wantColumns))
	}
	for i, tc := range columnCases {
		t.Run("column/"+tc.schemaDef, func(t *testing.T) {
			node := tc.builder.columnDef().build(tc.name)
			raw, got := marshalAndCheck(t, tc.schemaDef, node)
			if !reflect.DeepEqual(got, wantColumns[i]) {
				t.Fatalf("column %d mismatch\nwant: %#v\ngot:  %#v\njson: %s", i, wantColumns[i], got, raw)
			}
		})
	}

	filterCases := []struct {
		schemaDef string
		builder   Filter
		name      nodeName
	}{
		{
			schemaDef: "SelectFilter",
			builder:   NewSelectFilter(&item.State).Option("on", "On").Option("off", "Off").Chips().Default("on"),
			name:      nodeName{Name: "state", Label: "State"},
		},
		{
			schemaDef: "SelectFilter",
			builder:   NewSelectFilter(&item.OwnerID).Relationship(ownerName),
			name:      nodeName{Name: "owner_id", Label: "Owner"},
		},
		{
			schemaDef: "TernaryFilter",
			builder:   NewTernaryFilter(&item.Enabled).Default(false),
			name:      nodeName{Name: "enabled", Label: "Enabled"},
		},
		{
			schemaDef: "DateRangeFilter",
			builder:   NewDateRangeFilter(&item.DueOn).Label("Due range").DefaultRange("2026-12-01", "2026-12-31").MinDate("2026-01-01").MaxDate("2027-12-31").Presets(),
			name:      nodeName{Name: "due_on", Label: "Due on"},
		},
	}

	if len(filterCases) != len(wantFilters) {
		t.Fatalf("filter count mismatch: got %d cases, fixture has %d", len(filterCases), len(wantFilters))
	}
	for i, tc := range filterCases {
		t.Run("filter/"+tc.schemaDef+"/"+tc.name.Name, func(t *testing.T) {
			node := tc.builder.filterDef().build(tc.name)
			raw, got := marshalAndCheck(t, tc.schemaDef, node)
			if !reflect.DeepEqual(got, wantFilters[i]) {
				t.Fatalf("filter %d mismatch\nwant: %#v\ngot:  %#v\njson: %s", i, wantFilters[i], got, raw)
			}
		})
	}

	fieldCases := []struct {
		schemaDef string
		builder   Field
		name      nodeName
	}{
		{
			schemaDef: "TextField",
			builder: NewTextInput(&item.Title).
				Required().
				Disabled().
				Hint("Hint").
				Placeholder("Placeholder").
				ColumnSpanFull().
				Default("x").
				Email().
				MaxLength(10).
				Mono().
				Suffix("@"),
			name: nodeName{Name: "title", Label: "Title"},
		},
		{
			schemaDef: "TextField",
			builder:   NewTextInput(&item.Phone).VNPhone().VNPhoneE164(),
			name:      nodeName{Name: "phone", Label: "Phone"},
		},
		{
			schemaDef: "TextareaField",
			builder: NewTextarea(&item.Notes).
				DisabledWhen(WhenEq(&item.Enabled, false)).
				VisibleWhen(WhenEq(&item.State, "on")).
				MaxLength(500).
				Rows(3),
			name: nodeName{
				Name:         "notes",
				Label:        "Notes",
				DisabledWhen: &schema.FieldCondition{Field: "enabled", Op: schema.ConditionOpEq, Value: schema.ConditionBool(false)},
				VisibleWhen:  &schema.FieldCondition{Field: "state", Op: schema.ConditionOpEq, Value: schema.ConditionString("on")},
			},
		},
		{
			schemaDef: "SelectField",
			builder:   NewSelect(&item.State).Option("on", "On").Default("on"),
			name:      nodeName{Name: "state", Label: "State"},
		},
		{
			schemaDef: "SelectField",
			builder:   NewSelect(&item.OwnerID).Relationship(ownerName).Searchable(),
			name:      nodeName{Name: "owner_id", Label: "Owner"},
		},
		{
			schemaDef: "SelectField",
			builder:   NewSelect(&item.SubState).Label("Sub-state").Searchable().OptionsUsing(noopOptions).DependsOn("state"),
			name:      nodeName{Name: "sub_state", Label: "Sub state"},
		},
		{
			schemaDef: "ToggleField",
			builder:   NewToggle(&item.Enabled).Default(false),
			name:      nodeName{Name: "enabled", Label: "Enabled"},
		},
		{
			schemaDef: "NumberField",
			builder:   NewNumberInput(&item.Weight).Min(0).Max(99.5).Step(0.5).Suffix("kg"),
			name:      nodeName{Name: "weight", Label: "Weight"},
		},
		{
			schemaDef: "MoneyField",
			builder:   NewMoneyInput(&item.Amount).Currency("USD").Decimals(2).Min(0).Max(100_000).InWords(),
			name:      nodeName{Name: "amount", Label: "Amount"},
		},
		{
			schemaDef: "DateField",
			builder:   NewDatePicker(&item.DueOn).Label("Due").DisabledWhen(WhenNotIn(&item.State, "on")).Lunar(),
			name: nodeName{
				Name:         "due_on",
				Label:        "Due on",
				DisabledWhen: &schema.FieldCondition{Field: "state", Op: schema.ConditionOpNotIn, Values: []schema.ConditionValue{schema.ConditionString("on")}},
			},
		},
		{
			schemaDef: "DatetimeField",
			builder:   NewDateTimePicker(&item.StartsAt).Label("Starts").DisabledWhen(WhenBlank(&item.Notes)).Lunar(),
			name: nodeName{
				Name:         "starts_at",
				Label:        "Starts at",
				DisabledWhen: &schema.FieldCondition{Field: "notes", Op: schema.ConditionOpBlank},
			},
		},
		{
			schemaDef: "JsonField",
			builder: NewJSONInput(&item.Metadata).
				DisabledWhen(WhenEq(&item.Weight, 0)).
				Hint("Valid JSON text.").
				Placeholder("{\n  \"key\": \"value\"\n}").
				ColumnSpanFull().
				Default("{}").
				Rows(10),
			name: nodeName{
				Name:         "metadata",
				Label:        "Metadata",
				DisabledWhen: &schema.FieldCondition{Field: "weight", Op: schema.ConditionOpEq, Value: schema.ConditionInt(0)},
			},
		},
	}

	if len(fieldCases) != len(wantFields) {
		t.Fatalf("field count mismatch: got %d cases, fixture has %d", len(fieldCases), len(wantFields))
	}
	for i, tc := range fieldCases {
		t.Run("field/"+tc.schemaDef+"/"+tc.name.Name, func(t *testing.T) {
			node := tc.builder.fieldDef().build(tc.name)
			raw, got := marshalAndCheck(t, tc.schemaDef, node)
			want := maps.Clone(wantFields[i].(map[string]any))
			delete(want, "no_character_count")
			delete(want, "keep_on_create_another")
			if !reflect.DeepEqual(got, want) {
				t.Fatalf("field %d mismatch\nwant: %#v\ngot:  %#v\njson: %s", i, want, got, raw)
			}
		})
	}
}

func TestCompiledTableAndFormMatchAllKindsFixture(t *testing.T) {
	fixture := loadAllKindsFixture(t)
	proto := new(builderItem)
	ownerName := func(o *builderOwner) *string { return &o.Name }
	noopOptions := func(context.Context, *OptionsContext[checkUser]) ([]schema.Choice, error) { return nil, nil }

	tbl := NewTable().
		Column(NewTextColumn(&proto.Title).Sortable().Searchable().HideBelow(schema.BreakpointMd).Description(&proto.Subtitle).Mono().Copyable().Limit(60).URL(func(*builderItem) string { return "/admin/items/1" })).
		Column(NewTextColumn(&proto.Phone).HideBelow(schema.BreakpointXl).Mono().MaskVNPhone()).
		Column(NewNumberColumn(&proto.Weight).Decimals(2).Suffix("kg").Sum().Min().Max()).
		Column(NewMoneyColumn(&proto.Amount).Currency("USD").Decimals(2).Sum().Avg().InWords()).
		Column(NewBadgeColumn(&proto.State).Option("on", "On", schema.ColorSuccess)).
		Column(NewToggleColumn(&proto.Enabled)).
		Column(NewDateColumn(&proto.DueOn).Label("Due").Lunar()).
		Filter(NewSelectFilter(&proto.State).Option("on", "On").Option("off", "Off").Chips().Default("on")).
		Filter(NewSelectFilter(&proto.OwnerID).Relationship(ownerName)).
		Filter(NewTernaryFilter(&proto.Enabled).Default(false)).
		Filter(NewDateRangeFilter(&proto.DueOn).Label("Due range").DefaultRange("2026-12-01", "2026-12-31").MinDate("2026-01-01").MaxDate("2027-12-31").Presets()).
		AdvancedFilterFields(
			NewTextFilterField(&proto.Title),
			NewMoneyFilterField(&proto.Amount).Currency("USD"),
			NewSelectFilterField(&proto.State).Option("on", "On").Option("off", "Off"),
			NewBooleanFilterField(&proto.Enabled),
		).
		EditAction().
		DeleteAction().
		BulkDeleteAction().
		DefaultSort(&proto.DueOn, Desc).
		Reorderable(&proto.Position).
		PerPage(50).
		EmptyState("No items", "").
		EmptyAction("View categories", "/admin/categories")

	ct, err := compileTable(tbl, resolver{proto: reflect.ValueOf(proto), where: "items table"})
	if err != nil {
		t.Fatalf("compileTable: %v", err)
	}
	tableRaw, gotTable := marshalAndCheck(t, "Table", ct.schema)
	wantTable := fixture["table"].(map[string]any)
	gotTableMap := gotTable.(map[string]any)
	// page.all-kinds.json also carries v1.5 image column (tested separately) and v1.15
	// form-enriched editable specs (tested in inline_cell_edit_test.go); compare standalone builders here.
	var wantBuiltColumns []any
	for _, item := range wantTable["columns"].([]any) {
		m := maps.Clone(item.(map[string]any))
		if m["type"] != "image" {
			delete(m, "editable")
			wantBuiltColumns = append(wantBuiltColumns, m)
		}
	}
	if !reflect.DeepEqual(gotTableMap["columns"], wantBuiltColumns) {
		t.Fatalf("compiled table.columns mismatch\nwant: %#v\ngot:  %#v\njson: %s", wantBuiltColumns, gotTableMap["columns"], tableRaw)
	}
	for _, key := range []string{"filters", "default_sort", "per_page", "empty_state", "reorderable", "advanced_filters"} {
		if !reflect.DeepEqual(gotTableMap[key], wantTable[key]) {
			t.Fatalf("compiled table.%s mismatch\nwant: %#v\ngot:  %#v\njson: %s", key, wantTable[key], gotTableMap[key], tableRaw)
		}
	}
	// page.all-kinds.json also carries v1.2 actions (`view`, `custom`, `header_actions`) and v1.2
	// multi-value fields whose builders are added in later tasks; check the v1.0 subset here.
	var wantV10Actions []any
	for _, item := range wantTable["actions"].([]any) {
		typ := item.(map[string]any)["type"]
		if typ == "edit" || typ == "delete" {
			wantV10Actions = append(wantV10Actions, item)
		}
	}
	if !reflect.DeepEqual(gotTableMap["actions"], wantV10Actions) {
		t.Fatalf("compiled table.actions mismatch\nwant: %#v\ngot:  %#v\njson: %s", wantV10Actions, gotTableMap["actions"], tableRaw)
	}
	var wantV10Bulk []any
	for _, item := range wantTable["bulk_actions"].([]any) {
		if item.(map[string]any)["type"] == "bulk_delete" {
			wantV10Bulk = append(wantV10Bulk, item)
		}
	}
	if !reflect.DeepEqual(gotTableMap["bulk_actions"], wantV10Bulk) {
		t.Fatalf("compiled table.bulk_actions mismatch\nwant: %#v\ngot:  %#v\njson: %s", wantV10Bulk, gotTableMap["bulk_actions"], tableRaw)
	}

	tagName := func(tag *builderTag) *string { return &tag.Name }
	frm := NewForm().
		Section(
			NewSection("All fields").
				Description("One of each.").
				Field(NewTextInput(&proto.Title).Required().Disabled().Hint("Hint").Placeholder("Placeholder").ColumnSpanFull().Default("x").Email().MaxLength(10).Mono().Suffix("@")).
				Field(NewTextInput(&proto.Phone).VNPhone().VNPhoneE164()).
				Field(NewTextarea(&proto.Notes).DisabledWhen(WhenEq(&proto.Enabled, false)).VisibleWhen(WhenEq(&proto.State, "on")).MaxLength(500).Rows(3)).
				Field(NewSelect(&proto.State).Option("on", "On").Default("on")).
				Field(NewSelect(&proto.OwnerID).Relationship(ownerName).Searchable()).
				Field(NewSelect(&proto.SubState).Label("Sub-state").Searchable().OptionsUsing(noopOptions).DependsOn("state")).
				Field(NewToggle(&proto.Enabled).Default(false)).
				Field(NewNumberInput(&proto.Weight).Min(0).Max(99.5).Step(0.5).Suffix("kg")).
				Field(NewMoneyInput(&proto.Amount).Currency("USD").Decimals(2).Min(0).Max(100_000).InWords()).
				Field(NewDatePicker(&proto.DueOn).Label("Due").DisabledWhen(WhenNotIn(&proto.State, "on")).Lunar()).
				Field(NewDateTimePicker(&proto.StartsAt).Label("Starts").DisabledWhen(WhenBlank(&proto.Notes)).Lunar()).
				Field(NewJSONInput(&proto.Metadata).DisabledWhen(WhenEq(&proto.Weight, 0)).Hint("Valid JSON text.").Placeholder("{\n  \"key\": \"value\"\n}").ColumnSpanFull().Default("{}").Rows(10)),
		).
		Section(
			NewSection("Multi-value fields").
				Field(NewMultiSelect(&proto.Allergens).Option("milk", "Milk").Option("nut", "Nut").Searchable().MinItems(1).MaxItems(5).Default("milk")).
				Field(NewMultiSelectRelation("tag_ids", "tags", tagName).Label("Tags").Searchable()).
				Field(NewMultiSelect(&proto.RelatedCodes).Searchable().OptionsUsing(noopOptions).DependsOn("state")).
				Field(NewCheckboxList(&proto.Channels).OptionWithDescription("web", "Web", "Online store").Option("pos", "POS").Columns(2).BulkToggleable().MinItems(1).MaxItems(2).Default("web")).
				Field(NewRadio(&proto.Tier).OptionWithDescription("standard", "Standard", "Basic benefits").Option("vip", "VIP").Cards().Default("standard")).
				Field(NewTagsInput(&proto.ServingOptions).Suggestions("Candle", "Gift box").MaxItems(6).MaxTagLength(32).Default("Candle")).
				Field(
					NewRepeater(&proto.OptionGroups).
						Hint("Up to 2 nested levels.").
						ColumnSpanFull().
						Default(schema.RepeaterItem{
							"name":    schema.String("Size").FieldValue(),
							"display": schema.String("buttons").FieldValue(),
							"values": schema.RepeaterItems([]schema.RepeaterItem{
								{"label": schema.String("Medium").FieldValue()},
							}),
						}).
						AddLabel("Add group").
						ItemKey("code").
						ItemLabel("name").
						LockField("locked").
						Reorderable(true).
						Collapsible(true).
						Cloneable(true).
						MinItems(0).
						MaxItems(10).
						Columns(2).
						Field(NewInputText("name", "Group name").Required().MaxLength(80)).
						Field(
							NewInputSelect("display", "Display").
								Required().
								DisabledWhen(WhenUntypedEq("locked", true)).
								Default("buttons").
								Option("buttons", "Buttons").
								Option("swatch", "Swatch"),
						).
						Field(
							NewUntypedRepeater("values").
								Label("Values").
								VisibleWhen(WhenUntypedEq("display", "buttons")).
								ColumnSpanFull().
								ItemKey("code").
								ItemLabel("label").
								LockField("locked").
								Reorderable(true).
								MinItems(1).
								MaxItems(30).
								Field(NewInputText("label", "Label").Required().MaxLength(40)),
						),
				),
		).
		Section(
			NewSection("Layout section").
				Columns(3).
				Field(NewTextInput(&proto.Summary).ColumnSpan(2)).
				Fieldset(
					NewFieldset("Grouped fields").
						Columns(2).
						Field(NewNumberInput(&proto.Priority).ColumnSpan(1)).
						Field(NewTextInput(&proto.Reference).ColumnSpan(3)),
				),
		).
		Tabs(
			NewTab("general", "General").
				Icon(schema.IconSliders).
				Section(
					NewSection("Tab section").
						Columns(4).
						Fieldset(
							NewFieldset("Tab fieldset").
								Columns(2).
								Field(NewTextInput(&proto.TabNote).ColumnSpan(4)),
						),
				),
		)

	cf, err := compileForm(frm, resolver{proto: reflect.ValueOf(proto), where: "items form"})
	if err != nil {
		t.Fatalf("compileForm: %v", err)
	}
	formRaw, gotForm := marshalAndCheck(t, "Form", cf.schema)
	// page.all-kinds.json also carries v1.5 file_upload and v1.20 P11 schema flags whose builders land in P11.
	wantForm := maps.Clone(fixture["form"].(map[string]any))
	delete(wantForm, "create_another")
	delete(wantForm, "no_unsaved_warning")
	delete(wantForm, "no_floating_save_bar")
	for _, secAny := range wantForm["sections"].([]any) {
		sec := secAny.(map[string]any)
		kept := make([]any, 0)
		for _, fldAny := range sec["fields"].([]any) {
			m := maps.Clone(fldAny.(map[string]any))
			if m["type"] == "file_upload" || m["buttons"] == true {
				continue
			}
			delete(m, "no_character_count")
			delete(m, "keep_on_create_another")
			kept = append(kept, m)
		}
		sec["fields"] = kept
	}
	if !reflect.DeepEqual(gotForm, wantForm) {
		t.Fatalf("compiled form mismatch\nwant: %#v\ngot:  %#v\njson: %s", wantForm, gotForm, formRaw)
	}
}

func TestCompiledTabbedProductFormMatchesFixture(t *testing.T) {
	path := filepath.Join(schematest.SchemaDir(), "fixtures", "page.shop-product-form-tabs.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	wantForm := decodeJSONValue(t, raw).(map[string]any)["form"]

	proto := new(builderProduct)
	frm := NewForm().
		Columns(2).
		Tabs(
			NewTab("thong-tin", "Thông tin & Giá").
				Icon(schema.IconCube).
				Section(
					NewSection("Chi tiết sản phẩm").
						Columns(3).
						Field(NewTextInput(&proto.Name).Label("Tên sản phẩm").Required().MaxLength(120).ColumnSpan(2)).
						Field(NewTextInput(&proto.SKU).Label("Mã sản phẩm").Required().MaxLength(32).Mono().ColumnSpan(1)).
						Fieldset(
							NewFieldset("Giá & Tồn kho").
								Columns(3).
								Field(NewMoneyInput(&proto.Price).Label("Giá bán").Required().Min(0)).
								Field(NewMoneyInput(&proto.CompareAtPrice).Label("Giá so sánh").Min(0)).
								Field(NewNumberInput(&proto.Stock).Label("Tồn kho").Required().Min(0).Step(1).Suffix("cái").Default(0)),
						),
				),
			NewTab("hien-thi", "Hiển thị & Tuỳ chọn").
				Icon(schema.IconSliders).
				Section(
					NewSection("Cửa hàng").
						Columns(2).
						Field(NewTagsInput(&proto.ServingOptions).Label("Tuỳ chọn phục vụ").ColumnSpanFull().Suggestions("Nến", "Hộp quà").MaxItems(6)).
						Field(NewToggle(&proto.Visible).Label("Hiện trên cửa hàng").Default(true)).
						Field(NewDateTimePicker(&proto.PublishedAt).Label("Mở bán từ")),
				),
		)

	cf, err := compileForm(frm, resolver{proto: reflect.ValueOf(proto), where: "products form"})
	if err != nil {
		t.Fatalf("compileForm: %v", err)
	}
	formRaw, gotForm := marshalAndCheck(t, "Form", cf.schema)
	if !reflect.DeepEqual(gotForm, wantForm) {
		t.Fatalf("compiled tabbed form mismatch\nwant: %#v\ngot:  %#v\njson: %s", wantForm, gotForm, formRaw)
	}
	if len(cf.fields) != 8 {
		t.Fatalf("flattened fields count = %d, want 8", len(cf.fields))
	}
}

func TestBuilderDefaultsAndOmittedFlags(t *testing.T) {
	var item builderItem

	t.Run("column without Label uses nodeName.Label and omits false flags", func(t *testing.T) {
		node := NewTextColumn(&item.Title).columnDef().build(nodeName{Name: "title", Label: "Title"})
		raw, got := marshalAndCheck(t, "TextColumn", node)
		want := map[string]any{"type": "text", "name": "title", "label": "Title"}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("got %#v, want %#v (json: %s)", got, want, raw)
		}
	})

	t.Run("MoneyColumn defaults to VND with omitted decimals", func(t *testing.T) {
		node := NewMoneyColumn(&item.CompareAtPrice).columnDef().build(nodeName{Name: "compare_at_price", Label: "Compare at price"})
		raw, got := marshalAndCheck(t, "MoneyColumn", node)
		want := map[string]any{
			"type":     "money",
			"name":     "compare_at_price",
			"label":    "Compare at price",
			"currency": "VND",
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("got %#v, want %#v (json: %s)", got, want, raw)
		}

		withZero := NewMoneyColumn(&item.Amount).Decimals(0).columnDef().build(nodeName{Name: "amount", Label: "Amount"})
		rawZero, gotZero := marshalAndCheck(t, "MoneyColumn", withZero)
		wantZero := map[string]any{
			"type":     "money",
			"name":     "amount",
			"label":    "Amount",
			"currency": "VND",
			"decimals": float64(0),
		}
		if !reflect.DeepEqual(gotZero, wantZero) {
			t.Fatalf("got %#v, want %#v (json: %s)", gotZero, wantZero, rawZero)
		}
	})

	t.Run("BadgeColumn with no options marshals empty array", func(t *testing.T) {
		node := NewBadgeColumn(&item.OwnerID).columnDef().build(nodeName{Name: "owner_id", Label: "Owner"})
		raw, err := json.Marshal(node)
		if err != nil {
			t.Fatal(err)
		}
		got := decodeJSONValue(t, raw)
		want := map[string]any{
			"type":    "badge",
			"name":    "owner_id",
			"label":   "Owner",
			"options": []any{},
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("got %#v, want %#v (json: %s)", got, want, raw)
		}
	})

	t.Run("Plain badges keep their options", func(t *testing.T) {
		name := nodeName{Name: "state", Label: "State"}
		column := NewBadgeColumn(&item.State).Option("on", "On", schema.ColorNeutral).Plain()
		entry := NewBadgeEntry(&item.State).Option("on", "On", schema.ColorNeutral).Plain()
		_, gotColumn := marshalAndCheck(t, "BadgeColumn", column.columnDef().build(name))
		_, gotEntry := marshalAndCheck(t, "BadgeEntry", entry.entryDef().build(name))
		want := map[string]any{
			"type":    "badge",
			"name":    "state",
			"label":   "State",
			"plain":   true,
			"options": []any{map[string]any{"value": "on", "label": "On", "color": "neutral"}},
		}
		if !reflect.DeepEqual(gotColumn, want) || !reflect.DeepEqual(gotEntry, want) {
			t.Fatalf("got column %#v and entry %#v, want %#v", gotColumn, gotEntry, want)
		}
	})

	t.Run("MoneyInput defaults to VND and min 0", func(t *testing.T) {
		node := NewMoneyInput(&item.CompareAtPrice).fieldDef().build(nodeName{Name: "compare_at_price", Label: "Compare at price"})
		raw, got := marshalAndCheck(t, "MoneyField", node)
		want := map[string]any{
			"type":     "money",
			"name":     "compare_at_price",
			"label":    "Compare at price",
			"currency": "VND",
			"min":      float64(0),
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("got %#v, want %#v (json: %s)", got, want, raw)
		}

		negative := NewMoneyInput(&item.Amount).Min(-500).Default(0).fieldDef().build(nodeName{Name: "amount", Label: "Amount"})
		rawNeg, gotNeg := marshalAndCheck(t, "MoneyField", negative)
		wantNeg := map[string]any{
			"type":     "money",
			"name":     "amount",
			"label":    "Amount",
			"currency": "VND",
			"min":      float64(-500),
			"default":  float64(0),
		}
		if !reflect.DeepEqual(gotNeg, wantNeg) {
			t.Fatalf("got %#v, want %#v (json: %s)", gotNeg, wantNeg, rawNeg)
		}
	})

	t.Run("other minimal builders omit false flags and unset optionals", func(t *testing.T) {
		cases := []struct {
			schemaDef string
			node      any
			want      map[string]any
		}{
			{
				schemaDef: "NumberColumn",
				node:      NewNumberColumn(&item.Stock).columnDef().build(nodeName{Name: "stock", Label: "Stock"}),
				want:      map[string]any{"type": "number", "name": "stock", "label": "Stock"},
			},
			{
				schemaDef: "ToggleColumn",
				node:      NewToggleColumn(&item.EnabledOpt).columnDef().build(nodeName{Name: "enabled", Label: "Enabled"}),
				want:      map[string]any{"type": "toggle", "name": "enabled", "label": "Enabled"},
			},
			{
				schemaDef: "TextField",
				node:      NewTextInput(&item.NotesOpt).fieldDef().build(nodeName{Name: "notes", Label: "Notes"}),
				want:      map[string]any{"type": "text", "name": "notes", "label": "Notes"},
			},
			{
				schemaDef: "TextareaField",
				node:      NewTextarea(&item.NotesOpt).fieldDef().build(nodeName{Name: "notes", Label: "Notes"}),
				want:      map[string]any{"type": "textarea", "name": "notes", "label": "Notes"},
			},
			{
				schemaDef: "SelectField",
				node:      NewSelect(&item.OwnerID).fieldDef().build(nodeName{Name: "owner_id", Label: "Owner"}),
				want:      map[string]any{"type": "select", "name": "owner_id", "label": "Owner"},
			},
			{
				schemaDef: "ToggleField",
				node:      NewToggle(&item.EnabledOpt).fieldDef().build(nodeName{Name: "enabled", Label: "Enabled"}),
				want:      map[string]any{"type": "toggle", "name": "enabled", "label": "Enabled"},
			},
			{
				schemaDef: "NumberField",
				node:      NewNumberInput(&item.WeightOpt).fieldDef().build(nodeName{Name: "weight", Label: "Weight"}),
				want:      map[string]any{"type": "number", "name": "weight", "label": "Weight"},
			},
			{
				schemaDef: "DateField",
				node:      NewDatePicker(&item.DueOnOpt).fieldDef().build(nodeName{Name: "due_on", Label: "Due on"}),
				want:      map[string]any{"type": "date", "name": "due_on", "label": "Due on"},
			},
			{
				schemaDef: "DatetimeField",
				node:      NewDateTimePicker(&item.PublishedAt).fieldDef().build(nodeName{Name: "published_at", Label: "Published at"}),
				want:      map[string]any{"type": "datetime", "name": "published_at", "label": "Published at"},
			},
			{
				schemaDef: "SelectFilter",
				node:      NewSelectFilter(&item.OwnerID).filterDef().build(nodeName{Name: "owner_id", Label: "Owner"}),
				want:      map[string]any{"type": "select", "name": "owner_id", "label": "Owner"},
			},
			{
				schemaDef: "TernaryFilter",
				node:      NewTernaryFilter(&item.EnabledOpt).filterDef().build(nodeName{Name: "enabled", Label: "Enabled"}),
				want:      map[string]any{"type": "ternary", "name": "enabled", "label": "Enabled"},
			},
		}

		for _, tc := range cases {
			raw, got := marshalAndCheck(t, tc.schemaDef, tc.node)
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("%s mismatch\nwant: %#v\ngot:  %#v\njson: %s", tc.schemaDef, tc.want, got, raw)
			}
		}
	})

	t.Run("TextInput Tel, URL and TernaryFilter labels", func(t *testing.T) {
		tel := NewTextInput(&item.Title).Tel().fieldDef().build(nodeName{Name: "phone", Label: "Phone"})
		_, gotTel := marshalAndCheck(t, "TextField", tel)
		if gotTel.(map[string]any)["input"] != "tel" {
			t.Fatalf("got input=%v, want tel", gotTel.(map[string]any)["input"])
		}

		urlField := NewTextInput(&item.Title).URL().fieldDef().build(nodeName{Name: "site", Label: "Site"})
		_, gotURL := marshalAndCheck(t, "TextField", urlField)
		if gotURL.(map[string]any)["input"] != "url" {
			t.Fatalf("got input=%v, want url", gotURL.(map[string]any)["input"])
		}

		ta := NewTextarea(&item.Notes).Default("Ghi chú").fieldDef().build(nodeName{Name: "notes", Label: "Notes"})
		_, gotTA := marshalAndCheck(t, "TextareaField", ta)
		if gotTA.(map[string]any)["default"] != "Ghi chú" {
			t.Fatalf("got default=%v, want Ghi chú", gotTA.(map[string]any)["default"])
		}

		tern := NewTernaryFilter(&item.Enabled).Label("Hiện").TrueLabel("Đang hiện").FalseLabel("Đang ẩn").
			filterDef().build(nodeName{Name: "enabled", Label: "Enabled"})
		rawTern, gotTern := marshalAndCheck(t, "TernaryFilter", tern)
		wantTern := map[string]any{
			"type":        "ternary",
			"name":        "enabled",
			"label":       "Hiện",
			"true_label":  "Đang hiện",
			"false_label": "Đang ẩn",
		}
		if !reflect.DeepEqual(gotTern, wantTern) {
			t.Fatalf("ternary mismatch\nwant: %#v\ngot:  %#v\njson: %s", wantTern, gotTern, rawTern)
		}
	})
}

func TestNumberLiteralExactDigits(t *testing.T) {
	var item builderItem

	t.Run("whole floats become integers and large ints keep exact digits", func(t *testing.T) {
		const bigInt = int64(9007199254740993) // 2^53 + 1, not exact in float64
		big := NewNumberInput(&item.Stock).Default(bigInt).fieldDef().build(nodeName{Name: "stock", Label: "Stock"})
		rawBig, err := json.Marshal(big)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "NumberField", rawBig)
		if got := rawJSONField(t, rawBig, "default"); got != "9007199254740993" {
			t.Fatalf("big int default lost digits: got %q", got)
		}

		wholeFloat := NewNumberInput(&item.Weight).Min(math.Copysign(0, -1)).Max(float32(99.5)).Step(float32(0.1)).Default(1.0).
			fieldDef().build(nodeName{Name: "weight", Label: "Weight"})
		rawWhole, err := json.Marshal(wholeFloat)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "NumberField", rawWhole)
		if got := rawJSONField(t, rawWhole, "min"); got != "0" {
			t.Fatalf("min -0.0: got %q, want \"0\"", got)
		}
		if got := rawJSONField(t, rawWhole, "max"); got != "99.5" {
			t.Fatalf("max float32(99.5): got %q, want \"99.5\"", got)
		}
		if got := rawJSONField(t, rawWhole, "step"); got != "0.1" {
			t.Fatalf("step float32(0.1): got %q, want \"0.1\"", got)
		}
		if got := rawJSONField(t, rawWhole, "default"); got != "1" {
			t.Fatalf("default 1.0: got %q, want \"1\"", got)
		}

		bigUint := NewNumberInput(&item.Stock).Default(uint64(math.MaxUint64)).
			fieldDef().build(nodeName{Name: "stock", Label: "Stock"})
		rawUint, err := json.Marshal(bigUint)
		if err != nil {
			t.Fatal(err)
		}
		schematest.Assert(t, "NumberField", rawUint)
		if got := rawJSONField(t, rawUint, "default"); got != "18446744073709551615" {
			t.Fatalf("uint64 max default lost digits: got %q", got)
		}
	})
}

func rawJSONField(t *testing.T, body []byte, key string) string {
	t.Helper()
	dec := jsontext.NewDecoder(bytes.NewReader(body))
	tok, err := dec.ReadToken()
	if err != nil || tok.Kind() != '{' {
		t.Fatalf("expected object: %v (%s)", err, body)
	}
	for dec.PeekKind() != '}' {
		k, err := dec.ReadToken()
		if err != nil {
			t.Fatal(err)
		}
		name := k.String()
		val, err := dec.ReadValue()
		if err != nil {
			t.Fatal(err)
		}
		if name == key {
			return string(val)
		}
	}
	t.Fatalf("key %q not found in %s", key, body)
	return ""
}

func TestBuilderDefContents(t *testing.T) {
	var item builderItem
	ownerName := func(o *builderOwner) *string { return &o.Name }

	t.Run("column Sortable and Searchable flags", func(t *testing.T) {
		tc := NewTextColumn(&item.Title)
		if tc.columnDef().sortable || tc.columnDef().searchable {
			t.Fatalf("fresh TextColumn should have sortable=false, searchable=false")
		}
		tc.Sortable().Searchable()
		if !tc.columnDef().sortable || !tc.columnDef().searchable {
			t.Fatalf("expected sortable=true, searchable=true; got %+v", tc.columnDef())
		}

		for name, col := range map[string]Column{
			"number": NewNumberColumn(&item.Weight).Sortable(),
			"money":  NewMoneyColumn(&item.Amount).Sortable(),
			"badge":  NewBadgeColumn(&item.State).Sortable(),
			"toggle": NewToggleColumn(&item.Enabled).Sortable(),
			"date":   NewDateColumn(&item.DueOn).Sortable(),
		} {
			if !col.columnDef().sortable {
				t.Errorf("%s column: expected sortable=true", name)
			}
		}
	})

	t.Run("field Required sets def.required", func(t *testing.T) {
		fields := map[string]Field{
			"text":     NewTextInput(&item.Title).Required(),
			"textarea": NewTextarea(&item.Notes).Required(),
			"select":   NewSelect(&item.State).Required(),
			"toggle":   NewToggle(&item.Enabled).Required(),
			"number":   NewNumberInput(&item.Weight).Required(),
			"money":    NewMoneyInput(&item.Amount).Required(),
			"date":     NewDatePicker(&item.DueOn).Required(),
			"datetime": NewDateTimePicker(&item.StartsAt).Required(),
		}
		for name, f := range fields {
			if !f.fieldDef().required {
				t.Errorf("%s field: expected def.required=true", name)
			}
		}
	})

	t.Run("Option fills def.choices in order and later of Option/Relationship wins", func(t *testing.T) {
		sel := NewSelect(&item.State).Option("on", "Bật").Option("off", "Tắt")
		if !slices.Equal(sel.fieldDef().choices, []string{"on", "off"}) {
			t.Fatalf("Select choices=%v, want [on off]", sel.fieldDef().choices)
		}
		sel.Relationship(ownerName)
		if sel.fieldDef().choices != nil || !sel.fieldDef().relation.valid() {
			t.Fatalf("Select Relationship should clear choices and set relation")
		}
		_, selRelJSON := marshalAndCheck(t, "SelectField", sel.fieldDef().build(nodeName{Name: "owner_id", Label: "Owner"}))
		if _, hasOpts := selRelJSON.(map[string]any)["options"]; hasOpts {
			t.Fatalf("Select Relationship should omit options from JSON")
		}
		sel.Option("1", "An")
		if sel.fieldDef().relation.valid() || !slices.Equal(sel.fieldDef().choices, []string{"1"}) {
			t.Fatalf("Select Option after Relationship should clear relation and record choice")
		}

		flt := NewSelectFilter(&item.State).Option("on", "Bật").Option("off", "Tắt")
		if !slices.Equal(flt.filterDef().choices, []string{"on", "off"}) {
			t.Fatalf("SelectFilter choices=%v, want [on off]", flt.filterDef().choices)
		}
		flt.Relationship(ownerName)
		if flt.filterDef().choices != nil || !flt.filterDef().relation.valid() {
			t.Fatalf("SelectFilter Relationship should clear choices and set relation")
		}
		_, fltRelJSON := marshalAndCheck(t, "SelectFilter", flt.filterDef().build(nodeName{Name: "owner_id", Label: "Owner"}))
		if _, hasOpts := fltRelJSON.(map[string]any)["options"]; hasOpts {
			t.Fatalf("SelectFilter Relationship should omit options from JSON")
		}
		flt.Option("1", "An")
		if flt.filterDef().relation.valid() || !slices.Equal(flt.filterDef().choices, []string{"1"}) {
			t.Fatalf("SelectFilter Option after Relationship should clear relation and record choice")
		}
	})

	t.Run("Relationship sets target type and title pointing into proto", func(t *testing.T) {
		rels := map[string]relation{
			"TextColumn":   NewTextColumn(&item.OwnerID).Relationship(ownerName).columnDef().relation,
			"Select":       NewSelect(&item.OwnerID).Relationship(ownerName).fieldDef().relation,
			"SelectFilter": NewSelectFilter(&item.OwnerID).Relationship(ownerName).filterDef().relation,
		}
		wantTarget := reflect.TypeFor[builderOwner]()
		for name, rel := range rels {
			if rel.target != wantTarget {
				t.Fatalf("%s: relation.target = %v, want %v", name, rel.target, wantTarget)
			}
			proto := reflect.New(rel.target)
			col, err := rel.title(proto).resolve(proto)
			if err != nil {
				t.Fatalf("%s: resolve title on proto: %v", name, err)
			}
			if col.Name != "name" || col.Field != "Name" {
				t.Fatalf("%s: resolved title = %+v, want Name/name", name, col)
			}
		}
	})

	t.Run("TernaryFilter sets def.ternary", func(t *testing.T) {
		f := NewTernaryFilter(&item.Enabled)
		if !f.filterDef().ternary {
			t.Fatal("expected TernaryFilter def.ternary=true")
		}
	})

	t.Run("NewDateColumn chooses format from field type", func(t *testing.T) {
		cases := []struct {
			name string
			col  Column
			want schema.DateFormat
		}{
			{"date.Date", NewDateColumn(&item.DueOn), schema.DateFormatDate},
			{"*date.Date", NewDateColumn(&item.DueOnOpt), schema.DateFormatDate},
			{"time.Time", NewDateColumn(&item.CreatedAt), schema.DateFormatDatetime},
			{"*time.Time", NewDateColumn(&item.PublishedAt), schema.DateFormatDatetime},
		}
		for _, tc := range cases {
			built := tc.col.columnDef().build(nodeName{Name: "at", Label: "At"}).(schema.DateColumn)
			if built.Format != tc.want {
				t.Errorf("NewDateColumn(%s): got format %q, want %q", tc.name, built.Format, tc.want)
			}
			schematest.Assert(t, "DateColumn", mustMarshal(t, built))
		}
	})
}

func mustMarshal(t *testing.T, v any) []byte {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func assertPanicsContaining(t *testing.T, want string, fn func()) {
	t.Helper()
	defer func() {
		r := recover()
		if r == nil {
			t.Fatalf("expected panic containing %q, did not panic", want)
		}
		msg := ""
		if s, ok := r.(string); ok {
			msg = s
		} else if err, ok := r.(error); ok {
			msg = err.Error()
		}
		if !strings.Contains(msg, want) {
			t.Fatalf("panic %q does not contain %q", msg, want)
		}
	}()
	fn()
}

func TestBuilderPanicsOnNilOrNonFinite(t *testing.T) {
	var item builderItem

	nilCases := map[string]func(){
		"NewTextColumn":     func() { NewTextColumn((*string)(nil)) },
		"NewNumberColumn":   func() { NewNumberColumn((*int64)(nil)) },
		"NewMoneyColumn":    func() { NewMoneyColumn((*int64)(nil)) },
		"NewBadgeColumn":    func() { NewBadgeColumn((*string)(nil)) },
		"NewToggleColumn":   func() { NewToggleColumn((*bool)(nil)) },
		"NewDateColumn":     func() { NewDateColumn((*date.Date)(nil)) },
		"NewTextInput":      func() { NewTextInput((*string)(nil)) },
		"NewTextarea":       func() { NewTextarea((*string)(nil)) },
		"NewSelect":         func() { NewSelect((*string)(nil)) },
		"NewToggle":         func() { NewToggle((*bool)(nil)) },
		"NewNumberInput":    func() { NewNumberInput((*int64)(nil)) },
		"NewMoneyInput":     func() { NewMoneyInput((*int64)(nil)) },
		"NewDatePicker":     func() { NewDatePicker((*date.Date)(nil)) },
		"NewDateTimePicker": func() { NewDateTimePicker((*time.Time)(nil)) },
		"NewMultiSelect":    func() { NewMultiSelect((*[]string)(nil)) },
		"NewCheckboxList":   func() { NewCheckboxList((*[]string)(nil)) },
		"NewRadio":          func() { NewRadio((*string)(nil)) },
		"NewTagsInput":      func() { NewTagsInput((*[]string)(nil)) },
		"NewSelectFilter":   func() { NewSelectFilter((*string)(nil)) },
		"NewTernaryFilter":  func() { NewTernaryFilter((*bool)(nil)) },
		"Description nil":   func() { NewTextColumn(&item.Title).Description(nil) },
		"Description value": func() { NewTextColumn(&item.Title).Description("not-a-pointer") },
	}
	for name, fn := range nilCases {
		t.Run(name, func(t *testing.T) {
			assertPanicsContaining(t, "&p.Name", fn)
		})
	}

	assertPanicsContaining(t, "Relationship", func() { NewTextColumn(&item.OwnerID).Relationship((func(*builderOwner) *string)(nil)) })
	assertPanicsContaining(t, "Relationship", func() { NewSelect(&item.OwnerID).Relationship((func(*builderOwner) *string)(nil)) })
	assertPanicsContaining(t, "Relationship", func() { NewSelectFilter(&item.OwnerID).Relationship((func(*builderOwner) *string)(nil)) })
	assertPanicsContaining(t, "Relationship", func() { NewMultiSelect(&item.Channels).Relationship((func(*builderOwner) *string)(nil)) })
	assertPanicsContaining(t, "field name", func() { NewMultiSelectRelation("", "tags", func(x *builderTag) *string { return &x.Name }) })
	assertPanicsContaining(t, "relation name", func() { NewMultiSelectRelation("tag_ids", "", func(x *builderTag) *string { return &x.Name }) })

	for name, fn := range map[string]func(){
		"Min NaN":      func() { NewNumberInput(&item.Weight).Min(math.NaN()) },
		"Max +Inf":     func() { NewNumberInput(&item.Weight).Max(math.Inf(1)) },
		"Step -Inf":    func() { NewNumberInput(&item.Weight).Step(math.Inf(-1)) },
		"Default NaN":  func() { NewNumberInput(&item.Weight).Default(math.NaN()) },
		"Default +Inf": func() { NewNumberInput(&item.Weight).Default(math.Inf(1)) },
	} {
		t.Run(name, func(t *testing.T) {
			assertPanicsContaining(t, "finite", fn)
		})
	}
}

func TestEveryBuilderExportedIdentifierIsDocumented(t *testing.T) {
	files := []string{
		"column_text.go",
		"column_number.go",
		"column_money.go",
		"column_badge.go",
		"column_toggle.go",
		"column_date.go",
		"field_common.go",
		"field_text.go",
		"field_textarea.go",
		"field_select.go",
		"field_toggle.go",
		"field_number.go",
		"field_money.go",
		"field_date.go",
		"field_multi_select.go",
		"field_checkbox_list.go",
		"field_radio.go",
		"field_tags.go",
		"filter_select.go",
		"filter_ternary.go",
	}
	fset := token.NewFileSet()
	for _, name := range files {
		file, err := parser.ParseFile(fset, name, nil, parser.ParseComments)
		if err != nil {
			t.Fatalf("parse %s: %v", name, err)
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
					t.Errorf("%s: exported func/method %s has no doc comment", name, d.Name.Name)
				}
			case *ast.GenDecl:
				for _, spec := range d.Specs {
					switch s := spec.(type) {
					case *ast.TypeSpec:
						if s.Name.IsExported() && s.Doc == nil && d.Doc == nil {
							t.Errorf("%s: exported type %s has no doc comment", name, s.Name.Name)
						}
					case *ast.ValueSpec:
						for _, ident := range s.Names {
							if ident.IsExported() && s.Doc == nil && d.Doc == nil {
								t.Errorf("%s: exported value %s has no doc comment", name, ident.Name)
							}
						}
					}
				}
			}
		}
	}
}
