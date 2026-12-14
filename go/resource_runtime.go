package tinoleaf

import (
	"context"
	"fmt"
	"reflect"

	"go.laravel.com/db"

	"github.com/tinovn/tinoleaf/go/schema"
)

func (c *compiledResource[M, U]) canViewAny(ctx context.Context, user *U) (bool, error) {
	return allowed(ctx, user, c.def.CanViewAny)
}

func (c *compiledResource[M, U]) canCreate(ctx context.Context, user *U) (bool, error) {
	return allowed(ctx, user, c.def.CanCreate)
}

func (c *compiledResource[M, U]) badge(ctx context.Context, user *U) (*int64, error) {
	if c.def.NavigationBadge == nil {
		return nil, nil
	}
	n, err := c.def.NavigationBadge(ctx, user)
	if err != nil {
		return nil, err
	}
	return &n, nil
}

// find loads a record through Query(user): a malformed key or a record outside Query is 404, as if it
// did not exist.
func (c *compiledResource[M, U]) find(ctx context.Context, user *U, raw string) (*M, error) {
	key, ok := parseKey(c.m.model.Key.Type, raw)
	if !ok {
		return nil, errNotFound
	}
	record, err := c.def.Query(ctx, user).Find(ctx, key)
	if db.IsNotFound(err) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	return &record, nil
}

// viewableRecord is a record the user may view, with what they may do with it. CanViewAny comes first: a
// user who may not list the resource learns nothing about which keys exist.
func (c *compiledResource[M, U]) viewableRecord(ctx context.Context, user *U, raw string) (*M, schema.RowCan, error) {
	if ok, err := c.canViewAny(ctx, user); err != nil || !ok {
		return nil, schema.RowCan{}, forbiddenOr(err)
	}
	record, err := c.find(ctx, user, raw)
	if err != nil {
		return nil, schema.RowCan{}, err
	}
	if ok, err := allowed(ctx, user, c.def.CanView(record)); err != nil || !ok {
		return nil, schema.RowCan{}, forbiddenOr(err)
	}
	can, err := c.rowCan(ctx, user, record)
	return record, can, err
}

func (c *compiledResource[M, U]) rowCan(ctx context.Context, user *U, record *M) (schema.RowCan, error) {
	update, err := allowed(ctx, user, c.def.CanUpdate(record))
	if err != nil {
		return schema.RowCan{}, err
	}
	del, err := allowed(ctx, user, c.def.CanDelete(record))
	return schema.RowCan{Update: update, Delete: del}, err
}

func (c *compiledResource[M, U]) viewable(ctx context.Context, user *U, raw string) (schema.RowCan, string, error) {
	record, can, err := c.viewableRecord(ctx, user, raw)
	if err != nil {
		return can, "", err
	}
	return can, c.title(record), nil
}

// title is a record's title: the value of the table's first column when it is a text column of the model,
// else the resource label and the key ("sản phẩm 12").
func (c *compiledResource[M, U]) title(record *M) string {
	v := reflect.ValueOf(record).Elem()
	if cols := c.m.table.columns; len(cols) > 0 && cols[0].relation == nil {
		if _, text := cols[0].node.(schema.TextColumn); text {
			f := v.FieldByIndex(cols[0].source.Index)
			if f.Kind() == reflect.Pointer && !f.IsNil() {
				f = f.Elem()
			}
			if f.Kind() == reflect.String && f.String() != "" {
				return f.String()
			}
		}
	}
	return fmt.Sprintf("%s %v", c.def.Label, v.FieldByIndex(c.m.model.Key.Index).Interface())
}

func forbiddenOr(err error) error {
	if err != nil {
		return err
	}
	return errForbidden
}
