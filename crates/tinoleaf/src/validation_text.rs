//! Translates default English framework validation messages to Vietnamese for panel data endpoints.
//!
//! Framework 0.3 (`laravel-rust-http-0.3.0/src/validation/messages.rs` and
//! `go.laravel.com@v0.3.0/validation/messages.go`) emits English default templates without a locale
//! hook. When a panel runs with `Locale::Vi`, every `422` `InvalidInput` on panel data routes passes
//! through [`translate_error`], matching whole English default sentences against [`TEMPLATES`] and
//! substituting the form or action-dialog field's label for `:attribute`. Custom `.message("…")`
//! strings and Tinoleaf's own messages do not match any framework template and stay untouched.

use std::collections::HashMap;

use laravel::http::StatusCode;
use laravel::validation::InvalidInput;

use crate::panel::Panel;
use crate::schema::Locale;

/// One framework default English message template paired with its Vietnamese wording.
///
/// Entries are ordered from most specific to most general so exact and longer literal patterns
/// match before shorter prefix/suffix patterns (for example `after or equal to today` before
/// `after or equal to :date` before `after :date`, and `when :values is present` before
/// `when :other is :value`).
///
/// Covers every unique default template from both:
/// - `laravel-rust-http-0.3.0/src/validation/messages.rs` (`fn default`: 113 arms, 112 unique)
/// - `go.laravel.com@v0.3.0/validation/messages.go` (`var messages`: 140 entries + fallback, 135 unique)
///
/// The two frameworks share 109 unique templates and together define 138 unique templates. Go's
/// `max.array` (`:max`) and `lte.array` (`:value`) render the same English surface sentence
/// (`The :attribute field must not have more than … items.`), so the table holds 137 distinct
/// patterns matching all 138 templates.
const TEMPLATES: &[(&str, &str)] = &[
    // 0 placeholders.
    ("The password is incorrect.", "Mật khẩu không đúng."),
    // 1 placeholder (or repeated `:attribute`).
    ("The :attribute field is required.", "Nhập :attribute."),
    (
        "The :attribute has already been taken.",
        ":Attribute đã có, hãy dùng giá trị khác.",
    ),
    (
        "The selected :attribute is invalid.",
        "Giá trị đã chọn của :attribute không hợp lệ.",
    ),
    ("The :attribute field is invalid.", ":Attribute không hợp lệ."),
    (
        "The :attribute field must be a string.",
        ":Attribute phải là chuỗi ký tự.",
    ),
    ("The :attribute field must be a number.", ":Attribute phải là số."),
    (
        "The :attribute field must be a finite number.",
        ":Attribute phải là số hữu hạn.",
    ),
    (
        "The :attribute field must be an integer.",
        ":Attribute phải là số nguyên.",
    ),
    (
        "The :attribute field must be true or false.",
        ":Attribute phải là đúng hoặc sai.",
    ),
    ("The :attribute field must be an array.", ":Attribute phải là mảng."),
    ("The :attribute field must be a list.", ":Attribute phải là danh sách."),
    (
        "The :attribute field must be a single character.",
        ":Attribute phải là một ký tự duy nhất.",
    ),
    (
        "The :attribute field must be a valid email address.",
        ":Attribute chưa đúng dạng email.",
    ),
    (
        "The :attribute field must be a valid URL.",
        ":Attribute chưa đúng dạng URL.",
    ),
    (
        "The :attribute field must be a valid date.",
        ":Attribute chưa đúng dạng ngày.",
    ),
    (
        "The :attribute field must be a valid timezone.",
        ":Attribute chưa đúng dạng múi giờ.",
    ),
    (
        "The :attribute field must be a valid hexadecimal color.",
        ":Attribute chưa đúng dạng mã màu thập lục phân.",
    ),
    (
        "The :attribute field must be a valid IP address.",
        ":Attribute chưa đúng dạng địa chỉ IP.",
    ),
    (
        "The :attribute field must be a valid IPv4 address.",
        ":Attribute chưa đúng dạng địa chỉ IPv4.",
    ),
    (
        "The :attribute field must be a valid IPv6 address.",
        ":Attribute chưa đúng dạng địa chỉ IPv6.",
    ),
    (
        "The :attribute field must be a valid MAC address.",
        ":Attribute chưa đúng dạng địa chỉ MAC.",
    ),
    (
        "The :attribute field must be a valid JSON string.",
        ":Attribute phải là chuỗi JSON hợp lệ.",
    ),
    (
        "The :attribute field must be a valid Base64 string.",
        ":Attribute phải là chuỗi Base64 hợp lệ.",
    ),
    (
        "The :attribute field must be a valid UUID.",
        ":Attribute chưa đúng dạng UUID.",
    ),
    (
        "The :attribute field must be a valid ULID.",
        ":Attribute chưa đúng dạng ULID.",
    ),
    (
        "The :attribute field format is invalid.",
        ":Attribute chưa đúng định dạng.",
    ),
    (
        "The :attribute field must only contain letters.",
        ":Attribute chỉ được chứa chữ cái.",
    ),
    (
        "The :attribute field must only contain letters and numbers.",
        ":Attribute chỉ được chứa chữ cái và chữ số.",
    ),
    (
        "The :attribute field must only contain letters, numbers, dashes, and underscores.",
        ":Attribute chỉ được chứa chữ cái, chữ số, dấu gạch ngang và dấu gạch dưới.",
    ),
    (
        "The :attribute field must only contain single-byte alphanumeric characters and symbols.",
        ":Attribute chỉ được chứa ký tự chữ, số và ký hiệu ASCII một byte.",
    ),
    (
        "The :attribute field must be lowercase.",
        ":Attribute phải là chữ thường.",
    ),
    ("The :attribute field must be uppercase.", ":Attribute phải là chữ hoa."),
    ("The :attribute field must be accepted.", "Cần chấp nhận :attribute."),
    ("The :attribute field must be declined.", "Cần từ chối :attribute."),
    (
        "The :attribute field must have a value.",
        ":Attribute không được để trống.",
    ),
    (
        "The :attribute field must be present.",
        ":Attribute phải có trong dữ liệu gửi lên.",
    ),
    (
        "The :attribute field must be missing.",
        ":Attribute không được có trong dữ liệu gửi lên.",
    ),
    (
        "The :attribute field is prohibited.",
        ":Attribute không được phép nhập.",
    ),
    (
        "The :attribute field confirmation does not match.",
        "Xác nhận :attribute không khớp.",
    ),
    (
        "The :attribute field has a duplicate value.",
        ":Attribute có giá trị bị trùng.",
    ),
    (
        "The :attribute field is missing a required value.",
        ":Attribute đang thiếu giá trị bắt buộc.",
    ),
    (
        "The :attribute field contains an unauthorized value.",
        ":Attribute chứa giá trị không có quyền dùng.",
    ),
    ("The :attribute field must be a file.", ":Attribute phải là tệp."),
    ("The :attribute field must be an image.", ":Attribute phải là ảnh."),
    (
        "The :attribute field has invalid image dimensions.",
        ":Attribute có kích thước ảnh không hợp lệ.",
    ),
    ("The :attribute failed to upload.", "Tải lên :attribute thất bại."),
    (
        "The :attribute field must be a date after or equal to today.",
        ":Attribute phải là ngày từ hôm nay trở đi.",
    ),
    (
        "The :attribute field must be a date after today.",
        ":Attribute phải là ngày sau hôm nay.",
    ),
    (
        "The :attribute field must be a date before or equal to today.",
        ":Attribute phải là ngày từ hôm nay trở về trước.",
    ),
    (
        "The :attribute field must be a date before today.",
        ":Attribute phải là ngày trước hôm nay.",
    ),
    (
        "The :attribute field must contain at least one letter.",
        ":Attribute cần có ít nhất một chữ cái.",
    ),
    (
        "The :attribute field must contain at least one uppercase and one lowercase letter.",
        ":Attribute cần có ít nhất một chữ hoa và một chữ thường.",
    ),
    (
        "The :attribute field must contain at least one number.",
        ":Attribute cần có ít nhất một chữ số.",
    ),
    (
        "The :attribute field must contain at least one symbol.",
        ":Attribute cần có ít nhất một ký tự đặc biệt.",
    ),
    (
        "The given :attribute has appeared in a data leak. Please choose a different :attribute.",
        ":Attribute này từng xuất hiện trong vụ lộ dữ liệu, hãy chọn :attribute khác.",
    ),
    // Size, min, max, between, digits, decimal, multiple_of (specific before general).
    (
        "The :attribute field must be at least :min characters.",
        ":Attribute cần ít nhất :min ký tự.",
    ),
    (
        "The :attribute field must be at least :min kilobytes.",
        ":Attribute cần có dung lượng ít nhất :min kilobyte.",
    ),
    (
        "The :attribute field must be at least :min.",
        ":Attribute phải lớn hơn hoặc bằng :min.",
    ),
    (
        "The :attribute field must have at least :min items.",
        ":Attribute cần ít nhất :min mục.",
    ),
    (
        "The :attribute field must have at least :min digits.",
        ":Attribute cần ít nhất :min chữ số.",
    ),
    (
        "The :attribute field must not be greater than :max characters.",
        ":Attribute dài tối đa :max ký tự.",
    ),
    (
        "The :attribute field must not be greater than :max kilobytes.",
        ":Attribute có dung lượng tối đa :max kilobyte.",
    ),
    (
        "The :attribute field must not be greater than :max bytes.",
        ":Attribute dài tối đa :max byte.",
    ),
    (
        "The :attribute field must not be greater than :max.",
        ":Attribute không được lớn hơn :max.",
    ),
    (
        "The :attribute field must not have more than :max digits.",
        ":Attribute có tối đa :max chữ số.",
    ),
    // Also matches Go `lte.array` (`The :attribute field must not have more than :value items.`).
    (
        "The :attribute field must not have more than :max items.",
        ":Attribute có tối đa :max mục.",
    ),
    (
        "The :attribute field must be between :min and :max characters.",
        ":Attribute phải dài từ :min đến :max ký tự.",
    ),
    (
        "The :attribute field must be between :min and :max kilobytes.",
        ":Attribute phải có dung lượng từ :min đến :max kilobyte.",
    ),
    (
        "The :attribute field must be between :min and :max digits.",
        ":Attribute phải có từ :min đến :max chữ số.",
    ),
    (
        "The :attribute field must be between :min and :max.",
        ":Attribute phải nằm trong khoảng từ :min đến :max.",
    ),
    (
        "The :attribute field must have between :min and :max items.",
        ":Attribute phải có từ :min đến :max mục.",
    ),
    (
        "The :attribute field must be :digits digits.",
        ":Attribute phải có đúng :digits chữ số.",
    ),
    (
        "The :attribute field must be :size characters.",
        ":Attribute phải có đúng :size ký tự.",
    ),
    (
        "The :attribute field must be :size kilobytes.",
        ":Attribute phải có dung lượng đúng :size kilobyte.",
    ),
    (
        "The :attribute field must contain :size items.",
        ":Attribute phải có đúng :size mục.",
    ),
    ("The :attribute field must be :size.", ":Attribute phải bằng :size."),
    (
        "The :attribute field must have :decimal decimal places.",
        ":Attribute phải có :decimal chữ số thập phân.",
    ),
    (
        "The :attribute field must be a multiple of :value.",
        ":Attribute phải là bội số của :value.",
    ),
    // Comparisons (`gt`, `gte`, `lt`, `lte`, `date_format`, `same`, `different`).
    (
        "The :attribute field must be greater than or equal to :value characters.",
        ":Attribute phải có từ :value ký tự trở lên.",
    ),
    (
        "The :attribute field must be greater than or equal to :value kilobytes.",
        ":Attribute phải có dung lượng từ :value kilobyte trở lên.",
    ),
    (
        "The :attribute field must be greater than or equal to :value.",
        ":Attribute phải lớn hơn hoặc bằng :value.",
    ),
    (
        "The :attribute field must be greater than :value characters.",
        ":Attribute phải dài hơn :value ký tự.",
    ),
    (
        "The :attribute field must be greater than :value kilobytes.",
        ":Attribute phải có dung lượng lớn hơn :value kilobyte.",
    ),
    (
        "The :attribute field must be greater than :value.",
        ":Attribute phải lớn hơn :value.",
    ),
    (
        "The :attribute field must have more than :value items.",
        ":Attribute phải có nhiều hơn :value mục.",
    ),
    (
        "The :attribute field must have :value items or more.",
        ":Attribute phải có từ :value mục trở lên.",
    ),
    (
        "The :attribute field must be less than or equal to :value characters.",
        ":Attribute dài tối đa :value ký tự.",
    ),
    (
        "The :attribute field must be less than or equal to :value kilobytes.",
        ":Attribute có dung lượng tối đa :value kilobyte.",
    ),
    (
        "The :attribute field must be less than or equal to :value.",
        ":Attribute phải nhỏ hơn hoặc bằng :value.",
    ),
    (
        "The :attribute field must be less than :value characters.",
        ":Attribute phải ngắn hơn :value ký tự.",
    ),
    (
        "The :attribute field must be less than :value kilobytes.",
        ":Attribute phải có dung lượng nhỏ hơn :value kilobyte.",
    ),
    (
        "The :attribute field must be less than :value.",
        ":Attribute phải nhỏ hơn :value.",
    ),
    (
        "The :attribute field must have less than :value items.",
        ":Attribute phải có ít hơn :value mục.",
    ),
    (
        "The :attribute field must match the format :format.",
        ":Attribute phải đúng định dạng :format.",
    ),
    (
        "The :attribute field must match :other.",
        ":Attribute phải khớp với :other.",
    ),
    (
        "The :attribute field and :other must be different.",
        ":Attribute và :other phải khác nhau.",
    ),
    // Dates (with `:date`).
    (
        "The :attribute field must be a date after or equal to :date.",
        ":Attribute phải là ngày bằng hoặc sau :date.",
    ),
    (
        "The :attribute field must be a date after :date.",
        ":Attribute phải là ngày sau :date.",
    ),
    (
        "The :attribute field must be a date before or equal to :date.",
        ":Attribute phải là ngày bằng hoặc trước :date.",
    ),
    (
        "The :attribute field must be a date before :date.",
        ":Attribute phải là ngày trước :date.",
    ),
    (
        "The :attribute field must be a date equal to :date.",
        ":Attribute phải là ngày :date.",
    ),
    // Text, keys, collections, files, encoding.
    (
        "The :attribute field must start with one of the following: :values.",
        ":Attribute phải bắt đầu bằng một trong các giá trị: :values.",
    ),
    (
        "The :attribute field must end with one of the following: :values.",
        ":Attribute phải kết thúc bằng một trong các giá trị: :values.",
    ),
    (
        "The :attribute field must not start with one of the following: :values.",
        ":Attribute không được bắt đầu bằng một trong các giá trị: :values.",
    ),
    (
        "The :attribute field must not end with one of the following: :values.",
        ":Attribute không được kết thúc bằng một trong các giá trị: :values.",
    ),
    (
        "The :attribute field must not contain any of the following: :values.",
        ":Attribute không được chứa bất kỳ giá trị nào sau đây: :values.",
    ),
    (
        "The :attribute field must only contain the following keys: :values.",
        ":Attribute chỉ được chứa các khóa: :values.",
    ),
    (
        "The :attribute field must contain entries for: :values.",
        ":Attribute phải có đủ các khóa: :values.",
    ),
    (
        "The :attribute field must contain at least one of the following keys: :values.",
        ":Attribute phải có ít nhất một trong các khóa: :values.",
    ),
    (
        "The :attribute field must exist in :other.",
        ":Attribute phải tồn tại trong :other.",
    ),
    (
        "The :attribute field must be a file of type: :values.",
        ":Attribute phải là tệp thuộc loại: :values.",
    ),
    (
        "The :attribute field must have one of the following extensions: :values.",
        ":Attribute phải có phần mở rộng thuộc: :values.",
    ),
    (
        "The :attribute field must be encoded in :encoding.",
        ":Attribute phải được mã hóa theo chuẩn :encoding.",
    ),
    // Conditional presence / required / prohibited / accepted / declined (specific before `:other is :value`).
    (
        "The :attribute field is required when :values is not present.",
        "Nhập :attribute khi không có :values.",
    ),
    (
        "The :attribute field is required when none of :values are present.",
        "Nhập :attribute khi không có bất kỳ mục nào trong :values.",
    ),
    (
        "The :attribute field is required when :other is accepted.",
        "Nhập :attribute khi :other được chấp nhận.",
    ),
    (
        "The :attribute field is required when :other is declined.",
        "Nhập :attribute khi :other bị từ chối.",
    ),
    (
        "The :attribute field is required when :values are present.",
        "Nhập :attribute khi có đủ :values.",
    ),
    (
        "The :attribute field is required when :values is present.",
        "Nhập :attribute khi có :values.",
    ),
    (
        "The :attribute field is required unless :other is in :values.",
        "Nhập :attribute trừ khi :other thuộc :values.",
    ),
    (
        "The :attribute field is required when :other is :value.",
        "Nhập :attribute khi :other là :value.",
    ),
    (
        "The :attribute field is prohibited when :other is accepted.",
        ":Attribute không được phép nhập khi :other được chấp nhận.",
    ),
    (
        "The :attribute field is prohibited when :other is declined.",
        ":Attribute không được phép nhập khi :other bị từ chối.",
    ),
    (
        "The :attribute field is prohibited unless :other is in :values.",
        ":Attribute không được phép nhập trừ khi :other thuộc :values.",
    ),
    (
        "The :attribute field is prohibited when :other is :value.",
        ":Attribute không được phép nhập khi :other là :value.",
    ),
    (
        "The :attribute field prohibits :other from being present.",
        ":Attribute không cho phép gửi kèm :other.",
    ),
    (
        "The :attribute field must be accepted when :other is :value.",
        "Cần chấp nhận :attribute khi :other là :value.",
    ),
    (
        "The :attribute field must be declined when :other is :value.",
        "Cần từ chối :attribute khi :other là :value.",
    ),
    (
        "The :attribute field must be present when :values are present.",
        ":Attribute phải có trong dữ liệu gửi lên khi có đủ :values.",
    ),
    (
        "The :attribute field must be present when :values is present.",
        ":Attribute phải có trong dữ liệu gửi lên khi có :values.",
    ),
    (
        "The :attribute field must be present unless :other is :value.",
        ":Attribute phải có trong dữ liệu gửi lên trừ khi :other là :value.",
    ),
    (
        "The :attribute field must be present when :other is :value.",
        ":Attribute phải có trong dữ liệu gửi lên khi :other là :value.",
    ),
    (
        "The :attribute field must be missing when :values are present.",
        ":Attribute không được có trong dữ liệu gửi lên khi có đủ :values.",
    ),
    (
        "The :attribute field must be missing when :values is present.",
        ":Attribute không được có trong dữ liệu gửi lên khi có :values.",
    ),
    (
        "The :attribute field must be missing unless :other is :value.",
        ":Attribute không được có trong dữ liệu gửi lên trừ khi :other là :value.",
    ),
    (
        "The :attribute field must be missing when :other is :value.",
        ":Attribute không được có trong dữ liệu gửi lên khi :other là :value.",
    ),
];

