//! Tinoleaf's own messages, in the panel's language. Messages of the framework stay in English; the
//! renderer does not show them (`schema/v1/http-contract.md` §6).

use crate::schema::Locale;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Text {
    LoginFailed,
    EmailRequired,
    PasswordRequired,
    NoPanelAccess,
    ChoiceNotAllowed,
    Dashboard,
    Create,
    SearchTooLong,
    UnknownSort,
    UnknownDirection,
    UnknownFilter,
    IdsCount,
    ReasonTooLong,
    ActionNoneAllowed,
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
            (Self::ChoiceNotAllowed, Locale::Vi) => "Lựa chọn này không có trong danh sách.",
            (Self::ChoiceNotAllowed, Locale::En) => "This choice is not in the list.",
            (Self::Dashboard, Locale::Vi) => "Tổng quan",
            (Self::Dashboard, Locale::En) => "Dashboard",
            (Self::Create, Locale::Vi) => "Thêm",
            (Self::Create, Locale::En) => "New",
            (Self::SearchTooLong, Locale::Vi) => "Từ khoá tìm kiếm dài tối đa 100 ký tự.",
            (Self::SearchTooLong, Locale::En) => "The search text may have at most 100 characters.",
            (Self::UnknownSort, Locale::Vi) => "Bảng không sắp xếp được theo cột này.",
            (Self::UnknownSort, Locale::En) => "The table cannot be sorted by this column.",
            (Self::UnknownDirection, Locale::Vi) => "Chiều sắp xếp là asc hoặc desc.",
            (Self::UnknownDirection, Locale::En) => "The sort direction is asc or desc.",
            (Self::UnknownFilter, Locale::Vi) => "Bộ lọc hoặc giá trị lọc không hợp lệ.",
            (Self::UnknownFilter, Locale::En) => "The filter or its value is not valid.",
            (Self::IdsCount, Locale::Vi) => "Chọn từ 1 đến 100 bản ghi.",
            (Self::IdsCount, Locale::En) => "Select from 1 to 100 records.",
            (Self::ReasonTooLong, Locale::Vi) => "Lý do dài tối đa 1.000 ký tự.",
            (Self::ReasonTooLong, Locale::En) => "The reason may have at most 1,000 characters.",
            (Self::ActionNoneAllowed, Locale::Vi) => "Không bản ghi nào đã chọn được chạy thao tác này.",
            (Self::ActionNoneAllowed, Locale::En) => "None of the selected records may run this action.",
        }
    }
}

/// Error on `reason` when it is shorter than the action's `min_reason`.
pub(crate) fn reason_too_short(locale: Locale, min: u16) -> String {
    match locale {
        Locale::Vi => format!("Lý do cần ít nhất {min} ký tự."),
        Locale::En => format!("The reason needs at least {min} characters."),
    }
}

/// Body added to a bulk custom action's notification when some selected records were skipped.
pub(crate) fn action_skipped_body(locale: Locale, skipped: usize) -> String {
    match locale {
        Locale::Vi => format!("{skipped} bản ghi không được chạy thao tác này nên đã bỏ qua."),
        Locale::En => format!("{skipped} records may not run this action and were skipped."),
    }
}

/// Title of a bulk delete: `Đã xoá 10 bản ghi`, or `Đã xoá 8 trong 10 bản ghi` when some were skipped.
pub(crate) fn deleted_title(locale: Locale, deleted: usize, selected: usize) -> String {
    match (locale, deleted == selected) {
        (Locale::Vi, true) => format!("Đã xoá {deleted} bản ghi"),
        (Locale::Vi, false) => format!("Đã xoá {deleted} trong {selected} bản ghi"),
        (Locale::En, true) => format!("Deleted {deleted} records"),
        (Locale::En, false) => format!("Deleted {deleted} of {selected} records"),
    }
}

/// Why records of a bulk delete were skipped.
pub(crate) fn deleted_body(locale: Locale, skipped: usize) -> String {
    match locale {
        Locale::Vi => format!("{skipped} bản ghi không có quyền xoá."),
        Locale::En => format!("{skipped} records may not be deleted."),
    }
}
