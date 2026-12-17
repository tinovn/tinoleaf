package tinoleaf

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base32"
	"encoding/base64"
	"encoding/binary"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"image/color"
	"strings"
	"time"

	"github.com/boombuler/barcode/qr"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/model"
	lschema "go.laravel.com/schema"
)

// TwoFactorTable is the table that CreateTwoFactorTable makes: one row per user who started or turned on
// two-step sign-in, the secret encrypted with the app key, recovery codes kept only as hashes.
const TwoFactorTable = "tinoleaf_two_factor"

// totpPeriod is the seconds per code (RFC 6238).
const totpPeriod = 30

// recoveryCodeCount is the number of recovery codes made at once.
const recoveryCodeCount = 8

// recoveryAlphabet is Crockford base32 in upper case: no I, L, O, U.
const recoveryAlphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

var base32NoPad = base32.StdEncoding.WithPadding(base32.NoPadding)

// TOTPSecretCipher encrypts the TOTP secrets kept in TwoFactorTable with the application's own key or key
// service instead of APP_KEY. Register it once for the whole application with Package.TOTPCipher; without
// one, the secrets are encrypted with APP_KEY as before.
//
// Tinoleaf calls Encrypt when a user sets up two-step sign-in, before anything is stored, and Decrypt each
// time it checks a code (sign-in, confirming the setup, VerifyTOTP). An error from either one fails that
// request: nothing is stored, no code is accepted, and Tinoleaf never falls back to APP_KEY or to the plain
// secret. userID is the user's AuthIdentifier, to bind the stored value to its user (as associated data,
// say).
type TOTPSecretCipher interface {
	// Encrypt returns the text to store for the base32 secret of the user userID.
	Encrypt(ctx context.Context, userID, secret string) (string, error)
	// Decrypt returns the base32 secret back from the text Encrypt stored for the user userID.
	Decrypt(ctx context.Context, userID, stored string) (string, error)
}

// sealTOTPSecret is the stored form of secret: the application's cipher when it has one, else APP_KEY. A
// cipher that hands back the secret itself (or nothing) is refused, so a mistake in it cannot store the
// secret in plain text.
func sealTOTPSecret(ctx context.Context, cipher TOTPSecretCipher, userID, secret string) (string, error) {
	if cipher == nil {
		return crypt.EncryptString(ctx, secret)
	}
	stored, err := cipher.Encrypt(ctx, userID, secret)
	if err != nil {
		return "", err
	}
	if stored == "" || strings.Contains(stored, secret) {
		return "", errors.New("tinoleaf: the TOTP secret cipher returned the secret unencrypted; nothing was stored")
	}
	return stored, nil
}

// openTOTPSecret is the base32 secret from its stored form, through the same cipher as sealTOTPSecret.
// Anything but a secret of at least 128 bits (Tinoleaf makes 160) is an error: an empty or short key would
// make every code guessable.
func openTOTPSecret(ctx context.Context, cipher TOTPSecretCipher, userID, stored string) (string, error) {
	var secret string
	var err error
	if cipher == nil {
		secret, err = crypt.DecryptString(ctx, stored)
	} else {
		secret, err = cipher.Decrypt(ctx, userID, stored)
	}
	if err != nil {
		return "", err
	}
	if key, err := base32NoPad.DecodeString(secret); err != nil || len(key) < 16 {
		return "", errors.New("tinoleaf: the stored TOTP secret did not decrypt to a base32 secret of at least 128 bits")
	}
	return secret, nil
}

// CreateTwoFactorTable creates the two-step sign-in table. Register it in
// database/migrations/migrations.go:
//
//	{Name: "2026_12_17_000004_create_tinoleaf_two_factor_table", Run: tinoleaf.CreateTwoFactorTable}
func CreateTwoFactorTable(ctx context.Context) error {
	return lschema.Create(ctx, TwoFactorTable, func(table *lschema.Blueprint) {
		table.ID()
		table.String("user_id").Unique()
		table.Text("secret")
		table.Text("recovery_codes").Nullable()
		table.BigInteger("last_step")
		table.Timestamp("confirmed_at").Nullable()
		table.Timestamps()
	})
}

