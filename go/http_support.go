package tinoleaf

import (
	"context"
	"errors"
	"reflect"
	"strconv"

	"go.laravel.com/auth"
	"go.laravel.com/web"
)

// errNotFound and errForbidden are the answers of a missing or refused record, the same text as the Rust
// version.
var (
	errNotFound  error = &web.Error{Status: 404, Message: "Not Found"}
	errForbidden error = &web.Error{Status: 403, Message: "This action is unauthorized."}
)

// allowed reports whether ability allows user; an error other than a denial (a failing query) is returned.
func allowed[U any](ctx context.Context, user *U, ability auth.Ability[U]) (bool, error) {
	err := auth.AuthorizeFor(ctx, user, ability)
	var denial *auth.Denial
	if errors.As(err, &denial) {
		return false, nil
	}
	return err == nil, err
}

// parseKey reads a record key from a URL or a body as the model's key type. Only the exact text of a key
// is accepted ("12", not "012", "+12" or "12.0"), so one record has one URL.
func parseKey(t reflect.Type, raw string) (any, bool) {
	switch t.Kind() {
	case reflect.String:
		return reflect.ValueOf(raw).Convert(t).Interface(), true
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		n, err := strconv.ParseInt(raw, 10, t.Bits())
		if err != nil || strconv.FormatInt(n, 10) != raw {
			return nil, false
		}
		return reflect.ValueOf(n).Convert(t).Interface(), true
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		n, err := strconv.ParseUint(raw, 10, t.Bits())
		if err != nil || strconv.FormatUint(n, 10) != raw {
			return nil, false
		}
		return reflect.ValueOf(n).Convert(t).Interface(), true
	}
	return nil, false
}
