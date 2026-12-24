package schema

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
)

// RowCan describes the per-record actions allowed for the current user.
type RowCan struct {
	View            bool            `json:"view,omitzero"`
	Update          bool            `json:"update"`
	Delete          bool            `json:"delete"`
	Restore         bool            `json:"restore,omitzero"`
	ForceDelete     bool            `json:"force_delete,omitzero"`
	Trashed         bool            `json:"trashed,omitzero"`
	Actions         map[string]bool `json:"actions,omitempty"`
	EditableColumns []string        `json:"editable_columns,omitempty"`
}

// Row is one record in a table list: _key, _can, optional media URLs, optional _urls links, optional _action_urls for row link actions, and the declared column values.
type Row struct {
	Key        string            `json:"_key"`
	Can        RowCan            `json:"_can"`
	Media      map[string]string `json:"media,omitempty"`
	URLs       map[string]string `json:"_urls,omitempty"`
	ActionURLs map[string]string `json:"_action_urls,omitempty"`
	// Notes are colored second lines computed for the record, by column name (schema/v1 1.23).
	Notes map[string]CellNote `json:"_notes,omitempty"`
	// Tile is the icon tile before the first cell (schema/v1 1.23).
	Tile *RowTile `json:"_tile,omitempty"`
	// Title is the record's name, when its first cell does not say it (schema/v1 1.23).
	Title   string            `json:"_title,omitempty"`
	Version string            `json:"_version,omitempty"`
	Values  map[string]Scalar `json:",embed"`
}

// CellNote is a short text under a cell, computed for the record (schema/v1 1.23).
type CellNote struct {
	Text  string `json:"text"`
	Color Color  `json:"color,omitempty"`
}

// RowTile is the icon tile before the first cell of a row (schema/v1 1.23).
type RowTile struct {
	Icon Icon `json:"icon"`
	Hue  Hue  `json:"hue"`
}

// Hue is the color of an icon tile: it tells kinds apart and says nothing about status (schema/v1 1.23).
type Hue string

// Hues of icon tiles.
const (
	HueGreen  Hue = "green"
	HueBlue   Hue = "blue"
	HueViolet Hue = "violet"
	HueAmber  Hue = "amber"
	HueRed    Hue = "red"
	HueTeal   Hue = "teal"
	HueSlate  Hue = "slate"
)

// PaginatorLink is a single navigation link emitted by the framework paginator.
type PaginatorLink struct {
	URL    *string `json:"url"`
	Label  string  `json:"label"`
	Page   *int    `json:"page"`
	Active bool    `json:"active"`

	omitPage bool
}

type nullInt struct {
	val *int
	set bool
}

func (n nullInt) IsZero() bool { return !n.set }

func (n nullInt) MarshalJSONTo(enc *jsontext.Encoder) error {
	if n.val == nil {
		return enc.WriteToken(jsontext.Null)
	}
	return enc.WriteToken(jsontext.Int(int64(*n.val)))
}

type nullString struct {
	val *string
	set bool
}

func (n nullString) IsZero() bool { return !n.set }

func (n nullString) MarshalJSONTo(enc *jsontext.Encoder) error {
	if n.val == nil {
		return enc.WriteToken(jsontext.Null)
	}
	return enc.WriteToken(jsontext.String(*n.val))
}

// MarshalJSONTo encodes PaginatorLink, keeping explicit null on page and omitting it only when unmarshaled absent.
func (l PaginatorLink) MarshalJSONTo(enc *jsontext.Encoder) error {
	return json.MarshalEncode(enc, struct {
		URL    *string `json:"url"`
		Label  string  `json:"label"`
		Page   nullInt `json:"page,omitzero"`
		Active bool    `json:"active"`
	}{
		URL:    l.URL,
		Label:  l.Label,
		Page:   nullInt{val: l.Page, set: l.Page != nil || !l.omitPage},
		Active: l.Active,
	})
}

// UnmarshalJSONFrom decodes PaginatorLink while remembering whether "page" was absent.
func (l *PaginatorLink) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	raw, err := dec.ReadValue()
	if err != nil {
		return err
	}
	type alias PaginatorLink
	var a alias
	if err := json.Unmarshal(raw, &a, dec.Options()); err != nil {
		return err
	}
	present, _, err := scanObjectNulls(raw)
	if err != nil {
		return err
	}
	*l = PaginatorLink(a)
	l.omitPage = !present["page"]
	return nil
}

type rowsNullMask uint8

