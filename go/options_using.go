package tinoleaf

import (
	"context"
	"encoding/json/jsontext"
	"reflect"

	"github.com/tinovn/tinoleaf/go/schema"
)

// OptionsContext holds the inputs passed to a Select or MultiSelect OptionsUsing callback.
//
// Record is populated only after the server has verified the user may update the record (form)
// or run the custom action on it (record action dialog); it is empty on create forms and
// non-record actions. Form and Item hold client-sent values during POST _options (use only for
// filtering choices) and server-normalized values when re-validating on save.
type OptionsContext[U any] struct {
	User      *U
	Locale    Locale
	Record    string
	Form      map[string]jsontext.Value
	Item      map[string]jsontext.Value
	ItemIndex []int
	Q         string
}

// optionsUsingDef is the type-erased callback attached to a Select or MultiSelect via OptionsUsing.
type optionsUsingDef struct {
	userType reflect.Type
	fn       func(
		ctx context.Context,
		user any,
		locale Locale,
		record string,
		form map[string]jsontext.Value,
		item map[string]jsontext.Value,
		itemIndex []int,
		q string,
	) ([]schema.Choice, error)
}

func makeOptionsUsing[U any](fn func(ctx context.Context, oc *OptionsContext[U]) ([]schema.Choice, error)) *optionsUsingDef {
	if fn == nil {
		panic("tinoleaf: OptionsUsing requires a non-nil callback function")
	}
	return &optionsUsingDef{
		userType: reflect.TypeFor[U](),
		fn: func(
			ctx context.Context,
			user any,
			locale Locale,
			record string,
			form map[string]jsontext.Value,
			item map[string]jsontext.Value,
			itemIndex []int,
			q string,
		) ([]schema.Choice, error) {
			u, _ := user.(*U)
			return fn(ctx, &OptionsContext[U]{
				User:      u,
				Locale:    locale,
				Record:    record,
				Form:      form,
				Item:      item,
				ItemIndex: itemIndex,
				Q:         q,
			})
		},
	}
}

func (o *optionsUsingDef) call(
	ctx context.Context,
	user any,
	locale Locale,
	record string,
	form map[string]jsontext.Value,
	item map[string]jsontext.Value,
	itemIndex []int,
	q string,
) ([]schema.Choice, error) {
	if form == nil {
		form = map[string]jsontext.Value{}
	}
	return o.fn(ctx, user, locale, record, form, item, itemIndex, q)
}
