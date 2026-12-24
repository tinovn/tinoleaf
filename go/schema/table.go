package schema

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
)

// Column is a table column node discriminated by its JSON "type" field.
type Column interface {
	isColumn()
}

// Columns is a slice of Column nodes that dispatches on "type" when unmarshaled.
type Columns []Column

// UnmarshalJSONFrom decodes a JSON array of column nodes by inspecting each node's "type".
func (cs *Columns) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	items, err := unmarshalTaggedSlice(dec, "column", unmarshalColumn)
	if err != nil {
		return err
	}
	*cs = items
	return nil
}

func unmarshalColumn(raw jsontext.Value, opts json.Options) (Column, error) {
	typ, err := peekNodeType(raw, "column")
	if err != nil {
		return nil, err
	}
	switch typ {
	case "text":
		var v TextColumn
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "number":
		var v NumberColumn
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "money":
		var v MoneyColumn
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "badge":
		var v BadgeColumn
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "toggle":
		var v ToggleColumn
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "date":
		var v DateColumn
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "image":
		var v ImageColumn
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	default:
		return nil, fmt.Errorf("schema: unknown column type %q", typ)
	}
}

// TextLink selects how a TextColumn or TextEntry links to its _urls target.
type TextLink string

const (
	// TextLinkPage renders a plain <a href> link bypassing the SPA router.
	TextLinkPage TextLink = "page"
	// TextLinkDownload renders a plain <a href download> link bypassing the SPA router.
	TextLinkDownload TextLink = "download"
	// TextLinkExternal renders a link to another site, in a new tab (schema 1.23).
	TextLinkExternal TextLink = "external"
)

// SummaryKind identifies an aggregate function declared on a NumberColumn or MoneyColumn (schema/v1 1.17).
type SummaryKind string

const (
	// SummarySum computes the sum across all filtered records (and selected rows).
	SummarySum SummaryKind = "sum"
	// SummaryAvg computes the arithmetic average across all filtered records (and selected rows).
	SummaryAvg SummaryKind = "avg"
	// SummaryMin computes the minimum value across all filtered records (and selected rows).
	SummaryMin SummaryKind = "min"
	// SummaryMax computes the maximum value across all filtered records (and selected rows).
	SummaryMax SummaryKind = "max"
)

// ColumnSummaryValue holds computed aggregate values across all filtered records for one numeric or money column.
type ColumnSummaryValue struct {
	Sum *float64 `json:"sum,omitempty"`
	Avg *float64 `json:"avg,omitempty"`
	Min *float64 `json:"min,omitempty"`
	Max *float64 `json:"max,omitempty"`
}

// IsEmpty reports whether every aggregate slot is nil.
func (v ColumnSummaryValue) IsEmpty() bool {
	return v.Sum == nil && v.Avg == nil && v.Min == nil && v.Max == nil
}

// UnmarshalJSONFrom decodes ColumnSummaryValue while rejecting unknown members.
func (v *ColumnSummaryValue) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	raw, err := dec.ReadValue()
	if err != nil {
		return err
	}
	type alias ColumnSummaryValue
	var a alias
	if err := json.Unmarshal(raw, &a, dec.Options(), json.RejectUnknownMembers(true)); err != nil {
		return err
	}
	*v = ColumnSummaryValue(a)
	return nil
}

// EditableCellKind identifies the inline editor control rendered inside a table cell popover.
type EditableCellKind string

const (
	// EditableCellText edits a TextColumn cell using a single-line text input.
	EditableCellText EditableCellKind = "text"
	// EditableCellNumber edits a NumberColumn cell using a numeric input.
	EditableCellNumber EditableCellKind = "number"
	// EditableCellMoney edits a MoneyColumn cell using a minor-unit currency input.
	EditableCellMoney EditableCellKind = "money"
	// EditableCellSelect edits a BadgeColumn cell using a select input.
	EditableCellSelect EditableCellKind = "select"
	// EditableCellToggle edits a ToggleColumn cell with a switch, saved when pressed (schema/v1 1.22).
	EditableCellToggle EditableCellKind = "toggle"
)

