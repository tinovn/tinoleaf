<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

use Tinoleaf\Schema\Locale;

/**
 * Bilingual (`Locale::Vi` / `Locale::En`) server messages matching `go/i18n.go` and `go/http_uploads.go`.
 */
final class I18n
{
    /** @var array<string, array{0: string, 1: string}> */
    private const array MESSAGES = [
        'login_failed' => [
            'Không đăng nhập được: email hoặc mật khẩu sai, hoặc tài khoản không được vào khu quản trị.',
            'Could not sign in: the email or password is wrong, or the account may not use the admin area.',
        ],
        'email_required' => ['Nhập email.', 'Enter your email.'],
        'password_required' => ['Nhập mật khẩu.', 'Enter your password.'],
        'no_panel_access' => ['Tài khoản này không được vào khu quản trị.', 'This account may not use the admin area.'],
        'choice_not_allowed' => ['Lựa chọn này không có trong danh sách.', 'This choice is not in the list.'],
        'dashboard' => ['Tổng quan', 'Dashboard'],
        'create' => ['Thêm', 'New'],
        'search_too_long' => ['Từ khóa tìm kiếm dài tối đa 100 ký tự.', 'The search text may have at most 100 characters.'],
        'unknown_sort' => ['Bảng không sắp xếp được theo cột này.', 'The table cannot be sorted by this column.'],
        'unknown_direction' => ['Chiều sắp xếp là asc hoặc desc.', 'The sort direction is asc or desc.'],
        'unknown_filter' => ['Bộ lọc hoặc giá trị lọc không hợp lệ.', 'The filter or its value is not valid.'],
        'invalid_filter_rules' => ['Điều kiện lọc nâng cao không hợp lệ.', 'The advanced filter rules are not valid.'],
        'ids_count' => ['Chọn từ 1 đến 100 bản ghi.', 'Select from 1 to 100 records.'],
        'reason_too_long' => ['Lý do dài tối đa 1.000 ký tự.', 'The reason may have at most 1,000 characters.'],
        'action_none_allowed' => [
            'Không bản ghi nào đã chọn được chạy thao tác này.',
            'None of the selected records may run this action.',
        ],
        'unknown_trashed' => ['Bộ lọc thùng rác không hợp lệ.', 'The trash filter is not valid.'],
        'unknown_range' => ['Biểu đồ không có khoảng thời gian này.', 'The chart has no such time range.'],
        'unknown_period' => ['Kỳ thống kê không hợp lệ.', 'The period is not valid.'],
        'custom_period_not_allowed' => [
            'Kỳ tùy chọn chưa được bật trên trang tổng quan này.',
            'Custom date ranges are not enabled on this dashboard.',
        ],
        'period_date_required' => [
            'Ngày phải có định dạng YYYY-MM-DD hợp lệ.',
            'The date must be a valid YYYY-MM-DD value.',
        ],
        'period_date_order' => [
            'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.',
            'The end date must be on or after the start date.',
        ],
        'compare_not_allowed' => [
            'Chế độ so với kỳ trước không hợp lệ hoặc chưa được bật.',
            'Period comparison is not valid or not enabled.',
        ],
        'parent_trashed' => [
            'Bản ghi chứa danh sách này đang nằm trong thùng rác. Hãy khôi phục bản ghi đó trước.',
            'The record this list belongs to is in the trash. Restore it first.',
        ],
        'force_delete_conflict' => [
            'Không xóa vĩnh viễn được vì dữ liệu khác vẫn đang liên kết tới bản ghi này.',
            'Could not delete permanently: other data still refers to this record.',
        ],
        'two_factor_code_required' => ['Nhập mã xác thực.', 'Enter the verification code.'],
        'two_factor_code_wrong' => [
            'Mã xác thực không đúng hoặc đã được dùng.',
            'The verification code is wrong or was already used.',
        ],
        'two_factor_expired' => [
            'Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu.',
            'The sign-in has expired. Sign in again with your email and password.',
        ],
        'two_factor_already_on' => [
            'Xác thực hai bước đang bật. Tắt đi trước khi cài lại.',
            'Two-step sign-in is on. Turn it off before setting it up again.',
        ],
        'two_factor_setup_missing' => [
            'Chưa có mã cài đặt. Bấm Bật xác thực hai bước để bắt đầu lại.',
            'There is no setup to confirm. Start turning two-step sign-in on again.',
        ],
        'two_factor_off' => ['Xác thực hai bước đang tắt.', 'Two-step sign-in is off.'],
        'current_password_required' => ['Nhập mật khẩu hiện tại.', 'Enter your current password.'],
        'current_password_wrong' => ['Mật khẩu hiện tại không đúng.', 'The current password is wrong.'],
        'new_password_required' => ['Nhập mật khẩu mới.', 'Enter a new password.'],
        'new_password_too_long' => [
            'Mật khẩu mới quá dài: tối đa 72 byte (chữ có dấu tính 2 đến 3 byte).',
            'The new password is too long: at most 72 bytes.',
        ],
        'password_confirmation_mismatch' => ['Mật khẩu nhập lại không khớp.', 'The passwords do not match.'],
        'email_invalid' => ['Email không đúng định dạng.', 'Enter a valid email address.'],
        'reset_link_sent' => [
            'Nếu email có tài khoản, liên kết đặt lại mật khẩu đã được gửi.',
            'If an account has this email, a password reset link has been sent.',
        ],
        'reset_link_invalid' => [
            'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.',
            'This password reset link is invalid or has expired.',
        ],
        'password_reset_done' => [
            'Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới.',
            'Your password has been reset. Sign in with the new password.',
        ],
        'profile_title' => ['Hồ sơ và bảo mật', 'Profile and security'],
        'unknown_browser' => ['Trình duyệt không rõ', 'Unknown browser'],
        'on' => ['trên', 'on'],
        'json_too_large' => ['Nội dung JSON tối đa 65536 byte.', 'JSON content may be at most 65536 bytes.'],
        'repeater_must_be_array' => ['Giá trị phải là danh sách các mục.', 'The value must be a list of items.'],
        'repeater_item_must_be_object' => ['Mỗi mục phải là một đối tượng hợp lệ.', 'Each item must be a valid object.'],
        'repeater_duplicate_key' => ['Khóa phần tử bị trùng trong danh sách.', 'Duplicate item key in list.'],
        'repeater_required_field' => ['Trường này là bắt buộc.', 'This field is required.'],
        'repeater_expected_string' => ['Giá trị phải là chuỗi văn bản.', 'The value must be a string.'],
        'repeater_expected_number' => ['Giá trị phải là số.', 'The value must be a number.'],
        'repeater_expected_integer' => ['Giá trị phải là số nguyên.', 'The value must be an integer.'],
        'repeater_expected_bool' => ['Giá trị phải là đúng hoặc sai.', 'The value must be true or false.'],
        'repeater_expected_string_array' => ['Giá trị phải là danh sách chuỗi.', 'The value must be a list of strings.'],
        'repeater_invalid_date' => ['Ngày phải đúng định dạng YYYY-MM-DD.', 'Date must use YYYY-MM-DD format.'],
        'repeater_invalid_datetime' => ['Ngày giờ phải đúng định dạng RFC 3339.', 'Datetime must use RFC 3339 format.'],
        'options_form_required' => ['Trường form phải là một đối tượng JSON.', 'The form field must be a JSON object.'],
        'options_item_invalid' => ['Trường item phải là một đối tượng JSON.', 'The item field must be a JSON object.'],
        'options_item_index_invalid' => [
            'Trường item_index phải là mảng 1 hoặc 2 số nguyên không âm.',
            'The item_index field must be an array of 1 or 2 non-negative integers.',
        ],
        'options_key_invalid' => ['Giá trị không hợp lệ.', 'The value is not valid.'],
        'options_unknown_field' => [
            'Trường này không được hỗ trợ trong yêu cầu.',
            'This field is not allowed in the request.',
        ],
        'table_pref_body_too_large' => [
            'Nội dung tùy chỉnh bảng tối đa 16 KB.',
            'The table preferences payload may be at most 16 KB.',
        ],
        'table_pref_invalid_payload' => [
            'Dữ liệu tùy chỉnh bảng không hợp lệ.',
            'The table preferences payload is not valid.',
        ],
        'table_pref_too_many_columns' => [
            'Danh sách cột tối đa 64 cột.',
            'Column lists may contain at most 64 columns.',
        ],
        'table_pref_duplicate_column' => [
            'Danh sách cột không được có tên trùng lặp.',
            'Column lists cannot contain duplicate names.',
        ],
        'table_pref_unknown_column' => [
            'Cột không tồn tại trên bảng này.',
            'The column is not declared on this table.',
        ],
        'table_pref_locked_column' => [
            'Không thể ẩn cột cố định của bảng.',
            'Locked columns cannot be hidden.',
        ],
        'table_pref_invalid_density' => [
            'Mật độ dòng phải là default hoặc compact.',
            'Row density must be default or compact.',
        ],
        'cell_request_invalid' => [
            'Dữ liệu cập nhật ô không hợp lệ.',
            'The cell update payload is not valid.',
        ],
        'cell_column_not_editable' => [
            'Cột này không cho phép sửa trực tiếp.',
            'This column cannot be edited inline.',
        ],
        'cell_field_locked' => [
            'Trường này đang bị khóa trên bản ghi hiện tại.',
            'This field is locked on the current record.',
        ],
        'unknown_tab' => [
            'Tab lọc không tồn tại trên bảng này.',
            'This filter tab is not declared on the table.',
        ],
        'saved_view_body_too_large' => [
            'Nội dung lối tắt tối đa 16 KB.',
            'The shortcut payload may be at most 16 KB.',
        ],
        'saved_view_invalid_payload' => [
            'Dữ liệu lối tắt không hợp lệ.',
            'The shortcut payload is not valid.',
        ],
        'saved_view_name_required' => [
            'Nhập tên lối tắt (1 đến 60 ký tự).',
            'Enter a shortcut name (1 to 60 characters).',
        ],
        'saved_view_limit_reached' => [
            'Đã đạt giới hạn tối đa 50 lối tắt cho bảng này.',
            'Reached the maximum of 50 shortcuts for this table.',
        ],
        'choose_file' => ['Chọn một tệp.', 'Choose a file.'],
        'file_type' => ['Loại tệp này không được nhận.', 'This type of file is not accepted.'],
        'image_unreadable' => [
            'Không đọc được ảnh, hoặc ảnh lớn hơn 8192 × 8192 điểm ảnh.',
            'The image cannot be read, or it is larger than 8192 × 8192 pixels.',
        ],
        'file_refused' => [
            'Tệp không hợp lệ hoặc đã quá hạn; hãy tải lên lại.',
            'The file is not valid or has expired; upload it again.',
        ],
        'csv_yes' => ['Có', 'Yes'],
        'csv_no' => ['Không', 'No'],
        'csv_file_missing' => ['Chọn một tệp CSV để nhập.', 'Choose a CSV file to import.'],
        'csv_not_utf8' => [
            'Tệp phải là văn bản UTF-8. Trong Excel, chọn lưu dạng CSV UTF-8.',
            'The file must be UTF-8 text. In Excel, save it as CSV UTF-8.',
        ],
        'csv_malformed' => [
            'Tệp CSV sai định dạng: có ô mở dấu ngoặc kép mà không đóng.',
            'The CSV file is malformed: a quoted cell is never closed.',
        ],
        'csv_no_rows' => [
            'Tệp không có dòng dữ liệu nào dưới dòng tiêu đề.',
            'The file has no data rows below the header row.',
        ],
        'csv_out_of_scope' => [
            'Dòng này tạo ra bản ghi nằm ngoài phạm vi bạn được xem.',
            'This row would create a record outside what you may see.',
        ],
        'record_conflict' => [
            'Bản ghi này vừa được cập nhật ở phiên khác. Vui lòng kiểm tra trước khi lưu.',
            'This record was updated in another session. Please review the latest values before saving.',
        ],
        'invalid_expected_version' => [
            'Mã phiên bản bản ghi không hợp lệ.',
            'The record version token is invalid.',
        ],
    ];

