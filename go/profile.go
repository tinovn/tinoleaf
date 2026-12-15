package tinoleaf

// Profile says what the profile page at {path}/profile offers. Set it with Panel.Profile:
//
//	tinoleaf.NewPanel[models.User]("admin").Profile(tinoleaf.NewProfile().TwoFactor("Tiệm bánh Lá").Sessions())
//
// Changing the password is always offered. Two-step sign-in keeps its data in the table that
// CreateTwoFactorTable makes; the session list needs the database session driver. The user type is a model
// whose primary key is its auth id, as for auth.ModelUsers.
type Profile struct {
	passwordMinLength int
	twoFactorIssuer   string
	sessions          bool
}

// NewProfile offers changing the password only, at least 12 characters.
func NewProfile() *Profile { return &Profile{passwordMinLength: 12} }

// PasswordMinLength sets the fewest characters of a new password, 8 to 128 (checked at boot). Default 12.
func (p *Profile) PasswordMinLength(length int) *Profile { p.passwordMinLength = length; return p }

// TwoFactor offers two-step sign-in with an authenticator app; issuer is the name the app shows, such as
// the shop name.
func (p *Profile) TwoFactor(issuer string) *Profile { p.twoFactorIssuer = issuer; return p }

// Sessions lists the user's signed-in sessions, with a button that ends the other ones. Needs the database
// session driver.
func (p *Profile) Sessions() *Profile { p.sessions = true; return p }