/// Translates one framework default validation message into `locale`.
///
/// For `Locale::En`, returns `text` unchanged. For `Locale::Vi`, matches `text` against the whole
/// framework English templates in [`TEMPLATES`] and substitutes `label` (when present and non-empty)
/// for `:attribute` / `:Attribute`, falling back to the value captured from `text`. Messages that do
/// not match any framework default (application `.message("…")` overrides or Tinoleaf's own messages)
/// are returned unchanged.
pub(crate) fn validation_message(locale: Locale, label: Option<&str>, text: &str) -> String {
    if locale == Locale::En {
        return text.to_owned();
    }
    let label = label.map(str::trim).filter(|label| !label.is_empty());
    for &(en, vi) in TEMPLATES {
        if let Some(captures) = match_template(en, text) {
            return render_vietnamese(vi, label, &captures);
        }
    }
    text.to_owned()
}

/// Translates every message in `invalid` using `labels` (keyed by form or action-dialog field name).
pub(crate) fn translate_invalid_input(
    locale: Locale,
    labels: &HashMap<String, String>,
    strip_data_prefix: bool,
    invalid: &InvalidInput,
) -> InvalidInput {
    let mut translated = InvalidInput::new();
    if invalid.form() != "default" {
        translated = translated.for_form(invalid.form());
    }
    for (field, messages) in invalid.errors() {
        let label = lookup_label(labels, field, strip_data_prefix);
        for text in messages {
            translated.add(field, validation_message(locale, label, text));
        }
    }
    translated
}

