package tinoleaf

// Soft deletes (schema/v1/http-contract.md §4): which records each path reads, moving a record to the
// trash on delete, and the restore, bulk_restore, force_delete and bulk_force_delete actions.
//
// Lists (by default), choices, relationship titles, table widgets, deletes and custom actions read only
// records outside the trash. The edit and view pages open any record of Query(user), flagged when it is
// in the trash. Restore and force delete take only records in the trash.

import (
	"context"
	"reflect"
	"slices"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// scope says which records of Query(user) a path reads on a resource with soft deletes.
type scope int

const (
	scopeAny   scope = iota // every record: the edit and view pages, updates
	scopeLive               // outside the trash
	scopeTrash              // in the trash
)

// query is Query(user) narrowed to s; without soft deletes every scope is Query(user).
func (c *compiledResource[M, U]) query(ctx context.Context, user *U, s scope) *model.Builder[M] {
	q := c.def.Query(ctx, user)
	if c.m.softDelete == nil {
		return q
	}
	col := c.m.model.Table + "." + c.m.softDelete.Name
	switch s {
	case scopeLive:
		return q.WhereNull(col)
	case scopeTrash:
		return q.WhereNotNull(col)
	}
	return q
}

// trashed reports whether record is in the trash.
func (c *compiledResource[M, U]) trashed(record *M) bool {
	return c.m.softDelete != nil && !reflect.ValueOf(record).Elem().FieldByIndex(c.m.softDelete.Index).IsNil()
}

// may asks a per-record ability that may be unset (unset denies).
func (c *compiledResource[M, U]) may(ctx context.Context, user *U, ability func(*M) auth.Ability[U], record *M) (bool, error) {
	if ability == nil {
		return false, nil
	}
	return allowed(ctx, user, ability(record))
}

// fillTrash sets Trashed, and for a record in the trash Restore and ForceDelete: each only when the table
// offers the row action and the policy allows it.
func (c *compiledResource[M, U]) fillTrash(ctx context.Context, user *U, record *M, can *schema.RowCan) error {
	can.Trashed = c.trashed(record)
	if !can.Trashed {
		return nil
	}
	actions := c.m.table.schema.Actions
	var err error
	if slices.Contains(actions, schema.RowAction{Type: schema.RowActionRestore}) {
		if can.Restore, err = c.may(ctx, user, c.def.CanRestore, record); err != nil {
			return err
		}
	}
	if slices.Contains(actions, schema.RowAction{Type: schema.RowActionForceDelete}) {
		can.ForceDelete, err = c.may(ctx, user, c.def.CanForceDelete, record)
	}
	return err
}

// remove deletes one record: into the trash with soft deletes, else through the resource's Delete.
func (c *compiledResource[M, U]) remove(ctx context.Context, user *U, record *M) error {
	if c.m.softDelete == nil {
		return c.delete(ctx, user, record)
	}
	return model.Update(ctx, record, db.Values{c.m.softDelete.Name: time.Now()})
}

// isTrashAction reports whether name is one of the four built-in trash actions.
func isTrashAction(name string) bool {
	return slices.Contains([]string{"restore", "bulk_restore", "force_delete", "bulk_force_delete"}, name)
}

// trashAction answers one of the four trash actions, checked in this order: the resource has soft deletes
// and the table declares the action (404); CanViewAny (403); the body (422 on the batch size) and the
// records, among those of Query(user) in the trash (404, for the whole batch when one key is not); the
// policy before any write (403 for one record; skipped and reported for a batch); then one transaction. A
// force delete that a foreign key refuses is rolled back with 409.
func (c *compiledResource[M, U]) trashAction(r *web.Request, p *Panel[U], user *U, name string) *web.Response {
	table := c.m.table.schema
	restore := name == "restore" || name == "bulk_restore"
	bulk := name == "bulk_restore" || name == "bulk_force_delete"
	var declared bool
	switch name {
	case "restore":
		declared = slices.Contains(table.Actions, schema.RowAction{Type: schema.RowActionRestore})
	case "force_delete":
		declared = slices.Contains(table.Actions, schema.RowAction{Type: schema.RowActionForceDelete})
	case "bulk_restore":
		declared = slices.Contains(table.BulkActions, schema.BulkAction{Type: schema.BulkActionRestore})
	case "bulk_force_delete":
		declared = slices.Contains(table.BulkActions, schema.BulkAction{Type: schema.BulkActionForceDelete})
	}
	if c.m.softDelete == nil || !declared {
		return web.Fail(errNotFound)
	}
	if ok, err := c.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	body, err := r.JSON[actionBody]()
	if err != nil {
		return web.Fail(err)
	}
	var ids []string
	if bulk {
		for _, id := range body.IDs {
			if !slices.Contains(ids, id) {
				ids = append(ids, id)
			}
		}
		if len(ids) < 1 || len(ids) > 100 {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "ids", Messages: []string{textIdsCount.in(p.locale)}}}})
		}
	} else {
		if body.Key == nil {
			return web.Fail(errNotFound)
		}
		ids = []string{*body.Key}
	}
	records := make([]*M, 0, len(ids))
	for _, id := range ids {
		record, err := c.findIn(r, user, id, scopeTrash)
		if err != nil {
			return web.Fail(err)
		}
		records = append(records, record)
	}
	ability := c.def.CanForceDelete
	if restore {
		ability = c.def.CanRestore
	}
	if !bulk {
		if ok, err := c.may(r, user, ability, records[0]); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
	}
	done := 0
	err = db.Transaction(r, func(ctx context.Context) error {
		for _, record := range records {
			ok, err := c.may(ctx, user, ability, record)
			if err != nil {
				return err
			}
			if !ok {
				continue
			}
			if restore {
				err = model.Update(ctx, record, db.Values{c.m.softDelete.Name: nil})
			} else {
				err = c.delete(ctx, user, record)
			}
			if err != nil {
				return err
			}
			done++
		}
		return nil
	})
	if err != nil {
		if !restore && db.FailureOf(err) == db.ForeignKeyViolation {
			return web.Fail(&web.Error{Status: 409, Message: textForceDeleteConflict.in(p.locale)})
		}
		return web.Fail(err)
	}
	result := schema.ActionResult{Notification: schema.Notification{Status: schema.NotificationSuccess}}
	skipped := len(records) - done
	if restore {
		result.Notification.Title = restoredTitle(p.locale, done, len(records))
		if skipped > 0 {
			result.Notification.Body = restoredBody(p.locale, skipped)
		}
	} else {
		result.Notification.Title = forceDeletedTitle(p.locale, done, len(records))
		if skipped > 0 {
			result.Notification.Body = forceDeletedBody(p.locale, skipped)
		}
	}
	if skipped > 0 {
		result.Notification.Status = schema.NotificationWarning
	}
	return web.JSON(result)
}