// twoFactor is one row of the two-step sign-in table.
type twoFactor struct {
	ID     int64
	UserID string
	// Secret is the base32 secret, encrypted with the app key.
	Secret string
	// RecoveryCodes is a JSON array of password hashes, one per unused recovery code.
	RecoveryCodes *string
	// LastStep is the time step of the last code accepted (0 before the first): a code is never accepted
	// twice.
	LastStep int64
	// ConfirmedAt is set once the user typed a first code: two-step sign-in is on only then.
	ConfirmedAt *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (twoFactor) TableName() string { return TwoFactorTable }

// twoFactorOf is the user's row, confirmed or not; nil when there is none.
func twoFactorOf(ctx context.Context, userID string) (*twoFactor, error) {
	rows, err := model.Query[twoFactor]().Where("user_id", "=", userID).Limit(1).Get(ctx)
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	return &rows[0], nil
}

// twoFactorEnabled is the user's row when two-step sign-in is on; nil otherwise.
func twoFactorEnabled(ctx context.Context, userID string) (*twoFactor, error) {
	row, err := twoFactorOf(ctx, userID)
	if err != nil || row == nil || row.ConfirmedAt == nil {
		return nil, err
	}
	return row, nil
}

// startTwoFactor makes a new unconfirmed secret for the user, replacing an unconfirmed one, and returns it
// in base32. The secret is encrypted with cipher (the application's, or APP_KEY when nil).
func startTwoFactor(ctx context.Context, cipher TOTPSecretCipher, userID string) (string, error) {
	secret, err := newTOTPSecret()
	if err != nil {
		return "", err
	}
	encrypted, err := sealTOTPSecret(ctx, cipher, userID, secret)
	if err != nil {
		return "", err
	}
	if _, err := removeTwoFactor(ctx, userID); err != nil {
		return "", err
	}
	row := twoFactor{UserID: userID, Secret: encrypted}
	if err := model.Create(ctx, &row); err != nil {
		return "", err
	}
	return secret, nil
}

// removeTwoFactor turns two-step sign-in off for the user and returns the rows removed.
func removeTwoFactor(ctx context.Context, userID string) (int64, error) {
	return model.Query[twoFactor]().Where("user_id", "=", userID).Delete(ctx)
}

// matchingStep is the time step the code matches (now, or one step either side), when it is later than the
// last step used; 0 when none does. The secret is decrypted with cipher (the application's, or APP_KEY when
// nil); a failure to decrypt is an error, never a wrong code.
func (t *twoFactor) matchingStep(ctx context.Context, cipher TOTPSecretCipher, code string) (int64, error) {
	secret, err := openTOTPSecret(ctx, cipher, t.UserID, t.Secret)
	if err != nil {
		return 0, err
	}
	return matchingStep(secret, code, nowStep(), t.LastStep), nil
}

// useStep takes step as used and turns two-step sign-in on if it was not yet. False when another request
// took this step or a later one first: the update only matches while last_step is lower, so two requests
// with one code cannot both pass.
func (t *twoFactor) useStep(ctx context.Context, step int64) (bool, error) {
	confirmed := time.Now()
	if t.ConfirmedAt != nil {
		confirmed = *t.ConfirmedAt
	}
	taken, err := model.Query[twoFactor]().
		Where("id", "=", t.ID).
		Where("last_step", "<", step).
		Update(ctx, db.Values{"last_step": step, "confirmed_at": confirmed})
	return taken == 1, err
}

// keepStepUsed marks step used for the user again unless a later one already is: after a step-up whose
// transaction rolled back. It changes nothing when the first mark was kept.
func keepStepUsed(ctx context.Context, userID string, step int64) error {
	_, err := model.Query[twoFactor]().
		Where("user_id", "=", userID).
		Where("last_step", "<", step).
		Update(ctx, db.Values{"last_step": step})
	return err
}

// newRecoveryCodes replaces the recovery codes with new ones and returns them, to be shown once.
func (t *twoFactor) newRecoveryCodes(ctx context.Context) ([]string, error) {
	codes := make([]string, recoveryCodeCount)
	hashes := make([]string, recoveryCodeCount)
	for i := range codes {
		code, err := newRecoveryCode()
		if err != nil {
			return nil, err
		}
		hashed, err := hash.Make(ctx, code)
		if err != nil {
			return nil, err
		}
		codes[i], hashes[i] = code, hashed
	}
	list, err := json.Marshal(hashes)
	if err != nil {
		return nil, err
	}
	if _, err := model.Query[twoFactor]().Where("id", "=", t.ID).
		Update(ctx, db.Values{"recovery_codes": string(list)}); err != nil {
		return nil, err
	}
	return codes, nil
}

// recoveryCodesLeft is how many recovery codes are still unused.
func (t *twoFactor) recoveryCodesLeft() (int, error) {
	if t.RecoveryCodes == nil {
		return 0, nil
	}
	var hashes []string
	if err := json.Unmarshal([]byte(*t.RecoveryCodes), &hashes); err != nil {
		return 0, err
	}
	return len(hashes), nil
}

// useRecoveryCode uses one recovery code: true, and the code is gone, when it was one of the unused codes.
func (t *twoFactor) useRecoveryCode(ctx context.Context, code string) (bool, error) {
	if t.RecoveryCodes == nil {
		return false, nil
	}
	var hashes []string
	if err := json.Unmarshal([]byte(*t.RecoveryCodes), &hashes); err != nil {
		return false, err
	}
	typed := normalizeRecoveryCode(code)
	for i, stored := range hashes {
		if !hash.Check(typed, stored) {
			continue
		}
		left, err := json.Marshal(append(hashes[:i:i], hashes[i+1:]...))
		if err != nil {
			return false, err
		}
		// Only while the list is the one read: two requests with one code cannot both use it.
		taken, err := model.Query[twoFactor]().
			Where("id", "=", t.ID).
			Where("recovery_codes", "=", *t.RecoveryCodes).
			Update(ctx, db.Values{"recovery_codes": string(left)})
		return taken == 1, err
	}
	return false, nil
}

// newTOTPSecret is 20 random bytes in base32 (160 bits, as RFC 4226 recommends).
func newTOTPSecret() (string, error) {
	buf := make([]byte, 20)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base32NoPad.EncodeToString(buf), nil
}

// newRecoveryCode is XXXXX-XXXXX from recoveryAlphabet: 50 random bits.
func newRecoveryCode() (string, error) {
	buf := make([]byte, 10)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	var code strings.Builder
	for i, b := range buf {
		if i == 5 {
			code.WriteByte('-')
		}
		// 256 is a multiple of 32: masking keeps every letter equally likely.
		code.WriteByte(recoveryAlphabet[b&31])
	}
	return code.String(), nil
}

// normalizeRecoveryCode is a typed recovery code as stored: upper case, without spaces, with its dash.
func normalizeRecoveryCode(code string) string {
	var plain strings.Builder
	for _, r := range code {
		switch {
		case r >= '0' && r <= '9', r >= 'A' && r <= 'Z':
			plain.WriteRune(r)
		case r >= 'a' && r <= 'z':
			plain.WriteRune(r - 'a' + 'A')
		}
	}
	s := plain.String()
	if len(s) == 10 {
		return s[:5] + "-" + s[5:]
	}
	return s
}

// isRecoveryCode says whether the code looks like a recovery code rather than a 6-digit one.
func isRecoveryCode(code string) bool {
	n := 0
	for _, r := range code {
		if r >= '0' && r <= '9' || r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' {
			n++
		}
	}
	return n == 10
}

