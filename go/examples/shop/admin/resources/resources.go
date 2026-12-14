// Package resources declares the Shop admin panel resources (products, categories, customers, orders) and
// their create/update inputs.
package resources

import (
	"strconv"

	"go.laravel.com/web"
)

// routeKey returns the numeric record ID from an update route's {key} parameter, or nil when absent.
func routeKey(r *web.Request) any {
	id, err := strconv.ParseInt(r.PathValue("key"), 10, 64)
	if err != nil {
		return nil
	}
	return id
}
