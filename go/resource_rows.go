package tinoleaf

import (
	"context"
	"log/slog"
	"reflect"
	"slices"
	"strconv"
	"unicode/utf8"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// maxQueryChars is the longest search text, in characters (every searched column is folded in SQL).
const maxQueryChars = 100

// pageSize is the requested page size when it is 10, 25, 50 or 100, else the table's, else 25.
func pageSize(requested string, table int) int {
	switch n, _ := strconv.Atoi(requested); n {
	case 10, 25, 50, 100:
		return n
	}
	if table != 0 {
		return table
	}
	return 25
}

// rows answers GET {path}/_rows/{resource} (schema/v1/http-contract.md §5): CanViewAny, then the request's
// search, filters, sort and page over Query(user), each row with what the user may do with it.
func (c *compiledResource[M, U]) rows(r *web.Request, p *Panel[U], user *U) *web.Response {
	if ok, err := c.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	return c.rowsIn(r, p, user, c.m.table, nil)
}

// rowsIn answers a page of the rows of table, narrowed by narrow when given (a relation's children).
func (c *compiledResource[M, U]) rowsIn(r *web.Request, p *Panel[U], user *U, table *compiledTable, narrow func(*model.Builder[M]) *model.Builder[M]) *web.Response {
	builder, err := c.listQuery(r, p, user, table, narrow)
	if err != nil {
		return web.Fail(err)
	}
	page, err := builder.Paginate(r, r.Page(pageSize(r.URL.Query().Get("per_page"), table.schema.PerPage)))
	if err != nil {
		return web.Fail(err)
	}
	projected, err := c.project(r, p, user, table.columns, page.Items())
	if err != nil {
		return web.Fail(err)
	}
	i := 0
	return web.JSON(page.Map(func(M) schema.Row { i++; return projected[i-1] }))
}

// listQuery is Query(user) narrowed by the request's trash state, search and filters on table, in the
// order it asks for: what _rows pages through and _export writes out.
func (c *compiledResource[M, U]) listQuery(r *web.Request, p *Panel[U], user *U, table *compiledTable, narrow func(*model.Builder[M]) *model.Builder[M]) (*model.Builder[M], error) {
	params := r.URL.Query()
	qualified := func(col column) string { return c.m.model.Table + "." + col.Name }
	var invalid validation.Errors
	// Soft deletes: blank or "without" hides the trash, "with" shows it too, "only" shows only it.
	var builder *model.Builder[M]
	switch trashed := params.Get("trashed"); {
	case trashed == "" || trashed == "without":
		builder = c.query(r, user, scopeLive)
	case trashed == "with" && c.m.softDelete != nil:
		builder = c.query(r, user, scopeAny)
	case trashed == "only" && c.m.softDelete != nil:
		builder = c.query(r, user, scopeTrash)
	default:
		invalid.Add("trashed", textUnknownTrashed.in(p.locale))
		builder = c.query(r, user, scopeLive)
	}
	if narrow != nil {
		builder = narrow(builder)
	}

	q := params.Get("q")
	if utf8.RuneCountInString(q) > maxQueryChars {
		invalid.Add("q", textSearchTooLong.in(p.locale))
	} else {
		var searchable []string
		for _, col := range table.columns {
			if col.searchable && col.relation == nil {
				searchable = append(searchable, col.source.Name)
			}
		}
		var err error
		if builder, err = search(r, builder, c.m.model.Table, searchable, q); err != nil {
			return nil, err
		}
	}

	for name, values := range filterParams(params) {
		raw := values[len(values)-1]
		if raw == "" {
			continue
		}
		var value any
		ok := false
		for _, f := range table.filters {
			if f.name == name {
				value, ok = parseValue(f.source.Type, raw)
				if ok {
					builder = builder.Where(qualified(f.source), "=", value)
				}
				break
			}
		}
		if !ok {
			invalid.Add("filter."+name, textUnknownFilter.in(p.locale))
		}
	}

	direction := db.Asc
	switch params.Get("dir") {
	case "", "asc":
	case "desc":
		direction = db.Desc
	default:
		invalid.Add("dir", textUnknownDirection.in(p.locale))
	}
	sort := c.m.model.Key
	if name := params.Get("sort"); name != "" {
		found := false
		for _, col := range table.columns {
			if col.sortable && col.relation == nil && col.name == name {
				sort, found = col.source, true
				break
			}
		}
		if !found {
			invalid.Add("sort", textUnknownSort.in(p.locale))
		}
	} else if table.reorder != nil {
		sort, direction = *table.reorder, db.Asc
	} else if table.sort != nil {
		sort, direction = *table.sort, db.Asc
		if table.sortDesc {
			direction = db.Desc
		}
	} else {
		direction = db.Desc
	}
	if len(invalid) > 0 {
		return nil, &web.InputError{Fields: invalid}
	}
	builder = builder.OrderByDirection(qualified(sort), direction)
	if sort.Name != c.m.model.Key.Name {
		builder = builder.OrderByDirection(qualified(c.m.model.Key), direction)
	}
	return builder, nil
}

// filterParams returns the filter[name] parameters by name.
func filterParams(params map[string][]string) map[string][]string {
	out := map[string][]string{}
	for key, values := range params {
		if len(key) > len("filter[]") && key[:len("filter[")] == "filter[" && key[len(key)-1] == ']' && len(values) > 0 {
			out[key[len("filter["):len(key)-1]] = values
		}
	}
	return out
}

// project turns records into rows: the key, what the user may do with each, and the declared columns
// (and descriptions). Titles through a relationship are read through the target resource (its
// CanViewAny and Query(user), one query per relationship column); without permission the cell is empty.
func (c *compiledResource[M, U]) project(ctx context.Context, p *Panel[U], user *U, columns []compiledColumn, records []M) ([]schema.Row, error) {
	rows := make([]schema.Row, len(records))
	// _can.view only when the table offers the view action: asked of the policy for each row.
	hasView := slices.Contains(c.m.table.schema.Actions, schema.RowAction{Type: schema.RowActionView})
	warnedActionURL := map[string]bool{}
	for i := range records {
		record := &records[i]
		can, err := c.rowCan(ctx, user, record)
		if err != nil {
			return nil, err
		}
		if hasView {
			if can.View, err = allowed(ctx, user, c.def.CanView(record)); err != nil {
				return nil, err
			}
		}
		var actionURLs map[string]string
		// _can.actions: each custom row action, by its CanRun; none on a record in the trash.
		// For link actions, evaluate the URL only after CanRun returns true, and drop empty/unsafe URLs.
		for _, action := range c.m.table.customRowActions {
			ok, err := false, error(nil)
			if !can.Trashed {
				ok, err = c.canRunRecordAction(ctx, user, action, record)
			}
			if err != nil {
				return nil, err
			}
			if ok && action.isLink() {
				rawURL := action.url.eval(record)
				if rawURL == "" {
					ok = false
				} else if isSafeRelativeURL(rawURL) {
					if actionURLs == nil {
						actionURLs = map[string]string{}
					}
					actionURLs[action.name] = rawURL
				} else {
					ok = false
					if !warnedActionURL[action.name] {
						warnedActionURL[action.name] = true
						slog.WarnContext(ctx, "tinoleaf: ignored unsafe action URL", "resource", c.m.slug, "action", action.name, "url", rawURL)
					}
				}
			}
			if can.Actions == nil {
				can.Actions = map[string]bool{}
			}
			can.Actions[action.name] = ok
		}
		rows[i] = schema.Row{
			Key:        keyText(reflect.ValueOf(record).Elem().FieldByIndex(c.m.model.Key.Index)),
			Can:        can,
			ActionURLs: actionURLs,
			Values:     map[string]schema.Scalar{},
		}
	}
	for _, col := range columns {
		var titles map[string]schema.Scalar
		if col.relation != nil {
			var keys []string
			for i := range records {
				if v := cell(reflect.ValueOf(&records[i]).Elem().FieldByIndex(col.source.Index)); !v.IsNull() {
					keys = append(keys, scalarText(v))
				}
			}
			var err error
			if titles, err = p.relatedTitles(ctx, user, col.relation, keys); err != nil {
				return nil, err
			}
		}
		_, image := col.node.(schema.ImageColumn)
		warnedURL := false
		for i := range records {
			v := reflect.ValueOf(&records[i]).Elem()
			if image {
				// An image cell holds the first stored path; the thumbnail comes through _files.
				paths := storedPaths(fieldValue(v.FieldByIndex(col.source.Index)))
				rows[i].Values[col.name] = schema.Null()
				if len(paths) > 0 {
					rows[i].Values[col.name] = schema.String(paths[0])
					if rows[i].Media == nil {
						rows[i].Media = map[string]string{}
					}
					rows[i].Media[col.name] = fileURL(p.path, c.m.slug, rows[i].Key, col.name, 0)
				}
				continue
			}
			value := cell(v.FieldByIndex(col.source.Index))
			if col.relation != nil {
				title, ok := titles[scalarText(value)]
				if !ok {
					title = schema.Null()
				}
				value = title
			}
			rows[i].Values[col.name] = value
			if col.desc != nil {
				rows[i].Values[col.desc.Name] = cell(v.FieldByIndex(col.desc.Index))
			}
			if col.url != nil {
				if rawURL := col.url.eval(&records[i]); rawURL != "" {
					if isSafeRelativeURL(rawURL) {
						if rows[i].URLs == nil {
							rows[i].URLs = map[string]string{}
						}
						rows[i].URLs[col.name] = rawURL
					} else if !warnedURL {
						warnedURL = true
						slog.WarnContext(ctx, "tinoleaf: ignored unsafe column URL", "resource", c.m.slug, "column", col.name, "url", rawURL)
					}
				}
			}
		}
	}
	return rows, nil
}

// scalarText is the text of a key value (a JSON string or number) for looking it up.
func scalarText(v schema.Scalar) string {
	raw := string(v.Raw())
	if n := len(raw); n >= 2 && raw[0] == '"' {
		s, err := strconv.Unquote(raw)
		if err == nil {
			return s
		}
	}
	return raw
}

// relatedTitles reads the titles of records of a relationship's target, through the target resource:
// nothing without its CanViewAny, and only records in its Query(user).
func (p *Panel[U]) relatedTitles(ctx context.Context, user *U, rel *compiledRelation, keys []string) (map[string]schema.Scalar, error) {
	target := p.resourceOf(rel.target.Type)
	if target == nil || len(keys) == 0 {
		return nil, nil
	}
	if ok, err := target.canViewAny(ctx, user); err != nil || !ok {
		return nil, err
	}
	return target.titles(ctx, user, rel.title, keys)
}

func (p *Panel[U]) resourceOf(t reflect.Type) resourceRuntime[U] {
	for _, res := range p.runtime {
		if res.meta().model.Type == t {
			return res
		}
	}
	return nil
}

// titles reads title of the records with keys, through Query(user) outside the trash; malformed keys are
// skipped.
func (c *compiledResource[M, U]) titles(ctx context.Context, user *U, title column, keys []string) (map[string]schema.Scalar, error) {
	var parsed []any
	for _, k := range keys {
		if v, ok := parseKey(c.m.model.Key.Type, k); ok {
			parsed = append(parsed, v)
		}
	}
	out := map[string]schema.Scalar{}
	if len(parsed) == 0 {
		return out, nil
	}
	records, err := c.query(ctx, user, scopeLive).WhereIn(c.m.model.Table+"."+c.m.model.Key.Name, parsed).Get(ctx)
	if err != nil {
		return nil, err
	}
	for i := range records {
		v := reflect.ValueOf(&records[i]).Elem()
		out[keyText(v.FieldByIndex(c.m.model.Key.Index))] = cell(v.FieldByIndex(title.Index))
	}
	return out, nil
}
