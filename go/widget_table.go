package tinoleaf

import (
	"context"
	"fmt"
	"reflect"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/schema"
)

// TableWidget is a short list of the newest records of a resource on the dashboard:
//
//	tinoleaf.NewTableWidget("don-moi", resources.Orders, 5, func(o *models.Order) []tinoleaf.Column {
//		return []tinoleaf.Column{tinoleaf.NewTextColumn(&o.Number).Label("Mã đơn"), tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng")}
//	}).Title("Đơn mới nhất")
//
// Records come through the resource's Query(user), rows carry the same _can as the list page, and the
// widget shows only to users with the resource's CanViewAny (and the widget's CanView, if any).
type TableWidget[M any, U auth.Authenticatable] struct {
	b         widgetBase[U]
	resource  *Resource[M, U]
	limit     int
	columns   func(p *M) []Column
	narrow    func(q *model.Builder[M], user *U) *model.Builder[M]
	narrowCtx func(q *model.Builder[M], ctx WidgetContext[U]) *model.Builder[M]

	// Set by the panel check.
	runtime  *compiledResource[M, U]
	compiled []compiledColumn
	nodes    []schema.Column
}

// NewTableWidget lists the limit (1 to 100) newest records of resource, by key, with columns built on a
// prototype record like a table's. id names the widget in _widgets/{id}.
func NewTableWidget[M any, U auth.Authenticatable](id string, resource *Resource[M, U], limit int, columns func(p *M) []Column) *TableWidget[M, U] {
	return &TableWidget[M, U]{b: widgetBase[U]{id: id}, resource: resource, limit: limit, columns: columns}
}

// Title is the heading shown above the widget.
func (w *TableWidget[M, U]) Title(title string) *TableWidget[M, U] { w.b.title = title; return w }

// Span is the widget's width: schema.WidgetSpanFull, WidgetSpanMain (two thirds) or WidgetSpanSide.
func (w *TableWidget[M, U]) Span(span schema.WidgetSpan) *TableWidget[M, U] {
	w.b.span = span
	return w
}

// CanView limits who sees the widget, besides the panel's Access and the resource's CanViewAny.
func (w *TableWidget[M, U]) CanView(ability auth.Ability[U]) *TableWidget[M, U] {
	w.b.canView = ability
	return w
}

// Query narrows the widget's rows after the resource's Query(user) and the soft-delete live filter;
// it never replaces them.
func (w *TableWidget[M, U]) Query(narrow func(q *model.Builder[M], user *U) *model.Builder[M]) *TableWidget[M, U] {
	w.narrow = narrow
	return w
}

// QueryWithContext narrows the widget's rows with full WidgetContext (including ctx.Period) after
// the resource's Query(user) and the soft-delete live filter; it never replaces them.
func (w *TableWidget[M, U]) QueryWithContext(narrow func(q *model.Builder[M], ctx WidgetContext[U]) *model.Builder[M]) *TableWidget[M, U] {
	w.narrowCtx = narrow
	return w
}

func (w *TableWidget[M, U]) base() *widgetBase[U] { return &w.b }

func (w *TableWidget[M, U]) node() schema.Widget {
	slug := ""
	if w.resource != nil {
		slug = w.resource.Slug
	}
	return schema.TableWidget{ID: w.b.id, Title: w.b.title, Span: w.b.span, Resource: slug, Columns: w.nodes}
}

// check compiles the columns against the panel's resource for M.
func (w *TableWidget[M, U]) check(resources []resourceRuntime[U]) error {
	where := fmt.Sprintf("widget `%s`", w.b.id)
	if w.resource == nil || w.columns == nil {
		return fmt.Errorf("%s: no resource or no columns", where)
	}
	if w.limit < 1 || w.limit > 100 {
		return fmt.Errorf("%s: shows %d records; the limit is 1 to 100", where, w.limit)
	}
	w.runtime = nil
	for _, rt := range resources {
		if c, ok := rt.(*compiledResource[M, U]); ok && c.def == w.resource {
			w.runtime = c
		}
	}
	if w.runtime == nil {
		return fmt.Errorf("%s: the panel has no resource `%s`. Add it with .Resource(..)", where, w.resource.Slug)
	}
	proto := new(M)
	table := NewTable()
	for _, c := range w.columns(proto) {
		table.Column(c)
	}
	compiled, err := compileTable(table, resolver{proto: reflect.ValueOf(proto), where: where})
	if err != nil {
		return err
	}
	if len(compiled.columns) == 0 {
		return fmt.Errorf("%s has no column", where)
	}
	if err := checkColumnLimits(where, compiled.columns); err != nil {
		return err
	}
	if err := checkMaskedColumns(where, compiled.columns); err != nil {
		return err
	}
	if err := checkColumnURLs(where, compiled.columns, w.runtime.m.model.Type); err != nil {
		return err
	}
	if err := checkNoEditableColumns(where, compiled.columns); err != nil {
		return err
	}
	if err := checkNoSummaryColumns(where, compiled.columns); err != nil {
		return err
	}
	for _, c := range compiled.columns {
		if c.relation == nil {
			continue
		}
		found := false
		for _, rt := range resources {
			found = found || rt.meta().model.Type == c.relation.target.Type
		}
		if !found {
			return fmt.Errorf("%s uses a relationship to `%s`, but the panel has no resource for it", where, c.relation.target.Type)
		}
	}
	w.compiled, w.nodes = compiled.columns, compiled.schema.Columns
	return nil
}

// resourceVisible is the resource's CanViewAny.
func (w *TableWidget[M, U]) resourceVisible(ctx context.Context, user *U) (bool, error) {
	return w.runtime.canViewAny(ctx, user)
}

func (w *TableWidget[M, U]) load(ctx WidgetContext[U], p *Panel[U]) (any, error) {
	key := w.runtime.m.model
	q := w.runtime.query(ctx, ctx.User, scopeLive)
	if w.narrow != nil {
		var nilNarrow bool
		q = q.WhereGroup(func(g *model.Builder[M]) *model.Builder[M] {
			next := w.narrow(g, ctx.User)
			if next == nil {
				nilNarrow = true
				return g
			}
			return next
		})
		if nilNarrow {
			return nil, fmt.Errorf("widget `%s`: Query returned nil builder", w.b.id)
		}
	}
	if w.narrowCtx != nil {
		var nilNarrow bool
		q = q.WhereGroup(func(g *model.Builder[M]) *model.Builder[M] {
			next := w.narrowCtx(g, ctx)
			if next == nil {
				nilNarrow = true
				return g
			}
			return next
		})
		if nilNarrow {
			return nil, fmt.Errorf("widget `%s`: QueryWithContext returned nil builder", w.b.id)
		}
	}
	records, err := q.OrderByDirection(key.Table+"."+key.Key.Name, db.Desc).Limit(w.limit).Get(ctx)
	if err != nil {
		return nil, err
	}
	rows, err := w.runtime.project(ctx, p, ctx.User, w.compiled, records)
	if err != nil {
		return nil, err
	}
	return schema.TableWidgetData{Data: rows}, nil
}