/// Translates a `422` [`InvalidInput`] returned by a panel data endpoint according to `panel.locale`.
///
/// Other statuses, `Locale::En`, and non-`InvalidInput` errors pass through untouched.
pub(crate) fn translate_error<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    resource_slug: Option<&str>,
    action_name: Option<&str>,
    error: laravel::Error,
) -> laravel::Error {
    if panel.locale == Locale::En || error.status() != StatusCode::UNPROCESSABLE_ENTITY {
        return error;
    }
    let Some(invalid) = error.downcast_ref::<InvalidInput>() else {
        return error;
    };
    let (labels, is_action) = field_labels(panel, resource_slug, action_name);
    translate_invalid_input(panel.locale, &labels, is_action, invalid).into()
}

fn field_labels<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    resource_slug: Option<&str>,
    action_name: Option<&str>,
) -> (HashMap<String, String>, bool) {
    let Some(resource) = resource_slug.and_then(|slug| panel.find_resource(slug)) else {
        return (HashMap::new(), false);
    };
    if let Some(action) = action_name {
        let fields = resource.action_fields(action).unwrap_or_default();
        let labels = fields
            .into_iter()
            .map(|field| (field.schema.name, field.schema.label))
            .collect();
        return (labels, true);
    }
    let labels = resource
        .form()
        .fields
        .into_iter()
        .map(|field| (field.schema.name, field.schema.label))
        .collect();
    (labels, false)
}

