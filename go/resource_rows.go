package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"log/slog"
	"math"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/pagination"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/fold"
	"github.com/tinovn/tinoleaf/go/internal/commands"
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
	return c.rowsInInner(r, p, user, c.m.table, nil, true, false)
}

// rowsIn answers a page of the rows of table, narrowed by narrow when given (a relation's children).
func (c *compiledResource[M, U]) rowsIn(r *web.Request, p *Panel[U], user *U, table *compiledTable, narrow func(*model.Builder[M]) *model.Builder[M]) *web.Response {
	return c.rowsInInner(r, p, user, table, narrow, false, false)
}

func (c *compiledResource[M, U]) rowsInRelation(r *web.Request, p *Panel[U], user *U, table *compiledTable, narrow func(*model.Builder[M]) *model.Builder[M], hasEditForm bool) *web.Response {
	return c.rowsInInner(r, p, user, table, narrow, false, hasEditForm)
}

func (c *compiledResource[M, U]) rowsInInner(r *web.Request, p *Panel[U], user *U, table *compiledTable, narrow func(*model.Builder[M]) *model.Builder[M], includeEditable bool, emitVersionOnUpdate bool) *web.Response {
	builder, err := c.listQuery(r, p, user, table, narrow)
	if err != nil {
		return web.Fail(err)
	}
	page, err := builder.Paginate(r, r.Page(pageSize(r.URL.Query().Get("per_page"), table.schema.PerPage)))
	if err != nil {
		return web.Fail(err)
	}
	var summaries map[string]schema.ColumnSummaryValue
	if page.Total() > 0 {
		summaries, err = c.computeSummaries(r, builder, table.columns)
		if err != nil {
			return web.Fail(err)
		}
	}
	var editableForm *compiledForm
	if includeEditable && c.m.updates {
		editableForm = c.m.form
	}
	projected, err := c.projectInner(r, p, user, table.columns, editableForm, emitVersionOnUpdate, table.schema.QuickView, page.Items(), true)
	if err != nil {
		return web.Fail(err)
	}
	i := 0
	mapped := page.Map(func(M) schema.Row { i++; return projected[i-1] })
	return rowsJSONResponse(mapped, summaries)
}

func rowsJSONResponse(mapped *pagination.Paginator[schema.Row], summaries map[string]schema.ColumnSummaryValue) *web.Response {
	if len(summaries) == 0 {
		return web.JSON(mapped)
	}
	raw, err := json.Marshal(mapped)
	if err != nil {
		return web.Fail(err)
	}
	var out schema.Rows
	if err := json.Unmarshal(raw, &out); err != nil {
		return web.Fail(err)
	}
	out.Summaries = summaries
	return web.JSON(out)
}

type summaryCell struct {
	val *float64
}

func (s *summaryCell) Scan(src any) error {
	if src == nil {
		s.val = nil
		return nil
	}
	var f float64
	switch v := src.(type) {
	case float64:
		f = v
	case float32:
		f = float64(v)
	case int64:
		f = float64(v)
	case int32:
		f = float64(v)
	case int:
		f = float64(v)
	case uint64:
		f = float64(v)
	case []byte:
		parsed, err := strconv.ParseFloat(strings.TrimSpace(string(v)), 64)
		if err != nil {
			return fmt.Errorf("summaryCell: parse %q: %w", string(v), err)
		}
		f = parsed
	case string:
		parsed, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
		if err != nil {
			return fmt.Errorf("summaryCell: parse %q: %w", v, err)
		}
		f = parsed
	default:
		return fmt.Errorf("summaryCell: unsupported type %T", src)
	}
	if math.IsNaN(f) || math.IsInf(f, 0) {
		s.val = nil
		return nil
	}
	if f == 0 {
		f = 0 // normalize -0.0
	}
	s.val = &f
	return nil
}