const (
	rowsNullPath rowsNullMask = 1 << iota
	rowsNullFirstPageURL
	rowsNullLastPageURL
	rowsNullNextPageURL
	rowsNullPrevPageURL
)

// Rows is the paginated response of GET {path}/_rows/{resource}.
type Rows struct {
	CurrentPage  int                           `json:"current_page"`
	Data         []Row                         `json:"data"`
	From         *int                          `json:"from"`
	To           *int                          `json:"to"`
	LastPage     int                           `json:"last_page"`
	PerPage      int                           `json:"per_page"`
	Total        int                           `json:"total"`
	Path         *string                       `json:"path,omitempty"`
	FirstPageURL *string                       `json:"first_page_url,omitempty"`
	LastPageURL  *string                       `json:"last_page_url,omitempty"`
	NextPageURL  *string                       `json:"next_page_url,omitempty"`
	PrevPageURL  *string                       `json:"prev_page_url,omitempty"`
	Links        []PaginatorLink               `json:"links,omitempty"`
	Summaries    map[string]ColumnSummaryValue `json:"summaries,omitempty"`

	nullFields rowsNullMask
}

// MarshalJSONTo encodes Rows, preserving any optional paginator URL keys explicitly set to null on unmarshal.
func (r Rows) MarshalJSONTo(enc *jsontext.Encoder) error {
	return json.MarshalEncode(enc, struct {
		CurrentPage  int                           `json:"current_page"`
		Data         []Row                         `json:"data"`
		From         *int                          `json:"from"`
		To           *int                          `json:"to"`
		LastPage     int                           `json:"last_page"`
		PerPage      int                           `json:"per_page"`
		Total        int                           `json:"total"`
		Path         nullString                    `json:"path,omitzero"`
		FirstPageURL nullString                    `json:"first_page_url,omitzero"`
		LastPageURL  nullString                    `json:"last_page_url,omitzero"`
		NextPageURL  nullString                    `json:"next_page_url,omitzero"`
		PrevPageURL  nullString                    `json:"prev_page_url,omitzero"`
		Links        []PaginatorLink               `json:"links,omitempty"`
		Summaries    map[string]ColumnSummaryValue `json:"summaries,omitempty"`
	}{
		CurrentPage:  r.CurrentPage,
		Data:         r.Data,
		From:         r.From,
		To:           r.To,
		LastPage:     r.LastPage,
		PerPage:      r.PerPage,
		Total:        r.Total,
		Path:         nullString{val: r.Path, set: r.Path != nil || r.nullFields&rowsNullPath != 0},
		FirstPageURL: nullString{val: r.FirstPageURL, set: r.FirstPageURL != nil || r.nullFields&rowsNullFirstPageURL != 0},
		LastPageURL:  nullString{val: r.LastPageURL, set: r.LastPageURL != nil || r.nullFields&rowsNullLastPageURL != 0},
		NextPageURL:  nullString{val: r.NextPageURL, set: r.NextPageURL != nil || r.nullFields&rowsNullNextPageURL != 0},
		PrevPageURL:  nullString{val: r.PrevPageURL, set: r.PrevPageURL != nil || r.nullFields&rowsNullPrevPageURL != 0},
		Links:        r.Links,
		Summaries:    r.Summaries,
	})
}

// UnmarshalJSONFrom decodes Rows and remembers which optional paginator URL keys were explicitly null.
func (r *Rows) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	raw, err := dec.ReadValue()
	if err != nil {
		return err
	}
	type alias Rows
	var a alias
	if err := json.Unmarshal(raw, &a, dec.Options()); err != nil {
		return err
	}
	_, nulls, err := scanObjectNulls(raw)
	if err != nil {
		return err
	}
	var mask rowsNullMask
	if nulls["path"] {
		mask |= rowsNullPath
	}
	if nulls["first_page_url"] {
		mask |= rowsNullFirstPageURL
	}
	if nulls["last_page_url"] {
		mask |= rowsNullLastPageURL
	}
	if nulls["next_page_url"] {
		mask |= rowsNullNextPageURL
	}
	if nulls["prev_page_url"] {
		mask |= rowsNullPrevPageURL
	}
	*r = Rows(a)
	r.nullFields = mask
	return nil
}

// FileItem describes a stored or staged file with its same-origin URL.
// It is also the 200 JSON response of POST {path}/_uploads/{resource}/{field}.
type FileItem struct {
	Value string `json:"value"`
	URL   string `json:"url"`
	Name  string `json:"name,omitempty"`
	MIME  string `json:"mime,omitempty"`
	Size  *int64 `json:"size,omitempty"`
}

