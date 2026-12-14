package feature_test

import (
	"strings"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/webtest"

	"github.com/tinovn/tinoleaf/go/examples/shop/database/factories"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/internal/schematest"
)

// admin may use the panel; the factory's password is "password".
func admin(c *laraveltest.Client) models.User {
	return c.Create(factories.User, func(u *models.User) { u.IsAdmin = true })
}

// shopper signs in to the shop, not to the panel.
func shopper(c *laraveltest.Client) models.User {
	return c.Create(factories.User)
}

func category(t *testing.T, c *laraveltest.Client, name, slug string) models.Category {
	t.Helper()
	m := models.Category{Name: name, Slug: slug}
	if err := model.Create(c.Context(), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

func product(t *testing.T, c *laraveltest.Client, in models.Category, name, sku string, price int64, stock int32) models.Product {
	t.Helper()
	m := models.Product{CategoryID: in.ID, Name: name, SKU: sku, Price: price, Stock: stock, IsVisible: true}
	if err := model.Create(c.Context(), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

func assertSchema(t *testing.T, def string, res *webtest.Response) {
	t.Helper()
	schematest.Assert(t, def, []byte(res.Body))
}

// assertSecurityHeaders: the headers schema/v1/http-contract.md §7 puts on every panel response.
func assertSecurityHeaders(t *testing.T, res *webtest.Response) {
	t.Helper()
	for k, v := range map[string]string{"X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin"} {
		if got := res.Header.Get(k); got != v {
			t.Errorf("%s %s: %s = %q, want %q", res.Request.Method, res.Request.URL, k, got, v)
		}
	}
	if csp := res.Header.Get("Content-Security-Policy"); !strings.Contains(csp, "frame-ancestors 'none'") {
		t.Errorf("%s %s: Content-Security-Policy = %q", res.Request.Method, res.Request.URL, csp)
	}
}
