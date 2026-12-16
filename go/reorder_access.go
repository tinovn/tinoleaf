package tinoleaf

// Who may save a new row order, and over which records (_reorder on a table or a has-many relation).
//
// A new order rewrites the order column of every record in scope, so the request has to name all of them,
// and the user has to be allowed to update each one.

import (
	"context"
	"reflect"

	"go.laravel.com/model"
)

// reorderMax is the most records one _reorder orders.
const reorderMax = 200

// tableOrder is the records of a reorderable table, in the order keys gives them. It checks CanViewAny
// first.
func (c *compiledResource[M, U]) tableOrder(ctx context.Context, locale Locale, user *U, keys []string) ([]*M, error) {
	if ok, err := c.canViewAny(ctx, user); err != nil || !ok {
		return nil, forbiddenOr(err)
	}
	return c.orderedRecords(ctx, locale, user, c.query(ctx, user, scopeLive), keys)
}

// orderedRecords is the records of scope, in the order keys gives them, once the user may reorder them:
//   - keys holds 1 to 200 keys, none twice (422 otherwise);
//   - scope holds at most 200 records (422), and the user may update every one of them (403);
//   - keys names exactly the records of scope (422: the list changed since the page was loaded).
//
// scope is c.query(ctx, user, scopeLive), narrowed to the parent's children for a relation; the caller has
// already checked the user may see the table, or update the parent.
func (c *compiledResource[M, U]) orderedRecords(ctx context.Context, locale Locale, user *U, scope *model.Builder[M], keys []string) ([]*M, error) {
	distinct := make(map[string]struct{}, len(keys))
	for _, key := range keys {
		distinct[key] = struct{}{}
	}
	if len(keys) < 1 || len(keys) > reorderMax || len(distinct) != len(keys) {
		return nil, fieldError("keys", reorderKeysText(locale))
	}

	records, err := scope.Limit(reorderMax + 1).Get(ctx)
	if err != nil {
		return nil, err
	}
	if len(records) > reorderMax {
		return nil, fieldError("keys", reorderTooManyText(locale))
	}
	for i := range records {
		ok, err := allowed(ctx, user, c.def.CanUpdate(&records[i]))
		if err != nil {
			return nil, err
		}
		if !ok {
			return nil, errForbidden
		}
	}

	byKey := make(map[string]*M, len(records))
	for i := range records {
		key := keyText(reflect.ValueOf(&records[i]).Elem().FieldByIndex(c.m.model.Key.Index))
		byKey[key] = &records[i]
	}
	if len(byKey) != len(keys) {
		return nil, fieldError("keys", reorderChangedText(locale))
	}
	ordered := make([]*M, 0, len(keys))
	for _, key := range keys {
		record, ok := byKey[key]
		if !ok {
			return nil, fieldError("keys", reorderChangedText(locale))
		}
		ordered = append(ordered, record)
	}
	return ordered, nil
}

func reorderKeysText(locale Locale) string {
	if locale == En {
		return "The order must list 1 to 200 rows, none twice."
	}
	return "Danh sách thứ tự phải có từ 1 đến 200 dòng, không dòng nào lặp lại."
}

func reorderTooManyText(locale Locale) string {
	if locale == En {
		return "The list has more than 200 rows, so it cannot be reordered."
	}
	return "Danh sách quá 200 dòng nên không đổi thứ tự được."
}

func reorderChangedText(locale Locale) string {
	if locale == En {
		return "The list has changed; reload the page."
	}
	return "Danh sách đã thay đổi, hãy tải lại trang."
}