// Record is the response of GET {path}/_records/{resource}/{key}.
type Record struct {
	Key         string                       `json:"key"`
	Data        map[string]FieldValue        `json:"data"`
	Labels      map[string]string            `json:"labels,omitempty"`
	MultiLabels map[string]map[string]string `json:"multi_labels,omitempty"`
	Files       map[string][]FileItem        `json:"files,omitempty"`
	Can         RowCan                       `json:"can"`
	Version     string                       `json:"version,omitempty"`
}

// InfolistRecord is the response of GET {path}/_infolist/{resource}/{key}.
type InfolistRecord struct {
	Key     string            `json:"key"`
	Data    map[string]Scalar `json:"data"`
	URLs    map[string]string `json:"_urls,omitempty"`
	Can     RowCan            `json:"can"`
	Version string            `json:"version,omitempty"`
	Title   string            `json:"title,omitempty"`
	Actions []CustomAction    `json:"actions,omitempty"`
	// Props holds the props of the AppEntry entries for this record and user, by entry name (schema/v1 1.21).
	Props map[string]map[string]any `json:"_props,omitempty"`
	// AppSections holds the props of Page.AppSections for this record and user, by section name (schema/v1 1.23).
	AppSections map[string]map[string]any `json:"_app_sections,omitempty"`
	// Tile is the icon tile before the page title (schema/v1 1.23).
	Tile *RowTile `json:"_tile,omitempty"`
	// Subtitle is the line under the page title (schema/v1 1.23).
	Subtitle string `json:"_subtitle,omitempty"`
	// Notes holds the colored notes of Infolist.Facts, by entry name (schema/v1 1.23).
	Notes map[string]CellNote `json:"_notes,omitempty"`
	// Colors holds the colors of entry values, by entry name (schema/v1 1.23).
	Colors map[string]Color `json:"_colors,omitempty"`
	// Sections holds what sections with a name show besides their entries, by section name (schema/v1 1.23).
	Sections map[string]SectionHead `json:"_sections,omitempty"`
}

// SectionHead is what a section of an infolist shows besides its entries (schema/v1 1.23).
type SectionHead struct {
	Lead *SectionLead `json:"lead,omitempty"`
	// URL is the address of InfolistSection.Link.
	URL string `json:"url,omitempty"`
}

// SectionLead is the record a section is about, drawn with its initials (schema/v1 1.23).
type SectionLead struct {
	Name string `json:"name"`
	Sub  string `json:"sub,omitempty"`
}

// Saved is the response of POST (201) and PATCH (200) on _records.
type Saved struct {
	Key string `json:"key"`
}

// Options is the response of GET {path}/_options/{resource}/{field} (at most 50 choices)
// and POST {path}/_options/{resource}/{field_path} (at most 200 choices).
type Options struct {
	Data []Choice `json:"data"`
}

// NotificationStatus indicates the visual severity of an action notification.
type NotificationStatus string

const (
	// NotificationSuccess indicates an action succeeded.
	NotificationSuccess NotificationStatus = "success"
	// NotificationWarning indicates an action completed with warnings.
	NotificationWarning NotificationStatus = "warning"
	// NotificationDanger indicates an action failed or was destructive.
	NotificationDanger NotificationStatus = "danger"
	// NotificationInfo indicates a neutral informational notice.
	NotificationInfo NotificationStatus = "info"
)

// Notification is a toast message returned after executing an action.
type Notification struct {
	Status NotificationStatus `json:"status"`
	Title  string             `json:"title"`
	Body   string             `json:"body,omitempty"`
}

// ActionResult is the response of POST {path}/_action/{resource}/{action}.
type ActionResult struct {
	Notification Notification          `json:"notification"`
	Redirect     string                `json:"redirect,omitempty"`
	FillForm     map[string]FieldValue `json:"fill_form,omitempty"`
}

// Me is the response of GET {path}/_me describing the signed-in user.
type Me struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
	// Roles is the user's role names as one line, such as "Chủ cửa hàng", when the panel shows them.
	Roles string `json:"roles,omitempty"`
}

// Error is the JSON error body returned for 401, 403, 404, 429, and 500 responses.
type Error struct {
	Message string `json:"message"`
}

// ValidationError is the JSON body returned for 422 validation failures.
type ValidationError struct {
	Message string              `json:"message"`
	Errors  map[string][]string `json:"errors"`
}

