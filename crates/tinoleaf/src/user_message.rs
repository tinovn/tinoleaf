//! An error whose text the app wrote for the user of the panel.

use std::error::Error;
use std::fmt;

/// On an error response: the app wrote its `message` for the user, so the renderer shows it as is. The text travels in the
/// JSON body, never in the header, which holds ASCII only.
const HEADER: &str = "X-Tinoleaf-User-Message";

/// An error whose text the user of the panel reads as it is, such as from [`Table::try_search_using`]:
///
/// ```
/// use tinoleaf::UserMessage;
///
/// fn ready(loaded: bool) -> laravel::Result<()> {
///     if !loaded {
///         return Err(UserMessage::new("Đang chuẩn bị bộ tìm. Thử lại sau ít phút.").into());
///     }
///     Ok(())
/// }
/// # assert!(ready(true).is_ok() && ready(false).is_err());
/// ```
///
/// Every other error stays private: the user reads a general text, whatever the error says, `laravel::abort_with`
/// included.
///
/// [`Table::try_search_using`]: crate::Table::try_search_using
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UserMessage(String);

impl UserMessage {
    /// `text` in the language of the panel, one or two short sentences.
    pub fn new(text: impl Into<String>) -> Self {
        Self(text.into())
    }
}

impl fmt::Display for UserMessage {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl Error for UserMessage {}

/// `error` of an app's hook as the request answers it: `503` with the text of a [`UserMessage`], else a server error that
/// says nothing of itself. Never a `4xx`, which the renderer reads as signed out, not allowed, or not found.
pub(crate) fn answer(error: laravel::Error, hook: &str) -> laravel::Error {
    match error.downcast_ref::<UserMessage>() {
        Some(UserMessage(text)) if !text.trim().is_empty() => {
            laravel::abort_with(503, text.trim()).with_header(HEADER, "1")
        }
        _ => laravel::Error::msg(format!("{hook}: {error:#}")),
    }
}