// computeSummaries runs a single bound aggregate SQL query over builder (before pagination, unordered)
// for all server-declared, non-sensitive summary columns on table.
func (c *compiledResource[M, U]) computeSummaries(ctx context.Context, builder *model.Builder[M], cols []compiledColumn) (map[string]schema.ColumnSummaryValue, error) {
	type summarySlot struct {
		colName string
		source  string
		kind    schema.SummaryKind
	}
	isUserModel := c.m.model.Type == c.m.userType
	keyName := c.m.model.Key.Name

	var slots []summarySlot
	selectCols := []string{keyName}
	seenCols := map[string]bool{keyName: true}

	for _, col := range cols {
		summaries := columnSummaries(col)
		if len(summaries) == 0 {
			continue
		}
		switch col.node.(type) {
		case schema.NumberColumn, schema.MoneyColumn:
		default:
			continue
		}
		if col.relation != nil || !plainIdentifier(col.source.Name) {
			continue
		}
		if col.source.Name == keyName || strings.HasSuffix(col.source.Name, "_id") {
			continue
		}
		sf := c.m.model.Type.FieldByIndex(col.source.Index)
		if sf.Tag.Get("json") == "-" || !isNumericModelFieldType(sf.Type) {
			continue
		}
		if commands.SensitiveReason(col.source.Name, false, col.source.Name == keyName, isUserModel) != commands.ReasonNone {
			continue
		}
		if !seenCols[col.source.Name] {
			seenCols[col.source.Name] = true
			selectCols = append(selectCols, col.source.Name)
		}
		for _, kind := range summaries {
			switch kind {
			case schema.SummarySum, schema.SummaryAvg, schema.SummaryMin, schema.SummaryMax:
				slots = append(slots, summarySlot{colName: col.name, source: col.source.Name, kind: kind})
			}
		}
	}

	if len(slots) == 0 {
		return nil, nil
	}

	dialect := db.From(ctx).Dialect()
	exprs := make([]string, len(slots))
	structFields := make([]reflect.StructField, len(slots))
	summaryCellType := reflect.TypeFor[summaryCell]()

	for i, slot := range slots {
		alias := "s" + strconv.Itoa(i)
		quotedCol := quoteColumn(dialect, "_tl_sum", slot.source)
		quotedAlias := `"` + alias + `"`
		if dialect == db.MySQL || dialect == db.MariaDB {
			quotedAlias = "`" + alias + "`"
		}
		var fn string
		switch slot.kind {
		case schema.SummarySum:
			fn = "SUM(" + quotedCol + ")"
		case schema.SummaryAvg:
			fn = "AVG(" + quotedCol + ")"
		case schema.SummaryMin:
			fn = "MIN(" + quotedCol + ")"
		case schema.SummaryMax:
			fn = "MAX(" + quotedCol + ")"
		}
		exprs[i] = fn + " AS " + quotedAlias
		structFields[i] = reflect.StructField{
			Name: "S" + strconv.Itoa(i),
			Type: summaryCellType,
			Tag:  reflect.StructTag(`db:"` + alias + `"`),
		}
	}

	sub := builder.Reorder().Select(selectCols...)
	aggQuery := db.TableSub(sub, "_tl_sum").SelectRaw(strings.Join(exprs, ", "))

	rowStructPtr := reflect.New(reflect.StructOf(structFields))
	if err := aggQuery.FirstInto(ctx, rowStructPtr.Interface()); err != nil {
		if db.IsNotFound(err) {
			return nil, nil
		}
		return nil, err
	}

	rowElem := rowStructPtr.Elem()
	out := make(map[string]schema.ColumnSummaryValue)
	for i, slot := range slots {
		cell := rowElem.Field(i).Interface().(summaryCell)
		if cell.val == nil {
			continue
		}
		v := *cell.val
		cur := out[slot.colName]
		switch slot.kind {
		case schema.SummarySum:
			cur.Sum = &v
		case schema.SummaryAvg:
			cur.Avg = &v
		case schema.SummaryMin:
			cur.Min = &v
		case schema.SummaryMax:
			cur.Max = &v
		}
		out[slot.colName] = cur
	}
	for k, v := range out {
		if v.IsEmpty() {
			delete(out, k)
		}
	}
	if len(out) == 0 {
		return nil, nil
	}
	return out, nil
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

	if tabSlug := params.Get("tab"); tabSlug != "" {
		idx := slices.IndexFunc(table.tabs, func(t compiledTableTab) bool {
			return t.schema.Slug == tabSlug
		})
		if idx < 0 {
			invalid.Add("tab", textUnknownTab.in(p.locale))
		} else {
			builder = applyTableTab[M, U](table.tabs[idx], builder, user)
		}
	} else if table.schema.DefaultTab != "" {
		idx := slices.IndexFunc(table.tabs, func(t compiledTableTab) bool {
			return t.schema.Slug == table.schema.DefaultTab
		})
		if idx >= 0 && !table.tabs[idx].schema.IsAll {
			builder = applyTableTab[M, U](table.tabs[idx], builder, user)
		}
	}

	q := params.Get("q")
	trimmedQ := strings.TrimSpace(q)
	if utf8.RuneCountInString(q) > maxQueryChars {
		invalid.Add("q", textSearchTooLong.in(p.locale))
	} else if trimmedQ != "" {
		dialect := db.From(r).Dialect()
		pattern := fold.Contains(fold.Fold(trimmedQ))
		var plainExprs []string
		for _, col := range table.columns {
			if col.searchable && col.relation == nil {
				expr, err := searchedColumn(dialect, c.m.model.Table, col.source.Name)
				if err != nil {
					return nil, err
				}
				plainExprs = append(plainExprs, expr)
			}
		}
		type relSub struct {
			fk  string
			sub *db.Query
		}
		var relSubs []relSub
		for _, col := range table.columns {
			if !col.searchable || col.relation == nil {
				continue
			}
			target := p.resourceOf(col.relation.target.Type)
			if target == nil {
				continue
			}
			ok, err := target.canViewAny(r, user)
			if err != nil {
				return nil, err
			}
			if !ok {
				continue
			}
			sub, err := target.scopedSearchIDs(r, user, col.relation.title, trimmedQ)
			if err != nil {
				return nil, err
			}
			if sub != nil {
				relSubs = append(relSubs, relSub{fk: qualified(col.source), sub: sub})
			}
		}
		if len(plainExprs) > 0 || len(relSubs) > 0 {
			builder = builder.WhereGroup(func(g *model.Builder[M]) *model.Builder[M] {
				first := true
				for _, expr := range plainExprs {
					if first {
						g = g.WhereRaw(expr, pattern)
						first = false
					} else {
						g = g.OrWhereRaw(expr, pattern)
					}
				}
				for _, rs := range relSubs {
					fk, sub := rs.fk, rs.sub
					if first {
						g = g.WhereIn(fk, sub)
						first = false
					} else {
						g = g.OrWhereGroup(func(sg *model.Builder[M]) *model.Builder[M] {
							return sg.WhereIn(fk, sub)
						})
					}
				}
				return g
			})
		}
	}

	loc, locOK := loadPanelLocation(p.timezone)

	for name, values := range filterParams(params) {
		raw := values[len(values)-1]
		if raw == "" {
			continue
		}
		ok := false
		for _, f := range table.filters {
			if f.name == name {
				if locOK {
					builder, ok = evaluateTableFilter(builder, f, qualified(f.source), loc, raw)
				}
				break
			}
		}
		if !ok {
			invalid.Add("filter."+name, textUnknownFilter.in(p.locale))
		}
	}

	if rulesValues, hasRules := params["rules"]; hasRules {
		if !locOK {
			invalid.Add("rules", textInvalidFilterRules.in(p.locale))
		} else {
			nextBuilder, ok, err := evaluateFilterRules(r, p, user, c.m.model.Table, table, rulesValues, loc, builder)
			if err != nil {
				return nil, err
			}
			if !ok {
				invalid.Add("rules", textInvalidFilterRules.in(p.locale))
			} else {
				builder = nextBuilder
			}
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

	defaultSort := func() (column, db.Direction, *compiledColumn, error) {
		if table.reorder != nil {
			return *table.reorder, db.Asc, nil, nil
		}
		if table.sort != nil {
			defDir := db.Asc
			if table.sortDesc {
				defDir = db.Desc
			}
			for i := range table.columns {
				col := &table.columns[i]
				if col.sortable && col.relation != nil && col.source.Name == table.sort.Name {
					target := p.resourceOf(col.relation.target.Type)
					if target != nil {
						ok, err := target.canViewAny(r, user)
						if err != nil {
							return column{}, db.Desc, nil, err
						}
						if ok {
							return column{}, defDir, col, nil
						}
					}
					return c.m.model.Key, db.Desc, nil, nil
				}
			}
			return *table.sort, defDir, nil, nil
		}
		return c.m.model.Key, db.Desc, nil, nil
	}

	var sort column
	var relSortCol *compiledColumn
	if name := params.Get("sort"); name != "" {
		var matched *compiledColumn
		for i := range table.columns {
			col := &table.columns[i]
			if col.sortable && col.name == name {
				matched = col
				break
			}
		}
		if matched == nil {
			for i := range table.columns {
				col := &table.columns[i]
				if col.sortable && col.relation != nil && col.source.Name == name {
					matched = col
					break
				}
			}
		}
		if matched == nil {
			invalid.Add("sort", textUnknownSort.in(p.locale))
		} else if matched.relation == nil {
			sort = matched.source
		} else {
			target := p.resourceOf(matched.relation.target.Type)
			allowed := false
			if target != nil {
				var err error
				allowed, err = target.canViewAny(r, user)
				if err != nil {
					return nil, err
				}
			}
			if allowed {
				relSortCol = matched
			} else {
				var err error
				if sort, direction, relSortCol, err = defaultSort(); err != nil {
					return nil, err
				}
			}
		}
	} else {
		var err error
		if sort, direction, relSortCol, err = defaultSort(); err != nil {
			return nil, err
		}
	}
	if len(invalid) > 0 {
		return nil, &web.InputError{Fields: invalid}
	}
	if relSortCol != nil {
		target := p.resourceOf(relSortCol.relation.target.Type)
		nullFlag, titleSub := target.scopedSortSubqueries(r, user, relSortCol.relation.title, qualified(relSortCol.source))
		// PostgreSQL puts NULL last in ascending order, the other databases in descending order: no need to look twice.
		if postgres := db.From(r).Dialect() == db.Postgres; postgres == (direction == db.Desc) {
			builder = builder.OrderBySub(nullFlag)
		}
		if direction == db.Desc {
			builder = builder.OrderBySubDesc(titleSub)
		} else {
			builder = builder.OrderBySub(titleSub)
		}
		builder = builder.OrderByDirection(qualified(c.m.model.Key), db.Asc)
	} else if table, key := c.m.model.Table, c.m.model.Key.Name; direction == db.Desc && sort.Name != key &&
		sort.Type.Kind() == reflect.Pointer && db.From(r).Dialect() == db.Postgres &&
		plainIdentifier(table) && plainIdentifier(sort.Name) && plainIdentifier(key) {
		// PostgreSQL counts NULL as the largest value: say where it goes, so that empty cells come last as on the
		// other databases. Only for a field that may be NULL, because the order then needs an index of its own.
		builder = builder.OrderByRaw(quoteColumn(db.Postgres, table, sort.Name) + " desc nulls last, " +
			quoteColumn(db.Postgres, table, key) + " desc")
	} else {
		builder = builder.OrderByDirection(qualified(sort), direction)
		if sort.Name != c.m.model.Key.Name {
			builder = builder.OrderByDirection(qualified(c.m.model.Key), direction)
		}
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
	return c.projectInner(ctx, p, user, columns, nil, false, false, records, true)
}

func (c *compiledResource[M, U]) projectWithMask(ctx context.Context, p *Panel[U], user *U, columns []compiledColumn, records []M, applyMask bool) ([]schema.Row, error) {
	return c.projectInner(ctx, p, user, columns, nil, false, false, records, applyMask)
}

func maskScalar(v schema.Scalar, mode maskSpec) schema.Scalar {
	if !mode.enabled() || v.IsNull() {
		return v
	}
	raw := v.Raw()
	if len(raw) < 2 || raw[0] != '"' {
		return v
	}
	var s string
	if err := json.Unmarshal(raw, &s); err != nil || s == "" {
		return v
	}
	return schema.String(mode.apply(s))
}

func (c *compiledResource[M, U]) projectInner(ctx context.Context, p *Panel[U], user *U, columns []compiledColumn, editableForm *compiledForm, emitVersionOnUpdate bool, quickView bool, records []M, applyMask bool) ([]schema.Row, error) {
	rows := make([]schema.Row, len(records))
	// _can.view when the table offers the view action or quick-view drawer: asked of the policy for each row.
	hasView := slices.Contains(c.m.table.schema.Actions, schema.RowAction{Type: schema.RowActionView}) || quickView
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
		if editableForm != nil {
			can.EditableColumns = editableColumnsForRow(columns, editableForm, record, can.Update, can.Trashed)
		}
		rows[i] = schema.Row{
			Key:        keyText(reflect.ValueOf(record).Elem().FieldByIndex(c.m.model.Key.Index)),
			Can:        can,
			ActionURLs: actionURLs,
			Values:     map[string]schema.Scalar{},
		}
	}
	var maskBySource map[string]maskSpec
	var maskedRowRaws [][]string
	if applyMask {
		var maskedIndices [][]int
		for _, col := range columns {
			if col.relation == nil && col.mask.enabled() {
				if maskBySource == nil {
					maskBySource = map[string]maskSpec{}
				}
				maskBySource[col.source.Name] = col.mask
				maskedIndices = append(maskedIndices, col.source.Index)
			}
		}
		if len(maskedIndices) > 0 {
			maskedRowRaws = make([][]string, len(records))
			for i := range records {
				v := reflect.ValueOf(&records[i]).Elem()
				for _, idx := range maskedIndices {
					if sc := cell(v.FieldByIndex(idx)); !sc.IsNull() {
						if s := scalarText(sc); s != "" {
							maskedRowRaws[i] = append(maskedRowRaws[i], s)
						}
					}
				}
			}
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
			var rawMaskedVal string
			if applyMask && col.mask.enabled() {
				if !value.IsNull() {
					rawMaskedVal = scalarText(value)
				}
				value = maskScalar(value, col.mask)
			}
			rows[i].Values[col.name] = value
			if col.desc != nil {
				descVal := cell(v.FieldByIndex(col.desc.Index))
				if applyMask && maskBySource != nil {
					if mode, hasMask := maskBySource[col.desc.Name]; hasMask {
						descVal = maskScalar(descVal, mode)
					}
				}
				rows[i].Values[col.desc.Name] = descVal
			}
			if col.url != nil {
				if rawURL := col.url.eval(&records[i]); rawURL != "" {
					leaks := false
					if applyMask {
						if rawMaskedVal != "" && MaskedURLLeaksRaw(rawURL, rawMaskedVal) {
							leaks = true
						}
						if i < len(maskedRowRaws) {
							for _, rowRaw := range maskedRowRaws[i] {
								if MaskedURLLeaksRaw(rawURL, rowRaw) {
									leaks = true
									break
								}
							}
						}
					}
					if !leaks {
						if col.external.allows(rawURL) {
							if rows[i].URLs == nil {
								rows[i].URLs = map[string]string{}
							}
							rows[i].URLs[col.name] = rawURL
						} else if !warnedURL {
							warnedURL = true
							if col.mask.enabled() {
								slog.WarnContext(ctx, "tinoleaf: ignored unsafe column URL on masked column", "resource", c.m.slug, "column", col.name)
							} else if col.external != linkSameSite {
								// An address of another site may hold a password: it stays out of the log.
								slog.WarnContext(ctx, "tinoleaf: ignored unsafe column URL", "resource", c.m.slug, "column", col.name, "rule", col.external.rule())
							} else {
								slog.WarnContext(ctx, "tinoleaf: ignored unsafe column URL", "resource", c.m.slug, "column", col.name, "url", rawURL, "rule", col.external.rule())
							}
						}
					}
				}
			}
		}
	}
	if c.m.conflictCheck && len(records) > 0 {
		var subset []M
		for i := range rows {
			can := rows[i].Can
			hasAction := false
			for _, ok := range can.Actions {
				if ok {
					hasAction = true
					break
				}
			}
			if !can.Trashed && ((emitVersionOnUpdate && can.Update) || len(can.EditableColumns) > 0 || hasAction) {
				subset = append(subset, records[i])
			}
		}
		if len(subset) > 0 {
			versions, err := c.computeRowVersions(ctx, p.id, subset)
			if err != nil {
				return nil, err
			}
			for i := range rows {
				if ver, ok := versions[rows[i].Key]; ok {
					rows[i].Version = ver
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

func (c *compiledResource[M, U]) scopedSearchIDs(ctx context.Context, user *U, title column, text string) (*db.Query, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil, nil
	}
	b, err := search(ctx, c.query(ctx, user, scopeLive), c.m.model.Table, []string{title.Name}, text)
	if err != nil {
		return nil, err
	}
	pk := c.m.model.Key.Name
	live := b.Reorder().Select(c.m.model.Table + "." + pk)
	return db.TableSub(live, "_tl_rel").Select("_tl_rel." + pk), nil
}

func (c *compiledResource[M, U]) scopedLiveIDs(ctx context.Context, user *U) *db.Query {
	pk := c.m.model.Key.Name
	live := c.query(ctx, user, scopeLive).Reorder().Select(c.m.model.Table + "." + pk)
	return db.TableSub(live, "_tl_rel").Select("_tl_rel." + pk)
}

func (c *compiledResource[M, U]) scopedTitleEqIDs(ctx context.Context, user *U, title column, text string) *db.Query {
	pk := c.m.model.Key.Name
	var val any = text
	if parsed, ok := parseValue(title.Type, text); ok {
		val = parsed
	}
	live := c.query(ctx, user, scopeLive).
		Where(c.m.model.Table+"."+title.Name, "=", val).
		Reorder().
		Select(c.m.model.Table + "." + pk)
	return db.TableSub(live, "_tl_rel").Select("_tl_rel." + pk)
}

func (c *compiledResource[M, U]) scopedSortSubqueries(ctx context.Context, user *U, title column, outerQualifiedFK string) (*db.Query, *db.Query) {
	pk := c.m.model.Key.Name
	cols := []string{c.m.model.Table + "." + pk}
	if title.Name != pk {
		cols = append(cols, c.m.model.Table+"."+title.Name)
	}
	live := c.query(ctx, user, scopeLive).Reorder().Select(cols...)
	nullFlag := db.TableSub(live, "_tl_rel").
		SelectRaw("case when count(*) = 0 then 1 else 0 end").
		WhereColumn("_tl_rel."+pk, "=", outerQualifiedFK).
		WhereNotNull("_tl_rel." + title.Name)
	titleVal := db.TableSub(live, "_tl_rel").
		Select("_tl_rel."+title.Name).
		WhereColumn("_tl_rel."+pk, "=", outerQualifiedFK).
		Limit(1)
	return nullFlag, titleVal
}
