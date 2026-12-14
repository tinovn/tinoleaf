//! Tinoleaf's own messages, in the panel's language. Messages of the framework stay in English; the
//! renderer does not show them (`schema/v1/http-contract.md` §6).

use crate::schema::Locale;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Text {
    LoginFailed,
    EmailRequired,
    PasswordRequired,
    NoPanelAccess,
    Dashboard,
    Create,
}

impl Text {
    pub(crate) fn get(self, locale: Locale) -> &'static str {
        match (self, locale) {
            (Self::LoginFailed, Locale::Vi) => {
                "Không đăng nhập được: email hoặc mật khẩu sai, hoặc tài khoản không được vào khu quản trị."
            }
            (Self::LoginFailed, Locale::En) => {
                "Could not sign in: the email or password is wrong, or the account may not use the admin area."
            }
            (Self::EmailRequired, Locale::Vi) => "Nhập email.",
            (Self::EmailRequired, Locale::En) => "Enter your email.",
            (Self::PasswordRequired, Locale::Vi) => "Nhập mật khẩu.",
            (Self::PasswordRequired, Locale::En) => "Enter your password.",
            (Self::NoPanelAccess, Locale::Vi) => "Tài khoản này không được vào khu quản trị.",
            (Self::NoPanelAccess, Locale::En) => "This account may not use the admin area.",
            (Self::Dashboard, Locale::Vi) => "Tổng quan",
            (Self::Dashboard, Locale::En) => "Dashboard",
            (Self::Create, Locale::Vi) => "Thêm",
            (Self::Create, Locale::En) => "New",
        }
    }
}
