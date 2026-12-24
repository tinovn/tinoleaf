package schema

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
)

// Entry is a read-only infolist entry node discriminated by its JSON "type" field.
type Entry interface {
	isEntry()
}

// Entries is a slice of Entry nodes that dispatches on "type" when unmarshaled.
type Entries []Entry

// UnmarshalJSONFrom decodes a JSON array of infolist entry nodes by inspecting each node's "type".
func (es *Entries) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	items, err := unmarshalTaggedSlice(dec, "entry", unmarshalEntry)
	if err != nil {
		return err
	}
	*es = items
	return nil
}

func unmarshalEntry(raw jsontext.Value, opts json.Options) (Entry, error) {
	typ, err := peekNodeType(raw, "entry")
	if err != nil {
		return nil, err
	}
	switch typ {
	case "text":
		var v TextEntry
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "number":
		var v NumberEntry
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "money":
		var v MoneyEntry
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "badge":
		var v BadgeEntry
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "boolean":
		var v BooleanEntry
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "date":
		var v DateEntry
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "image":
		var v ImageEntry
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "json":
		var v JSONEntry
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "app":
		var v AppEntry
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	default:
		return nil, fmt.Errorf("schema: unknown entry type %q", typ)
	}
}

// EntrySpan controls how many columns an entry occupies in a multi-column infolist section.
type EntrySpan string

const (
	// EntrySpanFull stretches the entry across the entire row of a multi-column infolist section.
	EntrySpanFull EntrySpan = "full"
)

// TextEntry displays a read-only text value with optional mono font, copy button, empty placeholder, and link.
type TextEntry struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Mono        bool      `json:"mono,omitzero"`
	Copyable    bool      `json:"copyable,omitzero"`
	Span        EntrySpan `json:"span,omitempty"`
	Placeholder string    `json:"placeholder,omitempty"`
	Link        TextLink  `json:"link,omitempty"`
}

func (TextEntry) isEntry() {}

// MarshalJSONTo encodes TextEntry with "type": "text".
func (e TextEntry) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias TextEntry
	return marshalTagged(enc, "text", alias(e))
}

// UnmarshalJSONFrom decodes TextEntry and checks that "type" is "text".
func (e *TextEntry) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias TextEntry
	return unmarshalTagged(dec, "text", (*alias)(e))
}

// NumberEntry displays a read-only formatted numeric value with optional decimals and suffix.
type NumberEntry struct {
	Name     string    `json:"name"`
	Label    string    `json:"label"`
	Decimals *int      `json:"decimals,omitempty"`
	Suffix   string    `json:"suffix,omitempty"`
	Span     EntrySpan `json:"span,omitempty"`
}

func (NumberEntry) isEntry() {}

// MarshalJSONTo encodes NumberEntry with "type": "number".
func (e NumberEntry) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias NumberEntry
	return marshalTagged(enc, "number", alias(e))
}

// UnmarshalJSONFrom decodes NumberEntry and checks that "type" is "number".
func (e *NumberEntry) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias NumberEntry
	return unmarshalTagged(dec, "number", (*alias)(e))
}

// MoneyEntry displays a read-only integer minor-unit money value formatted with its ISO 4217 currency.
type MoneyEntry struct {
	Name     string    `json:"name"`
	Label    string    `json:"label"`
	Currency string    `json:"currency"`
	Decimals *int      `json:"decimals,omitempty"`
	Span     EntrySpan `json:"span,omitempty"`
	InWords  bool      `json:"in_words,omitzero"`
}

func (MoneyEntry) isEntry() {}

// MarshalJSONTo encodes MoneyEntry with "type": "money".
func (e MoneyEntry) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias MoneyEntry
	return marshalTagged(enc, "money", alias(e))
}

// UnmarshalJSONFrom decodes MoneyEntry and checks that "type" is "money".
func (e *MoneyEntry) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias MoneyEntry
	return unmarshalTagged(dec, "money", (*alias)(e))
}

// BadgeEntry renders a read-only enum value as a colored badge.
type BadgeEntry struct {
	Name    string        `json:"name"`
	Label   string        `json:"label"`
	Options []BadgeOption `json:"options"`
	Span    EntrySpan     `json:"span,omitempty"`
	// Plain shows the label as plain text instead of a colored badge (schema/v1 1.22).
	Plain bool `json:"plain,omitzero"`
}

func (BadgeEntry) isEntry() {}

// MarshalJSONTo encodes BadgeEntry with "type": "badge".
func (e BadgeEntry) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias BadgeEntry
	return marshalTagged(enc, "badge", alias(e))
}

// UnmarshalJSONFrom decodes BadgeEntry and checks that "type" is "badge".
func (e *BadgeEntry) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias BadgeEntry
	return unmarshalTagged(dec, "badge", (*alias)(e))
}

