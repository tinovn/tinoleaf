package tinoleaf

import "fmt"

// text is one of Tinoleaf's own messages, in the panel's language. Messages of the framework stay in
// English; the renderer does not show them (schema/v1/http-contract.md §6).
type text int

const (
	textLoginFailed text = iota
	textEmailRequired
	textPasswordRequired
	textNoPanelAccess
	textChoiceNotAllowed
	textDashboard
	textCreate
	textSearchTooLong
	textUnknownSort
	textUnknownDirection
	textUnknownFilter
	textInvalidFilterRules
	textIdsCount
	textReasonTooLong
	textActionNoneAllowed
	textUnknownTrashed
	textUnknownRange
	textUnknownPeriod
	textCustomPeriodNotAllowed
	textPeriodDateRequired
	textPeriodDateOrder
	textCompareNotAllowed
	textForceDeleteConflict
	textParentTrashed
	textTwoFactorCodeRequired
	textTwoFactorCodeWrong
	textTwoFactorExpired
	textTwoFactorAlreadyOn
	textTwoFactorSetupMissing
	textTwoFactorOff
	textCurrentPasswordRequired
	textCurrentPasswordWrong
	textNewPasswordRequired
	textNewPasswordTooShort
	textNewPasswordTooLong
	textPasswordConfirmationMismatch
	textEmailInvalid
	textResetLinkSent
	textResetLinkInvalid
	textPasswordResetDone
	textProfileTitle
	textUnknownBrowser
	textOn
	textJSONTooLarge
	textRepeaterMustBeArray
	textRepeaterItemMustBeObject
	textRepeaterDuplicateKey
	textRepeaterRequiredField
	textRepeaterExpectedString
	textRepeaterExpectedNumber
	textRepeaterExpectedInteger
	textRepeaterExpectedBool
	textRepeaterExpectedStringArray
	textRepeaterInvalidDate
	textRepeaterInvalidDatetime
	textOptionsFormRequired
	textOptionsItemInvalid
	textOptionsItemIndexInvalid
	textOptionsKeyInvalid
	textOptionsUnknownField
	textTablePrefBodyTooLarge
	textTablePrefInvalidPayload
	textTablePrefTooManyColumns
	textTablePrefDuplicateColumn
	textTablePrefUnknownColumn
	textTablePrefLockedColumn
	textTablePrefInvalidDensity
	textCellRequestInvalid
	textCellColumnNotEditable
	textCellFieldLocked
	textUnknownTab
	textSavedViewBodyTooLarge
	textSavedViewInvalidPayload
	textSavedViewNameRequired
	textSavedViewLimitReached
	textRecordConflict
	textInvalidExpectedVersion
)