    public static function get(string $key, Locale $locale): string
    {
        $pair = self::MESSAGES[$key];

        return $locale === Locale::En ? $pair[1] : $pair[0];
    }

    public static function dashboard(Locale $locale): string
    {
        return self::get('dashboard', $locale);
    }

    public static function create(Locale $locale): string
    {
        return self::get('create', $locale);
    }

    public static function profileTitle(Locale $locale): string
    {
        return self::get('profile_title', $locale);
    }

    public static function noPanelAccess(Locale $locale): string
    {
        return self::get('no_panel_access', $locale);
    }

    public static function loginFailed(Locale $locale): string
    {
        return self::get('login_failed', $locale);
    }

    public static function newPasswordTooShort(Locale $locale, int $minLength): string
    {
        return $locale === Locale::En
            ? sprintf('The new password needs at least %d characters.', $minLength)
            : sprintf('Mật khẩu mới cần ít nhất %d ký tự.', $minLength);
    }

    /**
     * Subject and plain-text body of the default "reset your password" email.
     *
     * @return array{0: string, 1: string}
     */
    public static function passwordResetMail(Locale $locale, string $brand, string $email, int $minutes, string $url): array
    {
        if ($locale === Locale::En) {
            return [
                "Reset your {$brand} password",
                "Hello,\n\nSomeone asked to reset the password of the account {$email} at {$brand}.\n\n"
                ."Open this link to choose a new password. It expires in {$minutes} minutes and works once:\n{$url}\n\n"
                ."If you did not ask for this, ignore this email; your current password stays the same.\n",
            ];
        }

        return [
            "Đặt lại mật khẩu {$brand}",
            "Xin chào,\n\nCó yêu cầu đặt lại mật khẩu cho tài khoản {$email} tại {$brand}.\n\n"
            ."Mở liên kết sau để đặt mật khẩu mới. Liên kết hết hạn sau {$minutes} phút và chỉ dùng được một lần:\n{$url}\n\n"
            ."Nếu bạn không yêu cầu, hãy bỏ qua thư này; mật khẩu hiện tại không đổi.\n",
        ];
    }