// EditableCellSpec describes the inline cell editor derived from a column and its matching form field.
type EditableCellSpec struct {
	Kind      EditableCellKind `json:"kind"`
	Required  bool             `json:"required,omitzero"`
	Min       *float64         `json:"min,omitempty"`
	Max       *float64         `json:"max,omitempty"`
	Step      *float64         `json:"step,omitempty"`
	MaxLength int              `json:"max_length,omitzero"`
	Options   []Choice         `json:"options,omitempty"`
}

// UnmarshalJSONFrom decodes EditableCellSpec while rejecting unknown members and required=false.
func (s *EditableCellSpec) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	raw, err := dec.ReadValue()
	if err != nil {
		return err
	}
	type alias EditableCellSpec
	var a alias
	if err := json.Unmarshal(raw, &a, dec.Options(), json.RejectUnknownMembers(true)); err != nil {
		return err
	}
	present, _, err := scanObjectNulls(raw)
	if err != nil {
		return err
	}
	if present["required"] && !a.Required {
		return fmt.Errorf("schema: EditableCellSpec.required must be true when present")
	}
	*s = EditableCellSpec(a)
	return nil
}

// TextColumn displays a text value, with optional secondary description, mono font, copy button, and link.
type TextColumn struct {
	Name        string            `json:"name"`
	Label       string            `json:"label"`
	Sortable    bool              `json:"sortable,omitzero"`
	Searchable  bool              `json:"searchable,omitzero"`
	HideBelow   Breakpoint        `json:"hide_below,omitempty"`
	Description string            `json:"description,omitempty"`
	Mono        bool              `json:"mono,omitzero"`
	Copyable    bool              `json:"copyable,omitzero"`
	Limit       int               `json:"limit,omitzero"`
	Link        TextLink          `json:"link,omitempty"`
	Editable    *EditableCellSpec `json:"editable,omitempty"`
	Masked      bool              `json:"masked,omitzero"`
	// Note: rows may carry a colored second line for this column (schema/v1 1.23).
	Note bool `json:"note,omitzero"`
	// Tile: rows may carry an icon tile before this column (schema/v1 1.23).
	Tile bool `json:"tile,omitzero"`
	// Month: the value is a month as YYYY-MM (schema/v1 1.23).
	Month bool `json:"month,omitzero"`
	// Lines: wrap by words up to this many lines, 2 to 4; one line without it (schema/v1 1.23).
	Lines int `json:"lines,omitzero"`
	// MinWidth: at least this many pixels wide, 80 to 600 (schema/v1 1.24).
	MinWidth int `json:"min_width,omitzero"`
}

func (TextColumn) isColumn() {}

// MarshalJSONTo encodes TextColumn with "type": "text".
func (c TextColumn) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias TextColumn
	return marshalTagged(enc, "text", alias(c))
}

// UnmarshalJSONFrom decodes TextColumn and checks that "type" is "text".
func (c *TextColumn) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias TextColumn
	return unmarshalTagged(dec, "text", (*alias)(c))
}

// NumberColumn displays a formatted numeric value with optional decimals and suffix.
type NumberColumn struct {
	Name       string            `json:"name"`
	Label      string            `json:"label"`
	Sortable   bool              `json:"sortable,omitzero"`
	Searchable bool              `json:"searchable,omitzero"`
	HideBelow  Breakpoint        `json:"hide_below,omitempty"`
	Decimals   *int              `json:"decimals,omitempty"`
	Suffix     string            `json:"suffix,omitempty"`
	Editable   *EditableCellSpec `json:"editable,omitempty"`
	Summaries  []SummaryKind     `json:"summaries,omitempty"`
	// Note: rows may carry a colored second line for this column (schema/v1 1.23).
	Note bool `json:"note,omitzero"`
}