var texts = map[text][2]string{ // {vi, en}
	textLoginFailed: {
		"Không đăng nhập được: email hoặc mật khẩu sai, hoặc tài khoản không được vào khu quản trị.",
		"Could not sign in: the email or password is wrong, or the account may not use the admin area.",
	},
	textEmailRequired:         {"Nhập email.", "Enter your email."},
	textTwoFactorCodeRequired: {"Nhập mã xác thực.", "Enter the verification code."},
	textTwoFactorCodeWrong:    {"Mã xác thực không đúng hoặc đã được dùng.", "The verification code is wrong or was already used."},
	textTwoFactorExpired: {
		"Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.",
		"The sign-in has expired. Sign in again with your email and password.",
	},
	textTwoFactorAlreadyOn: {
		"Xác thực hai bước đang bật. Tắt đi trước khi cài lại.",
		"Two-step sign-in is on. Turn it off before setting it up again.",
	},
	textTwoFactorSetupMissing: {
		"Chưa có mã cài đặt. Bấm Bật xác thực hai bước để bắt đầu lại.",
		"There is no setup to confirm. Start turning two-step sign-in on again.",
	},
	textTwoFactorOff:                 {"Xác thực hai bước đang tắt.", "Two-step sign-in is off."},
	textCurrentPasswordRequired:      {"Nhập mật khẩu hiện tại.", "Enter your current password."},
	textCurrentPasswordWrong:         {"Mật khẩu hiện tại không đúng.", "The current password is wrong."},
	textNewPasswordRequired:          {"Nhập mật khẩu mới.", "Enter a new password."},
	textNewPasswordTooShort:          {"Mật khẩu mới cần ít nhất %d ký tự.", "The new password needs at least %d characters."},
	textNewPasswordTooLong:           {"Mật khẩu mới quá dài: tối đa 72 byte (chữ có dấu tính 2 đến 3 byte).", "The new password is too long: at most 72 bytes."},
	textPasswordConfirmationMismatch: {"Mật khẩu nhập lại không khớp.", "The passwords do not match."},
	textEmailInvalid:                 {"Email không đúng định dạng.", "Enter a valid email address."},
	textResetLinkSent: {
		"Nếu email có tài khoản, liên kết đặt lại mật khẩu đã được gửi.",
		"If an account has this email, a password reset link has been sent.",
	},
	textResetLinkInvalid: {
		"Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
		"This password reset link is invalid or has expired.",
	},
	textPasswordResetDone: {
		"Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới.",
		"Your password has been reset. Sign in with the new password.",
	},
	textProfileTitle:       {"Hồ sơ và bảo mật", "Profile and security"},
	textUnknownBrowser:     {"Trình duyệt không rõ", "Unknown browser"},
	textOn:                 {"trên", "on"},
	textPasswordRequired:   {"Nhập mật khẩu.", "Enter your password."},
	textNoPanelAccess:      {"Tài khoản này không được vào khu quản trị.", "This account may not use the admin area."},
	textChoiceNotAllowed:   {"Lựa chọn này không có trong danh sách.", "This choice is not in the list."},
	textDashboard:          {"Tổng quan", "Dashboard"},
	textCreate:             {"Thêm", "New"},
	textSearchTooLong:      {"Từ khóa tìm kiếm dài tối đa 100 ký tự.", "The search text may have at most 100 characters."},
	textUnknownSort:        {"Bảng không sắp xếp được theo cột này.", "The table cannot be sorted by this column."},
	textUnknownDirection:   {"Chiều sắp xếp là asc hoặc desc.", "The sort direction is asc or desc."},
	textUnknownFilter:      {"Bộ lọc hoặc giá trị lọc không hợp lệ.", "The filter or its value is not valid."},
	textInvalidFilterRules: {"Điều kiện lọc nâng cao không hợp lệ.", "The advanced filter rules are not valid."},
	textIdsCount:           {"Chọn từ 1 đến 100 bản ghi.", "Select from 1 to 100 records."},
	textReasonTooLong:      {"Lý do dài tối đa 1.000 ký tự.", "The reason may have at most 1,000 characters."},
	textActionNoneAllowed: {
		"Không bản ghi nào đã chọn được chạy thao tác này.",
		"None of the selected records may run this action.",
	},
	textUnknownTrashed: {"Bộ lọc thùng rác không hợp lệ.", "The trash filter is not valid."},
	textUnknownRange:   {"Biểu đồ không có khoảng thời gian này.", "The chart has no such time range."},
	textUnknownPeriod: {
		"Kỳ thống kê không hợp lệ.",
		"The period is not valid.",
	},
	textCustomPeriodNotAllowed: {
		"Kỳ tùy chọn chưa được bật trên trang tổng quan này.",
		"Custom date ranges are not enabled on this dashboard.",
	},
	textPeriodDateRequired: {
		"Ngày phải có định dạng YYYY-MM-DD hợp lệ.",
		"The date must be a valid YYYY-MM-DD value.",
	},
	textPeriodDateOrder: {
		"Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.",
		"The end date must be on or after the start date.",
	},
	textCompareNotAllowed: {
		"Chế độ so với kỳ trước không hợp lệ hoặc chưa được bật.",
		"Period comparison is not valid or not enabled.",
	},
	textParentTrashed: {
		"Bản ghi chứa danh sách này đang nằm trong thùng rác. Hãy khôi phục bản ghi đó trước.",
		"The record this list belongs to is in the trash. Restore it first.",
	},
	textForceDeleteConflict: {
		"Không xóa vĩnh viễn được vì dữ liệu khác vẫn đang liên kết tới bản ghi này.",
		"Could not delete permanently: other data still refers to this record.",
	},
	textJSONTooLarge: {
		"Nội dung JSON tối đa 65536 byte.",
		"JSON content may be at most 65536 bytes.",
	},
	textRepeaterMustBeArray: {
		"Giá trị phải là danh sách các mục.",
		"The value must be a list of items.",
	},
	textRepeaterItemMustBeObject: {
		"Mỗi mục phải là một đối tượng hợp lệ.",
		"Each item must be a valid object.",
	},
	textRepeaterDuplicateKey: {
		"Khóa phần tử bị trùng trong danh sách.",
		"Duplicate item key in list.",
	},
	textRepeaterRequiredField: {
		"Trường này là bắt buộc.",
		"This field is required.",
	},
	textRepeaterExpectedString: {
		"Giá trị phải là chuỗi văn bản.",
		"The value must be a string.",
	},
	textRepeaterExpectedNumber: {
		"Giá trị phải là số.",
		"The value must be a number.",
	},
	textRepeaterExpectedInteger: {
		"Giá trị phải là số nguyên.",
		"The value must be an integer.",
	},
	textRepeaterExpectedBool: {
		"Giá trị phải là đúng hoặc sai.",
		"The value must be true or false.",
	},
	textRepeaterExpectedStringArray: {
		"Giá trị phải là danh sách chuỗi.",
		"The value must be a list of strings.",
	},
	textRepeaterInvalidDate: {
		"Ngày phải đúng định dạng YYYY-MM-DD.",
		"Date must use YYYY-MM-DD format.",
	},
	textRepeaterInvalidDatetime: {
		"Ngày giờ phải đúng định dạng RFC 3339.",
		"Datetime must use RFC 3339 format.",
	},
	textOptionsFormRequired: {
		"Trường form phải là một đối tượng JSON.",
		"The form field must be a JSON object.",
	},
	textOptionsItemInvalid: {
		"Trường item phải là một đối tượng JSON.",
		"The item field must be a JSON object.",
	},
	textOptionsItemIndexInvalid: {
		"Trường item_index phải là mảng 1 hoặc 2 số nguyên không âm.",
		"The item_index field must be an array of 1 or 2 non-negative integers.",
	},
	textOptionsKeyInvalid: {
		"Giá trị không hợp lệ.",
		"The value is not valid.",
	},
	textOptionsUnknownField: {
		"Trường này không được hỗ trợ trong yêu cầu.",
		"This field is not allowed in the request.",
	},
	textTablePrefBodyTooLarge: {
		"Nội dung tùy chỉnh bảng tối đa 16 KB.",
		"The table preferences payload may be at most 16 KB.",
	},
	textTablePrefInvalidPayload: {
		"Dữ liệu tùy chỉnh bảng không hợp lệ.",
		"The table preferences payload is not valid.",
	},
	textTablePrefTooManyColumns: {
		"Danh sách cột tối đa 64 cột.",
		"Column lists may contain at most 64 columns.",
	},
	textTablePrefDuplicateColumn: {
		"Danh sách cột không được có tên trùng lặp.",
		"Column lists cannot contain duplicate names.",
	},
	textTablePrefUnknownColumn: {
		"Cột không tồn tại trên bảng này.",
		"The column is not declared on this table.",
	},
	textTablePrefLockedColumn: {
		"Không thể ẩn cột cố định của bảng.",
		"Locked columns cannot be hidden.",
	},
	textTablePrefInvalidDensity: {
		"Mật độ dòng phải là default hoặc compact.",
		"Row density must be default or compact.",
	},
	textCellRequestInvalid: {
		"Dữ liệu cập nhật ô không hợp lệ.",
		"The cell update payload is not valid.",
	},
	textCellColumnNotEditable: {
		"Cột này không cho phép sửa trực tiếp.",
		"This column cannot be edited inline.",
	},
	textCellFieldLocked: {
		"Trường này đang bị khóa trên bản ghi hiện tại.",
		"This field is locked on the current record.",
	},
	textUnknownTab: {
		"Tab lọc không tồn tại trên bảng này.",
		"This filter tab is not declared on the table.",
	},
	textSavedViewBodyTooLarge: {
		"Nội dung lối tắt tối đa 16 KB.",
		"The shortcut payload may be at most 16 KB.",
	},
	textSavedViewInvalidPayload: {
		"Dữ liệu lối tắt không hợp lệ.",
		"The shortcut payload is not valid.",
	},
	textSavedViewNameRequired: {
		"Nhập tên lối tắt (1 đến 60 ký tự).",
		"Enter a shortcut name (1 to 60 characters).",
	},
	textSavedViewLimitReached: {
		"Đã đạt giới hạn tối đa 50 lối tắt cho bảng này.",
		"Reached the maximum of 50 shortcuts for this table.",
	},
	textRecordConflict: {
		"Bản ghi này vừa được cập nhật ở phiên khác. Vui lòng kiểm tra trước khi lưu.",
		"This record was updated in another session. Please review the latest values before saving.",
	},
	textInvalidExpectedVersion: {
		"Mã phiên bản bản ghi không hợp lệ.",
		"The record version token is invalid.",
	},
}

