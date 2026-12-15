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
	textIdsCount
	textReasonTooLong
	textActionNoneAllowed
	textUnknownTrashed
	textUnknownRange
	textForceDeleteConflict
)

var texts = map[text][2]string{ // {vi, en}
	textLoginFailed: {
		"Không đăng nhập được: email hoặc mật khẩu sai, hoặc tài khoản không được vào khu quản trị.",
		"Could not sign in: the email or password is wrong, or the account may not use the admin area.",
	},
	textEmailRequired:    {"Nhập email.", "Enter your email."},
	textPasswordRequired: {"Nhập mật khẩu.", "Enter your password."},
	textNoPanelAccess:    {"Tài khoản này không được vào khu quản trị.", "This account may not use the admin area."},
	textChoiceNotAllowed: {"Lựa chọn này không có trong danh sách.", "This choice is not in the list."},
	textDashboard:        {"Tổng quan", "Dashboard"},
	textCreate:           {"Thêm", "New"},
	textSearchTooLong:    {"Từ khoá tìm kiếm dài tối đa 100 ký tự.", "The search text may have at most 100 characters."},
	textUnknownSort:      {"Bảng không sắp xếp được theo cột này.", "The table cannot be sorted by this column."},
	textUnknownDirection: {"Chiều sắp xếp là asc hoặc desc.", "The sort direction is asc or desc."},
	textUnknownFilter:    {"Bộ lọc hoặc giá trị lọc không hợp lệ.", "The filter or its value is not valid."},
	textIdsCount:         {"Chọn từ 1 đến 100 bản ghi.", "Select from 1 to 100 records."},
	textReasonTooLong:    {"Lý do dài tối đa 1.000 ký tự.", "The reason may have at most 1,000 characters."},
	textActionNoneAllowed: {
		"Không bản ghi nào đã chọn được chạy thao tác này.",
		"None of the selected records may run this action.",
	},
	textUnknownTrashed: {"Bộ lọc thùng rác không hợp lệ.", "The trash filter is not valid."},
	textUnknownRange:   {"Biểu đồ không có khoảng thời gian này.", "The chart has no such time range."},
	textForceDeleteConflict: {
		"Không xoá vĩnh viễn được vì dữ liệu khác vẫn đang liên kết tới bản ghi này.",
		"Could not delete permanently: other data still refers to this record.",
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
		return fmt.Sprintf("Đã xoá %d bản ghi", deleted)
	default:
		return fmt.Sprintf("Đã xoá %d trong %d bản ghi", deleted, selected)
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
	return fmt.Sprintf("%d bản ghi không có quyền xoá.", skipped)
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
	return countTitle(locale, deleted, selected, "Đã xoá vĩnh viễn", "", "Permanently deleted", "")
}

func forceDeletedBody(locale Locale, skipped int) string {
	if locale == En {
		return fmt.Sprintf("%d records may not be permanently deleted.", skipped)
	}
	return fmt.Sprintf("%d bản ghi không có quyền xoá vĩnh viễn.", skipped)
}