func (NumberColumn) isColumn() {}

// MarshalJSONTo encodes NumberColumn with "type": "number".
func (c NumberColumn) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias NumberColumn
	return marshalTagged(enc, "number", alias(c))
}

// UnmarshalJSONFrom decodes NumberColumn and checks that "type" is "number".
func (c *NumberColumn) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias NumberColumn
	return unmarshalTagged(dec, "number", (*alias)(c))
}

// MoneyColumn displays an integer minor-unit money value formatted with its ISO 4217 currency.
type MoneyColumn struct {
	Name       string            `json:"name"`
	Label      string            `json:"label"`
	Sortable   bool              `json:"sortable,omitzero"`
	Searchable bool              `json:"searchable,omitzero"`
	HideBelow  Breakpoint        `json:"hide_below,omitempty"`
	Currency   string            `json:"currency"`
	Decimals   *int              `json:"decimals,omitempty"`
	Editable   *EditableCellSpec `json:"editable,omitempty"`
	Summaries  []SummaryKind     `json:"summaries,omitempty"`
	InWords    bool              `json:"in_words,omitzero"`
	// Note: rows may carry a colored second line for this column (schema/v1 1.23).
	Note bool `json:"note,omitzero"`
}

func (MoneyColumn) isColumn() {}

// MarshalJSONTo encodes MoneyColumn with "type": "money".
func (c MoneyColumn) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias MoneyColumn
	return marshalTagged(enc, "money", alias(c))
}

// UnmarshalJSONFrom decodes MoneyColumn and checks that "type" is "money".
func (c *MoneyColumn) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias MoneyColumn
	return unmarshalTagged(dec, "money", (*alias)(c))
}

// BadgeOption maps a raw cell value to a display label and semantic color.
type BadgeOption struct {
	Value string `json:"value"`
	Label string `json:"label"`
	Color Color  `json:"color"`
}

// BadgeColumn renders enum values as colored badges.
type BadgeColumn struct {
	Name       string            `json:"name"`
	Label      string            `json:"label"`
	Sortable   bool              `json:"sortable,omitzero"`
	Searchable bool              `json:"searchable,omitzero"`
	HideBelow  Breakpoint        `json:"hide_below,omitempty"`
	Options    []BadgeOption     `json:"options"`
	Editable   *EditableCellSpec `json:"editable,omitempty"`
	// Plain shows the label as plain text instead of a colored badge (schema/v1 1.22).
	Plain bool `json:"plain,omitzero"`
	// Note: rows may carry a colored second line for this column (schema/v1 1.23).
	Note bool `json:"note,omitzero"`
}

func (BadgeColumn) isColumn() {}

// MarshalJSONTo encodes BadgeColumn with "type": "badge".
func (c BadgeColumn) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias BadgeColumn
	return marshalTagged(enc, "badge", alias(c))
}

// UnmarshalJSONFrom decodes BadgeColumn and checks that "type" is "badge".
func (c *BadgeColumn) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias BadgeColumn
	return unmarshalTagged(dec, "badge", (*alias)(c))
}

// ToggleColumn displays a read-only boolean indicator.
type ToggleColumn struct {
	Name       string            `json:"name"`
	Label      string            `json:"label"`
	Sortable   bool              `json:"sortable,omitzero"`
	Searchable bool              `json:"searchable,omitzero"`
	HideBelow  Breakpoint        `json:"hide_below,omitempty"`
	Editable   *EditableCellSpec `json:"editable,omitempty"`
	// Note: rows may carry a colored second line for this column (schema/v1 1.23).
	Note bool `json:"note,omitzero"`
}

func (ToggleColumn) isColumn() {}

// MarshalJSONTo encodes ToggleColumn with "type": "toggle".
func (c ToggleColumn) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias ToggleColumn
	return marshalTagged(enc, "toggle", alias(c))
}