/// Resolves the field label for an error key: exact key, `data.<field>` for action dialogs, then the
/// root segment before the first `.` (so `items.0.name` uses the label of `items`).
fn lookup_label<'a>(labels: &'a HashMap<String, String>, key: &str, strip_data_prefix: bool) -> Option<&'a str> {
    if let Some(label) = labels.get(key) {
        return Some(label.as_str());
    }
    if strip_data_prefix && let Some(inner) = key.strip_prefix("data.") {
        if let Some(label) = labels.get(inner) {
            return Some(label.as_str());
        }
        if let Some(root) = inner.split('.').next()
            && let Some(label) = labels.get(root)
        {
            return Some(label.as_str());
        }
    }
    key.split('.')
        .next()
        .and_then(|root| labels.get(root))
        .map(String::as_str)
}

/// Matches `text` against the whole English template `template`, returning captured `(name, value)`
/// pairs when every literal segment matches and every placeholder captures non-empty text.
fn match_template<'a>(template: &'static str, text: &'a str) -> Option<Vec<(&'static str, &'a str)>> {
    let (literals, names) = split_template(template);
    let count = names.len();
    if count == 0 {
        return (text == literals[0]).then(Vec::new);
    }
    let prefix = literals[0];
    let suffix = literals[count];
    let rest = text.strip_prefix(prefix)?;
    let inner = rest.strip_suffix(suffix)?;
    if inner.is_empty() {
        return None;
    }

    let mut captures: Vec<(&'static str, &'a str)> = Vec::with_capacity(count);
    let mut pos = 0;
    for i in 1..count {
        let first_char = inner[pos..].chars().next()?;
        let search_from = pos + first_char.len_utf8();
        let offset = inner[search_from..].find(literals[i])?;
        let end = search_from + offset;
        captures.push((names[i - 1], &inner[pos..end]));
        pos = end + literals[i].len();
    }
    if pos >= inner.len() {
        return None;
    }
    captures.push((names[count - 1], &inner[pos..]));

    // Repeated placeholders (such as `:attribute` in `password.uncompromised`) must match equally,
    // and numeric-only placeholders reject non-numeric prose so custom messages are never swallowed.
    for (idx, &(name, value)) in captures.iter().enumerate() {
        if captures[..idx]
            .iter()
            .any(|&(prev, prev_val)| prev == name && prev_val != value)
        {
            return None;
        }
        if !capture_fits_placeholder(template, name, value) {
            return None;
        }
    }
    Some(captures)
}

