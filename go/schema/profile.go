package schema

// PanelArea is the frame of a panel: PanelAreaStaff draws the staff area (badge, environment chip).
type PanelArea string

const (
	// PanelAreaCustomer is the default frame, for a shop's customers.
	PanelAreaCustomer PanelArea = "customer"
	// PanelAreaStaff is the frame of a panel the shop's own staff use.
	PanelAreaStaff PanelArea = "staff"
)

// ProfileCapabilities says what the profile page offers this user (Page.Profile when the page kind is profile).
type ProfileCapabilities struct {
	ChangePassword    bool `json:"change_password"`
	PasswordMinLength int  `json:"password_min_length"`
	// TwoFactor: two-step sign-in (TOTP) can be turned on.
	TwoFactor bool `json:"two_factor"`
	// TwoFactorEnabled: two-step sign-in is on for this user.
	TwoFactorEnabled bool `json:"two_factor_enabled"`
	// RecoveryCodesLeft: unused recovery codes, sent when two-step sign-in is on.
	RecoveryCodesLeft *int `json:"recovery_codes_left,omitempty"`
	// Sessions: signed-in sessions can be listed and the other ones ended.
	Sessions bool `json:"sessions"`
}

// SessionItem is one signed-in session of the user. ID is a digest of the session id, never the id itself.
type SessionItem struct {
	ID string `json:"id"`
	// Device is the browser and system, such as "Chrome trên macOS".
	Device       string `json:"device"`
	IP           string `json:"ip,omitempty"`
	LastActiveAt string `json:"last_active_at"`
	// Current marks the session of this request.
	Current bool `json:"current"`
}

// SessionsResponse is the response of GET {path}/_profile/sessions, most recent first.
type SessionsResponse struct {
	Sessions []SessionItem `json:"sessions"`
}

// LoginChallengeResponse is the 200 of POST {path}/_login when the password is right and the account has
// two-step sign-in.
type LoginChallengeResponse struct {
	TwoFactorRequired bool `json:"two_factor_required"`
}

// TwoFactorLoginRequest is the body of POST {path}/_login/2fa: the 6-digit code, or one recovery code.
type TwoFactorLoginRequest struct {
	Code string `json:"code"`
}

// PasswordChangeRequest is the body of POST {path}/_profile/password.
type PasswordChangeRequest struct {
	CurrentPassword      string `json:"current_password"`
	Password             string `json:"password"`
	PasswordConfirmation string `json:"password_confirmation"`
}

// CurrentPasswordRequest is the body of the profile requests that ask for the current password again.
type CurrentPasswordRequest struct {
	CurrentPassword string `json:"current_password"`
}

// TwoFactorSetupResponse is the 200 of POST {path}/_profile/2fa/setup: a new secret, not on until confirmed.
type TwoFactorSetupResponse struct {
	QRSVGDataURL string `json:"qr_svg_data_url"`
	// Secret is the base32 secret for typing into the app by hand, in groups of four.
	Secret string `json:"secret"`
}

// TwoFactorConfirmRequest is the body of POST {path}/_profile/2fa/confirm.
type TwoFactorConfirmRequest struct {
	Code string `json:"code"`
}

// RecoveryCodesResponse holds the recovery codes, shown once: each signs in once in place of a 6-digit code.
type RecoveryCodesResponse struct {
	RecoveryCodes []string `json:"recovery_codes"`
}