// UnmarshalJSONFrom decodes ToggleColumn and checks that "type" is "toggle".
func (c *ToggleColumn) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias ToggleColumn
	return unmarshalTagged(dec, "toggle", (*alias)(c))
}

// DateFormat selects whether a DateColumn renders a date or a date and time.
type DateFormat string

const (
	// DateFormatDate renders a calendar date (YYYY-MM-DD).
	DateFormatDate DateFormat = "date"
	// DateFormatDatetime renders an RFC 3339 timestamp in the panel time zone.
	DateFormatDatetime DateFormat = "datetime"
)

// DatePart is the part of a timestamp that a date column or entry shows (schema/v1 1.23).
type DatePart string

const (
	// DatePartDate shows the date alone.
	DatePartDate DatePart = "date"
	// DatePartTime shows the time alone.
	DatePartTime DatePart = "time"
)

// DateColumn displays a date or datetime value.
type DateColumn struct {
	Name       string     `json:"name"`
	Label      string     `json:"label"`
	Sortable   bool       `json:"sortable,omitzero"`
	Searchable bool       `json:"searchable,omitzero"`
	HideBelow  Breakpoint `json:"hide_below,omitempty"`
	Format     DateFormat `json:"format"`
	Lunar      bool       `json:"lunar,omitzero"`
	// Part: only this part of a datetime is shown (schema/v1 1.23).
	Part DatePart `json:"part,omitempty"`
	// Note: rows may carry a colored second line for this column (schema/v1 1.23).
	Note bool `json:"note,omitzero"`
}

func (DateColumn) isColumn() {}

// MarshalJSONTo encodes DateColumn with "type": "date".
func (c DateColumn) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias DateColumn
	return marshalTagged(enc, "date", alias(c))
}

// UnmarshalJSONFrom decodes DateColumn and checks that "type" is "date".
func (c *DateColumn) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias DateColumn
	return unmarshalTagged(dec, "date", (*alias)(c))
}

// ImageRounded selects the corner radius of an ImageColumn thumbnail.
type ImageRounded string

const (
	// ImageRoundedMd renders a rounded-square thumbnail.
	ImageRoundedMd ImageRounded = "md"
	// ImageRoundedFull renders a circular thumbnail.
	ImageRoundedFull ImageRounded = "full"
)

// ImageColumn displays a thumbnail image loaded from Row.Media.
type ImageColumn struct {
	Name       string       `json:"name"`
	Label      string       `json:"label"`
	Sortable   bool         `json:"sortable,omitzero"`
	Searchable bool         `json:"searchable,omitzero"`
	HideBelow  Breakpoint   `json:"hide_below,omitempty"`
	Rounded    ImageRounded `json:"rounded,omitempty"`
	// Note: rows may carry a colored second line for this column (schema/v1 1.23).
	Note bool `json:"note,omitzero"`
}

func (ImageColumn) isColumn() {}

// MarshalJSONTo encodes ImageColumn with "type": "image".
func (c ImageColumn) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias ImageColumn
	return marshalTagged(enc, "image", alias(c))
}

// UnmarshalJSONFrom decodes ImageColumn and checks that "type" is "image".
func (c *ImageColumn) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias ImageColumn
	return unmarshalTagged(dec, "image", (*alias)(c))
}

// Filter is a table filter node discriminated by its JSON "type" field.
type Filter interface {
	isFilter()
}

// Filters is a slice of Filter nodes that dispatches on "type" when unmarshaled.
type Filters []Filter

// UnmarshalJSONFrom decodes a JSON array of filter nodes by inspecting each node's "type".
func (fs *Filters) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	items, err := unmarshalTaggedSlice(dec, "filter", unmarshalFilter)
	if err != nil {
		return err
	}
	*fs = items
	return nil
}

