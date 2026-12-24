package schema

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
)

// ActionConfirmKind selects the confirmation dialog style shown before running a CustomAction.
type ActionConfirmKind string

const (
	// ActionConfirmKindConfirm asks for a simple confirmation click.
	ActionConfirmKindConfirm ActionConfirmKind = "confirm"
	// ActionConfirmKindTypeName asks the user to type the record name before confirming.
	ActionConfirmKindTypeName ActionConfirmKind = "type_name"
	// ActionConfirmKindReason requires entering a reason before confirming.
	ActionConfirmKindReason ActionConfirmKind = "reason"
)

// ActionConfirm describes a confirmation dialog shown before running a CustomAction.
type ActionConfirm struct {
	Kind         ActionConfirmKind `json:"kind"`
	Title        string            `json:"title"`
	Description  string            `json:"description,omitempty"`
	ConfirmLabel string            `json:"confirm_label,omitempty"`
	CancelLabel  string            `json:"cancel_label,omitempty"`
	MinReason    int               `json:"min_reason,omitzero"`
}

// CustomAction declares a server-defined action on a row, page header, or bulk selection.
type CustomAction struct {
	Name    string         `json:"name"`
	Label   string         `json:"label"`
	Icon    Icon           `json:"icon,omitempty"`
	Color   Color          `json:"color,omitempty"`
	Confirm *ActionConfirm `json:"confirm,omitempty"`
	Fields  Fields         `json:"fields,omitempty"`
	// Link is true when the action is a plain <a href> link rather than a POST _action call.
	Link bool `json:"link,omitzero"`
	// URL is the computed safe relative URL for the current record; present only in Page.actions.
	URL string `json:"url,omitempty"`
	// NewTab is true when a link action opens in a new browser tab.
	NewTab bool `json:"new_tab,omitzero"`
	// External is true for a link action of a record that opens another site (schema/v1 1.23).
	External bool `json:"external,omitzero"`
}

// MarshalJSONTo encodes CustomAction with "type": "custom".
func (a CustomAction) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias CustomAction
	return marshalTagged(enc, "custom", alias(a))
}

// UnmarshalJSONFrom decodes CustomAction and checks that "type" is "custom".
func (a *CustomAction) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias CustomAction
	return unmarshalTagged(dec, "custom", (*alias)(a))
}

// MarshalJSONTo encodes RowAction: built-in actions emit {"type": "..."} and custom actions emit CustomAction.
func (a RowAction) MarshalJSONTo(enc *jsontext.Encoder) error {
	if a.Type == RowActionCustom || a.Custom != nil {
		if a.Custom == nil {
			return fmt.Errorf("schema: custom RowAction requires Custom")
		}
		if a.Type != "" && a.Type != RowActionCustom {
			return fmt.Errorf("schema: built-in RowAction %q cannot set Custom", a.Type)
		}
		return a.Custom.MarshalJSONTo(enc)
	}
	return json.MarshalEncode(enc, struct {
		Type RowActionType `json:"type"`
	}{Type: a.Type})
}

// UnmarshalJSONFrom decodes RowAction from either a built-in action object or a CustomAction.
func (a *RowAction) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	raw, err := dec.ReadValue()
	if err != nil {
		return err
	}
	typ, err := peekNodeType(raw, "row action")
	if err != nil {
		return err
	}
	switch RowActionType(typ) {
	case RowActionView, RowActionEdit, RowActionDelete, RowActionRestore, RowActionForceDelete:
		var builtin struct {
			Type RowActionType `json:"type"`
		}
		if err := json.Unmarshal(raw, &builtin, dec.Options()); err != nil {
			return err
		}
		a.Type = builtin.Type
		a.Custom = nil
		return nil
	case RowActionCustom:
		var custom CustomAction
		if err := json.Unmarshal(raw, &custom, dec.Options()); err != nil {
			return err
		}
		a.Type = RowActionCustom
		a.Custom = &custom
		return nil
	default:
		return fmt.Errorf("schema: unknown row action type %q", typ)
	}
}

// MarshalJSONTo encodes BulkAction: bulk_delete emits {"type": "bulk_delete"} and custom actions emit CustomAction.
func (a BulkAction) MarshalJSONTo(enc *jsontext.Encoder) error {
	if a.Type == BulkActionCustom || a.Custom != nil {
		if a.Custom == nil {
			return fmt.Errorf("schema: custom BulkAction requires Custom")
		}
		if a.Type != "" && a.Type != BulkActionCustom {
			return fmt.Errorf("schema: built-in BulkAction %q cannot set Custom", a.Type)
		}
		return a.Custom.MarshalJSONTo(enc)
	}
	return json.MarshalEncode(enc, struct {
		Type BulkActionType `json:"type"`
	}{Type: a.Type})
}

// UnmarshalJSONFrom decodes BulkAction from either bulk_delete or a CustomAction.
func (a *BulkAction) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	raw, err := dec.ReadValue()
	if err != nil {
		return err
	}
	typ, err := peekNodeType(raw, "bulk action")
	if err != nil {
		return err
	}
	switch BulkActionType(typ) {
	case BulkActionDelete, BulkActionRestore, BulkActionForceDelete:
		var builtin struct {
			Type BulkActionType `json:"type"`
		}
		if err := json.Unmarshal(raw, &builtin, dec.Options()); err != nil {
			return err
		}
		a.Type = builtin.Type
		a.Custom = nil
		return nil
	case BulkActionCustom:
		var custom CustomAction
		if err := json.Unmarshal(raw, &custom, dec.Options()); err != nil {
			return err
		}
		a.Type = BulkActionCustom
		a.Custom = &custom
		return nil
	default:
		return fmt.Errorf("schema: unknown bulk action type %q", typ)
	}
}
