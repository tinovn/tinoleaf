package commands

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"path/filepath"
	"slices"
	"strings"

	"go.laravel.com/config"
	"go.laravel.com/console"

	"github.com/tinovn/tinoleaf/go/internal/commands/modelparse"
)

// Install is tinoleaf:install [--path=/admin] [--lang=vi|en]: the admin panel, its policy, a command that
// makes an admin user and a test, in the app's folders (admin/, policies/, commands/).
type Install struct {
	path string
	lang string
}

func (*Install) Name() string { return "tinoleaf:install" }
func (*Install) Description() string {
	return "Create the Tinoleaf admin panel, its policy and make:tinoleaf-user"
}

func (i *Install) Flags(flags *flag.FlagSet) {
	flags.StringVar(&i.path, "path", "/admin", "the panel's `path`")
	flags.StringVar(&i.lang, "lang", "vi", "language of messages and comments: vi or en")
}

func (i *Install) Run(ctx context.Context, c *console.Console) error {
	lang, err := parseLang(i.lang)
	if err != nil {
		return err
	}
	if !validPanelPath(i.path) {
		return errors.New(lang.pick("--path viết như /admin: chữ thường, số, - và _.", "Write --path like /admin: lowercase letters, digits, - and _."))
	}
	cfg := config.From(ctx)
	base := cfg.App.BasePath
	module, err := modulePath(base)
	if err != nil {
		return fmt.Errorf("%s: %w", lang.pick("Không đọc được go.mod của app", "Could not read the app's go.mod"), err)
	}
	user, _ := modelparse.Parse(filepath.Join(base, "models"), "User")
	files, err := installFiles(i.path, cfg.App.Name, module, user, lang)
	if err != nil {
		return err
	}
	for _, f := range []struct{ path, contents string }{
		{"admin/panel.go", files.panel},
		{"policies/admin.go", files.adminPolicy},
	} {
		if _, err := writeNew(c, lang, base, f.path, f.contents); err != nil {
			return err
		}
	}
	if files.makeUser != "" {
		if _, err := writeNew(c, lang, base, "commands/make_tinoleaf_user.go", files.makeUser); err != nil {
			return err
		}
		c.Info(lang.pick("Thêm vào commands.All (commands/commands.go):", "Add to commands.All (commands/commands.go):"))
		c.Line("\t&MakeTinoleafUser{},")
	} else {
		c.Warn(lang.pick(
			"User không giống User của starter (thiếu Name, Email, Password string hoặc có trường bắt buộc khác): không sinh make:tinoleaf-user. Tạo người dùng quản trị bằng seeder hoặc lệnh của app.",
			"User differs from the starter's (no Name, Email or Password string, or other required fields): make:tinoleaf-user was not written. Create an admin with a seeder or a command of the app."))
	}
	if _, err := writeNew(c, lang, base, "admin/panel_test.go", files.test); err != nil {
		return err
	}
	c.Info(lang.pick("Trong bootstrap/app.go, đăng ký panel (thay dòng tinoleaf.New() nếu đã có):", "In bootstrap/app.go, register the panel (replace tinoleaf.New() if it is there):"))
	c.Line("\tPackages: []laravel.Package{tinoleaf.New(admin.Panel())},")
	c.Info(lang.pick("và thêm vào import:", "and add to the imports:"))
	c.Line("\ttinoleaf \"github.com/tinovn/tinoleaf/go\"\n\t\"" + module + "/admin\"")
	for _, w := range files.warnings {
		c.Warn(w)
	}
	return nil
}

func parseLang(s string) (Lang, error) {
	switch Lang(s) {
	case Vi, En:
		return Lang(s), nil
	}
	return Vi, errors.New("--lang must be vi or en")
}

type installed struct {
	panel, adminPolicy, makeUser, test string
	warnings                           []string
}

// guard is one check of LoginGuard, by column: a flag (bool) or a nullable timestamp or secret (pointer).
type guard struct {
	column  string
	flag    bool
	expr    func(field string) string
	refuses [2]string
}

