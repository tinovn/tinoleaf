package commands

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"go.laravel.com/console"
	"go.laravel.com/date"
	"go.laravel.com/hash"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// MakeTinoleafUser creates a user who may use the admin panel.
type MakeTinoleafUser struct{}

func (*MakeTinoleafUser) Name() string        { return "make:tinoleaf-user" }
func (*MakeTinoleafUser) Description() string { return "Tạo người dùng quản trị" }

func (*MakeTinoleafUser) Run(ctx context.Context, c *console.Console) error {
	name, err := c.Ask(ctx, "Tên", console.Required())
	if err != nil {
		return err
	}
	// The panel's sign-in trims the email it is given, so the stored one is trimmed too.
	email, err := c.Ask(ctx, "Email", console.Required(), console.Validate(func(email string) error {
		if !strings.Contains(strings.TrimSpace(email), "@") {
			return errors.New("Nhập một địa chỉ email.")
		}
		return nil
	}))
	if err != nil {
		return err
	}
	password, err := c.Secret(ctx, "Mật khẩu", console.Required(), console.Validate(func(password string) error {
		if utf8.RuneCountInString(password) < 12 {
			return errors.New("Mật khẩu cần ít nhất 12 ký tự.")
		}
		return nil
	}))
	if err != nil {
		return err
	}
	hashed, err := hash.Make(ctx, password)
	if err != nil {
		return err
	}
	now := date.Now(ctx)
	user := models.User{Name: name, Email: strings.TrimSpace(email), Password: hashed, IsAdmin: true, Role: "owner", EmailVerifiedAt: &now}
	if err := model.Create(ctx, &user); err != nil {
		return err
	}
	c.Success("Đã tạo người dùng quản trị.")
	return nil
}