    public static function attachedTitle(Locale $locale, string $singular): string
    {
        return $locale === Locale::En ? 'Attached '.$singular : 'Đã thêm '.$singular;
    }

    public static function detachedTitle(Locale $locale, int $count, string $singular): string
    {
        return $locale === Locale::En
            ? sprintf('Detached %d %s', $count, $singular)
            : sprintf('Đã gỡ %d %s', $count, $singular);
    }

    public static function deletedTitle(Locale $locale, int $deleted, int $selected): string
    {
        return self::countTitle($locale, $deleted, $selected, 'Đã xóa', '', 'Deleted', '');
    }

    public static function deletedBody(Locale $locale, int $skipped): string
    {
        return $locale === Locale::En
            ? sprintf('%d records may not be deleted.', $skipped)
            : sprintf('%d bản ghi không có quyền xóa.', $skipped);
    }

    public static function trashedTitle(Locale $locale, int $trashed, int $selected): string
    {
        return self::countTitle($locale, $trashed, $selected, 'Đã chuyển', ' vào thùng rác', 'Moved', ' to the trash');
    }

    public static function restoredTitle(Locale $locale, int $restored, int $selected): string
    {
        return self::countTitle($locale, $restored, $selected, 'Đã khôi phục', '', 'Restored', '');
    }