// RecordConflictError is the JSON body returned for HTTP 409 Conflict when an optimistic concurrency check fails (schema/v1 1.19).
type RecordConflictError struct {
	Message            string                       `json:"message"`
	CurrentVersion     string                       `json:"current_version"`
	CurrentData        map[string]FieldValue        `json:"current_data,omitempty"`
	CurrentLabels      map[string]string            `json:"current_labels,omitempty"`
	CurrentMultiLabels map[string]map[string]string `json:"current_multi_labels,omitempty"`
	ChangedFields      []string                     `json:"changed_fields,omitempty"`
}

// LoginRequest is the JSON request body of POST {path}/_login.
type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	Remember bool   `json:"remember,omitzero"`
}

// ForgotPasswordRequest is the JSON request body of POST {path}/_forgot-password.
type ForgotPasswordRequest struct {
	Email string `json:"email"`
}

// ResetPasswordRequest is the JSON request body of POST {path}/_reset-password: the email and token of the
// reset link, and the new password twice.
type ResetPasswordRequest struct {
	Email                string `json:"email"`
	Token                string `json:"token"`
	Password             string `json:"password"`
	PasswordConfirmation string `json:"password_confirmation"`
}

// BulkActionRequest is the JSON request body of POST {path}/_action/{resource}/bulk_delete.
type BulkActionRequest struct {
	IDs []string `json:"ids"`
}

// ReorderRequest is the JSON request body of POST {path}/_records/{resource}/_reorder
// and POST {path}/_relations/{resource}/{key}/{relation}/_reorder.
type ReorderRequest struct {
	Keys []string `json:"keys"`
}

// ActionRequest is the JSON request body of POST {path}/_action/{resource}/{action}.
type ActionRequest struct {
	Key             string      `json:"key,omitempty"`
	IDs             []string    `json:"ids,omitempty"`
	Reason          string      `json:"reason,omitempty"`
	Data            RecordInput `json:"data,omitempty"`
	ExpectedVersion string      `json:"expected_version,omitempty"`
}

// OptionsRequest is the JSON request body of POST {path}/_options/{resource}/{field_path}.
type OptionsRequest struct {
	Record    string                    `json:"record,omitempty"`
	Action    string                    `json:"action,omitempty"`
	Form      map[string]jsontext.Value `json:"form"`
	Item      map[string]jsontext.Value `json:"item,omitzero"`
	ItemIndex []int                     `json:"item_index,omitempty"`
	Q         string                    `json:"q,omitempty"`
}

// RecordInput is the JSON request body of POST and PATCH on _records.
type RecordInput map[string]FieldValue

// CellUpdateRequest is the JSON request body of PATCH {path}/_records/{resource}/{key}/_cell.
type CellUpdateRequest struct {
	Column          string `json:"column"`
	Value           Scalar `json:"value"`
	ExpectedVersion string `json:"expected_version,omitempty"`
}

// UnmarshalJSONFrom decodes CellUpdateRequest while requiring both "column" and "value" and rejecting unknown members.
func (r *CellUpdateRequest) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	raw, err := dec.ReadValue()
	if err != nil {
		return err
	}
	type alias CellUpdateRequest
	var a alias
	if err := json.Unmarshal(raw, &a, dec.Options(), json.RejectUnknownMembers(true)); err != nil {
		return err
	}
	present, nulls, err := scanObjectNulls(raw)
	if err != nil {
		return err
	}
	if !present["column"] || nulls["column"] {
		return fmt.Errorf("schema: CellUpdateRequest is missing string \"column\"")
	}
	if !present["value"] {
		return fmt.Errorf("schema: CellUpdateRequest is missing \"value\"")
	}
	if nulls["expected_version"] {
		return fmt.Errorf("schema: CellUpdateRequest \"expected_version\" must be a string")
	}
	if nulls["value"] {
		a.Value = Null()
	}
	*r = CellUpdateRequest(a)
	return nil
}

// ContextOption is one selectable working-context item returned by an application's context_picker endpoint.
type ContextOption struct {
	Value string `json:"value"`
	Label string `json:"label"`
	Note  string `json:"note,omitempty"`
}

// ContextChoices is the 200 JSON response of GET {context_picker.endpoint}: current selection
// (nil means all contexts when AllLabel is set) and selectable items.
type ContextChoices struct {
	Value    *string         `json:"value"`
	AllLabel string          `json:"all_label,omitempty"`
	Options  []ContextOption `json:"options"`
}