var (
	locked     = [2]string{"bị khoá", "locked"}
	banned     = [2]string{"bị cấm hoặc tạm ngưng", "banned or suspended"}
	inactive   = [2]string{"không hoạt động", "inactive"}
	twoFactor  = [2]string{"đã bật 2FA (Tinoleaf 0.1 chưa có bước 2FA)", "with 2FA (Tinoleaf 0.1 has no 2FA step)"}
	unverified = [2]string{"chưa xác minh email", "with an unverified email"}

	not    = func(f string) string { return "!user." + f }
	is     = func(f string) string { return "user." + f }
	unset  = func(f string) string { return "user." + f + " == nil" }
	isSet  = func(f string) string { return "user." + f + " != nil" }
	guards = []guard{
		{"is_locked", true, not, locked},
		{"locked_at", false, unset, locked},
		{"is_banned", true, not, banned},
		{"banned_at", false, unset, banned},
		{"is_blocked", true, not, banned},
		{"blocked_at", false, unset, banned},
		{"is_suspended", true, not, banned},
		{"suspended_at", false, unset, banned},
		{"is_active", true, is, inactive},
		{"is_disabled", true, not, inactive},
		{"disabled_at", false, unset, inactive},
		{"two_factor_secret", false, unset, twoFactor},
		{"two_factor_confirmed_at", false, unset, twoFactor},
		{"email_verified_at", false, isSet, unverified},
	}
)