    public static function restoredBody(Locale $locale, int $skipped): string
    {
        return $locale === Locale::En
            ? sprintf('%d records may not be restored.', $skipped)
            : sprintf('%d bản ghi không có quyền khôi phục.', $skipped);
    }

    public static function forceDeletedTitle(Locale $locale, int $deleted, int $selected): string
    {
        return self::countTitle($locale, $deleted, $selected, 'Đã xóa vĩnh viễn', '', 'Permanently deleted', '');
    }

    public static function forceDeletedBody(Locale $locale, int $skipped): string
    {
        return $locale === Locale::En
            ? sprintf('%d records may not be permanently deleted.', $skipped)
            : sprintf('%d bản ghi không có quyền xóa vĩnh viễn.', $skipped);
    }

    public static function reasonTooShort(Locale $locale, int $minimum): string
    {
        return $locale === Locale::En
            ? sprintf('The reason needs at least %d characters.', $minimum)
            : sprintf('Lý do cần ít nhất %d ký tự.', $minimum);
    }

    public static function jsonInvalid(Locale $locale, int $line, int $column): string
    {
        return $locale === Locale::En
            ? sprintf('Invalid JSON at line %d, column %d.', $line, $column)
            : sprintf('Nội dung JSON không hợp lệ ở dòng %d, cột %d.', $line, $column);
    }

    public static function actionSkippedBody(Locale $locale, int $skipped): string
    {
        return $locale === Locale::En
            ? sprintf('%d records may not run this action and were skipped.', $skipped)
            : sprintf('%d bản ghi không được chạy thao tác này nên đã bỏ qua.', $skipped);
    }

    public static function fileTooLarge(Locale $locale, int $maxKb): string
    {
        return $locale === Locale::En
            ? sprintf('The file is larger than %d KB.', $maxKb)
            : sprintf('Tệp lớn hơn %d KB.', $maxKb);
    }

    public static function tooManyFiles(Locale $locale, int $maxFiles): string
    {
        return $locale === Locale::En
            ? sprintf('At most %d files.', $maxFiles)
            : sprintf('Tối đa %d tệp.', $maxFiles);
    }

    public static function csvTooLarge(Locale $locale, int $maxKb): string
    {
        return $locale === Locale::En
            ? sprintf('The file is larger than %d KB. Split it and import each part.', $maxKb)
            : sprintf('Tệp lớn hơn %d KB. Chia nhỏ tệp rồi nhập từng phần.', $maxKb);
    }

