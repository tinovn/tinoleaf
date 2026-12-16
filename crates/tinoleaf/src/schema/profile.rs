//! The profile page, two-step sign-in and signed-in sessions (schema v1.6).

use serde::{Deserialize, Serialize};

/// Frame of a panel: `Staff` draws the staff area (badge, environment chip).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PanelArea {
    Customer,
    Staff,
}

/// What the profile page offers this user (`Page.profile` when `page.kind` is `profile`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProfileCapabilities {
    pub change_password: bool,
    pub password_min_length: u32,
    /// Two-step sign-in (TOTP) can be turned on.
    pub two_factor: bool,
    /// Two-step sign-in is on for this user.
    pub two_factor_enabled: bool,
    /// Unused recovery codes, sent when two-step sign-in is on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recovery_codes_left: Option<u32>,
    /// Signed-in sessions can be listed and ended.
    pub sessions: bool,
}

/// One signed-in session of the user. `id` is a digest of the session id, never the session id itself.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionItem {
    pub id: String,
    /// Browser and system, such as "Chrome trên macOS".
    pub device: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ip: Option<String>,
    pub last_active_at: String,
    /// The session of this request.
    pub current: bool,
}

/// Response of `GET {path}/_profile/sessions`, most recent first.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionsResponse {
    pub sessions: Vec<SessionItem>,
}

/// `200` of `POST {path}/_login` when the password is right and the account has two-step sign-in.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LoginChallengeResponse {
    pub two_factor_required: bool,
}

/// Body of `POST {path}/_login/2fa`: the 6-digit code, or one recovery code.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct TwoFactorLoginRequest {
    pub code: String,
}

/// Body of `POST {path}/_profile/password`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PasswordChangeRequest {
    pub current_password: String,
    pub password: String,
    pub password_confirmation: String,
}

/// Body of the profile requests that ask for the current password again.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CurrentPasswordRequest {
    pub current_password: String,
}

/// `200` of `POST {path}/_profile/2fa/setup`: a new secret, not on until confirmed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct TwoFactorSetupResponse {
    pub qr_svg_data_url: String,
    /// Base32 secret for typing into the app by hand, in groups of four.
    pub secret: String,
}

/// Body of `POST {path}/_profile/2fa/confirm`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct TwoFactorConfirmRequest {
    pub code: String,
}

/// Recovery codes, shown once: each one signs in once in place of a 6-digit code.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecoveryCodesResponse {
    pub recovery_codes: Vec<String>,
}
