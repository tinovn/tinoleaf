package resources

import (
	"context"
	"fmt"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/policies"
	"github.com/tinovn/tinoleaf/go/examples/shop/services"
)

// staffRoles: stored value, label, colour.
var staffRoles = []struct {
	value, label string
	color        schema.Color
}{
	{"owner", "Chủ cửa hàng", schema.ColorSuccess},
	{"manager", "Quản lý", schema.ColorInfo},
	{"kitchen", "Bếp & Kho", schema.ColorWarning},
}

// RoleLabel is the label of a role for the staff table and the account menu, or "".
func RoleLabel(role string) string {
	for _, r := range staffRoles {
		if r.value == role {
			return r.label
		}
	}
	return ""
}

// LockStaffInput is the data of the "Khoá tài khoản" dialog.
type LockStaffInput struct {
	Reason string `json:"reason"`
}

// Rules validates the lock dialog input.
func (f *LockStaffInput) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Reason, rule.Required, rule.Min(5), rule.Max(500)))
}

// notOnPublicDemo refuses on a public demo: its accounts are shared, so the next visitor must still get in.
func notOnPublicDemo(ability auth.Ability[models.User]) auth.Ability[models.User] {
	return func(ctx context.Context, user *models.User) error {
		if services.PublicDemoOf(ctx) {
			return auth.Allow(false)
		}
		return ability(ctx, user)
	}
}

// docs:start staff-lock-action

func lockStaffAction() *tinoleaf.InputAction[LockStaffInput, models.User, models.User] {
	return tinoleaf.NewActionWithInput[LockStaffInput, models.User, models.User]("lock", "Khoá tài khoản").
		Icon(schema.IconLock).
		Color(schema.ColorDanger).
		Confirm("Khoá tài khoản", "Nhân viên bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho tới khi mở khoá.").
		ConfirmLabel("Khoá tài khoản").
		Field(tinoleaf.NewInputTextarea("reason", "Lý do khoá").Required().MaxLength(500).Rows(3)).
		CanRun(func(staff *models.User) auth.Ability[models.User] {
			return notOnPublicDemo(policies.StaffLock(staff))
		}).
		Handle(func(ctx tinoleaf.ActionContext[models.User], staff *models.User, in LockStaffInput) (tinoleaf.ActionOutcome, error) {
			values := db.Values{"locked_at": time.Now(), "lock_reason": strings.TrimSpace(in.Reason), "remember_token": nil}
			if err := model.Update(ctx, staff, values); err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			// Every session of that account ends now, also if it is unlocked later.
			if _, err := db.Table("sessions").WhereEq("user_id", staff.ID).Delete(ctx); err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			return tinoleaf.ActionWarning(fmt.Sprintf("Đã khoá tài khoản %s", staff.Name)), nil
		})
}

// docs:end

func unlockStaffAction() *tinoleaf.Action[models.User, models.User] {
	return tinoleaf.NewAction[models.User, models.User]("unlock", "Mở khoá").
		Icon(schema.IconKey).
		Color(schema.ColorSuccess).
		Confirm("Mở khoá tài khoản?", "Nhân viên đăng nhập lại được bằng mật khẩu của mình.").
		CanRun(func(staff *models.User) auth.Ability[models.User] {
			return notOnPublicDemo(policies.StaffUnlock(staff))
		}).
		Handle(func(ctx tinoleaf.ActionContext[models.User], staff *models.User) (tinoleaf.ActionOutcome, error) {
			if err := model.Update(ctx, staff, db.Values{"locked_at": nil, "lock_reason": nil}); err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			return tinoleaf.ActionSuccess(fmt.Sprintf("Đã mở khoá tài khoản %s", staff.Name)), nil
		})
}

// Staff is the staff table: the owner sees who may use a panel, locks an account (a reason is required) and
// unlocks it. Administrators are created with make:tinoleaf-user; roles change in the database.
func Staff() *tinoleaf.Resource[models.User, models.User] {
	lock, unlock := lockStaffAction(), unlockStaffAction()
	return &tinoleaf.Resource[models.User, models.User]{
		Slug:        "staff",
		Icon:        schema.IconUsers,
		Label:       "nhân viên",
		PluralLabel: "Nhân viên",
		Table: func(u *models.User) *tinoleaf.Table {
			role := tinoleaf.NewBadgeColumn(&u.Role).Label("Vai trò")
			for _, r := range staffRoles {
				role.Option(r.value, r.label, r.color)
			}
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&u.Name).Label("Họ tên").Searchable().Sortable()).
				Column(tinoleaf.NewTextColumn(&u.Email).Label("Email").Searchable()).
				Column(role).
				Column(tinoleaf.NewDateColumn(&u.LockedAt).Label("Khoá lúc").Sortable()).
				Column(tinoleaf.NewTextColumn(&u.LockReason).Label("Lý do khoá").Limit(40)).
				DefaultSort(&u.Name, tinoleaf.Asc).
				Action(lock).
				Action(unlock)
		},
		// Only people who may use a panel: shoppers are not staff. The OR stays in its own group, so that the
		// conditions Tinoleaf adds (the record's key, search) apply to both sides.
		Query: func(context.Context, *models.User) *model.Builder[models.User] {
			return model.Query[models.User]().WhereGroup(func(q *model.Builder[models.User]) *model.Builder[models.User] {
				return q.WhereEq("is_admin", true).OrWhereEq("is_warehouse", true)
			})
		},
		CanViewAny: policies.StaffViewAny,
		CanView:    policies.StaffView,
		CanCreate:  policies.StaffNone,
		CanUpdate:  policies.StaffChange,
		CanDelete:  policies.StaffChange,
	}
}