func unmarshalFilter(raw jsontext.Value, opts json.Options) (Filter, error) {
	typ, err := peekNodeType(raw, "filter")
	if err != nil {
		return nil, err
	}
	switch typ {
	case "select":
		var v SelectFilter
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "ternary":
		var v TernaryFilter
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "date_range":
		var v DateRangeFilter
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "month":
		var v MonthFilter
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	default:
		return nil, fmt.Errorf("schema: unknown filter type %q", typ)
	}
}

// FilterDisplay selects how a SelectFilter renders its choices.
type FilterDisplay string

const (
	// FilterDisplayDropdown renders the filter as a dropdown menu.
	FilterDisplayDropdown FilterDisplay = "dropdown"
	// FilterDisplayChips renders the filter as selectable chips.
	FilterDisplayChips FilterDisplay = "chips"
)

// SelectFilter filters rows by a single selected value sent as filter[name]=<value>.
type SelectFilter struct {
	Name       string        `json:"name"`
	Label      string        `json:"label"`
	Options    []Choice      `json:"options,omitempty"`
	Searchable bool          `json:"searchable,omitzero"`
	Display    FilterDisplay `json:"display,omitempty"`
	Default    string        `json:"default,omitempty"`
}

func (SelectFilter) isFilter() {}

// MarshalJSONTo encodes SelectFilter with "type": "select".
func (f SelectFilter) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias SelectFilter
	return marshalTagged(enc, "select", alias(f))
}

// UnmarshalJSONFrom decodes SelectFilter and checks that "type" is "select".
func (f *SelectFilter) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias SelectFilter
	return unmarshalTagged(dec, "select", (*alias)(f))
}

// TernaryFilter filters rows by a boolean column sent as filter[name]=true or false.
type TernaryFilter struct {
	Name       string `json:"name"`
	Label      string `json:"label"`
	TrueLabel  string `json:"true_label,omitempty"`
	FalseLabel string `json:"false_label,omitempty"`
	Default    *bool  `json:"default,omitempty"`
}

func (TernaryFilter) isFilter() {}

// MarshalJSONTo encodes TernaryFilter with "type": "ternary".
func (f TernaryFilter) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias TernaryFilter
	return marshalTagged(enc, "ternary", alias(f))
}

// UnmarshalJSONFrom decodes TernaryFilter and checks that "type" is "ternary".
func (f *TernaryFilter) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias TernaryFilter
	return unmarshalTagged(dec, "ternary", (*alias)(f))
}

// DateRangeFilter filters rows by a date range sent as filter[name]=YYYY-MM-DD..YYYY-MM-DD (or open-ended from.. / ..to).
type DateRangeFilter struct {
	Name        string `json:"name"`
	Label       string `json:"label"`
	DefaultFrom string `json:"default_from,omitempty"`
	DefaultTo   string `json:"default_to,omitempty"`
	MinDate     string `json:"min_date,omitempty"`
	MaxDate     string `json:"max_date,omitempty"`
	Presets     bool   `json:"presets,omitzero"`
}

func (DateRangeFilter) isFilter() {}

// MarshalJSONTo encodes DateRangeFilter with "type": "date_range".
func (f DateRangeFilter) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias DateRangeFilter
	return marshalTagged(enc, "date_range", alias(f))
}

// UnmarshalJSONFrom decodes DateRangeFilter and checks that "type" is "date_range".
func (f *DateRangeFilter) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias DateRangeFilter
	return unmarshalTagged(dec, "date_range", (*alias)(f))
}

// MonthFilter filters rows by one month sent as filter[name]=YYYY-MM (schema/v1 1.23).
type MonthFilter struct {
	Name  string `json:"name"`
	Label string `json:"label"`
}

func (MonthFilter) isFilter() {}

// MarshalJSONTo encodes MonthFilter with "type": "month".
func (f MonthFilter) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias MonthFilter
	return marshalTagged(enc, "month", alias(f))
}

