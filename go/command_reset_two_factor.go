package tinoleaf

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"strings"

	laravel "go.laravel.com"
	"go.laravel.com/console"
	"go.laravel.com/db"
)

// resetTwoFactor is tinoleaf:reset-2fa <email or id> [--table=users] [--lang=vi|en]: it turns two-step
// sign-in off for a user who lost both the phone and the recovery codes. Only someone with a shell on the
// server can run it.
type resetTwoFactor struct {
	table, lang string
}

func (*resetTwoFactor) Name() string        { return "tinoleaf:reset-2fa" }
func (*resetTwoFactor) Description() string { return "Turn two-step sign-in off for one user" }

func (*resetTwoFactor) Arguments() []laravel.Argument {
	return []laravel.Argument{{Name: "USER", Description: "The user's email, or their id", Required: true}}
}

func (c *resetTwoFactor) Flags(flags *flag.FlagSet) {
	flags.StringVar(&c.table, "table", "users", "the users `table`, to find an email in")
	flags.StringVar(&c.lang, "lang", "vi", "language of messages: vi or en")
}

func (c *resetTwoFactor) Run(ctx context.Context, out *console.Console) error {
	vi := c.lang != "en"
	pick := func(v, e string) string {
		if vi {
			return v
		}
		return e
	}
	user := ""
	if len(out.Args) > 0 {
		user = strings.TrimSpace(out.Args[0])
	}
	id := user
	if strings.Contains(user, "@") {
		if c.table == "" || strings.Trim(c.table, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.") != "" {
			return errors.New(pick("--table chỉ gồm chữ, số, `_` và `.`.", "--table may only hold letters, digits, `_` and `.`."))
		}
		// Whatever the id column's type: an integer, a UUID or text.
		ids, err := db.Table(c.table).Where("email", "=", user).Limit(1).Pluck[any](ctx, "id")
		if err != nil {
			return err
		}
		if len(ids) == 0 {
			return errors.New(pick(fmt.Sprintf("Không có tài khoản %s trong bảng %s.", user, c.table),
				fmt.Sprintf("No account %s in the %s table.", user, c.table)))
		}
		if raw, ok := ids[0].([]byte); ok {
			id = string(raw)
		} else {
			id = fmt.Sprint(ids[0])
		}
	}
	removed, err := removeTwoFactor(ctx, id)
	if err != nil {
		return err
	}
	if removed == 0 {
		out.Info(pick(fmt.Sprintf("Tài khoản %s chưa bật xác thực hai bước.", user), fmt.Sprintf("Two-step sign-in was not on for %s.", user)))
		return nil
	}
	out.Info(pick(fmt.Sprintf("Đã tắt xác thực hai bước của %s. Lần đăng nhập sau chỉ cần mật khẩu.", user),
		fmt.Sprintf("Turned two-step sign-in off for %s. The next sign-in needs only the password.", user)))
	return nil
}
