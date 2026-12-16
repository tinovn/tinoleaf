package models

import (
	"context"
	"strconv"
	"time"

	"go.laravel.com/auth"
)

type User struct {
	ID              int64      `json:"id"`
	Name            string     `json:"name"`
	Email           string     `json:"email"`
	EmailVerifiedAt *time.Time `json:"email_verified_at"`
	Password        string     `json:"-"`
	RememberToken   *string    `json:"-"`
	IsAdmin         bool       `json:"is_admin"`
	IsWarehouse     bool       `json:"is_warehouse"`
	// Role shows in the account menu and the staff table: owner, manager or kitchen.
	Role string `json:"role"`
	// LockedAt is when the owner locked the account: it cannot sign in, and every session was ended.
	LockedAt   *time.Time `json:"locked_at"`
	LockReason *string    `json:"lock_reason"`
	CreatedAt  time.Time  `json:"created_at"`
	UpdatedAt  time.Time  `json:"updated_at"`
}

var _ auth.Authenticatable = User{}

func (u User) AuthIdentifier() string {
	return strconv.FormatInt(u.ID, 10)
}

func (u User) AuthPassword() string {
	return u.Password
}

func (u User) AuthRememberToken() string {
	if u.RememberToken == nil {
		return ""
	}

	return *u.RememberToken
}

func CurrentUser(ctx context.Context) *User {
	return auth.User[User](ctx)
}