/// Splits an English template into literal segments and placeholder names (without leading `:`).
fn split_template(template: &'static str) -> (Vec<&'static str>, Vec<&'static str>) {
    let mut literals = Vec::new();
    let mut names = Vec::new();
    let bytes = template.as_bytes();
    let mut lit_start = 0;
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b':' {
            let mut end = i + 1;
            while end < bytes.len() && (bytes[end].is_ascii_alphabetic() || bytes[end] == b'_') {
                end += 1;
            }
            if end > i + 1 {
                literals.push(&template[lit_start..i]);
                names.push(&template[i + 1..end]);
                lit_start = end;
                i = end;
                continue;
            }
        }
        i += 1;
    }
    literals.push(&template[lit_start..]);
    (literals, names)
}

fn capture_fits_placeholder(template: &str, name: &str, value: &str) -> bool {
    match name {
        "digits" => is_digits(value),
        "decimal" => is_decimal_spec(value),
        "size" => is_number(value),
        "min" | "max" if template != "The :attribute field must not have more than :max items." => is_number(value),
        "value" if template == "The :attribute field must be a multiple of :value." => is_number(value),
        _ => true,
    }
}

fn is_digits(text: &str) -> bool {
    !text.is_empty() && text.bytes().all(|byte| byte.is_ascii_digit())
}

