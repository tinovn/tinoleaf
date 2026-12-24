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
    InvalidFilterRules,
    IdsCount,
    ReasonTooLong,
    ActionNoneAllowed,
    UnknownTrashed,
    UnknownRange,
    UnknownPeriod,
    CustomPeriodNotAllowed,
    PeriodDateRequired,
    PeriodDateOrder,
    PeriodMaxDays,
    CompareNotAllowed,
    ForceDeleteConflict,
    ParentTrashed,
    TwoFactorCodeRequired,
    TwoFactorCodeWrong,
    TwoFactorExpired,
    TwoFactorAlreadyOn,
    TwoFactorSetupMissing,
    TwoFactorOff,
    CurrentPasswordRequired,
    CurrentPasswordWrong,
    NewPasswordRequired,
    NewPasswordTooShort,
    NewPasswordTooLong,
    PasswordConfirmationMismatch,
    EmailInvalid,
    ResetLinkSent,
    ResetLinkInvalid,
    PasswordResetDone,
    ProfileTitle,
    UnknownBrowser,
    On,
    ReorderKeys,
    OptionsRequestInvalid,
    TablePrefBodyTooLarge,
    TablePrefInvalidPayload,
    TablePrefTooManyColumns,
    TablePrefDuplicateColumn,
    TablePrefUnknownColumn,
    TablePrefLockedColumn,
    TablePrefInvalidDensity,
    CellRequestInvalid,
    CellColumnNotEditable,
    CellFieldLocked,
    UnknownTab,
    SavedViewBodyTooLarge,
    SavedViewInvalidPayload,
    SavedViewNameRequired,
    SavedViewLimitReached,
    RecordConflict,
    InvalidExpectedVersion,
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
            (Self::TwoFactorCodeRequired, Locale::Vi) => "Nhập mã xác thực.",
            (Self::TwoFactorCodeRequired, Locale::En) => "Enter the verification code.",
            (Self::TwoFactorCodeWrong, Locale::Vi) => "Mã xác thực không đúng hoặc đã được dùng.",
            (Self::TwoFactorCodeWrong, Locale::En) => "The verification code is wrong or was already used.",
            (Self::TwoFactorExpired, Locale::Vi) => "Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.",
            (Self::TwoFactorExpired, Locale::En) => {
                "The sign-in has expired. Sign in again with your email and password."
            }
            (Self::TwoFactorAlreadyOn, Locale::Vi) => "Xác thực hai bước đang bật. Tắt đi trước khi cài lại.",
            (Self::TwoFactorAlreadyOn, Locale::En) => "Two-step sign-in is on. Turn it off before setting it up again.",
            (Self::TwoFactorSetupMissing, Locale::Vi) => {
                "Chưa có mã cài đặt. Bấm Bật xác thực hai bước để bắt đầu lại."
            }
            (Self::TwoFactorSetupMissing, Locale::En) => {
                "There is no setup to confirm. Start turning two-step sign-in on again."
            }
            (Self::TwoFactorOff, Locale::Vi) => "Xác thực hai bước đang tắt.",
            (Self::TwoFactorOff, Locale::En) => "Two-step sign-in is off.",
            (Self::CurrentPasswordRequired, Locale::Vi) => "Nhập mật khẩu hiện tại.",
            (Self::CurrentPasswordRequired, Locale::En) => "Enter your current password.",
            (Self::CurrentPasswordWrong, Locale::Vi) => "Mật khẩu hiện tại không đúng.",
            (Self::CurrentPasswordWrong, Locale::En) => "The current password is wrong.",
            (Self::NewPasswordRequired, Locale::Vi) => "Nhập mật khẩu mới.",
            (Self::NewPasswordRequired, Locale::En) => "Enter a new password.",
            (Self::NewPasswordTooShort, Locale::Vi) => "Mật khẩu mới cần ít nhất :min ký tự.",
            (Self::NewPasswordTooShort, Locale::En) => "The new password needs at least :min characters.",
            (Self::NewPasswordTooLong, Locale::Vi) => {
                "Mật khẩu mới quá dài: tối đa 72 byte (chữ có dấu tính 2 đến 3 byte)."
            }
            (Self::NewPasswordTooLong, Locale::En) => "The new password is too long: at most 72 bytes.",
            (Self::PasswordConfirmationMismatch, Locale::Vi) => "Mật khẩu nhập lại không khớp.",
            (Self::PasswordConfirmationMismatch, Locale::En) => "The passwords do not match.",
            (Self::ProfileTitle, Locale::Vi) => "Hồ sơ và bảo mật",
            (Self::ProfileTitle, Locale::En) => "Profile and security",
            (Self::UnknownBrowser, Locale::Vi) => "Trình duyệt không rõ",
            (Self::UnknownBrowser, Locale::En) => "Unknown browser",
            (Self::On, Locale::Vi) => "trên",
            (Self::On, Locale::En) => "on",
            (Self::EmailInvalid, Locale::Vi) => "Email không đúng định dạng.",
            (Self::EmailInvalid, Locale::En) => "Enter a valid email address.",
            (Self::ResetLinkSent, Locale::Vi) => "Nếu email có tài khoản, liên kết đặt lại mật khẩu đã được gửi.",
            (Self::ResetLinkSent, Locale::En) => "If an account has this email, a password reset link has been sent.",
            (Self::ResetLinkInvalid, Locale::Vi) => "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
            (Self::ResetLinkInvalid, Locale::En) => "This password reset link is invalid or has expired.",
            (Self::PasswordResetDone, Locale::Vi) => "Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới.",
            (Self::PasswordResetDone, Locale::En) => "Your password has been reset. Sign in with the new password.",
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
            (Self::SearchTooLong, Locale::Vi) => "Từ khóa tìm kiếm dài tối đa 100 ký tự.",
            (Self::SearchTooLong, Locale::En) => "The search text may have at most 100 characters.",
            (Self::UnknownSort, Locale::Vi) => "Bảng không sắp xếp được theo cột này.",
            (Self::UnknownSort, Locale::En) => "The table cannot be sorted by this column.",
            (Self::UnknownDirection, Locale::Vi) => "Chiều sắp xếp là asc hoặc desc.",
            (Self::UnknownDirection, Locale::En) => "The sort direction is asc or desc.",
            (Self::UnknownFilter, Locale::Vi) => "Bộ lọc hoặc giá trị lọc không hợp lệ.",
            (Self::UnknownFilter, Locale::En) => "The filter or its value is not valid.",
            (Self::InvalidFilterRules, Locale::Vi) => "Điều kiện lọc nâng cao không hợp lệ.",
            (Self::InvalidFilterRules, Locale::En) => "The advanced filter rules are not valid.",
            (Self::IdsCount, Locale::Vi) => "Chọn từ 1 đến 100 bản ghi.",
            (Self::IdsCount, Locale::En) => "Select from 1 to 100 records.",
            (Self::ReorderKeys, Locale::Vi) => "Danh sách thứ tự phải có từ 1 đến 200 dòng, không dòng nào lặp lại.",
            (Self::ReorderKeys, Locale::En) => "The order must list 1 to 200 rows, none twice.",
            (Self::OptionsRequestInvalid, Locale::Vi) => "Dữ liệu yêu cầu danh sách lựa chọn không hợp lệ.",
            (Self::OptionsRequestInvalid, Locale::En) => "The options request payload is not valid.",
            (Self::TablePrefBodyTooLarge, Locale::Vi) => "Nội dung tùy chỉnh bảng tối đa 16 KB.",
            (Self::TablePrefBodyTooLarge, Locale::En) => "The table preferences payload may be at most 16 KB.",
            (Self::TablePrefInvalidPayload, Locale::Vi) => "Dữ liệu tùy chỉnh bảng không hợp lệ.",
            (Self::TablePrefInvalidPayload, Locale::En) => "The table preferences payload is not valid.",
            (Self::TablePrefTooManyColumns, Locale::Vi) => "Danh sách cột tối đa 64 cột.",
            (Self::TablePrefTooManyColumns, Locale::En) => "Column lists may contain at most 64 columns.",
            (Self::TablePrefDuplicateColumn, Locale::Vi) => "Danh sách cột không được có tên trùng lặp.",
            (Self::TablePrefDuplicateColumn, Locale::En) => "Column lists cannot contain duplicate names.",
            (Self::TablePrefUnknownColumn, Locale::Vi) => "Cột không tồn tại trên bảng này.",
            (Self::TablePrefUnknownColumn, Locale::En) => "The column is not declared on this table.",
            (Self::TablePrefLockedColumn, Locale::Vi) => "Không thể ẩn cột cố định của bảng.",
            (Self::TablePrefLockedColumn, Locale::En) => "Locked columns cannot be hidden.",
            (Self::TablePrefInvalidDensity, Locale::Vi) => "Mật độ dòng phải là default hoặc compact.",
            (Self::TablePrefInvalidDensity, Locale::En) => "Row density must be default or compact.",
            (Self::CellRequestInvalid, Locale::Vi) => "Dữ liệu cập nhật ô không hợp lệ.",
            (Self::CellRequestInvalid, Locale::En) => "The cell update payload is not valid.",
            (Self::CellColumnNotEditable, Locale::Vi) => "Cột này không cho phép sửa trực tiếp.",
            (Self::CellColumnNotEditable, Locale::En) => "This column cannot be edited inline.",
            (Self::CellFieldLocked, Locale::Vi) => "Trường này đang bị khóa trên bản ghi hiện tại.",
            (Self::CellFieldLocked, Locale::En) => "This field is locked on the current record.",
            (Self::UnknownTab, Locale::Vi) => "Tab lọc không tồn tại trên bảng này.",
            (Self::UnknownTab, Locale::En) => "This filter tab is not declared on the table.",
            (Self::SavedViewBodyTooLarge, Locale::Vi) => "Nội dung lối tắt tối đa 16 KB.",
            (Self::SavedViewBodyTooLarge, Locale::En) => "The shortcut payload may be at most 16 KB.",
            (Self::SavedViewInvalidPayload, Locale::Vi) => "Dữ liệu lối tắt không hợp lệ.",
            (Self::SavedViewInvalidPayload, Locale::En) => "The shortcut payload is not valid.",
            (Self::SavedViewNameRequired, Locale::Vi) => "Nhập tên lối tắt (1 đến 60 ký tự).",
            (Self::SavedViewNameRequired, Locale::En) => "Enter a shortcut name (1 to 60 characters).",
            (Self::SavedViewLimitReached, Locale::Vi) => "Đã đạt giới hạn tối đa 50 lối tắt cho bảng này.",
            (Self::SavedViewLimitReached, Locale::En) => "Reached the maximum of 50 shortcuts for this table.",
            (Self::UnknownTrashed, Locale::Vi) => "Bộ lọc thùng rác không hợp lệ.",
            (Self::UnknownTrashed, Locale::En) => "The trash filter is not valid.",
            (Self::UnknownRange, Locale::Vi) => "Biểu đồ không có khoảng thời gian này.",
            (Self::UnknownRange, Locale::En) => "The chart has no such time range.",
            (Self::UnknownPeriod, Locale::Vi) => "Kỳ thống kê không hợp lệ.",
            (Self::UnknownPeriod, Locale::En) => "The period is not valid.",
            (Self::CustomPeriodNotAllowed, Locale::Vi) => "Kỳ tùy chọn chưa được bật trên trang tổng quan này.",
            (Self::CustomPeriodNotAllowed, Locale::En) => "Custom date ranges are not enabled on this dashboard.",
            (Self::PeriodDateRequired, Locale::Vi) => "Ngày phải có định dạng YYYY-MM-DD hợp lệ.",
            (Self::PeriodDateRequired, Locale::En) => "The date must be a valid YYYY-MM-DD value.",
            (Self::PeriodDateOrder, Locale::Vi) => "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.",
            (Self::PeriodDateOrder, Locale::En) => "The end date must be on or after the start date.",
            (Self::PeriodMaxDays, Locale::Vi) => "Khoảng thời gian tối đa :max ngày.",
            (Self::PeriodMaxDays, Locale::En) => "The date range may span at most :max days.",
            (Self::CompareNotAllowed, Locale::Vi) => "Chế độ so với kỳ trước không hợp lệ hoặc chưa được bật.",
            (Self::CompareNotAllowed, Locale::En) => "Period comparison is not valid or not enabled.",
            (Self::ForceDeleteConflict, Locale::Vi) => {
                "Không xóa vĩnh viễn được vì dữ liệu khác vẫn đang liên kết tới bản ghi này."
            }
            (Self::ForceDeleteConflict, Locale::En) => {
                "Could not delete permanently: other data still refers to this record."
            }
            (Self::ParentTrashed, Locale::Vi) => {
                "Bản ghi chứa danh sách này đang nằm trong thùng rác. Hãy khôi phục bản ghi đó trước."
            }
            (Self::ParentTrashed, Locale::En) => "The record this list belongs to is in the trash. Restore it first.",
            (Self::ReasonTooLong, Locale::Vi) => "Lý do dài tối đa 1.000 ký tự.",
            (Self::ReasonTooLong, Locale::En) => "The reason may have at most 1,000 characters.",
            (Self::ActionNoneAllowed, Locale::Vi) => "Không bản ghi nào đã chọn được chạy thao tác này.",
            (Self::ActionNoneAllowed, Locale::En) => "None of the selected records may run this action.",
            (Self::RecordConflict, Locale::Vi) => {
                "Bản ghi này vừa được cập nhật ở phiên khác. Vui lòng kiểm tra trước khi lưu."
            }
            (Self::RecordConflict, Locale::En) => {
                "This record was updated in another session. Please review the latest values before saving."
            }
            (Self::InvalidExpectedVersion, Locale::Vi) => "Mã phiên bản bản ghi không hợp lệ.",
            (Self::InvalidExpectedVersion, Locale::En) => "The record version token is invalid.",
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