    public static function csvTooManyRows(Locale $locale, int $maxRows): string
    {
        return $locale === Locale::En
            ? sprintf('The file has more than %d data rows. Split it and import each part.', $maxRows)
            : sprintf('Tệp có hơn %d dòng dữ liệu. Chia nhỏ tệp rồi nhập từng phần.', $maxRows);
    }

    public static function csvUnknownColumn(Locale $locale, string $column): string
    {
        return $locale === Locale::En
            ? sprintf('Column "%s" is not in the template.', $column)
            : sprintf('Cột "%s" không có trong tệp mẫu.', $column);
    }

    public static function csvDuplicateColumn(Locale $locale, string $column): string
    {
        return $locale === Locale::En
            ? sprintf('Column "%s" appears twice.', $column)
            : sprintf('Cột "%s" xuất hiện hai lần.', $column);
    }

    public static function csvMissingColumn(Locale $locale, string $column): string
    {
        return $locale === Locale::En
            ? sprintf('Column "%s" is missing.', $column)
            : sprintf('Thiếu cột "%s".', $column);
    }

    public static function csvFailed(Locale $locale, int $errorRows): string
    {
        return $locale === Locale::En
            ? sprintf('Nothing was imported: %d rows have errors. Fix the file and upload it again.', $errorRows)
            : sprintf('Chưa nhập dòng nào: %d dòng có lỗi. Sửa tệp rồi tải lên lại.', $errorRows);
    }

    public static function csvImported(Locale $locale, int $imported, string $singular): string
    {
        return $locale === Locale::En
            ? sprintf('Imported %d %s', $imported, $singular)
            : sprintf('Đã nhập %d %s', $imported, $singular);
    }

    public static function repeaterMinItems(Locale $locale, int $min): string
    {
        if ($locale === Locale::En) {
            return $min === 1
                ? 'At least 1 item is required.'
                : sprintf('At least %d items are required.', $min);
        }

        return sprintf('Cần ít nhất %d mục.', $min);
    }

    public static function repeaterMaxItems(Locale $locale, int $max): string
    {
        return $locale === Locale::En
            ? sprintf('At most %d items are allowed.', $max)
            : sprintf('Chỉ được tối đa %d mục.', $max);
    }

    public static function repeaterLockedCannotRemove(Locale $locale, string $label): string
    {
        return $locale === Locale::En
            ? sprintf('«%s» is locked and cannot be removed.', $label)
            : sprintf('Không xóa được «%s» vì đã khóa.', $label);
    }

    public static function repeaterMaxLength(Locale $locale, int $max): string
    {
        return $locale === Locale::En
            ? sprintf('Must be at most %d characters.', $max)
            : sprintf('Dài tối đa %d ký tự.', $max);
    }

    public static function repeaterNumberMin(Locale $locale, float|int $min): string
    {
        return $locale === Locale::En
            ? sprintf('Must be at least %s.', (string) $min)
            : sprintf('Giá trị tối thiểu là %s.', (string) $min);
    }

    public static function repeaterNumberMax(Locale $locale, float|int $max): string
    {
        return $locale === Locale::En
            ? sprintf('Must be at most %s.', (string) $max)
            : sprintf('Giá trị tối đa là %s.', (string) $max);
    }

    public static function repeaterMaxTags(Locale $locale, int $max): string
    {
        return $locale === Locale::En
            ? sprintf('At most %d items are allowed.', $max)
            : sprintf('Chỉ được chọn tối đa %d mục.', $max);
    }

    public static function repeaterMaxTagLength(Locale $locale, int $max): string
    {
        return $locale === Locale::En
            ? sprintf('Each tag must be at most %d characters.', $max)
            : sprintf('Mỗi thẻ dài tối đa %d ký tự.', $max);
    }

    public static function periodMaxDays(Locale $locale, int $maxDays): string
    {
        return $locale === Locale::En
            ? sprintf('The date range may span at most %d days.', $maxDays)
            : sprintf('Khoảng thời gian tối đa %d ngày.', $maxDays);
    }

    private static function countTitle(
        Locale $locale,
        int $done,
        int $selected,
        string $vi,
        string $viTail,
        string $en,
        string $enTail,
    ): string {
        if ($locale === Locale::En) {
            return $done === $selected
                ? sprintf('%s %d records%s', $en, $done, $enTail)
                : sprintf('%s %d of %d records%s', $en, $done, $selected, $enTail);
        }

        return $done === $selected
            ? sprintf('%s %d bản ghi%s', $vi, $done, $viTail)
            : sprintf('%s %d trong %d bản ghi%s', $vi, $done, $selected, $viTail);
    }
}
