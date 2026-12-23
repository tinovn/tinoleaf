package tinoleaf

import (
	"context"
	"fmt"
	"log/slog"
	"reflect"

	"github.com/tinovn/tinoleaf/go/schema"
)

// Infolist declares the read-only record view page of a resource: sections of entries in one to three columns.
// Build it with NewInfolist in the resource's Infolist function.
type Infolist struct {
	columns  int
	sections []*InfolistSection
}

// NewInfolist returns an empty infolist in one column.
func NewInfolist() *Infolist { return &Infolist{} }

// Columns lays the infolist out in 1 (the default), 2 or 3 columns; Aside sections go to the narrow side column.
func (il *Infolist) Columns(n int) *Infolist { il.columns = n; return il }

// Section adds a section, shown in the order added.
func (il *Infolist) Section(s *InfolistSection) *Infolist {
	il.sections = append(il.sections, s)
	return il
}

// Entry adds an entry to the last section when it is untitled, not aside and has no custom column count,
// otherwise to a new untitled section.
func (il *Infolist) Entry(e Entry) *Infolist {
	if n := len(il.sections); n > 0 && il.sections[n-1].title == "" && !il.sections[n-1].aside && il.sections[n-1].columns == 0 {
		il.sections[n-1].entries = append(il.sections[n-1].entries, e)
		return il
	}
	il.sections = append(il.sections, &InfolistSection{entries: []Entry{e}})
	return il
}

// IsEmpty reports whether the infolist declares no entries.
func (il *Infolist) IsEmpty() bool {
	if il == nil {
		return true
	}
	for _, s := range il.sections {
		if len(s.entries) > 0 {
			return false
		}
	}
	return true
}

// InfolistSection is a group of read-only entries with an optional title.
type InfolistSection struct {
	title       string
	description string
	aside       bool
	columns     int
	entries     []Entry
}

// NewInfolistSection returns a section with a title ("" for none).
func NewInfolistSection(title string) *InfolistSection { return &InfolistSection{title: title} }

// Description adds a line under the section title.
func (s *InfolistSection) Description(text string) *InfolistSection { s.description = text; return s }

// Aside draws the section in the narrow side column of the view page.
func (s *InfolistSection) Aside() *InfolistSection { s.aside = true; return s }

// Columns lays out entries inside this section in 1, 2 or 3 columns.
func (s *InfolistSection) Columns(n int) *InfolistSection { s.columns = n; return s }

// Entry adds an entry, shown in the order added.
func (s *InfolistSection) Entry(e Entry) *InfolistSection {
	s.entries = append(s.entries, e)
	return s
}

// infolistSchema returns the resource's schema v1 Infolist, or nil when none is declared.
func (m *resourceMeta) infolistSchema() *schema.Infolist {
	if m.infolist == nil || len(m.infolist.entries) == 0 {
		return nil
	}
	out := m.infolist.schema
	return &out
}

// viewPage builds a schema v1 Page with kind "view" for one record and its compiled infolist.
func (p *Panel[U]) viewPage(
	nav []schema.NavGroup,
	m *resourceMeta,
	key, title string,
	can schema.Can,
	infolist schema.Infolist,
	actions []schema.CustomAction,
) schema.Page {
	il := infolist
	return schema.Page{
		Schema:     SchemaVersion,
		Panel:      p.info(),
		Navigation: nav,
		Page: schema.PageMeta{
			Kind:      schema.PageKindView,
			Title:     title,
			Resource:  m.schemaMeta(),
			RecordKey: key,
			Can:       can,
		},
		Infolist: &il,
		Actions:  actions,
	}
}

// projectInfolistData projects one model value into only the declared infolist entries, resolving
// belongs_to titles from related (keyed by entry name -> foreign-key text -> title scalar).
func projectInfolistData(
	v reflect.Value,
	entries []compiledEntry,
	related map[string]map[string]schema.Scalar,
) map[string]schema.Scalar {
	data := make(map[string]schema.Scalar, len(entries))
	for _, entry := range entries {
		if entry.jsonEntry {
			data[entry.name] = formatJSONFieldForRead(v.FieldByIndex(entry.source.Index))
			continue
		}
		value := cell(v.FieldByIndex(entry.source.Index))
		if entry.relation != nil {
			if value.IsNull() {
				data[entry.name] = schema.Null()
				continue
			}
			title, ok := related[entry.name][scalarText(value)]
			if !ok {
				title = schema.Null()
			}
			data[entry.name] = title
			continue
		}
		data[entry.name] = value
	}
	return data
}