fn is_decimal_spec(text: &str) -> bool {
    match text.split_once('-') {
        Some((min, max)) => is_digits(min) && is_digits(max),
        None => is_digits(text),
    }
}

fn is_number(text: &str) -> bool {
    let text = text.strip_prefix(['+', '-']).unwrap_or(text);
    let (mantissa, exponent) = match text.split_once(['e', 'E']) {
        Some((mantissa, exp)) => (mantissa, Some(exp)),
        None => (text, None),
    };
    let (integer, fraction) = match mantissa.split_once('.') {
        Some((integer, fraction)) => (integer, Some(fraction)),
        None => (mantissa, None),
    };
    let has_int = !integer.is_empty();
    let has_frac = fraction.is_some_and(|f| !f.is_empty());
    if (!has_int && !has_frac)
        || !integer.bytes().all(|byte| byte.is_ascii_digit())
        || fraction.is_some_and(|f| !f.bytes().all(|byte| byte.is_ascii_digit()))
    {
        return false;
    }
    if let Some(exp) = exponent {
        let exp = exp.strip_prefix(['+', '-']).unwrap_or(exp);
        if !is_digits(exp) {
            return false;
        }
    }
    true
}

/// Fills placeholders in `vi` in a single left-to-right pass so replacement values are never re-scanned.
fn render_vietnamese(vi: &str, label: Option<&str>, captures: &[(&str, &str)]) -> String {
    let mut out = String::with_capacity(vi.len() + 32);
    let mut rest = vi;
    while let Some(colon) = rest.find(':') {
        out.push_str(&rest[..colon]);
        rest = &rest[colon + 1..];
        let end = rest
            .find(|c: char| !c.is_ascii_alphabetic() && c != '_')
            .unwrap_or(rest.len());
        let name = &rest[..end];
        match name {
            "Attribute" => {
                let attr = label.or_else(|| capture_of(captures, "attribute")).unwrap_or_default();
                out.push_str(&upper_first(attr));
            }
            "attribute" => {
                let attr = label.or_else(|| capture_of(captures, "attribute")).unwrap_or_default();
                out.push_str(&lower_first_unless_acronym(attr));
            }
            _ => {
                if let Some(value) = capture_of(captures, name) {
                    out.push_str(value);
                } else {
                    out.push(':');
                    out.push_str(name);
                }
            }
        }
        rest = &rest[end..];
    }
    out.push_str(rest);
    out
}