// UnmarshalJSONFrom decodes MonthFilter and checks that "type" is "month".
func (f *MonthFilter) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias MonthFilter
	return unmarshalTagged(dec, "month", (*alias)(f))
}

// FilterFieldKind classifies a field declared in Table.AdvancedFilters.
type FilterFieldKind string

const (
	// FilterFieldText represents a text or belongs_to title field.
	FilterFieldText FilterFieldKind = "text"
	// FilterFieldNumber represents an integer or floating-point field.
	FilterFieldNumber FilterFieldKind = "number"
	// FilterFieldMoney represents a minor-unit integer money field.
	FilterFieldMoney FilterFieldKind = "money"
	// FilterFieldDate represents a date or timestamp field compared by calendar day.
	FilterFieldDate FilterFieldKind = "date"
	// FilterFieldSelect represents a fixed-choice field.
	FilterFieldSelect FilterFieldKind = "select"
	// FilterFieldBoolean represents a boolean field.
	FilterFieldBoolean FilterFieldKind = "boolean"
)

// FilterRuleOp identifies a comparison operator inside a FilterRule.
type FilterRuleOp string

const (
	// FilterOpEq matches records equal to Value.
	FilterOpEq FilterRuleOp = "eq"
	// FilterOpNeq matches records not equal to Value (including NULL).
	FilterOpNeq FilterRuleOp = "neq"
	// FilterOpContains matches text containing Value ignoring case and Vietnamese accents.
	FilterOpContains FilterRuleOp = "contains"
	// FilterOpGt matches values strictly greater than Value.
	FilterOpGt FilterRuleOp = "gt"
	// FilterOpGte matches values greater than or equal to Value.
	FilterOpGte FilterRuleOp = "gte"
	// FilterOpLt matches values strictly less than Value.
	FilterOpLt FilterRuleOp = "lt"
	// FilterOpLte matches values less than or equal to Value.
	FilterOpLte FilterRuleOp = "lte"
	// FilterOpBetween matches values within [Value, ValueTo].
	FilterOpBetween FilterRuleOp = "between"
	// FilterOpToday matches dates that are today in the panel's timezone (schema/v1 1.22). Date fields only.
	FilterOpToday FilterRuleOp = "today"
	// FilterOpPast matches dates before today (schema/v1 1.22). Date fields only.
	FilterOpPast FilterRuleOp = "past"
	// FilterOpUpcoming matches dates from today on (schema/v1 1.22). Date fields only.
	FilterOpUpcoming FilterRuleOp = "upcoming"
	// FilterOpNextDays matches dates from today to Value days later (schema/v1 1.22). Date fields only.
	FilterOpNextDays FilterRuleOp = "next_days"
	// FilterOpIsEmpty matches NULL values (and empty strings on direct text columns).
	FilterOpIsEmpty FilterRuleOp = "is_empty"
	// FilterOpIsNotEmpty matches non-NULL values (and non-empty strings on direct text columns).
	FilterOpIsNotEmpty FilterRuleOp = "is_not_empty"
)

// FilterFieldSpec declares one field offered by a table's sentence-based advanced filter builder.
type FilterFieldSpec struct {
	Name     string          `json:"name"`
	Label    string          `json:"label"`
	Kind     FilterFieldKind `json:"kind"`
	Currency string          `json:"currency,omitempty"`
	Options  []Choice        `json:"options,omitempty"`
}

// FilterRule is one atomic condition inside a FilterQuery.
type FilterRule struct {
	Field   string       `json:"field"`
	Op      FilterRuleOp `json:"op"`
	Value   Scalar       `json:"value,omitzero"`
	ValueTo Scalar       `json:"value_to,omitzero"`
}

// FilterMatch selects whether FilterQuery joins its rules with AND ("all") or OR ("any").
type FilterMatch string

const (
	// FilterMatchAll requires every rule in FilterQuery to match (AND).
	FilterMatchAll FilterMatch = "all"
	// FilterMatchAny requires at least one rule in FilterQuery to match (OR).
	FilterMatchAny FilterMatch = "any"
)

