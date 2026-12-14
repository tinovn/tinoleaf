package schema

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
)

// Widget is a dashboard widget node discriminated by its JSON "type" field.
type Widget interface {
	isWidget()
}

// Widgets is a slice of Widget nodes that dispatches on "type" when unmarshaled.
type Widgets []Widget

// UnmarshalJSONFrom decodes a JSON array of widget nodes by inspecting each node's "type".
func (ws *Widgets) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	items, err := unmarshalTaggedSlice(dec, "widget", unmarshalWidget)
	if err != nil {
		return err
	}
	*ws = items
	return nil
}

func unmarshalWidget(raw jsontext.Value, opts json.Options) (Widget, error) {
	typ, err := peekNodeType(raw, "widget")
	if err != nil {
		return nil, err
	}
	switch typ {
	case "stats":
		var v StatsWidget
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "table":
		var v TableWidget
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	default:
		return nil, fmt.Errorf("schema: unknown widget type %q", typ)
	}
}

// WidgetSpan controls where a dashboard widget is placed in the grid.
type WidgetSpan string

const (
	// WidgetSpanFull spans the full dashboard width.
	WidgetSpanFull WidgetSpan = "full"
	// WidgetSpanMain spans the primary dashboard column.
	WidgetSpanMain WidgetSpan = "main"
	// WidgetSpanSide spans the narrower side column.
	WidgetSpanSide WidgetSpan = "side"
)

// StatsWidget declares a KPI statistics widget whose data is loaded from GET {path}/_widgets/{id}.
type StatsWidget struct {
	ID    string     `json:"id"`
	Title string     `json:"title,omitempty"`
	Span  WidgetSpan `json:"span,omitempty"`
}

func (StatsWidget) isWidget() {}

// MarshalJSONTo encodes StatsWidget with "type": "stats".
func (w StatsWidget) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias StatsWidget
	return marshalTagged(enc, "stats", alias(w))
}

// UnmarshalJSONFrom decodes StatsWidget and checks that "type" is "stats".
func (w *StatsWidget) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias StatsWidget
	return unmarshalTagged(dec, "stats", (*alias)(w))
}

// TableWidget declares a compact table widget whose rows are loaded from GET {path}/_widgets/{id}.
type TableWidget struct {
	ID       string     `json:"id"`
	Title    string     `json:"title,omitempty"`
	Span     WidgetSpan `json:"span,omitempty"`
	Resource string     `json:"resource"`
	Columns  Columns    `json:"columns"`
}

func (TableWidget) isWidget() {}

// MarshalJSONTo encodes TableWidget with "type": "table".
func (w TableWidget) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias TableWidget
	return marshalTagged(enc, "table", alias(w))
}

// UnmarshalJSONFrom decodes TableWidget and checks that "type" is "table".
func (w *TableWidget) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias TableWidget
	return unmarshalTagged(dec, "table", (*alias)(w))
}

// StatFormat selects how the renderer formats a Stat's numeric value.
type StatFormat string

const (
	// StatFormatNumber formats the value as a plain number.
	StatFormatNumber StatFormat = "number"
	// StatFormatMoney formats the value as a minor-unit currency amount.
	StatFormatMoney StatFormat = "money"
	// StatFormatPercent formats the value as a percentage.
	StatFormatPercent StatFormat = "percent"
)

// StatBadge is a colored status chip shown on a Stat card.
type StatBadge struct {
	Label string `json:"label"`
	Color Color  `json:"color"`
}

// Stat is one KPI tile returned by a StatsWidget endpoint.
type Stat struct {
	Label       string     `json:"label"`
	Value       float64    `json:"value"`
	Format      StatFormat `json:"format"`
	Currency    string     `json:"currency,omitempty"`
	Decimals    *int       `json:"decimals,omitempty"`
	Description string     `json:"description,omitempty"`
	Badge       *StatBadge `json:"badge,omitempty"`
	Icon        Icon       `json:"icon,omitempty"`
	Color       Color      `json:"color,omitempty"`
}

// StatsData is the response of GET {path}/_widgets/{id} for a StatsWidget.
type StatsData struct {
	Stats []Stat `json:"stats"`
}

// TableWidgetData is the response of GET {path}/_widgets/{id} for a TableWidget.
type TableWidgetData struct {
	Data []Row `json:"data"`
}