func (t text) in(locale Locale) string {
	if locale == En {
		return texts[t][1]
	}
	return texts[t][0]
}

// attachedTitle is the title after attaching a record to a relation: "Đã thêm nhãn".
func attachedTitle(locale Locale, singular string) string {
	if locale == En {
		return "Attached " + singular
	}
	return "Đã thêm " + singular
}

// detachedTitle is the title after detaching records from a relation: "Đã gỡ 2 nhãn".
func detachedTitle(locale Locale, count int, singular string) string {
	if locale == En {
		return fmt.Sprintf("Detached %d %s", count, singular)
	}
	return fmt.Sprintf("Đã gỡ %d %s", count, singular)
}

// deletedTitle is the title of a bulk delete: "Đã xoá 10 bản ghi", or "Đã xoá 8 trong 10 bản ghi" when some
// were skipped.
func deletedTitle(locale Locale, deleted, selected int) string {
	switch {
	case locale == En && deleted == selected:
		return fmt.Sprintf("Deleted %d records", deleted)
	case locale == En:
		return fmt.Sprintf("Deleted %d of %d records", deleted, selected)
	case deleted == selected:
		return fmt.Sprintf("Đã xóa %d bản ghi", deleted)
	default:
		return fmt.Sprintf("Đã xóa %d trong %d bản ghi", deleted, selected)
	}
}

