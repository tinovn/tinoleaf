package tinoleaf

import (
	"context"
	"fmt"
	"log/slog"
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
	return c.findIn(ctx, user, raw, scopeAny)
}

// findIn is find among the records of scope s (outside or in the trash).
func (c *compiledResource[M, U]) findIn(ctx context.Context, user *U, raw string, s scope) (*M, error) {
	key, ok := parseKey(c.m.model.Key.Type, raw)
	if !ok {
		return nil, errNotFound
	}
	record, err := c.query(ctx, user, s).Find(ctx, key)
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

// rowCan is what the user may do with record; a record in the trash is not deleted again.
func (c *compiledResource[M, U]) rowCan(ctx context.Context, user *U, record *M) (schema.RowCan, error) {
	update, err := allowed(ctx, user, c.def.CanUpdate(record))
	if err != nil {
		return schema.RowCan{}, err
	}
	del, err := allowed(ctx, user, c.def.CanDelete(record))
	if err != nil {
		return schema.RowCan{}, err
	}
	can := schema.RowCan{Update: update, Delete: del}
	if err := c.fillTrash(ctx, user, record, &can); err != nil {
		return schema.RowCan{}, err
	}
	can.Delete = can.Delete && !can.Trashed
	return can, nil
}

func (c *compiledResource[M, U]) viewable(ctx context.Context, user *U, raw string) (schema.RowCan, string, []schema.CustomAction, any, error) {
	record, can, err := c.viewableRecord(ctx, user, raw)
	if err != nil {
		return can, "", nil, nil, err
	}
	actions, err := c.pageActionsFor(ctx, user, record)
	if err != nil {
		return can, "", nil, nil, err
	}
	return can, c.title(record), actions, record, nil
}

func (c *compiledResource[M, U]) listHeaderActions(ctx context.Context, user *U) ([]schema.CustomAction, error) {
	if len(c.m.table.headerActions) == 0 {
		return nil, nil
	}
	var out []schema.CustomAction
	for _, action := range c.m.table.headerActions {
		ok, err := c.canRunHeaderAction(ctx, user, action)
		if err != nil {
			return nil, err
		}
		if ok {
			out = append(out, action.schema)
		}
	}
	return out, nil
}

// pageActionsFor lists the header actions the user may run on record; of a record in the trash only the links, as an
// action that runs takes only records outside it.
func (c *compiledResource[M, U]) pageActionsFor(ctx context.Context, user *U, record *M) ([]schema.CustomAction, error) {
	if len(c.m.pageHeaderActions) == 0 {
		return nil, nil
	}
	var out []schema.CustomAction
	trashed := c.trashed(record)
	for _, action := range c.m.pageHeaderActions {
		if trashed && !action.isLink() {
			continue
		}
		ok, err := c.canRunRecordAction(ctx, user, action, record)
		if err != nil {
			return nil, err
		}
		if !ok {
			continue
		}
		item := action.schema
		if action.isLink() {
			rawURL := action.url.eval(record)
			if rawURL == "" {
				continue
			}
			if !isSafeRelativeURL(rawURL) {
				slog.WarnContext(ctx, "tinoleaf: ignored unsafe action URL", "resource", c.m.slug, "action", action.name, "url", rawURL)
				continue
			}
			item.URL = rawURL
		}
		out = append(out, item)
	}
	return out, nil
}

// Action lookup and execution helpers used by the HTTP action dispatcher, row capability builder, and options endpoint.

func (c *compiledResource[M, U]) findRecordAction(name string) *compiledAction {
	for _, a := range c.m.table.customRowActions {
		if a.name == name {
			return a
		}
	}
	for _, a := range c.m.pageHeaderActions {
		if a.name == name {
			return a
		}
	}
	return nil
}

func (c *compiledResource[M, U]) findBulkAction(name string) *compiledAction {
	for _, a := range c.m.table.customBulkActions {
		if a.name == name {
			return a
		}
	}
	return nil
}

func (c *compiledResource[M, U]) findListHeaderAction(name string) *compiledAction {
	for _, a := range c.m.table.headerActions {
		if a.name == name {
			return a
		}
	}
	return nil
}

func (c *compiledResource[M, U]) actionFields(name string) []compiledField {
	fields, _ := c.findActionFields(name)
	return fields
}

func (c *compiledResource[M, U]) findActionFields(name string) ([]compiledField, bool) {
	if a := c.findRecordAction(name); a != nil {
		return a.fields, true
	}
	if a := c.findBulkAction(name); a != nil {
		return a.fields, true
	}
	if a := c.findListHeaderAction(name); a != nil {
		return a.fields, true
	}
	return nil, false
}

func (c *compiledResource[M, U]) canRunRecordAction(ctx context.Context, user *U, action *compiledAction, record *M) (bool, error) {
	if action == nil || action.canRunRecord == nil {
		return false, nil
	}
	return action.canRunRecord(ctx, user, record)
}

func (c *compiledResource[M, U]) canRunHeaderAction(ctx context.Context, user *U, action *compiledAction) (bool, error) {
	if action == nil || action.canRunHeader == nil {
		return false, nil
	}
	return action.canRunHeader(ctx, user)
}

func (c *compiledResource[M, U]) runRecordAction(ctx ActionContext[U], action *compiledAction, record *M, input any) (ActionOutcome, error) {
	return action.runRecord(ctx.Context, ctx.User, ctx.Locale, ctx.Timezone, ctx.Reason, record, input)
}

func (c *compiledResource[M, U]) runBulkAction(ctx ActionContext[U], action *compiledAction, records []*M, input any) (ActionOutcome, error) {
	return action.runBulk(ctx.Context, ctx.User, ctx.Locale, ctx.Timezone, ctx.Reason, records, input)
}

func (c *compiledResource[M, U]) runHeaderAction(ctx ActionContext[U], action *compiledAction, input any) (ActionOutcome, error) {
	return action.runHeader(ctx.Context, ctx.User, ctx.Locale, ctx.Timezone, ctx.Reason, input)
}

// title is a record's title: the value of the table's first column, past image columns as the list shows it,
// when it is a text column of the model, else the resource label and the key ("sản phẩm 12").
func (c *compiledResource[M, U]) title(record *M) string {
	v := reflect.ValueOf(record).Elem()
	cols := c.m.table.columns
	for len(cols) > 0 {
		if _, image := cols[0].node.(schema.ImageColumn); !image {
			break
		}
		cols = cols[1:]
	}
	if len(cols) > 0 && cols[0].relation == nil {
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