func nowStep() int64 {
	return time.Now().Unix() / totpPeriod
}

// totpCodeAt is the 6-digit code of the base32 secret at time step step (RFC 4226 with the RFC 6238
// counter); "" when the secret is not base32.
func totpCodeAt(secret string, step int64) string {
	key, err := base32NoPad.DecodeString(secret)
	if err != nil || step < 0 {
		return ""
	}
	mac := hmac.New(sha1.New, key)
	_ = binary.Write(mac, binary.BigEndian, uint64(step))
	digest := mac.Sum(nil)
	offset := digest[len(digest)-1] & 0x0f
	value := binary.BigEndian.Uint32(digest[offset:offset+4]) & 0x7fffffff
	return fmt.Sprintf("%06d", value%1_000_000)
}

// matchingStep is the step in now-1..now+1 whose code is code, when it is later than last; 0 otherwise.
func matchingStep(secret, code string, now, last int64) int64 {
	typed := strings.Join(strings.Fields(code), "")
	if len(typed) != 6 || strings.Trim(typed, "0123456789") != "" {
		return 0
	}
	for step := now - 1; step <= now+1; step++ {
		if step > last && subtle.ConstantTimeCompare([]byte(totpCodeAt(secret, step)), []byte(typed)) == 1 {
			return step
		}
	}
	return 0
}

// groupedSecret is the secret in groups of four, for typing into the app by hand.
func groupedSecret(secret string) string {
	var groups []string
	for len(secret) > 4 {
		groups = append(groups, secret[:4])
		secret = secret[4:]
	}
	return strings.Join(append(groups, secret), " ")
}

// otpauthURI is the URI authenticator apps read from the QR code.
func otpauthURI(issuer, account, secret string) string {
	escapedIssuer := percentEncode(issuer)
	return fmt.Sprintf("otpauth://totp/%s:%s?secret=%s&issuer=%s&algorithm=SHA1&digits=6&period=%d",
		escapedIssuer, percentEncode(account), secret, escapedIssuer, totpPeriod)
}

// percentEncode keeps letters, digits and -._~@ and writes every other byte as %XX.
func percentEncode(text string) string {
	var out strings.Builder
	for _, b := range []byte(text) {
		if b >= 'a' && b <= 'z' || b >= 'A' && b <= 'Z' || b >= '0' && b <= '9' || strings.IndexByte("-._~@", b) >= 0 {
			out.WriteByte(b)
		} else {
			fmt.Fprintf(&out, "%%%02X", b)
		}
	}
	return out.String()
}

// qrSVGDataURL is the QR code of text as an SVG data: URL, drawn here so no script or image comes from
// elsewhere.
func qrSVGDataURL(text string) (string, error) {
	code, err := qr.Encode(text, qr.M, qr.Auto)
	if err != nil {
		return "", err
	}
	const border = 4
	bounds := code.Bounds()
	size := bounds.Dx() + border*2
	var path strings.Builder
	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			if color.GrayModel.Convert(code.At(x, y)).(color.Gray).Y < 128 {
				fmt.Fprintf(&path, "M%d,%dh1v1h-1z", x-bounds.Min.X+border, y-bounds.Min.Y+border)
			}
		}
	}
	svg := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" shape-rendering="crispEdges">`+
		`<rect width="100%%" height="100%%" fill="#ffffff"/><path d="%s" fill="#000000"/></svg>`, size, size, path.String())
	return "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(svg)), nil
}