fn capture_of<'a>(captures: &[(&str, &'a str)], name: &str) -> Option<&'a str> {
    captures.iter().find(|&&(key, _)| key == name).map(|&(_, val)| val)
}

fn upper_first(text: &str) -> String {
    let mut chars = text.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}

/// Lowercases the first letter for mid-sentence `:attribute` (`"Tên sản phẩm"` → `"tên sản phẩm"`),
/// while keeping acronyms such as `"SKU"`, `"URL"`, `"IPv4"` intact.
fn lower_first_unless_acronym(text: &str) -> String {
    let mut chars = text.chars();
    let Some(first) = chars.next() else {
        return String::new();
    };
    let rest = chars.as_str();
    let Some(second) = chars.next() else {
        return text.to_owned();
    };
    if first.is_uppercase() && second.is_lowercase() {
        first.to_lowercase().collect::<String>() + rest
    } else {
        text.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locale_en_returns_text_unchanged() {
        let msg = "The sku has already been taken.";
        assert_eq!(validation_message(Locale::En, Some("SKU"), msg), msg);
    }

    #[test]
    fn translates_common_messages_with_label_and_acronym_casing() {
        assert_eq!(
            validation_message(Locale::Vi, Some("Tên sản phẩm"), "The name field is required."),
            "Nhập tên sản phẩm."
        );
        assert_eq!(
            validation_message(Locale::Vi, Some("SKU"), "The sku field is required."),
            "Nhập SKU."
        );
        assert_eq!(
            validation_message(Locale::Vi, Some("SKU"), "The sku has already been taken."),
            "SKU đã có, hãy dùng giá trị khác."
        );
        assert_eq!(
            validation_message(Locale::Vi, Some("Đường dẫn"), "The slug field is required."),
            "Nhập đường dẫn."
        );
        assert_eq!(
            validation_message(Locale::Vi, Some("Đường dẫn"), "The slug has already been taken."),
            "Đường dẫn đã có, hãy dùng giá trị khác."
        );
        assert_eq!(
            validation_message(Locale::Vi, None, "The sku has already been taken."),
            "Sku đã có, hãy dùng giá trị khác."
        );
        assert_eq!(
            validation_message(
                Locale::Vi,
                Some("Lý do hủy"),
                "The reason field must be at least 10 characters."
            ),
            "Lý do hủy cần ít nhất 10 ký tự."
        );
        assert_eq!(
            validation_message(
                Locale::Vi,
                Some("Lý do hủy"),
                "The reason field must not be greater than 500 characters."
            ),
            "Lý do hủy dài tối đa 500 ký tự."
        );
        assert_eq!(
            validation_message(
                Locale::Vi,
                Some("Email"),
                "The email field must be a valid email address."
            ),
            "Email chưa đúng dạng email."
        );
        assert_eq!(
            validation_message(Locale::Vi, Some("Giá bán"), "The price field must be a number."),
            "Giá bán phải là số."
        );
    }

    #[test]
    fn preserves_custom_and_tinoleaf_messages() {
        for msg in [
            "Mã sản phẩm đã có.",
            "Lựa chọn này không có trong danh sách.",
            "Lý do cần ít nhất 10 ký tự.",
            "The sku field must be a slug.",
            "The password is too common.",
            "The color field must be between red and blue.",
        ] {
            assert_eq!(validation_message(Locale::Vi, Some("SKU"), msg), msg);
        }
    }

    #[test]
    fn handles_utf8_captures_and_does_not_rescan_values() {
        assert_eq!(
            validation_message(
                Locale::Vi,
                Some("Ghi chú"),
                "The ghi chú field must start with one of the following: Bánh, :attribute."
            ),
            "Ghi chú phải bắt đầu bằng một trong các giá trị: Bánh, :attribute."
        );
    }

    #[test]
    fn handles_repeated_attribute_and_lte_array_label() {
        assert_eq!(
            validation_message(
                Locale::Vi,
                Some("Mật khẩu"),
                "The given password has appeared in a data leak. Please choose a different password."
            ),
            "Mật khẩu này từng xuất hiện trong vụ lộ dữ liệu, hãy chọn mật khẩu khác."
        );
        assert_eq!(
            validation_message(
                Locale::Vi,
                Some("Tùy chọn"),
                "The options field must not have more than limit items."
            ),
            "Tùy chọn có tối đa limit mục."
        );
    }

    #[test]
    fn lookup_label_resolves_nested_and_action_data_keys() {
        let labels = HashMap::from([
            ("items".to_owned(), "Danh sách món".to_owned()),
            ("reason".to_owned(), "Lý do hủy".to_owned()),
        ]);
        assert_eq!(lookup_label(&labels, "items.0.name", false), Some("Danh sách món"));
        assert_eq!(lookup_label(&labels, "data.reason", true), Some("Lý do hủy"));
        assert_eq!(lookup_label(&labels, "data.items.0.name", true), Some("Danh sách món"));
        assert_eq!(lookup_label(&labels, "unknown", false), None);
    }
}
