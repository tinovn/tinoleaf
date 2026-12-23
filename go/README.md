# Tinoleaf for Laravel Go

The admin panel of Tinoleaf for [Laravel Go](https://go.laravel.com) (`go.laravel.com`): declare resources, tables, forms and dashboard widgets in typed Go; the server answers schema v1 JSON with only the data each user's policies allow, and the embedded React renderer draws it with Tino Design System v2.

It emits exactly the same schema v1 and HTTP contract as the Rust version (`crates/tinoleaf`) and embeds the same renderer bundle (`go/dist`, byte for byte `crates/tinoleaf-react/dist`). The renderer's end-to-end suite runs unchanged against the Go Shop example.

## Status

Version `go/v0.4.0` (schema v1 `1.21`), same scope as PHP `0.4.0`. App components, tabs, home pages per user, count colors, and sign-in through another service are in the Rust version only; Go has their schema types. Includes business numbers above lists, a quick-view drawer, unsaved-input warnings, save and add another, conflict warnings when two people edit the same record, Vietnamese money words, tax code / ID / phone checks, masking, lunar dates, ring charts and sparklines, panel appearance (colour palettes, fonts, corners, Appearance drawer), custom pages, dashboard period comparison, `belongs_to` sort and accent-insensitive search, date-range and sentence advanced filters, customizable tables with per-user preferences, inline cell editing, shortcuts tabs and saved views, forgot/reset password, and column summaries with an instant selection summary bar. The repository is public under the MIT license.

| | Supported in go/v0.4.0 | Tested |
|---|---|---|
| Laravel Go | `go.laravel.com v0.3.0` | v0.3.0 |
| Go | 1.27 | 1.27.1 |
| SQLite | yes; accent-insensitive Vietnamese search with `go/sqlitefold` | every CI run (`go/` and `go/examples/shop`) |
| PostgreSQL | yes; accent-insensitive Vietnamese search (`translate`) | every CI run on PostgreSQL 18 (`ci-db`: `go/` and `go/examples/shop`) |
| MySQL | yes (MySQL / MariaDB); accent-insensitive Vietnamese search | every CI run on MySQL 8.4 (`ci-db`: `go/` and `go/examples/shop`) |
| Panel languages | Vietnamese (default), English | both |

## Install

Install the module from the public GitHub repository:

```sh
go get github.com/tinovn/tinoleaf/go@v0.4.0
```

Register the package in `bootstrap/app.go`. Import `sqlitefold` only when the app uses SQLite (it registers the `tinoleaf_fold` SQL function; without it, SQLite search falls back to nested `replace()` calls; PostgreSQL and MySQL do not need it):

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

`Query` and all five policies are required: a missing one stops the app at boot with a message saying how to fix it, as does any other panel mistake (a relationship without its resource, two resources with the same slug or model in a panel, duplicate widget ids, or invalid upload/relation config). A field of the wrong type for its column, entry, or input (money on a text field) does not compile. The full example is `go/examples/shop` (two-panel bakery shop `/admin` and `/warehouse`, Vietnamese data, resources, custom actions, infolists, relation managers, soft deletes, CSV export/import, uploads, notifications, profile/2FA and password reset, dashboard widgets with period comparison, custom pages, date-range and advanced filters, customizable tables, inline cell editing, shortcuts tabs and saved views, column summaries, tests).

## Security

The same rules as the Rust version (see the root README and `schema/v1/http-contract.md`): sign-in through `auth.Validate` then the panel's `Access` and `LoginGuard`, one uniform `422` for every refusal, throttling before the password is checked (NFKD-normalized account and IP 5 per 15 minutes, account 50 per hour, IP 20 per 15 minutes with IPv6 `/64`), optional TOTP two-step sign-in (`_login/2fa`, `tinoleaf:reset-2fa`), permission before validation (`403` before `422`), `Query(user)` on every load, selected relationships checked against the target resource's `Query`, writes that leave the scope rolled back, magic-byte file upload checks (`tinoleaf:prune-uploads`, `_files` with `nosniff` and `sandbox`), and the security headers on every panel response.

Differences from Rust that users can notice: Laravel Go encrypts the `XSRF-TOKEN` cookie (the renderer copies it unchanged into `X-XSRF-TOKEN` and the framework checks it, as `schema/v1/http-contract.md` §3 says); policies are `auth.Ability[U]` functions (`auth.Allow(user.IsAdmin)`); custom action input types may not define an `Authorize` method because `CanRun` decides access.

## Development

From `go/` (heavy runs on the Linux test machine; `ci-go` runs SQLite, `ci-db` PostgreSQL 18 and MySQL 8.4):

```sh
gofmt -l . && go vet ./... && go test -count=1 ./...
cd examples/shop && go vet ./... && go test -count=1 ./...
E2E_SHOP=go bash scripts/e2e.sh   # from the repository root: the renderer's e2e suite against the Go Shop
```

Running the Go suites against PostgreSQL 18 or MySQL 8.4 (in `go/` or `go/examples/shop`):

```sh
TINOLEAF_TEST_DATABASE_URL="postgres://postgres@127.0.0.1:5432/tinoleaf_test" \
  go test -count=1 ./...
TINOLEAF_TEST_DATABASE_URL="mysql://root@127.0.0.1:3306/tinoleaf_test" \
  go test -count=1 ./...
```