// deletedBody says why records of a bulk delete were skipped.
// reasonTooShort is the error on reason when it is shorter than the action's MinReason.
func reasonTooShort(locale Locale, minimum int) string {
	if locale == En {
		return fmt.Sprintf("The reason needs at least %d characters.", minimum)
	}
	return fmt.Sprintf("Lý do cần ít nhất %d ký tự.", minimum)
}

// jsonInvalid is the error on a JSONInput field whose submitted text is not valid JSON.
func jsonInvalid(locale Locale, line, col int) string {
	if locale == En {
		return fmt.Sprintf("Invalid JSON at line %d, column %d.", line, col)
	}
	return fmt.Sprintf("Nội dung JSON không hợp lệ ở dòng %d, cột %d.", line, col)
}

// actionSkippedBody is added to a bulk custom action's notification when some records were skipped.
func actionSkippedBody(locale Locale, skipped int) string {
	if locale == En {
		return fmt.Sprintf("%d records may not run this action and were skipped.", skipped)
	}
	return fmt.Sprintf("%d bản ghi không được chạy thao tác này nên đã bỏ qua.", skipped)
}

func deletedBody(locale Locale, skipped int) string {
	if locale == En {
		return fmt.Sprintf("%d records may not be deleted.", skipped)
	}
	return fmt.Sprintf("%d bản ghi không có quyền xóa.", skipped)
}