/// Error on a `json` field whose submitted text is not valid JSON.
pub(crate) fn json_invalid(locale: Locale, line: usize, column: usize) -> String {
    match locale {
        Locale::Vi => format!("Nội dung JSON không hợp lệ ở dòng {line}, cột {column}."),
        Locale::En => format!("Invalid JSON at line {line}, column {column}."),
    }
}

/// Error on a `json` field whose submitted text exceeds `65536` UTF-8 bytes.
pub(crate) fn json_too_large(locale: Locale) -> &'static str {
    match locale {
        Locale::Vi => "Nội dung JSON tối đa 65536 byte.",
        Locale::En => "JSON content may be at most 65536 bytes.",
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
        (Locale::Vi, true) => format!("Đã xóa {deleted} bản ghi"),
        (Locale::Vi, false) => format!("Đã xóa {deleted} trong {selected} bản ghi"),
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
        (Locale::Vi, true) => format!("Đã xóa vĩnh viễn {deleted} bản ghi"),
        (Locale::Vi, false) => format!("Đã xóa vĩnh viễn {deleted} trong {selected} bản ghi"),
        (Locale::En, true) => format!("Permanently deleted {deleted} records"),
        (Locale::En, false) => format!("Permanently deleted {deleted} of {selected} records"),
    }
}

