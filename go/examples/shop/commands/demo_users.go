package commands

import (
	"context"
	"errors"
	"os"
	"unicode/utf8"

	"go.laravel.com/config"
	"go.laravel.com/console"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// DemoUsers creates the sample users of the panel's end-to-end tests: admin@example.com and
// admin2@example.com (they may use both panels), kho@example.com (only the Bếp & Kho panel) and
// user@example.com (no panel), with the password read
// from SHOP_ADMIN_PASSWORD. Only on a developer machine and in tests.
type DemoUsers struct{}

func (*DemoUsers) Name() string { return "shop:demo-users" }
func (*DemoUsers) Description() string {
	return "Tạo người dùng mẫu cho test e2e của panel (chỉ local và testing)"
}

func (*DemoUsers) Run(ctx context.Context, c *console.Console) error {
	if env := config.From(ctx).App.Env; env != config.Local && env != config.Testing {
		return errors.New("Chỉ chạy được khi APP_ENV là local hoặc testing.")
	}
	password := os.Getenv("SHOP_ADMIN_PASSWORD")
	if utf8.RuneCountInString(password) < 12 {
		return errors.New("Đặt SHOP_ADMIN_PASSWORD, ít nhất 12 ký tự.")
	}
	hashed, err := hash.Make(ctx, password)
	if err != nil {
		return err
	}
	for _, u := range []struct {
		email, name      string
		admin, warehouse bool
	}{
		{"admin@example.com", "Quản trị Shop", true, false},
		{"admin2@example.com", "Quản trị thứ hai", true, false},
		{"kho@example.com", "Nhân viên kho", false, true},
		{"user@example.com", "Người dùng Shop", false, false},
	} {
		_, _, err := model.UpdateOrCreate[models.User](ctx, db.Values{"email": u.email}, db.Values{
			"name": u.name, "password": hashed, "is_admin": u.admin, "is_warehouse": u.warehouse, "email_verified_at": date.Now(ctx),
		})
		if err != nil {
			return err
		}
	}
	if err := seedDemoNotificationsForEmail(ctx, "admin@example.com"); err != nil {
		return err
	}
	c.Success("Đã tạo admin@example.com, admin2@example.com, kho@example.com và user@example.com.")
	return nil
}