// FilterQuery is a flat conjunction ("all") or disjunction ("any") of 1 to 10 FilterRule conditions sent in ?rules=.
type FilterQuery struct {
	Match FilterMatch  `json:"match"`
	Rules []FilterRule `json:"rules"`
}

// RowActionType identifies an action available on an individual table row.
type RowActionType string

const (
	// RowActionView opens the read-only record view page.
	RowActionView RowActionType = "view"
	// RowActionEdit opens the record edit page.
	RowActionEdit RowActionType = "edit"
	// RowActionDelete deletes the record.
	RowActionDelete RowActionType = "delete"
	// RowActionRestore restores a soft-deleted record from the trash.
	RowActionRestore RowActionType = "restore"
	// RowActionForceDelete permanently deletes a record.
	RowActionForceDelete RowActionType = "force_delete"
	// RowActionCustom runs a server-defined custom action on the row.
	RowActionCustom RowActionType = "custom"
)

// RowAction declares a per-row action enabled on a table.
type RowAction struct {
	Type   RowActionType
	Custom *CustomAction
}

// BulkActionType identifies an action available for multiple selected table rows.
type BulkActionType string

const (
	// BulkActionDelete deletes the selected records in bulk.
	BulkActionDelete BulkActionType = "bulk_delete"
	// BulkActionRestore restores the selected soft-deleted records in bulk.
	BulkActionRestore BulkActionType = "bulk_restore"
	// BulkActionForceDelete permanently deletes the selected records in bulk.
	BulkActionForceDelete BulkActionType = "bulk_force_delete"
	// BulkActionCustom runs a server-defined custom action on selected rows.
	BulkActionCustom BulkActionType = "custom"
)

// BulkAction declares a bulk action enabled on a table.
type BulkAction struct {
	Type   BulkActionType
	Custom *CustomAction
}

// SortDirection specifies ascending or descending sort order.
type SortDirection string

const (
	// SortAsc sorts values in ascending order.
	SortAsc SortDirection = "asc"
	// SortDesc sorts values in descending order.
	SortDesc SortDirection = "desc"
)

// Sort specifies a table column and its sort direction.
type Sort struct {
	Column    string        `json:"column"`
	Direction SortDirection `json:"direction"`
}

// EmptyStateAction describes the primary link button shown on a table's empty state.
type EmptyStateAction struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

// EmptyState customizes the message shown when a table has no rows.
type EmptyState struct {
	Title       string            `json:"title"`
	Description string            `json:"description,omitempty"`
	Action      *EmptyStateAction `json:"action,omitempty"`
}

// TableDensity selects the vertical row padding of a customizable table (schema/v1 1.15).
type TableDensity string

const (
	// TableDensityDefault renders standard row height (~52 px/row).
	TableDensityDefault TableDensity = "default"
	// TableDensityCompact renders compact row height (~40 px/row).
	TableDensityCompact TableDensity = "compact"
)

// TableCustomizableSpec describes table customization capabilities on Table.customizable (schema/v1 1.15).
type TableCustomizableSpec struct {
	Persisted            bool         `json:"persisted,omitzero"`
	LockedColumns        []string     `json:"locked_columns,omitempty"`
	DefaultHiddenColumns []string     `json:"default_hidden_columns,omitempty"`
	DefaultDensity       TableDensity `json:"default_density,omitempty"`
}

// TablePreferencePayload holds one user's saved column order, hidden columns, and row density (schema/v1 1.15).
type TablePreferencePayload struct {
	ColumnOrder   []string     `json:"column_order"`
	HiddenColumns []string     `json:"hidden_columns"`
	Density       TableDensity `json:"density"`
}

