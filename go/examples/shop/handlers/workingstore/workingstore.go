// Package workingstore serves the Shop's "Cửa hàng làm việc" context_picker endpoint (schema v1.13).
package workingstore

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/policies"
	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	sessionKey = "shop.working_store"
	allLabel   = "Tất cả cửa hàng"
)

var stores = []schema.ContextOption{
	{Value: "quan-1", Label: "Cửa hàng Quận 1", Note: "Chi nhánh chính"},
	{Value: "quan-3", Label: "Cửa hàng Quận 3", Note: "Bán mang đi"},
	{Value: "thu-duc", Label: "Cửa hàng Thủ Đức", Note: "Bếp trung tâm"},
}

func isValidStore(value string) bool {
	for _, s := range stores {
		if s.Value == value {
			return true
		}
	}
	return false
}

func ensureAdmin(r *web.Request) *web.Response {
	user := auth.User[models.User](r)
	if user == nil {
		return web.JSON(schema.Error{Message: "Unauthenticated."}).WithStatus(http.StatusUnauthorized)
	}
	if !user.IsAdmin || !policies.LoginGuard(user) {
		return web.JSON(schema.Error{Message: "This action is unauthorized."}).WithStatus(http.StatusForbidden)
	}
	return nil
}

// Show answers GET /shop/working-store with 200 ContextChoices.
func Show(r *web.Request) *web.Response {
	if refused := ensureAdmin(r); refused != nil {
		return refused
	}
	var selected *string
	if raw, ok := r.Session().Get(sessionKey).(string); ok && isValidStore(raw) {
		val := raw
		selected = &val
	}
	opts := make([]schema.ContextOption, len(stores))
	copy(opts, stores)
	return web.JSON(schema.ContextChoices{
		Value:    selected,
		AllLabel: allLabel,
		Options:  opts,
	})
}

// Update answers PUT /shop/working-store with 204 or 422 { message }.
func Update(r *web.Request) *web.Response {
	if refused := ensureAdmin(r); refused != nil {
		return refused
	}
	invalid := func() *web.Response {
		return web.JSON(schema.Error{Message: "Cửa hàng làm việc không hợp lệ."}).WithStatus(http.StatusUnprocessableEntity)
	}
	var raw map[string]jsontext.Value
	if err := json.UnmarshalRead(r.Body, &raw); err != nil || len(raw) != 1 {
		return invalid()
	}
	valRaw, ok := raw["value"]
	if !ok {
		return invalid()
	}
	switch valRaw.Kind() {
	case 'n':
		r.Session().Forget(sessionKey)
		return web.NoContent()
	case '"':
		var id string
		if err := json.Unmarshal(valRaw, &id); err != nil || !isValidStore(id) {
			return invalid()
		}
		r.Session().Put(sessionKey, id)
		return web.NoContent()
	default:
		return invalid()
	}
}