// countTitle is the title of a batch: "{vi} 10 bản ghi{viTail}", or "{vi} 8 trong 10 bản ghi{viTail}" when
// some were skipped; in English "{en} 10 records{enTail}" or "{en} 8 of 10 records{enTail}".
func countTitle(locale Locale, done, selected int, vi, viTail, en, enTail string) string {
	switch {
	case locale == En && done == selected:
		return fmt.Sprintf("%s %d records%s", en, done, enTail)
	case locale == En:
		return fmt.Sprintf("%s %d of %d records%s", en, done, selected, enTail)
	case done == selected:
		return fmt.Sprintf("%s %d bản ghi%s", vi, done, viTail)
	default:
		return fmt.Sprintf("%s %d trong %d bản ghi%s", vi, done, selected, viTail)
	}
}

// trashedTitle is the title of a bulk delete into the trash.
func trashedTitle(locale Locale, trashed, selected int) string {
	return countTitle(locale, trashed, selected, "Đã chuyển", " vào thùng rác", "Moved", " to the trash")
}

// restoredTitle is the title of a restore; restoredBody says why records were skipped.
func restoredTitle(locale Locale, restored, selected int) string {
	return countTitle(locale, restored, selected, "Đã khôi phục", "", "Restored", "")
}

func restoredBody(locale Locale, skipped int) string {
	if locale == En {
		return fmt.Sprintf("%d records may not be restored.", skipped)
	}
	return fmt.Sprintf("%d bản ghi không có quyền khôi phục.", skipped)
}

// forceDeletedTitle is the title of a force delete; forceDeletedBody says why records were skipped.
func forceDeletedTitle(locale Locale, deleted, selected int) string {
	return countTitle(locale, deleted, selected, "Đã xóa vĩnh viễn", "", "Permanently deleted", "")
}

func forceDeletedBody(locale Locale, skipped int) string {
	if locale == En {
		return fmt.Sprintf("%d records may not be permanently deleted.", skipped)
	}
	return fmt.Sprintf("%d bản ghi không có quyền xóa vĩnh viễn.", skipped)
}

// csvText is one message of CSV export and import, {vi, en}; some take fmt arguments.
type csvText [2]string

func (t csvText) in(locale Locale, args ...any) string {
	format := t[0]
	if locale == En {
		format = t[1]
	}
	if len(args) == 0 {
		return format
	}
	return fmt.Sprintf(format, args...)
}

var (
	csvYes          = csvText{"Có", "Yes"}
	csvNo           = csvText{"Không", "No"}
	csvFileMissing  = csvText{"Chọn một tệp CSV để nhập.", "Choose a CSV file to import."}
	csvTooLarge     = csvText{"Tệp lớn hơn %d KB. Chia nhỏ tệp rồi nhập từng phần.", "The file is larger than %d KB. Split it and import each part."}
	csvNotUTF8      = csvText{"Tệp phải là văn bản UTF-8. Trong Excel, chọn lưu dạng CSV UTF-8.", "The file must be UTF-8 text. In Excel, save it as CSV UTF-8."}
	csvMalformed    = csvText{"Tệp CSV sai định dạng: có ô mở dấu ngoặc kép mà không đóng.", "The CSV file is malformed: a quoted cell is never closed."}
	csvNoRows       = csvText{"Tệp không có dòng dữ liệu nào dưới dòng tiêu đề.", "The file has no data rows below the header row."}
	csvTooManyRows  = csvText{"Tệp có hơn %d dòng dữ liệu. Chia nhỏ tệp rồi nhập từng phần.", "The file has more than %d data rows. Split it and import each part."}
	csvUnknown      = csvText{"Cột \"%s\" không có trong tệp mẫu.", "Column \"%s\" is not in the template."}
	csvDuplicate    = csvText{"Cột \"%s\" xuất hiện hai lần.", "Column \"%s\" appears twice."}
	csvMissing      = csvText{"Thiếu cột \"%s\".", "Column \"%s\" is missing."}
	csvOutOfScope   = csvText{"Dòng này tạo ra bản ghi nằm ngoài phạm vi bạn được xem.", "This row would create a record outside what you may see."}
	csvFailed       = csvText{"Chưa nhập dòng nào: %d dòng có lỗi. Sửa tệp rồi tải lên lại.", "Nothing was imported: %d rows have errors. Fix the file and upload it again."}
	csvImportedText = csvText{"Đã nhập %d %s", "Imported %d %s"}
)

