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
    UnknownTrashed,
    UnknownRange,
    ForceDeleteConflict,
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
            (Self::UnknownTrashed, Locale::Vi) => "Bộ lọc thùng rác không hợp lệ.",
            (Self::UnknownTrashed, Locale::En) => "The trash filter is not valid.",
            (Self::UnknownRange, Locale::Vi) => "Biểu đồ không có khoảng thời gian này.",
            (Self::UnknownRange, Locale::En) => "The chart has no such time range.",
            (Self::ForceDeleteConflict, Locale::Vi) => {
                "Không xoá vĩnh viễn được vì dữ liệu khác vẫn đang liên kết tới bản ghi này."
            }
            (Self::ForceDeleteConflict, Locale::En) => {
                "Could not delete permanently: other data still refers to this record."
            }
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

/// Title after attaching a record to a relation: `Đã thêm nhãn`.
pub(crate) fn attached_title(locale: Locale, singular: &str) -> String {
    match locale {
        Locale::Vi => format!("Đã thêm {singular}"),
        Locale::En => format!("Attached {singular}"),
    }
}

/// Title after detaching records from a relation: `Đã gỡ 2 nhãn`.
pub(crate) fn detached_title(locale: Locale, count: usize, singular: &str) -> String {
    match locale {
        Locale::Vi => format!("Đã gỡ {count} {singular}"),
        Locale::En => format!("Detached {count} {singular}"),
    }
}

/// Title of a bulk delete into the trash: `Đã chuyển 10 bản ghi vào thùng rác`, or `8 trong 10` when
/// some were skipped.
pub(crate) fn trashed_title(locale: Locale, trashed: usize, selected: usize) -> String {
    match (locale, trashed == selected) {
        (Locale::Vi, true) => format!("Đã chuyển {trashed} bản ghi vào thùng rác"),
        (Locale::Vi, false) => format!("Đã chuyển {trashed} trong {selected} bản ghi vào thùng rác"),
        (Locale::En, true) => format!("Moved {trashed} records to the trash"),
        (Locale::En, false) => format!("Moved {trashed} of {selected} records to the trash"),
    }
}

/// Title of a restore: `Đã khôi phục 10 bản ghi`, or `Đã khôi phục 8 trong 10 bản ghi`.
pub(crate) fn restored_title(locale: Locale, restored: usize, selected: usize) -> String {
    match (locale, restored == selected) {
        (Locale::Vi, true) => format!("Đã khôi phục {restored} bản ghi"),
        (Locale::Vi, false) => format!("Đã khôi phục {restored} trong {selected} bản ghi"),
        (Locale::En, true) => format!("Restored {restored} records"),
        (Locale::En, false) => format!("Restored {restored} of {selected} records"),
    }
}

/// Why records of a bulk restore were skipped.
pub(crate) fn restored_body(locale: Locale, skipped: usize) -> String {
    match locale {
        Locale::Vi => format!("{skipped} bản ghi không có quyền khôi phục."),
        Locale::En => format!("{skipped} records may not be restored."),
    }
}

/// Title of a force delete: `Đã xoá vĩnh viễn 10 bản ghi`, or `Đã xoá vĩnh viễn 8 trong 10 bản ghi`.
pub(crate) fn force_deleted_title(locale: Locale, deleted: usize, selected: usize) -> String {
    match (locale, deleted == selected) {
        (Locale::Vi, true) => format!("Đã xoá vĩnh viễn {deleted} bản ghi"),
        (Locale::Vi, false) => format!("Đã xoá vĩnh viễn {deleted} trong {selected} bản ghi"),
        (Locale::En, true) => format!("Permanently deleted {deleted} records"),
        (Locale::En, false) => format!("Permanently deleted {deleted} of {selected} records"),
    }
}

/// Why records of a bulk force delete were skipped.
pub(crate) fn force_deleted_body(locale: Locale, skipped: usize) -> String {
    match locale {
        Locale::Vi => format!("{skipped} bản ghi không có quyền xoá vĩnh viễn."),
        Locale::En => format!("{skipped} records may not be permanently deleted."),
    }
}

/// Why records of a bulk delete were skipped.
pub(crate) fn deleted_body(locale: Locale, skipped: usize) -> String {
    match locale {
        Locale::Vi => format!("{skipped} bản ghi không có quyền xoá."),
        Locale::En => format!("{skipped} records may not be deleted."),
    }
}