func installFiles(path, appName, module string, user *modelparse.Model, lang Lang) (installed, error) {
	field := func(column string) (modelparse.Field, bool) {
		if user == nil {
			return modelparse.Field{}, false
		}
		for _, f := range user.Fields {
			if f.Column == column {
				return f, true
			}
		}
		return modelparse.Field{}, false
	}
	isFlag := func(f modelparse.Field) bool { return f.Kind == modelparse.KindBool && !f.Pointer }
	isText := func(f modelparse.Field) bool { return f.Kind == modelparse.KindString && !f.Pointer }
	var out installed

	policy := map[string]any{
		"Module": module,
		"Header": lang.pick("quyết định ai được vào panel quản trị và được làm gì với từng model. Không đọc biến môi trường: quyền nằm trong mã.",
			"decides who may use the admin panel and what they may do with each model. Nothing comes from environment variables: access lives in code."),
	}
	admin, hasAdmin := field("is_admin")
	email, hasEmail := field("email")
	verified, hasVerified := field("email_verified_at")
	switch {
	case hasAdmin && isFlag(admin):
		policy["ViewUser"], policy["ViewBody"] = "user", "\treturn auth.Allow(user."+admin.Name+")"
		policy["ViewDoc"] = lang.pick("người có "+admin.Name+" vào được panel.", "users with "+admin.Name+" may use the panel.")
	case hasEmail && isText(email) && hasVerified && verified.Pointer:
		out.warnings = append(out.warnings, lang.pick(
			"User không có IsAdmin: chưa ai vào được panel. Thêm email vào AdminEmails trong policies/admin.go, hoặc sửa ViewPanel.",
			"User has no IsAdmin: nobody may use the panel yet. Add emails to AdminEmails in policies/admin.go, or edit ViewPanel."))
		policy["Emails"] = true
		policy["EmailsDoc"] = lang.pick("TODO(tinoleaf): email được vào panel. Rỗng: không ai vào được.", "TODO(tinoleaf): emails that may use the panel. Empty: nobody may.")
		policy["ViewUser"], policy["ViewBody"] = "user", "\treturn auth.Allow(slices.Contains(AdminEmails, user."+email.Name+"))"
		policy["ViewDoc"] = lang.pick("người có email trong AdminEmails vào được panel.", "users listed in AdminEmails may use the panel.")
	default:
		if user == nil {
			out.warnings = append(out.warnings, lang.pick(
				"Không đọc được User (models/): ViewPanel từ chối mọi người; sửa trước khi dùng panel.",
				"Could not read User (models/): ViewPanel refuses everyone; edit it before using the panel."))
		} else {
			out.warnings = append(out.warnings, lang.pick(
				"User không có IsAdmin hay email đã xác minh: ViewPanel từ chối mọi người; sửa trước khi dùng panel.",
				"User has no IsAdmin nor a verified email: ViewPanel refuses everyone; edit it before using the panel."))
		}
		policy["ViewUser"] = "_"
		policy["ViewBody"] = "\t// " + lang.pick("TODO(tinoleaf): ai được vào panel?", "TODO(tinoleaf): who may use the panel?") + "\n\treturn auth.Allow(false)"
		policy["ViewDoc"] = lang.pick("chưa ai vào được panel.", "nobody may use the panel yet.")
	}

	var exprs []string
	var refused []string
	for _, g := range guards {
		f, ok := field(g.column)
		if !ok {
			continue
		}
		if g.flag && !isFlag(f) || !g.flag && !f.Pointer {
			kind := lang.pick("không phải bool", "is not a bool")
			if !g.flag {
				kind = lang.pick("không phải con trỏ", "is not a pointer")
			}
			out.warnings = append(out.warnings, fmt.Sprintf(lang.pick("User.%s %s: LoginGuard bỏ qua; tự thêm nếu cần.", "User.%s %s: LoginGuard skips it; add it by hand if needed."), f.Name, kind))
			continue
		}
		exprs = append(exprs, g.expr(f.Name))
		who := lang.pick(g.refuses[0], g.refuses[1])
		if !slices.Contains(refused, who) {
			refused = append(refused, who)
		}
	}
	if len(exprs) == 0 {
		out.warnings = append(out.warnings, lang.pick(
			"User không có trường khoá, cấm, 2FA hay xác minh email: LoginGuard cho mọi người qua. Kiểm lại policies/admin.go.",
			"User has no locked, banned, 2FA or email verification field: LoginGuard lets everyone through. Check policies/admin.go."))
		policy["GuardUser"] = "_"
		policy["GuardBody"] = "\t// " + lang.pick("TODO(tinoleaf): chặn tài khoản bị khoá hoặc chưa xác minh, nếu app có.", "TODO(tinoleaf): refuse locked or unverified accounts, if the app has them.") + "\n\treturn true"
		policy["GuardDoc"] = lang.pick("mọi tài khoản đăng nhập được.", "every account may sign in.")
	} else {
		policy["GuardUser"] = "user"
		policy["GuardBody"] = "\treturn " + strings.Join(exprs, " &&\n\t\t")
		policy["GuardDoc"] = lang.pick("từ chối tài khoản "+strings.Join(refused, ", ")+". Tinoleaf hỏi khi đăng nhập và ở mọi request.",
			"refuses accounts that are "+strings.Join(refused, ", ")+". Tinoleaf asks at sign-in and on every request.")
	}

	var err error
	if out.adminPolicy, err = render("admin_policy.go.tmpl", policy); err != nil {
		return out, err
	}
	if out.panel, err = render("admin_panel.go.tmpl", map[string]any{
		"Module": module, "ID": strings.ReplaceAll(path[1:], "/", "-"), "Path": path, "Brand": appName,
		"Header": lang.pick("là panel quản trị: Tinoleaf vẽ từ các khai báo này. Thêm resource bằng make:tinoleaf-resource.",
			"is the admin panel: Tinoleaf draws it from these declarations. Add resources with make:tinoleaf-resource."),
		"Doc": lang.pick("là panel quản trị ở "+path+".", "is the admin panel at "+path+"."),
	}); err != nil {
		return out, err
	}
	if out.test, err = render("admin_test.go.tmpl", map[string]any{"Module": module, "Path": path}); err != nil {
		return out, err
	}
	if starterLike(user) {
		_, adminFlag := field("is_admin")
		if out.makeUser, err = render("make_user.go.tmpl", map[string]any{
			"Module": module, "IsAdmin": adminFlag && isFlag(admin), "Verified": hasVerified && verified.Pointer && verified.Kind == modelparse.KindTime,
			"Doc":         lang.pick("tạo người dùng vào được panel quản trị.", "creates a user who may use the admin panel."),
			"Description": lang.pick("Tạo người dùng quản trị", "Create an admin user"),
			"AskName":     lang.pick("Tên", "Name"), "AskEmail": "Email", "AskPassword": lang.pick("Mật khẩu", "Password"),
			"BadEmail":      lang.pick("Nhập một địa chỉ email.", "Enter an email address."),
			"ShortPassword": lang.pick("Mật khẩu cần ít nhất 12 ký tự.", "The password needs at least 12 characters."),
			"Done":          lang.pick("Đã tạo người dùng quản trị.", "Created the admin user."),
		}); err != nil {
			return out, err
		}
	}
	return out, nil
}

// starterLike: User has Name, Email and Password strings, and every other column is the key, a timestamp
// the app sets, nullable, a bool or filled by the database.
func starterLike(user *modelparse.Model) bool {
	if user == nil {
		return false
	}
	need := map[string]bool{"Name": false, "Email": false, "Password": false}
	for _, f := range user.Fields {
		if _, ok := need[f.Name]; ok {
			need[f.Name] = f.Kind == modelparse.KindString && !f.Pointer
			continue
		}
		if f.Column == "" || f.Key || f.Pointer || f.Default || f.Kind == modelparse.KindBool ||
			f.Column == "created_at" || f.Column == "updated_at" {
			continue
		}
		return false
	}
	return need["Name"] && need["Email"] && need["Password"]
}