/// Why records of a bulk force delete were skipped.
pub(crate) fn force_deleted_body(locale: Locale, skipped: usize) -> String {
    match locale {
        Locale::Vi => format!("{skipped} bản ghi không có quyền xóa vĩnh viễn."),
        Locale::En => format!("{skipped} records may not be permanently deleted."),
    }
}

/// Why records of a bulk delete were skipped.
pub(crate) fn deleted_body(locale: Locale, skipped: usize) -> String {
    match locale {
        Locale::Vi => format!("{skipped} bản ghi không có quyền xóa."),
        Locale::En => format!("{skipped} records may not be deleted."),
    }
}

/// Messages of CSV export and import.
pub(crate) mod csv {
    use crate::schema::Locale;

    /// A boolean cell of an export.
    pub(crate) fn yes_no(locale: Locale, value: bool) -> &'static str {
        match (locale, value) {
            (Locale::Vi, true) => "Có",
            (Locale::Vi, false) => "Không",
            (Locale::En, true) => "Yes",
            (Locale::En, false) => "No",
        }
    }

    pub(crate) fn file_missing(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Chọn một tệp CSV để nhập.",
            Locale::En => "Choose a CSV file to import.",
        }
    }

    pub(crate) fn too_large(locale: Locale, max_kb: u32) -> String {
        match locale {
            Locale::Vi => format!("Tệp lớn hơn {max_kb} KB. Chia nhỏ tệp rồi nhập từng phần."),
            Locale::En => format!("The file is larger than {max_kb} KB. Split it and import each part."),
        }
    }

    pub(crate) fn not_utf8(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Tệp phải là văn bản UTF-8. Trong Excel, chọn lưu dạng CSV UTF-8.",
            Locale::En => "The file must be UTF-8 text. In Excel, save it as CSV UTF-8.",
        }
    }

    pub(crate) fn malformed(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Tệp CSV sai định dạng: có ô mở dấu ngoặc kép mà không đóng.",
            Locale::En => "The CSV file is malformed: a quoted cell is never closed.",
        }
    }

    pub(crate) fn no_rows(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Tệp không có dòng dữ liệu nào dưới dòng tiêu đề.",
            Locale::En => "The file has no data rows below the header row.",
        }
    }

    pub(crate) fn too_many_rows(locale: Locale, max_rows: u32) -> String {
        match locale {
            Locale::Vi => format!("Tệp có hơn {max_rows} dòng dữ liệu. Chia nhỏ tệp rồi nhập từng phần."),
            Locale::En => format!("The file has more than {max_rows} data rows. Split it and import each part."),
        }
    }

    pub(crate) fn unknown_column(locale: Locale, header: &str) -> String {
        match locale {
            Locale::Vi => format!("Cột \"{header}\" không có trong tệp mẫu."),
            Locale::En => format!("Column \"{header}\" is not in the template."),
        }
    }

    pub(crate) fn duplicate_column(locale: Locale, header: &str) -> String {
        match locale {
            Locale::Vi => format!("Cột \"{header}\" xuất hiện hai lần."),
            Locale::En => format!("Column \"{header}\" appears twice."),
        }
    }

    pub(crate) fn missing_column(locale: Locale, label: &str) -> String {
        match locale {
            Locale::Vi => format!("Thiếu cột \"{label}\"."),
            Locale::En => format!("Column \"{label}\" is missing."),
        }
    }

    /// A row whose new record the user could not see afterwards.
    pub(crate) fn out_of_scope(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Dòng này tạo ra bản ghi nằm ngoài phạm vi bạn được xem.",
            Locale::En => "This row would create a record outside what you may see.",
        }
    }

    pub(crate) fn failed(locale: Locale, rows: usize) -> String {
        match locale {
            Locale::Vi => format!("Chưa nhập dòng nào: {rows} dòng có lỗi. Sửa tệp rồi tải lên lại."),
            Locale::En => format!("Nothing was imported: {rows} rows have errors. Fix the file and upload it again."),
        }
    }

    pub(crate) fn imported(locale: Locale, count: u64, singular: &str) -> String {
        match locale {
            Locale::Vi => format!("Đã nhập {count} {singular}"),
            Locale::En => format!("Imported {count} {singular}"),
        }
    }
}