// BooleanEntry renders a read-only boolean indicator with optional custom labels.
type BooleanEntry struct {
	Name       string    `json:"name"`
	Label      string    `json:"label"`
	TrueLabel  string    `json:"true_label,omitempty"`
	FalseLabel string    `json:"false_label,omitempty"`
	Span       EntrySpan `json:"span,omitempty"`
}

func (BooleanEntry) isEntry() {}

// MarshalJSONTo encodes BooleanEntry with "type": "boolean".
func (e BooleanEntry) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias BooleanEntry
	return marshalTagged(enc, "boolean", alias(e))
}

// UnmarshalJSONFrom decodes BooleanEntry and checks that "type" is "boolean".
func (e *BooleanEntry) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias BooleanEntry
	return unmarshalTagged(dec, "boolean", (*alias)(e))
}

// DateEntry displays a read-only date or datetime value.
type DateEntry struct {
	Name   string     `json:"name"`
	Label  string     `json:"label"`
	Format DateFormat `json:"format"`
	Span   EntrySpan  `json:"span,omitempty"`
	Lunar  bool       `json:"lunar,omitzero"`
	// Part: only this part of a datetime is shown (schema/v1 1.23).
	Part DatePart `json:"part,omitempty"`
}

func (DateEntry) isEntry() {}

// MarshalJSONTo encodes DateEntry with "type": "date".
func (e DateEntry) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias DateEntry
	return marshalTagged(enc, "date", alias(e))
}

// UnmarshalJSONFrom decodes DateEntry and checks that "type" is "date".
func (e *DateEntry) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias DateEntry
	return unmarshalTagged(dec, "date", (*alias)(e))
}

// ImageEntry displays a read-only image or image grid on a record view page.
type ImageEntry struct {
	Name     string    `json:"name"`
	Label    string    `json:"label"`
	Multiple bool      `json:"multiple,omitzero"`
	Span     EntrySpan `json:"span,omitempty"`
}

func (ImageEntry) isEntry() {}

// MarshalJSONTo encodes ImageEntry with "type": "image".
func (e ImageEntry) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias ImageEntry
	return marshalTagged(enc, "image", alias(e))
}

// UnmarshalJSONFrom decodes ImageEntry and checks that "type" is "image".
func (e *ImageEntry) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias ImageEntry
	return unmarshalTagged(dec, "image", (*alias)(e))
}

// JSONEntry displays a read-only formatted JSON string in a monospace block, with an optional placeholder.
type JSONEntry struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Span        EntrySpan `json:"span,omitempty"`
	Placeholder string    `json:"placeholder,omitempty"`
}

func (JSONEntry) isEntry() {}

// MarshalJSONTo encodes JSONEntry with "type": "json".
func (e JSONEntry) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias JSONEntry
	return marshalTagged(enc, "json", alias(e))
}

// UnmarshalJSONFrom decodes JSONEntry and checks that "type" is "json".
func (e *JSONEntry) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias JSONEntry
	return unmarshalTagged(dec, "json", (*alias)(e))
}

// AppEntry is a React component of the host application over the whole row; its props are in
// InfolistRecord.Props[Name] (schema/v1 1.21).
type AppEntry struct {
	Name      string `json:"name"`
	Label     string `json:"label,omitempty"`
	Component string `json:"component"`
}

func (AppEntry) isEntry() {}

// MarshalJSONTo encodes AppEntry with "type": "app".
func (e AppEntry) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias AppEntry
	return marshalTagged(enc, "app", alias(e))
}

// UnmarshalJSONFrom decodes AppEntry and checks that "type" is "app".
func (e *AppEntry) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias AppEntry
	return unmarshalTagged(dec, "app", (*alias)(e))
}

// InfolistSection groups related read-only entries on a view page, optionally in the narrow side column.
type InfolistSection struct {
	Title       string `json:"title,omitempty"`
	Description string `json:"description,omitempty"`
	Aside       bool   `json:"aside,omitzero"`
	Columns     int    `json:"columns,omitzero"`
	// Name is the key of the section in InfolistRecord.Sections; a section with a name is drawn only when the record
	// has that key (schema/v1 1.23).
	Name string `json:"name,omitempty"`
	// Link is the text of the link at the end of the title row (schema/v1 1.23).
	Link    string  `json:"link,omitempty"`
	Entries Entries `json:"entries"`
}

// Infolist describes the layout and sections of a record view page.
type Infolist struct {
	Columns  int               `json:"columns,omitzero"`
	Sections []InfolistSection `json:"sections"`
	// Badge is the status beside the page title (schema/v1 1.23).
	Badge *BadgeEntry `json:"badge,omitempty"`
	// Facts are three to five values in a strip under the page title (schema/v1 1.23).
	Facts Entries `json:"facts,omitempty"`
	// HideEmpty leaves out entries without a value, and sections with nothing left (schema/v1 1.23).
	HideEmpty bool `json:"hide_empty,omitzero"`
	// RelationTabs turns two or more relations shown as tables into tabs of the view page (schema/v1 1.23).
	RelationTabs bool `json:"relation_tabs,omitzero"`
}