func repeaterMinItems(locale Locale, min int) string {
	if locale == En {
		if min == 1 {
			return "At least 1 item is required."
		}
		return fmt.Sprintf("At least %d items are required.", min)
	}
	return fmt.Sprintf("Cần ít nhất %d mục.", min)
}

func repeaterMaxItems(locale Locale, max int) string {
	if locale == En {
		return fmt.Sprintf("At most %d items are allowed.", max)
	}
	return fmt.Sprintf("Chỉ được tối đa %d mục.", max)
}

func repeaterLockedCannotRemove(locale Locale, label string) string {
	if locale == En {
		return fmt.Sprintf("«%s» is locked and cannot be removed.", label)
	}
	return fmt.Sprintf("Không xóa được «%s» vì đã khóa.", label)
}

func repeaterMaxLength(locale Locale, max int) string {
	if locale == En {
		return fmt.Sprintf("Must be at most %d characters.", max)
	}
	return fmt.Sprintf("Dài tối đa %d ký tự.", max)
}

func repeaterNumberMin(locale Locale, min float64) string {
	if locale == En {
		return fmt.Sprintf("Must be at least %g.", min)
	}
	return fmt.Sprintf("Giá trị tối thiểu là %g.", min)
}

func repeaterNumberMax(locale Locale, max float64) string {
	if locale == En {
		return fmt.Sprintf("Must be at most %g.", max)
	}
	return fmt.Sprintf("Giá trị tối đa là %g.", max)
}

func repeaterIntMin(locale Locale, min int64) string {
	if locale == En {
		return fmt.Sprintf("Must be at least %d.", min)
	}
	return fmt.Sprintf("Giá trị tối thiểu là %d.", min)
}

func repeaterIntMax(locale Locale, max int64) string {
	if locale == En {
		return fmt.Sprintf("Must be at most %d.", max)
	}
	return fmt.Sprintf("Giá trị tối đa là %d.", max)
}

func repeaterMaxTags(locale Locale, max int) string {
	if locale == En {
		return fmt.Sprintf("At most %d items are allowed.", max)
	}
	return fmt.Sprintf("Chỉ được chọn tối đa %d mục.", max)
}

func repeaterMaxTagLength(locale Locale, max int) string {
	if locale == En {
		return fmt.Sprintf("Each tag must be at most %d characters.", max)
	}
	return fmt.Sprintf("Mỗi thẻ dài tối đa %d ký tự.", max)
}

func periodMaxDaysText(locale Locale, maxDays int) string {
	if locale == En {
		return fmt.Sprintf("The date range may span at most %d days.", maxDays)
	}
	return fmt.Sprintf("Khoảng thời gian tối đa %d ngày.", maxDays)
}

// passwordResetMail is the subject and plain-text body of the default "reset your password" email.
func passwordResetMail(locale Locale, brand, email string, minutes int, link string) (string, string) {
	if locale == En {
		return "Reset your " + brand + " password", fmt.Sprintf("Hello,\n\nSomeone asked to reset the password of the account %s at %s.\n\n"+
			"Open this link to choose a new password. It expires in %d minutes and works once:\n%s\n\n"+
			"If you did not ask for this, ignore this email; your current password stays the same.\n", email, brand, minutes, link)
	}
	return "Đặt lại mật khẩu " + brand, fmt.Sprintf("Xin chào,\n\nCó yêu cầu đặt lại mật khẩu cho tài khoản %s tại %s.\n\n"+
		"Mở liên kết sau để đặt mật khẩu mới. Liên kết hết hạn sau %d phút và chỉ dùng được một lần:\n%s\n\n"+
		"Nếu bạn không yêu cầu, hãy bỏ qua thư này; mật khẩu hiện tại không đổi.\n", email, brand, minutes, link)
}
