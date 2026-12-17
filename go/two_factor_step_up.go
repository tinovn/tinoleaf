package tinoleaf

import (
	"context"
	"errors"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/rate"
)

// TOTPResult is the answer of VerifyTOTP. Only TOTPVerified means the user typed a right code.
type TOTPResult int

const (
	// TOTPInvalid: the code was wrong, malformed, not 6 digits (recovery codes are not taken here), or
	// already used, here or at sign-in.
	TOTPInvalid TOTPResult = iota
	// TOTPVerified: the code was right; its time step is now used, so it is refused from now on, at sign-in
	// too.
	TOTPVerified
	// TOTPLocked: too many codes were tried for this account or from this address in the last 5 minutes,
	// here and at the panel's sign-in together: try again later.
	TOTPLocked
	// TOTPNotEnrolled: the user has not turned two-step sign-in on.
	TOTPNotEnrolled
)

// String names the result: "verified", "invalid", "locked" or "not_enrolled".
func (r TOTPResult) String() string {
	switch r {
	case TOTPVerified:
		return "verified"
	case TOTPLocked:
		return "locked"
	case TOTPNotEnrolled:
		return "not_enrolled"
	default:
		return "invalid"
	}
}

var (
	// errNoPanelRequest is VerifyTOTP's error outside a panel request.
	errNoPanelRequest = errors.New("tinoleaf: VerifyTOTP works only while a panel handles a request, such as in a custom action handler")
	// errNoUser is VerifyTOTP's error for a nil user.
	errNoUser = errors.New("tinoleaf: VerifyTOTP needs a user")
	// errNotRequestUser is VerifyTOTP's error for another account than the request's signed-in user.
	errNotRequestUser = errors.New("tinoleaf: VerifyTOTP checks only the signed-in user of the panel request, not another account")
	// errDatabaseCacheInTransaction is VerifyTOTP's error inside a transaction with the database cache store.
	errDatabaseCacheInTransaction = errors.New("tinoleaf: VerifyTOTP cannot count codes in the database cache store inside a transaction (a rollback would take the count back); set CACHE_STORE to redis, or memory for a single process")
)

// VerifyTOTP checks a 6-digit code from the user's authenticator app again, for application code that guards
// a sensitive action (a payout, a refund) behind a fresh code:
//
//	Handle(func(ctx tinoleaf.ActionContext[User], payout *Payout, in ApproveInput) (tinoleaf.ActionOutcome, error) {
//		result, err := tinoleaf.VerifyTOTP(ctx, ctx.User, in.Code)
//		if err != nil {
//			return tinoleaf.ActionOutcome{}, err
//		}
//		if result != tinoleaf.TOTPVerified {
//			return tinoleaf.ActionDanger("Mã xác thực không đúng."), nil
//		}
//		// ...
//	})
//
// It shares the panel sign-in's state, so the two cannot be played against each other: a time step used
// here is refused at sign-in and the other way round, and every code tried here counts against the same
// limits as the second step of the panel's sign-in (5 codes per account and per IP address in 5 minutes), a
// right code clearing the account's count. The secret never leaves Tinoleaf.
//
// Call it with the context of a panel request (an ActionContext, the context of Create, Update, Delete or
// BeforeReorder), for the user signed in to that request: the limits belong to that panel and that
// request's address (see RequestContext). With any other context, or for another account, it returns an
// error rather than an answer.
//
// Custom actions and write hooks run in a database transaction, which a failing handler rolls back:
//   - The count of codes tried lives in the application's cache. With the database cache store it would
//     roll back with the transaction, so inside a transaction that store is refused with an error; use
//     redis (or memory for a single process).
//   - The time step a right code used is marked used again as soon as the panel's request ends, so the
//     code stays used even when the transaction rolled back.
//
// An error (outside a panel request, for another account than the request's signed-in user, inside a transaction with the database cache store, a failing
// database or cache, a TOTPSecretCipher that cannot decrypt the secret) never means the code was right.
func VerifyTOTP[U auth.Authenticatable](ctx context.Context, user *U, code string) (TOTPResult, error) {
	scope, ok := requestScopeOf(ctx)
	if !ok {
		return TOTPInvalid, errNoPanelRequest
	}
	if user == nil {
		return TOTPInvalid, errNoUser
	}
	userID := (*user).AuthIdentifier()
	if userID != scope.request.UserID {
		return TOTPInvalid, errNotRequestUser
	}
	if db.InTransaction(ctx) && config.From(ctx).Cache.Store == "database" {
		return TOTPInvalid, errDatabaseCacheInTransaction
	}
	row, err := twoFactorEnabled(ctx, userID)
	if err != nil {
		return TOTPInvalid, err
	}
	if row == nil {
		return TOTPNotEnrolled, nil
	}
	code = strings.TrimSpace(code)
	if code == "" {
		return TOTPInvalid, nil
	}
	// Taken before the code is checked, as at sign-in, so parallel requests cannot all pass a read-only check
	// before a failure is counted.
	byIP, byAccount := twoFactorCounters(scope.request.PanelID, userID, scope.request.IP)
	for _, counter := range []string{byIP, byAccount} {
		if _, err := rate.Attempt(ctx, counter, twoFactorLimit); err != nil {
			if _, refused := errors.AsType[*rate.TooManyAttemptsError](err); refused {
				return TOTPLocked, nil
			}
			return TOTPInvalid, err
		}
	}
	step, err := row.matchingStep(ctx, scope.cipher, code)
	if err != nil {
		return TOTPInvalid, err
	}
	accepted := false
	if step != 0 {
		if accepted, err = row.useStep(ctx, step); err != nil {
			return TOTPInvalid, err
		}
	}
	if !accepted {
		return TOTPInvalid, nil
	}
	scope.useStep(userID, step)
	if err := rate.Clear(ctx, byAccount); err != nil {
		return TOTPInvalid, err
	}
	return TOTPVerified, nil
}
