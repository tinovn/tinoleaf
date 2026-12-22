package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"maps"
	"os"
	"reflect"
	"strconv"
	"testing"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/cache"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/mysql"
	"go.laravel.com/db/postgres"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/hash"
	"go.laravel.com/inertia"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/routing"
	"go.laravel.com/schema"
	"go.laravel.com/session"
	"go.laravel.com/web"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/internal/schematest"
)

// User is the test app's user: IsAdmin opens the panel, IsLocked is the app's own sign-in rule.
type User struct {
	ID            int64     `json:"id"`
	Name          string    `json:"name"`
	Email         string    `json:"email"`
	Password      string    `json:"-"`
	RememberToken *string   `json:"-"`
	IsAdmin       bool      `json:"is_admin"`
	IsLocked      bool      `json:"is_locked"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

func (u User) AuthIdentifier() string { return strconv.FormatInt(u.ID, 10) }
func (u User) AuthPassword() string   { return u.Password }
func (u User) AuthRememberToken() string {
	if u.RememberToken == nil {
		return ""
	}
	return *u.RememberToken
}

const password = "correct horse battery"

var migrations = []db.Migration{
	{Name: "0001_create_users_table", Run: func(ctx context.Context) error {
		return schema.Create(ctx, "users", func(t *schema.Blueprint) {
			t.ID()
			t.String("name")
			t.String("email").Unique()
			t.String("password")
			t.String("remember_token").Nullable()
			t.Boolean("is_admin").Default(false)
			t.Boolean("is_locked").Default(false)
			t.Timestamps()
		})
	}},
	{Name: "0002_create_sessions_table", Run: session.CreateTable},
	{Name: "0005_create_products_table", Run: func(ctx context.Context) error {
		return schema.Create(ctx, "products", func(t *schema.Blueprint) {
			t.ID()
			t.String("name")
			t.String("sku")
			t.ForeignID("category_id")
			t.BigInteger("price")
			t.Boolean("visible").Default(true)
			t.Timestamps()
		})
	}},
	{Name: "0004_create_categories_table", Run: func(ctx context.Context) error {
		return schema.Create(ctx, "categories", func(t *schema.Blueprint) {
			t.ID()
			t.String("name")
			t.Timestamps()
		})
	}},
	{Name: "0003_create_cache_tables", Run: cache.CreateTables},
	// Soft deletes: cakes go to the trash; a slice keeps its cake from being deleted for good.
	{Name: "0006_create_cakes_table", Run: func(ctx context.Context) error {
		if err := schema.Create(ctx, "cakes", func(t *schema.Blueprint) {
			t.ID()
			t.String("name")
			t.BigInteger("owner_id").Nullable()
			t.SoftDeletes()
			t.Timestamps()
		}); err != nil {
			return err
		}
		return schema.Create(ctx, "slices", func(t *schema.Blueprint) {
			t.ID()
			t.ForeignID("cake_id").Constrained()
			t.String("label")
			t.Timestamps()
		})
	}},
	// A combo joins categories through category_combo (NewMultiSelectRelation).
	{Name: "0007_create_combos_table", Run: createCombos},
	{Name: "0008_create_tinoleaf_notifications_table", Run: tinoleaf.CreateNotificationsTable},
	{Name: "0009_create_albums_table", Run: createAlbums},
	{Name: "0010_create_tinoleaf_two_factor_table", Run: tinoleaf.CreateTwoFactorTable},
	{Name: "0011_create_v17_items_table", Run: createV17Items},
	{Name: "0012_create_v18_tables", Run: createV18Tables},
	{Name: "0013_create_rel_orders_tables", Run: createRelOrdersTables},
	{Name: "0014_create_tinoleaf_table_preferences_table", Run: tinoleaf.CreateTablePreferencesTable},
	{Name: "0015_create_adv_orders_table", Run: createAdvOrdersTable},
	{Name: "0016_create_cell_edit_tables", Run: createCellEditTables},
	{Name: "0017_create_tinoleaf_saved_views_table", Run: tinoleaf.CreateSavedViewsTable},
}

func viewPanel(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }

func adminPanel() *tinoleaf.Panel[User] {
	return tinoleaf.NewPanel[User]("admin").Brand("Tiệm bánh <Lá>").
		Access(viewPanel).
		LoginGuard(func(u *User) bool { return !u.IsLocked })
}

// testDatabaseURL returns TINOLEAF_TEST_DATABASE_URL when set, else SQLite in-memory.
func testDatabaseURL() string {
	if u := os.Getenv("TINOLEAF_TEST_DATABASE_URL"); u != "" {
		return u
	}
	return "sqlite::memory:"
}

// newApp starts the test app: the panel, the app's own session guard and Inertia (added after the package,
// as the starter does), and two routes of the app outside the panel.
func newApp(t *testing.T, panels ...tinoleaf.AnyPanel) *laraveltest.Client {
	t.Helper()
	return newAppWithEnv(t, nil, panels...)
}

// newAppWithEnv is newApp with more environment variables, such as APP_URL.
func newAppWithEnv(t *testing.T, extra map[string]string, panels ...tinoleaf.AnyPanel) *laraveltest.Client {
	t.Helper()
	env := map[string]string{"DATABASE_URL": testDatabaseURL(), "BCRYPT_ROUNDS": "4", "CACHE_STORE": "database"}
	maps.Copy(env, extra)
	if len(panels) == 0 {
		panels = []tinoleaf.AnyPanel{adminPanel()}
	}
	return laraveltest.New(t, laravel.Options{
		Drivers:    []db.Driver{sqlite.Driver, postgres.Driver, mysql.Driver},
		Migrations: migrations,
		Packages:   []laravel.Package{tinoleaf.New(panels...)},
		Middleware: func(m *laravel.Middleware, _ *config.Config) {
			m.Web.Append(auth.Session[User]{}, inertia.Middleware{})
		},
		Routes: laravel.Routes{Web: func(route *routing.Router, _ *config.Config) {
			route.Get("/session-id", func(r *web.Request) *web.Response { return web.Text(r.Session().ID()) })
			route.Get("/signed-in", func(r *web.Request) *web.Response { return web.Text(strconv.FormatBool(auth.Check(r))) })
			// The app's own sign-in, outside the panel.
			route.Post("/app-login", func(r *web.Request) *web.Response {
				var in struct {
					Email string `json:"email"`
				}
				if err := r.ValidateInto(&in); err != nil {
					return web.Fail(err)
				}
				user, err := model.Query[User]().Where("email", "=", in.Email).First(r)
				if err != nil {
					return web.Fail(err)
				}
				if err := auth.Login(r, &user, false); err != nil {
					return web.Fail(err)
				}
				return web.NoContent()
			})
		}},
	}, laraveltest.Env(env), laraveltest.RefreshDatabase, laraveltest.FakeDisk("local"))
}

func makeUser(t *testing.T, c *laraveltest.Client, email string, admin, locked bool) *User {
	t.Helper()
	ctx := c.Context()
	hashed, err := hash.Make(ctx, password)
	if err != nil {
		t.Fatal(err)
	}
	u := User{Name: "Minh Anh", Email: email, Password: hashed, IsAdmin: admin, IsLocked: locked}
	if err := model.Create(ctx, &u); err != nil {
		t.Fatal(err)
	}
	return &u
}

// assertSchema checks a response body against the JSON Schema definition def.
func assertSchema(t *testing.T, def, body string) {
	t.Helper()
	schematest.Assert(t, def, []byte(body))
}

// sameJSON compares two JSON documents by value.
func sameJSON(t *testing.T, got, want []byte) {
	t.Helper()
	var g, w any
	if err := json.Unmarshal(got, &g); err != nil {
		t.Fatalf("got: %v: %s", err, got)
	}
	if err := json.Unmarshal(want, &w); err != nil {
		t.Fatalf("want: %v", err)
	}
	if !reflect.DeepEqual(g, w) {
		t.Fatalf("got %s\nwant %s", got, want)
	}
}
