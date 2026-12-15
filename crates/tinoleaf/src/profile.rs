//! The panel's profile page: change password, two-step sign-in (TOTP), signed-in sessions.

/// What the profile page at `{path}/profile` offers. Set with [`Panel::profile`](crate::Panel::profile):
///
/// ```ignore
/// Panel::make("admin").profile(Profile::new().password_min_length(12).two_factor("Tiệm bánh Lá").sessions())
/// ```
///
/// Changing the password is always offered. Two-step sign-in keeps its data in the table that
/// [`two_factor::create_table`](crate::two_factor::create_table) makes; the session list needs the
/// `database` session driver.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Profile {
    pub(crate) password_min_length: u32,
    pub(crate) two_factor_issuer: Option<String>,
    pub(crate) sessions: bool,
}

impl Default for Profile {
    fn default() -> Self {
        Self::new()
    }
}

impl Profile {
    /// Change password only, at least 12 characters.
    #[must_use]
    pub fn new() -> Self {
        Self {
            password_min_length: 12,
            two_factor_issuer: None,
            sessions: false,
        }
    }

    /// Fewest characters of a new password, 8 to 128 (checked at boot). Default 12.
    #[must_use]
    pub fn password_min_length(mut self, length: u32) -> Self {
        self.password_min_length = length;
        self
    }

    /// Two-step sign-in with an authenticator app; `issuer` is the name the app shows, such as the shop name.
    #[must_use]
    pub fn two_factor(mut self, issuer: impl Into<String>) -> Self {
        self.two_factor_issuer = Some(issuer.into());
        self
    }

    /// The list of the user's signed-in sessions, each one can be ended. Needs the `database` session driver.
    #[must_use]
    pub fn sessions(mut self) -> Self {
        self.sessions = true;
        self
    }
}