// projectInfolistRecord projects one record of the resource into a schema.InfolistRecord containing only the
// declared infolist entries. Relationship titles are read through the target resource's CanViewAny and Query.
func (c *compiledResource[M, U]) projectInfolistRecord(
	ctx context.Context,
	p *Panel[U],
	user *U,
	record *M,
	can schema.RowCan,
) (schema.InfolistRecord, error) {
	v := reflect.ValueOf(record).Elem()
	key := keyText(v.FieldByIndex(c.m.model.Key.Index))
	if c.m.infolist == nil {
		return schema.InfolistRecord{Key: key, Data: map[string]schema.Scalar{}, Can: can}, nil
	}
	related := make(map[string]map[string]schema.Scalar)
	for _, entry := range c.m.infolist.entries {
		if entry.relation == nil {
			continue
		}
		fk := cell(v.FieldByIndex(entry.source.Index))
		if fk.IsNull() {
			continue
		}
		titles, err := p.relatedTitles(ctx, user, entry.relation, []string{scalarText(fk)})
		if err != nil {
			return schema.InfolistRecord{}, err
		}
		related[entry.name] = titles
	}
	data := projectInfolistData(v, c.m.infolist.entries, related)
	var urls map[string]string
	var warned map[string]bool
	for _, entry := range c.m.infolist.entries {
		if entry.url == nil {
			continue
		}
		rawURL := entry.url.eval(record)
		if rawURL == "" {
			continue
		}
		if entry.external.allows(rawURL) {
			if urls == nil {
				urls = map[string]string{}
			}
			urls[entry.name] = rawURL
		} else if !warned[entry.name] {
			if warned == nil {
				warned = map[string]bool{}
			}
			warned[entry.name] = true
			if entry.external != linkSameSite {
				// An address of another site may hold a password: it stays out of the log.
				slog.WarnContext(ctx, "tinoleaf: ignored unsafe entry URL", "resource", c.m.slug, "entry", entry.name, "rule", entry.external.rule())
			} else {
				slog.WarnContext(ctx, "tinoleaf: ignored unsafe entry URL", "resource", c.m.slug, "entry", entry.name, "url", rawURL, "rule", entry.external.rule())
			}
		}
	}
	out := schema.InfolistRecord{Key: key, Data: data, URLs: urls, Can: can}
	if c.m.table != nil && c.m.table.schema.QuickView {
		out.Can.View = true
		if len(c.m.table.customRowActions) > 0 {
			out.Can.Actions = make(map[string]bool, len(c.m.table.customRowActions))
			warnedActionURL := map[string]bool{}
			for _, action := range c.m.table.customRowActions {
				ok := false
				if !out.Can.Trashed {
					var err error
					ok, err = c.canRunRecordAction(ctx, user, action, record)
					if err != nil {
						return schema.InfolistRecord{}, err
					}
					if ok && action.isLink() {
						rawURL := action.url.eval(record)
						if rawURL == "" {
							ok = false
						} else if !isSafeRelativeURL(rawURL) {
							ok = false
							if !warnedActionURL[action.name] {
								warnedActionURL[action.name] = true
								slog.WarnContext(ctx, "tinoleaf: ignored unsafe action URL", "resource", c.m.slug, "action", action.name, "url", rawURL)
							}
						}
					}
				}
				out.Can.Actions[action.name] = ok
			}
		}
		out.Title = c.infolistTitle(data, key)
		if !out.Can.Trashed {
			actions, err := c.pageActionsFor(ctx, user, record)
			if err != nil {
				return schema.InfolistRecord{}, err
			}
			out.Actions = actions
		}
	}
	return out, nil
}

// infolistTitle resolves the quick-view display title exclusively from the projected infolist data
// (never reading columns omitted from Resource.Infolist), falling back to "{label} {key}".
func (c *compiledResource[M, U]) infolistTitle(data map[string]schema.Scalar, key string) string {
	if c.m.table != nil && c.m.infolist != nil {
		cols := c.m.table.columns
		for len(cols) > 0 {
			if _, image := cols[0].node.(schema.ImageColumn); !image {
				break
			}
			cols = cols[1:]
		}
		if len(cols) > 0 && cols[0].relation == nil {
			if _, isText := cols[0].node.(schema.TextColumn); isText {
				for _, entry := range c.m.infolist.entries {
					if entry.relation == nil && entry.source.Name == cols[0].source.Name {
						if val, ok := data[entry.name]; ok && !val.IsNull() {
							if s := scalarText(val); s != "" {
								return s
							}
						}
						break
					}
				}
			}
		}
	}
	return fmt.Sprintf("%s %s", c.def.Label, key)
}
