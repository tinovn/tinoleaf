package tinoleaf

import (
	"context"
	"reflect"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// reorder answers POST {path}/_records/{resource}/_reorder: 404 when the table is not reorderable,
// CanViewAny before body validation (403 before 422), then reorder_access.tableOrder + optional
// BeforeReorder + position updates 1..n in one transaction, returning 204.
func (c *compiledResource[M, U]) reorder(r *web.Request, p *Panel[U], user *U) *web.Response {
	if c.m.table.reorder == nil {
		return web.Fail(errNotFound)
	}
	if ok, err := c.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	var req schema.ReorderRequest
	if err := r.ValidateInto(&req); err != nil {
		return web.Fail(err)
	}
	err := db.Transaction(r, func(ctx context.Context) error {
		records, err := c.tableOrder(ctx, p.locale, user, req.Keys)
		if err != nil {
			return err
		}
		return c.saveReordered(ctx, user, c.m.table, records)
	})
	if err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}

// reorderChild answers POST {path}/_relations/{resource}/{parent}/{relation}/_reorder once the parent
// checks (CanViewAny, Query, CanView, has_many kind, child CanViewAny, parent CanUpdate) have passed.
func (c *compiledResource[M, U]) reorderChild(
	r *web.Request,
	p *Panel[U],
	user *U,
	rel *compiledRelationManager,
	ofParent func(*model.Builder[M]) *model.Builder[M],
) *web.Response {
	if rel.table.reorder == nil {
		return web.Fail(errNotFound)
	}
	var req schema.ReorderRequest
	if err := r.ValidateInto(&req); err != nil {
		return web.Fail(err)
	}
	err := db.Transaction(r, func(ctx context.Context) error {
		records, err := c.orderedRecords(ctx, p.locale, user, ofParent(c.query(ctx, user, scopeLive)), req.Keys)
		if err != nil {
			return err
		}
		return c.saveReordered(ctx, user, rel.table, records)
	})
	if err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}

func (c *compiledResource[M, U]) saveReordered(ctx context.Context, user *U, table *compiledTable, records []*M) error {
	if table.beforeReorder != nil {
		hook := table.beforeReorder.fn.(func(context.Context, *U, []*M) error)
		if err := hook(ctx, user, records); err != nil {
			return err
		}
	}
	col := *table.reorder
	for i, rec := range records {
		if err := model.Update(ctx, rec, db.Values{col.Name: reorderPositionValue(col.Type, i+1)}); err != nil {
			return err
		}
	}
	return nil
}

func reorderPositionValue(t reflect.Type, pos int) any {
	isPtr := t.Kind() == reflect.Pointer
	base := t
	if isPtr {
		base = t.Elem()
	}
	val := reflect.New(base).Elem()
	switch base.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		val.SetInt(int64(pos))
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		val.SetUint(uint64(pos))
	default:
		return pos
	}
	if isPtr {
		ptr := reflect.New(base)
		ptr.Elem().Set(val)
		return ptr.Interface()
	}
	return val.Interface()
}
