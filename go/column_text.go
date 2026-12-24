package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// columnBase holds the options shared by every table column builder.
type columnBase struct {
	def       columnDef
	label     string
	hasLabel  bool
	hideBelow schema.Breakpoint
}

func newColumnBase(field any) columnBase {
	return columnBase{
		def: columnDef{ref: refOf(field)},
	}
}

func (b *columnBase) columnDef() *columnDef { return &b.def }

func (b *columnBase) setLabel(label string) {
	b.label = label
	b.hasLabel = true
}

func (b *columnBase) setSortable() { b.def.sortable = true }

func (b *columnBase) setHideBelow(breakpoint schema.Breakpoint) { b.hideBelow = breakpoint }

func (b *columnBase) resolvedLabel(fallback string) string {
	return resolveLabel(b.label, b.hasLabel, fallback)
}

func resolveLabel(custom string, hasCustom bool, fallback string) string {
	if hasCustom {
		return custom
	}
	return fallback
}

func cloneIntPtr(p *int) *int {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

// TextColumn displays a model field as text: NewTextColumn(&p.Name).
type TextColumn struct {
	columnBase
	mono     bool
	copyable bool
	limit    int
	lines    int
	minWidth int
}

// NewTextColumn returns a text column for field, a pointer into the model prototype such as &p.Name.
// It panics when field is nil.
func NewTextColumn[T any](field *T) *TextColumn {
	c := &TextColumn{columnBase: newColumnBase(field)}
	c.def.build = func(n nodeName) schema.Column {
		desc := ""
		if c.def.description.valid() {
			desc = n.Description
		}
		link := textLink(c.def.url, c.def.download, c.def.external)
		var editable *schema.EditableCellSpec
		if c.def.editable {
			editable = &schema.EditableCellSpec{Kind: schema.EditableCellText}
		}
		return schema.TextColumn{
			Name:        n.Name,
			Label:       c.resolvedLabel(n.Label),
			Sortable:    c.def.sortable,
			Searchable:  c.def.searchable,
			HideBelow:   c.hideBelow,
			Description: desc,
			Mono:        c.mono,
			Copyable:    c.copyable,
			Limit:       c.limit,
			Lines:       c.lines,
			MinWidth:    c.minWidth,
			Link:        link,
			Editable:    editable,
			Masked:      c.def.mask.enabled(),
		}
	}
	return c
}

// Label sets the column header label. Default: derived from the column name (category_id -> "Category").
func (c *TextColumn) Label(label string) *TextColumn {
	c.setLabel(label)
	return c
}

// Sortable lets the user sort rows by this column.
func (c *TextColumn) Sortable() *TextColumn {
	c.setSortable()
	return c
}

// Searchable includes this column in the table's search box, ignoring accents and case.
func (c *TextColumn) Searchable() *TextColumn {
	c.def.searchable = true
	return c
}

// HideBelow hides the column on viewports narrower than breakpoint.
func (c *TextColumn) HideBelow(breakpoint schema.Breakpoint) *TextColumn {
	c.setHideBelow(breakpoint)
	return c
}

// Description shows another field of the same row as a second line under the primary value, such as SKU
// under the product name. It panics when field is nil or not a pointer.
func (c *TextColumn) Description(field any) *TextColumn {
	c.def.description = refOf(field)
	return c
}

// Mono renders the value in a monospace font, for codes such as SKUs.
func (c *TextColumn) Mono() *TextColumn {
	c.mono = true
	return c
}

// Copyable adds a copy button beside the cell value.
func (c *TextColumn) Copyable() *TextColumn {
	c.copyable = true
	c.def.copyable = true
	return c
}

// Limit shows at most chars characters (1..=500) in the table cell followed by an ellipsis; hovering or
// focusing shows the full text. Row data (_rows, table widgets and CSV exports) still sends the full text.
func (c *TextColumn) Limit(chars int) *TextColumn {
	c.limit = chars
	c.def.limit = chars
	c.def.hasLimit = true
	return c
}

// Lines wraps the text by words up to n lines (2..=4), then an ellipsis; hovering, tapping, or focusing shows the
// full text. For values that must be read in the table, such as the content of a bank transfer. Without it a column
// keeps to one line; the cards of a phone show the whole text.
func (c *TextColumn) Lines(n int) *TextColumn {
	c.lines = n
	c.def.lines = n
	c.def.hasLines = true
	return c
}

// MinWidth keeps the text at least pixels wide (80..=600) in a table, without the image before it; the second line of
// Description gets the same room. For a column whose second line is longer than the text above it, such as an email
// address under a name. The cards of a phone ignore it.
func (c *TextColumn) MinWidth(pixels int) *TextColumn {
	c.minWidth = pixels
	c.def.minWidth = pixels
	c.def.hasMinWidth = true
	return c
}

// Relationship displays the title field of the related record instead of the foreign key:
// NewTextColumn(&p.CategoryID).Relationship(func(c *Category) *string { return &c.Name }).
// The related model must have a resource in the panel.
func (c *TextColumn) Relationship[R any, V any](title func(target *R) *V) *TextColumn {
	c.def.relation = belongsTo(title)
	return c
}

// BelongsTo displays the title field of the related belongs_to record instead of the foreign key,
// and enables scoped sorting and accent-insensitive searching when combined with .Sortable() / .Searchable():
// NewTextColumn(&o.CustomerID).Label("Khách hàng").BelongsTo(func(c *Customer) *string { return &c.Name }).Sortable().Searchable().
func (c *TextColumn) BelongsTo[R any, V any](title func(target *R) *V) *TextColumn {
	return c.Relationship(title)
}

// BelongsTo configures col to display, sort, and search the title field of the related belongs_to record:
// tinoleaf.BelongsTo(tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách hàng"), func(c *Customer) *string { return &c.Name }).
func BelongsTo[R any, V any](col *TextColumn, title func(target *R) *V) *TextColumn {
	if col == nil {
		panic("tinoleaf: BelongsTo requires a non-nil *TextColumn")
	}
	return col.BelongsTo(title)
}

// URL links each cell to a safe relative URL built from the row's record (emitted in Row._urls).
// Returning "" omits the link for that row. Unsafe URLs are dropped with a warning.
// CSV exports continue to output plain cell text only.
func (c *TextColumn) URL[M any](fn func(*M) string) *TextColumn {
	c.def.url = makeRecordURL(fn)
	return c
}

// Download marks the cell link as a file download (link: "download", rendering <a href download>).
// Requires URL(..) to be set on the same column.
func (c *TextColumn) Download() *TextColumn {
	c.def.download = true
	c.def.external = linkSameSite
	return c
}

// ExternalURL lets URL(..) open another site: each cell becomes a link in a new tab, marked as leaving the panel.
// Only complete https:// addresses pass; anything else (http://, javascript:, an address with a user name or
// password, a broken one) stays plain text and is logged once per request. It replaces Download().
func (c *TextColumn) ExternalURL() *TextColumn {
	c.def.download = false
	c.def.external = linkExternal
	return c
}

// ExternalURLWithHTTP is ExternalURL, and plain http:// addresses pass too.
func (c *TextColumn) ExternalURLWithHTTP() *TextColumn {
	c.def.download = false
	c.def.external = linkExternalWithHTTP
	return c
}

// Editable enables inline cell editing via a controlled popover backed by
// PATCH {path}/_records/{resource}/{key}/_cell, inheriting validation rules, DisabledWhen, and
// VisibleWhen from the matching field in Resource.Form.
func (c *TextColumn) Editable() *TextColumn {
	c.def.editable = true
	return c
}

// Mask masks cell values on the server across _rows, table widgets, custom page tables, relation tables,
// global search, and default CSV exports, keeping keepStart leading and keepEnd trailing characters.
func (c *TextColumn) Mask(keepStart, keepEnd int) *TextColumn {
	c.def.mask = maskSpec{kind: maskCustom, keepStart: max(keepStart, 0), keepEnd: max(keepEnd, 0)}
	return c
}

// MaskVNID masks 12-digit Vietnamese citizen IDs on the server (********1234), keeping only the last 4 characters.
func (c *TextColumn) MaskVNID() *TextColumn {
	c.def.mask = maskSpec{kind: maskVNID}
	return c
}

// MaskVNPhone masks Vietnamese phone numbers on the server (090***4567 or +8490***4567).
func (c *TextColumn) MaskVNPhone() *TextColumn {
	c.def.mask = maskSpec{kind: maskVNPhone}
	return c
}
