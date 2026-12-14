# Tinoleaf for Laravel Go

The admin panel of Tinoleaf for [Laravel Go](https://go.laravel.com) (`go.laravel.com`): declare resources, tables, forms and dashboard widgets in typed Go; the server answers schema v1 JSON with only the data each user's policies allow, and the embedded React renderer draws it with Tino Design System v2.

It emits exactly the same schema v1 and HTTP contract as the Rust version (`crates/tinoleaf`) and embeds the same renderer bundle (`go/dist`, byte for byte `crates/tinoleaf-react/dist`). The renderer's end-to-end suite runs unchanged against the Go Shop example.

## Status

Version `go/v0.1.0`, same scope as Rust `0.1.0`. The repository is private: the module is not on the public Go proxy.

| | Supported in go/v0.1.0 | Tested |
|---|---|---|
| Laravel Go | `go.laravel.com v0.3.0` | v0.3.0 |
| Go | 1.27 | 1.27.1 |
| SQLite | yes; accent-insensitive search with `go/sqlitefold` | every CI run (`go/` and `go/examples/shop`) |
| PostgreSQL, MySQL | not tested; search is a plain `LIKE` and the app logs a warning at boot | planned for 0.2.0 |
| Panel languages | Vietnamese (default), English | both |

## Install

While the repository is private, tell Go not to use the public proxy for it:

```sh
go env -w GOPRIVATE=github.com/tinovn
go get github.com/tinovn/tinoleaf/go@go/v0.1.0
```

Register the package in `bootstrap/app.go`, and import `sqlitefold` when the app uses SQLite (it registers the `tinoleaf_fold` SQL function; without it, search falls back to nested `replace()` calls):

```go
import (
	tinoleaf "github.com/tinovn/tinoleaf/go"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"

	"example.com/app/admin"
)

// in laravel.Options:
Packages: []laravel.Package{tinoleaf.New(admin.Panel())},
```

Then generate the first panel and resources:

```sh
go run . tinoleaf:install            # admin/panel.go, policies/admin.go, make:tinoleaf-user, a test
go run . make:tinoleaf-resource Product --generate
```

The commands never overwrite a file (they print what they would have written) and print the lines to add by hand. Generated policies refuse everything until you edit them; sensitive fields (passwords, tokens, fields that grant access, money or credit the user holds, personal data) are left out of inputs, columns and search.

## A resource

```go
func Products() *tinoleaf.Resource[models.Product, models.User] {
	return &tinoleaf.Resource[models.Product, models.User]{
		Slug: "products", Icon: schema.IconCube, Label: "sản phẩm", PluralLabel: "Sản phẩm",
		Table: func(p *models.Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Searchable().Sortable()).
				Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").Sortable()).
				EditAction().DeleteAction().BulkDeleteAction()
		},
		Form: func(p *models.Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
				Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá bán").Required())
		},
		Query:      func(context.Context, *models.User) *model.Builder[models.Product] { return model.Query[models.Product]() },
		CanViewAny: policies.ProductViewAny,
		CanView:    policies.ProductView,
		CanCreate:  policies.ProductCreate,
		CanUpdate:  policies.ProductUpdate,
		CanDelete:  policies.ProductDelete,
		Create:     tinoleaf.CreateWith(createProduct),
		Update:     tinoleaf.UpdateWith(updateProduct),
	}
}
```

`Query` and all five policies are required: a missing one stops the app at boot with a message saying how to fix it, as does any other panel mistake (a relationship without its resource, two resources with the same slug or model, duplicate widget ids). A field of the wrong type for its column or input (money on a text field) does not compile. The full example is `go/examples/shop` (bakery shop, Vietnamese data, four resources, dashboard, tests).

## Security

The same rules as the Rust version (see the root README and `schema/v1/http-contract.md`): sign-in through `auth.Validate` then the panel's `Access` and `LoginGuard`, one uniform `422` for every refusal, throttling before the password is checked (account and IP 5 per 15 minutes, account 50 per hour, IP 20 per 15 minutes with IPv6 `/64`), permission before validation (`403` before `422`), `Query(user)` on every load, selected relationships checked against the target resource's `Query`, writes that leave the scope rolled back, and the security headers on every panel response.

Differences from Rust that users can notice: Laravel Go encrypts the `XSRF-TOKEN` cookie (the renderer copies it unchanged into `X-XSRF-TOKEN` and the framework checks it, as `schema/v1/http-contract.md` §3 says); policies are `auth.Ability[U]` functions (`auth.Allow(user.IsAdmin)`).

## Development

From `go/` (heavy runs on the Linux test machine):

```sh
gofmt -l . && go vet ./... && go test -count=1 ./...
cd examples/shop && go vet ./... && go test -count=1 ./...
E2E_SHOP=go bash scripts/e2e.sh   # from the repository root: the renderer's e2e suite against the Go Shop
```