// TableTabSpec describes one developer-defined preset tab in a table's shortcuts bar (schema/v1 1.16).
type TableTabSpec struct {
	Slug       string `json:"slug"`
	Label      string `json:"label"`
	Icon       Icon   `json:"icon,omitempty"`
	Badge      bool   `json:"badge,omitzero"`
	BadgeColor Color  `json:"badge_color,omitempty"`
	IsAll      bool   `json:"is_all,omitzero"`
	// DefaultSort is the order of the rows while the tab is open and the user has not sorted, instead of
	// Table.DefaultSort (schema/v1 1.22). Only the Rust version declares it.
	DefaultSort *Sort `json:"default_sort,omitempty"`
}

// SavedViewsCapability holds capability flags for user-saved shortcuts on Table.saved_views (schema/v1 1.16).
type SavedViewsCapability struct {
	CanShare bool `json:"can_share"`
}

// SavedViewState holds the captured list state stored in a personal or team-shared shortcut (schema/v1 1.16).
type SavedViewState struct {
	Tab           string            `json:"tab,omitempty"`
	Q             string            `json:"q,omitempty"`
	Filters       map[string]string `json:"filters,omitempty"`
	Rules         *FilterQuery      `json:"rules,omitempty"`
	Sort          string            `json:"sort,omitempty"`
	Dir           SortDirection     `json:"dir,omitempty"`
	ColumnOrder   []string          `json:"column_order,omitempty"`
	HiddenColumns []string          `json:"hidden_columns,omitempty"`
}

// SavedViewItem describes one personal or team-shared shortcut returned by /_views/{resource} (schema/v1 1.16).
type SavedViewItem struct {
	ID        string         `json:"id"`
	Name      string         `json:"name"`
	IsShared  bool           `json:"is_shared"`
	CanManage bool           `json:"can_manage"`
	State     SavedViewState `json:"state"`
}

// SavedViewsListResponse is the 200 JSON body of GET {path}/_views/{resource} (schema/v1 1.16).
type SavedViewsListResponse struct {
	Items []SavedViewItem `json:"items"`
}

// TabCountsResponse is the 200 JSON body of GET {path}/_tab-counts/{resource} (schema/v1 1.16).
type TabCountsResponse struct {
	Counts map[string]uint64 `json:"counts"`
}

// Table describes a resource list table's columns, filters, actions, sorting, and paging.
type Table struct {
	Columns         Columns                `json:"columns"`
	Filters         Filters                `json:"filters,omitempty"`
	Actions         []RowAction            `json:"actions,omitempty"`
	BulkActions     []BulkAction           `json:"bulk_actions,omitempty"`
	HeaderActions   []CustomAction         `json:"header_actions,omitempty"`
	DefaultSort     *Sort                  `json:"default_sort,omitempty"`
	PerPage         int                    `json:"per_page,omitzero"`
	EmptyState      *EmptyState            `json:"empty_state,omitempty"`
	SoftDeletes     bool                   `json:"soft_deletes,omitzero"`
	CSVExport       *CSVExportSpec         `json:"csv_export,omitempty"`
	CSVImport       *CSVImportSpec         `json:"csv_import,omitempty"`
	Reorderable     bool                   `json:"reorderable,omitzero"`
	AdvancedFilters []FilterFieldSpec      `json:"advanced_filters,omitempty"`
	Customizable    *TableCustomizableSpec `json:"customizable,omitempty"`
	Tabs            []TableTabSpec         `json:"tabs,omitempty"`
	DefaultTab      string                 `json:"default_tab,omitempty"`
	SavedViews      *SavedViewsCapability  `json:"saved_views,omitempty"`
	QuickView       bool                   `json:"quick_view,omitzero"`
	// Searchable shows the search box although no column is searchable, for a server that searches the
	// table its own way (schema/v1 1.22).
	Searchable bool `json:"searchable,omitzero"`
	// SearchPlaceholder is the text of the empty search box (schema/v1 1.22); empty lists the searchable columns.
	SearchPlaceholder string `json:"search_placeholder,omitempty"`
}
