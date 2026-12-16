package feature_test

import (
	"fmt"
	"strings"
	"testing"

	json "encoding/json/v2"

	"go.laravel.com/laraveltest"

	"github.com/tinovn/tinoleaf/go/examples/shop/database/factories"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

// The staff table: only the owner sees it and locks or unlocks an account. A locked account is signed out
// everywhere at once and cannot sign in until it is unlocked; nobody locks their own account. The account
// menu shows the role, and the profile page is on when the panel is not a public demo.

func staffMember(c *laraveltest.Client, role string) models.User {
	return c.Create(factories.User, func(u *models.User) { u.IsAdmin = true; u.Role = role })
}

func lockBody(staff models.User, reason string) map[string]any {
	return map[string]any{"key": fmt.Sprint(staff.ID), "data": map[string]any{"reason": reason}}
}

func TestOnlyTheOwnerSeesTheStaffTable(t *testing.T) {
	c := tests.New(t)
	owner, manager, other := staffMember(c, "owner"), staffMember(c, "manager"), admin(c)
	rows := c.ActingAs(&owner).GetJSON("/admin/_rows/staff").AssertOK()
	assertSchema(t, "Rows", rows)
	var body struct {
		Data []map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(rows.Body), &body); err != nil || len(body.Data) != 3 {
		t.Fatalf("rows %s (%v)", rows.Body, err)
	}
	c.ActingAs(&manager).GetJSON("/admin/_rows/staff").AssertForbidden()
	c.ActingAs(&other).GetJSON("/admin/_rows/staff").AssertForbidden()

	me := c.ActingAs(&owner).GetJSON("/admin/_me").AssertOK()
	assertSchema(t, "Me", me)
	if !strings.Contains(me.Body, `"roles":"Chủ cửa hàng"`) {
		t.Errorf("me %s", me.Body)
	}
}

func TestALockedAccountIsSignedOutAndCannotSignInUntilUnlocked(t *testing.T) {
	c := tests.New(t)
	owner, manager := staffMember(c, "owner"), staffMember(c, "manager")
	browser := c.NewBrowser()
	browser.PostJSON("/admin/_login", map[string]any{"email": manager.Email, "password": "password"}).AssertNoContent()

	boss := c.ActingAs(&owner)
	// A reason is required, nobody locks their own account, and only the owner locks.
	boss.PostJSON("/admin/_action/staff/lock", lockBody(manager, "")).AssertStatus(422)
	boss.PostJSON("/admin/_action/staff/lock", lockBody(owner, "Thử tự khoá chính mình")).AssertForbidden()
	c.ActingAs(&manager).PostJSON("/admin/_action/staff/lock", lockBody(owner, "Quản lý thử khoá chủ cửa hàng")).AssertForbidden()

	locked := boss.PostJSON("/admin/_action/staff/lock", lockBody(manager, "Nghỉ việc từ hôm nay")).AssertOK()
	assertSchema(t, "ActionResult", locked)
	if status := browser.GetJSON("/admin/_me").Status; status != 401 && status != 403 {
		t.Fatalf("open session after the lock: %d", status)
	}
	c.NewBrowser().PostJSON("/admin/_login", map[string]any{"email": manager.Email, "password": "password"}).AssertStatus(422)
	rows := boss.GetJSON("/admin/_rows/staff").AssertOK().Body
	if !strings.Contains(rows, "Nghỉ việc từ hôm nay") {
		t.Errorf("rows %s", rows)
	}

	boss.PostJSON("/admin/_action/staff/unlock", map[string]any{"key": fmt.Sprint(manager.ID)}).AssertOK()
	c.NewBrowser().PostJSON("/admin/_login", map[string]any{"email": manager.Email, "password": "password"}).AssertNoContent()
}

func TestTheProfilePageIsOn(t *testing.T) {
	c := tests.New(t)
	owner := staffMember(c, "owner")
	page := c.ActingAs(&owner).GetJSON("/admin/_schema?page=profile").AssertOK()
	assertSchema(t, "Page", page)
	for _, want := range []string{`"kind":"profile"`, `"two_factor":true`, `"area":"staff"`} {
		if !strings.Contains(page.Body, want) {
			t.Errorf("profile page lacks %s: %s", want, page.Body)
		}
	}
}