/// Messages for Repeater validation and locked-item protection.
pub(crate) mod repeater {
    use crate::schema::Locale;

    pub(crate) fn not_array(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Giá trị phải là danh sách phần tử.",
            Locale::En => "The value must be a list of items.",
        }
    }

    pub(crate) fn item_not_object(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Mỗi phần tử phải là một đối tượng.",
            Locale::En => "Each item must be an object.",
        }
    }

    pub(crate) fn required(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Trường này là bắt buộc.",
            Locale::En => "This field is required.",
        }
    }

    pub(crate) fn too_few(locale: Locale, min: u16) -> String {
        match locale {
            Locale::Vi => format!("Cần ít nhất {min} phần tử."),
            Locale::En => format!("At least {min} items are required."),
        }
    }

    pub(crate) fn too_many(locale: Locale, max: usize) -> String {
        match locale {
            Locale::Vi => format!("Tối đa {max} phần tử."),
            Locale::En => format!("At most {max} items are allowed."),
        }
    }

    pub(crate) fn duplicate_key(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Khóa phần tử bị trùng.",
            Locale::En => "Duplicate item key.",
        }
    }

    pub(crate) fn locked_remove(locale: Locale, label: &str) -> String {
        match locale {
            Locale::Vi => format!("Không xóa được «{label}» vì đã khóa."),
            Locale::En => format!("«{label}» is locked and cannot be removed."),
        }
    }

    pub(crate) fn expect_string(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Giá trị phải là chuỗi ký tự.",
            Locale::En => "The value must be a string.",
        }
    }

    pub(crate) fn expect_number(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Giá trị phải là số.",
            Locale::En => "The value must be a number.",
        }
    }

    pub(crate) fn expect_integer(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Giá trị phải là số nguyên.",
            Locale::En => "The value must be an integer.",
        }
    }

    pub(crate) fn expect_bool(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Giá trị phải là đúng hoặc sai.",
            Locale::En => "The value must be true or false.",
        }
    }

    pub(crate) fn expect_string_list(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Giá trị phải là danh sách chuỗi ký tự.",
            Locale::En => "The value must be a list of strings.",
        }
    }

    pub(crate) fn expect_date(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Ngày phải theo dạng YYYY-MM-DD.",
            Locale::En => "The date must use YYYY-MM-DD format.",
        }
    }

    pub(crate) fn expect_datetime(locale: Locale) -> &'static str {
        match locale {
            Locale::Vi => "Ngày giờ phải đúng định dạng RFC 3339 có múi giờ.",
            Locale::En => "The date and time must be a valid RFC 3339 timestamp with offset.",
        }
    }

    pub(crate) fn max_length(locale: Locale, max: u32) -> String {
        match locale {
            Locale::Vi => format!("Tối đa {max} ký tự."),
            Locale::En => format!("May not exceed {max} characters."),
        }
    }

    pub(crate) fn min_value(locale: Locale, min: &str) -> String {
        match locale {
            Locale::Vi => format!("Giá trị phải từ {min} trở lên."),
            Locale::En => format!("The value must be at least {min}."),
        }
    }

    pub(crate) fn max_value(locale: Locale, max: &str) -> String {
        match locale {
            Locale::Vi => format!("Giá trị không vượt quá {max}."),
            Locale::En => format!("The value may not exceed {max}."),
        }
    }

    pub(crate) fn tag_too_long(locale: Locale, max: u32) -> String {
        match locale {
            Locale::Vi => format!("Mỗi mục dài tối đa {max} ký tự."),
            Locale::En => format!("Each item may have at most {max} characters."),
        }
    }
}

/// Subject and plain-text body of the default "reset your password" email.
pub(crate) fn password_reset_mail(
    locale: Locale,
    brand: &str,
    email: &str,
    minutes: u32,
    url: &str,
) -> (String, String) {
    match locale {
        Locale::Vi => (
            format!("Đặt lại mật khẩu {brand}"),
            format!(
                "Xin chào,\n\nCó yêu cầu đặt lại mật khẩu cho tài khoản {email} tại {brand}.\n\n\
                 Mở liên kết sau để đặt mật khẩu mới. Liên kết hết hạn sau {minutes} phút và chỉ dùng được một lần:\n\
                 {url}\n\nNếu bạn không yêu cầu, hãy bỏ qua thư này; mật khẩu hiện tại không đổi.\n"
            ),
        ),
        Locale::En => (
            format!("Reset your {brand} password"),
            format!(
                "Hello,\n\nSomeone asked to reset the password of the account {email} at {brand}.\n\n\
                 Open this link to choose a new password. It expires in {minutes} minutes and works once:\n\
                 {url}\n\nIf you did not ask for this, ignore this email; your current password stays the same.\n"
            ),
        ),
    }
}
