package tinoleaf

import (
	"errors"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"go.laravel.com/auth"
	"go.laravel.com/validation"
	"go.laravel.com/web"
)

type validationTemplate struct {
	en string
	vi string
}

// validationTemplates pairs every default English validation template of Laravel Go 0.3
// (go.laravel.com@v0.3.0/validation/messages.go: 140 entries + fallback, 135 unique) and Laravel for
// Rust 0.3 (laravel-rust-http-0.3.0/src/validation/messages.rs: 113 arms, 112 unique) with natural
// Vietnamese wording.
//
// Entries are ordered from most specific to most general so exact and longer literal patterns match
// before shorter prefix/suffix patterns (for example "after or equal to today" before "after or
// equal to :date" before "after :date"). The union has 138 unique templates; Go's max.array (:max)
// and lte.array (:value) render the same English surface text ("The :attribute field must not have
// more than … items."), so 137 distinct patterns cover all 138 templates.
var validationTemplates = []validationTemplate{
	// 0 placeholders.
	{"The password is incorrect.", "Mật khẩu không đúng."},

	// 1 placeholder (or repeated :attribute).
	{"The :attribute field is required.", "Nhập :attribute."},
	{"The :attribute has already been taken.", ":Attribute đã có, hãy dùng giá trị khác."},
	{"The selected :attribute is invalid.", "Giá trị đã chọn của :attribute không hợp lệ."},
	{"The :attribute field is invalid.", ":Attribute không hợp lệ."},
	{"The :attribute field must be a string.", ":Attribute phải là chuỗi ký tự."},
	{"The :attribute field must be a number.", ":Attribute phải là số."},
	{"The :attribute field must be a finite number.", ":Attribute phải là số hữu hạn."},
	{"The :attribute field must be an integer.", ":Attribute phải là số nguyên."},
	{"The :attribute field must be true or false.", ":Attribute phải là đúng hoặc sai."},
	{"The :attribute field must be an array.", ":Attribute phải là mảng."},
	{"The :attribute field must be a list.", ":Attribute phải là danh sách."},
	{"The :attribute field must be a single character.", ":Attribute phải là một ký tự duy nhất."},
	{"The :attribute field must be a valid email address.", ":Attribute chưa đúng dạng email."},
	{"The :attribute field must be a valid URL.", ":Attribute chưa đúng dạng URL."},
	{"The :attribute field must be a valid date.", ":Attribute chưa đúng dạng ngày."},
	{"The :attribute field must be a valid timezone.", ":Attribute chưa đúng dạng múi giờ."},
	{"The :attribute field must be a valid hexadecimal color.", ":Attribute chưa đúng dạng mã màu thập lục phân."},
	{"The :attribute field must be a valid IP address.", ":Attribute chưa đúng dạng địa chỉ IP."},
	{"The :attribute field must be a valid IPv4 address.", ":Attribute chưa đúng dạng địa chỉ IPv4."},
	{"The :attribute field must be a valid IPv6 address.", ":Attribute chưa đúng dạng địa chỉ IPv6."},
	{"The :attribute field must be a valid MAC address.", ":Attribute chưa đúng dạng địa chỉ MAC."},
	{"The :attribute field must be a valid JSON string.", ":Attribute phải là chuỗi JSON hợp lệ."},
	{"The :attribute field must be a valid Base64 string.", ":Attribute phải là chuỗi Base64 hợp lệ."},
	{"The :attribute field must be a valid UUID.", ":Attribute chưa đúng dạng UUID."},
	{"The :attribute field must be a valid ULID.", ":Attribute chưa đúng dạng ULID."},
	{"The :attribute field format is invalid.", ":Attribute chưa đúng định dạng."},
	{"The :attribute field must only contain letters.", ":Attribute chỉ được chứa chữ cái."},
	{"The :attribute field must only contain letters and numbers.", ":Attribute chỉ được chứa chữ cái và chữ số."},
	{"The :attribute field must only contain letters, numbers, dashes, and underscores.", ":Attribute chỉ được chứa chữ cái, chữ số, dấu gạch ngang và dấu gạch dưới."},
	{"The :attribute field must only contain single-byte alphanumeric characters and symbols.", ":Attribute chỉ được chứa ký tự chữ, số và ký hiệu ASCII một byte."},
	{"The :attribute field must be lowercase.", ":Attribute phải là chữ thường."},
	{"The :attribute field must be uppercase.", ":Attribute phải là chữ hoa."},
	{"The :attribute field must be accepted.", "Cần chấp nhận :attribute."},
	{"The :attribute field must be declined.", "Cần từ chối :attribute."},
	{"The :attribute field must have a value.", ":Attribute không được để trống."},
	{"The :attribute field must be present.", ":Attribute phải có trong dữ liệu gửi lên."},
	{"The :attribute field must be missing.", ":Attribute không được có trong dữ liệu gửi lên."},
	{"The :attribute field is prohibited.", ":Attribute không được phép nhập."},
	{"The :attribute field confirmation does not match.", "Xác nhận :attribute không khớp."},
	{"The :attribute field has a duplicate value.", ":Attribute có giá trị bị trùng."},
	{"The :attribute field is missing a required value.", ":Attribute đang thiếu giá trị bắt buộc."},
	{"The :attribute field contains an unauthorized value.", ":Attribute chứa giá trị không có quyền dùng."},
	{"The :attribute field must be a file.", ":Attribute phải là tệp."},
	{"The :attribute field must be an image.", ":Attribute phải là ảnh."},
	{"The :attribute field has invalid image dimensions.", ":Attribute có kích thước ảnh không hợp lệ."},
	{"The :attribute failed to upload.", "Tải lên :attribute thất bại."},
	{"The :attribute field must be a date after or equal to today.", ":Attribute phải là ngày từ hôm nay trở đi."},
	{"The :attribute field must be a date after today.", ":Attribute phải là ngày sau hôm nay."},
	{"The :attribute field must be a date before or equal to today.", ":Attribute phải là ngày từ hôm nay trở về trước."},
	{"The :attribute field must be a date before today.", ":Attribute phải là ngày trước hôm nay."},
	{"The :attribute field must contain at least one letter.", ":Attribute cần có ít nhất một chữ cái."},
	{"The :attribute field must contain at least one uppercase and one lowercase letter.", ":Attribute cần có ít nhất một chữ hoa và một chữ thường."},
	{"The :attribute field must contain at least one number.", ":Attribute cần có ít nhất một chữ số."},
	{"The :attribute field must contain at least one symbol.", ":Attribute cần có ít nhất một ký tự đặc biệt."},
	{"The given :attribute has appeared in a data leak. Please choose a different :attribute.", ":Attribute này từng xuất hiện trong vụ lộ dữ liệu, hãy chọn :attribute khác."},

	// Size, min, max, between, digits, decimal, multiple_of (specific before general).
	{"The :attribute field must be at least :min characters.", ":Attribute cần ít nhất :min ký tự."},
	{"The :attribute field must be at least :min kilobytes.", ":Attribute cần có dung lượng ít nhất :min kilobyte."},
	{"The :attribute field must be at least :min.", ":Attribute phải lớn hơn hoặc bằng :min."},
	{"The :attribute field must have at least :min items.", ":Attribute cần ít nhất :min mục."},
	{"The :attribute field must have at least :min digits.", ":Attribute cần ít nhất :min chữ số."},
	{"The :attribute field must not be greater than :max characters.", ":Attribute dài tối đa :max ký tự."},
	{"The :attribute field must not be greater than :max kilobytes.", ":Attribute có dung lượng tối đa :max kilobyte."},
	{"The :attribute field must not be greater than :max bytes.", ":Attribute dài tối đa :max byte."},
	{"The :attribute field must not be greater than :max.", ":Attribute không được lớn hơn :max."},
	{"The :attribute field must not have more than :max digits.", ":Attribute có tối đa :max chữ số."},
	// Also matches Go lte.array ("The :attribute field must not have more than :value items.").
	{"The :attribute field must not have more than :max items.", ":Attribute có tối đa :max mục."},
	{"The :attribute field must be between :min and :max characters.", ":Attribute phải dài từ :min đến :max ký tự."},
	{"The :attribute field must be between :min and :max kilobytes.", ":Attribute phải có dung lượng từ :min đến :max kilobyte."},
	{"The :attribute field must be between :min and :max digits.", ":Attribute phải có từ :min đến :max chữ số."},
	{"The :attribute field must be between :min and :max.", ":Attribute phải nằm trong khoảng từ :min đến :max."},
	{"The :attribute field must have between :min and :max items.", ":Attribute phải có từ :min đến :max mục."},
	{"The :attribute field must be :digits digits.", ":Attribute phải có đúng :digits chữ số."},
	{"The :attribute field must be :size characters.", ":Attribute phải có đúng :size ký tự."},
	{"The :attribute field must be :size kilobytes.", ":Attribute phải có dung lượng đúng :size kilobyte."},
	{"The :attribute field must contain :size items.", ":Attribute phải có đúng :size mục."},
	{"The :attribute field must be :size.", ":Attribute phải bằng :size."},
	{"The :attribute field must have :decimal decimal places.", ":Attribute phải có :decimal chữ số thập phân."},
	{"The :attribute field must be a multiple of :value.", ":Attribute phải là bội số của :value."},

	// Comparisons (gt, gte, lt, lte, date_format, same, different).
	{"The :attribute field must be greater than or equal to :value characters.", ":Attribute phải có từ :value ký tự trở lên."},
	{"The :attribute field must be greater than or equal to :value kilobytes.", ":Attribute phải có dung lượng từ :value kilobyte trở lên."},
	{"The :attribute field must be greater than or equal to :value.", ":Attribute phải lớn hơn hoặc bằng :value."},
	{"The :attribute field must be greater than :value characters.", ":Attribute phải dài hơn :value ký tự."},
	{"The :attribute field must be greater than :value kilobytes.", ":Attribute phải có dung lượng lớn hơn :value kilobyte."},
	{"The :attribute field must be greater than :value.", ":Attribute phải lớn hơn :value."},
	{"The :attribute field must have more than :value items.", ":Attribute phải có nhiều hơn :value mục."},
	{"The :attribute field must have :value items or more.", ":Attribute phải có từ :value mục trở lên."},
	{"The :attribute field must be less than or equal to :value characters.", ":Attribute dài tối đa :value ký tự."},
	{"The :attribute field must be less than or equal to :value kilobytes.", ":Attribute có dung lượng tối đa :value kilobyte."},
	{"The :attribute field must be less than or equal to :value.", ":Attribute phải nhỏ hơn hoặc bằng :value."},
	{"The :attribute field must be less than :value characters.", ":Attribute phải ngắn hơn :value ký tự."},
	{"The :attribute field must be less than :value kilobytes.", ":Attribute phải có dung lượng nhỏ hơn :value kilobyte."},
	{"The :attribute field must be less than :value.", ":Attribute phải nhỏ hơn :value."},
	{"The :attribute field must have less than :value items.", ":Attribute phải có ít hơn :value mục."},
	{"The :attribute field must match the format :format.", ":Attribute phải đúng định dạng :format."},
	{"The :attribute field must match :other.", ":Attribute phải khớp với :other."},
	{"The :attribute field and :other must be different.", ":Attribute và :other phải khác nhau."},

	// Dates (with :date).
	{"The :attribute field must be a date after or equal to :date.", ":Attribute phải là ngày bằng hoặc sau :date."},
	{"The :attribute field must be a date after :date.", ":Attribute phải là ngày sau :date."},
	{"The :attribute field must be a date before or equal to :date.", ":Attribute phải là ngày bằng hoặc trước :date."},
	{"The :attribute field must be a date before :date.", ":Attribute phải là ngày trước :date."},
	{"The :attribute field must be a date equal to :date.", ":Attribute phải là ngày :date."},

	// Text, keys, collections, files, encoding.
	{"The :attribute field must start with one of the following: :values.", ":Attribute phải bắt đầu bằng một trong các giá trị: :values."},
	{"The :attribute field must end with one of the following: :values.", ":Attribute phải kết thúc bằng một trong các giá trị: :values."},
	{"The :attribute field must not start with one of the following: :values.", ":Attribute không được bắt đầu bằng một trong các giá trị: :values."},
	{"The :attribute field must not end with one of the following: :values.", ":Attribute không được kết thúc bằng một trong các giá trị: :values."},
	{"The :attribute field must not contain any of the following: :values.", ":Attribute không được chứa bất kỳ giá trị nào sau đây: :values."},
	{"The :attribute field must only contain the following keys: :values.", ":Attribute chỉ được chứa các khóa: :values."},
	{"The :attribute field must contain entries for: :values.", ":Attribute phải có đủ các khóa: :values."},
	{"The :attribute field must contain at least one of the following keys: :values.", ":Attribute phải có ít nhất một trong các khóa: :values."},
	{"The :attribute field must exist in :other.", ":Attribute phải tồn tại trong :other."},
	{"The :attribute field must be a file of type: :values.", ":Attribute phải là tệp thuộc loại: :values."},
	{"The :attribute field must have one of the following extensions: :values.", ":Attribute phải có phần mở rộng thuộc: :values."},
	{"The :attribute field must be encoded in :encoding.", ":Attribute phải được mã hóa theo chuẩn :encoding."},

	// Conditional presence / required / prohibited / accepted / declined (specific before :other is :value).
	{"The :attribute field is required when :values is not present.", "Nhập :attribute khi không có :values."},
	{"The :attribute field is required when none of :values are present.", "Nhập :attribute khi không có bất kỳ mục nào trong :values."},
	{"The :attribute field is required when :other is accepted.", "Nhập :attribute khi :other được chấp nhận."},
	{"The :attribute field is required when :other is declined.", "Nhập :attribute khi :other bị từ chối."},
	{"The :attribute field is required when :values are present.", "Nhập :attribute khi có đủ :values."},
	{"The :attribute field is required when :values is present.", "Nhập :attribute khi có :values."},
	{"The :attribute field is required unless :other is in :values.", "Nhập :attribute trừ khi :other thuộc :values."},
	{"The :attribute field is required when :other is :value.", "Nhập :attribute khi :other là :value."},
	{"The :attribute field is prohibited when :other is accepted.", ":Attribute không được phép nhập khi :other được chấp nhận."},
	{"The :attribute field is prohibited when :other is declined.", ":Attribute không được phép nhập khi :other bị từ chối."},
	{"The :attribute field is prohibited unless :other is in :values.", ":Attribute không được phép nhập trừ khi :other thuộc :values."},
	{"The :attribute field is prohibited when :other is :value.", ":Attribute không được phép nhập khi :other là :value."},
	{"The :attribute field prohibits :other from being present.", ":Attribute không cho phép gửi kèm :other."},
	{"The :attribute field must be accepted when :other is :value.", "Cần chấp nhận :attribute khi :other là :value."},
	{"The :attribute field must be declined when :other is :value.", "Cần từ chối :attribute khi :other là :value."},
	{"The :attribute field must be present when :values are present.", ":Attribute phải có trong dữ liệu gửi lên khi có đủ :values."},
	{"The :attribute field must be present when :values is present.", ":Attribute phải có trong dữ liệu gửi lên khi có :values."},
	{"The :attribute field must be present unless :other is :value.", ":Attribute phải có trong dữ liệu gửi lên trừ khi :other là :value."},
	{"The :attribute field must be present when :other is :value.", ":Attribute phải có trong dữ liệu gửi lên khi :other là :value."},
	{"The :attribute field must be missing when :values are present.", ":Attribute không được có trong dữ liệu gửi lên khi có đủ :values."},
	{"The :attribute field must be missing when :values is present.", ":Attribute không được có trong dữ liệu gửi lên khi có :values."},
	{"The :attribute field must be missing unless :other is :value.", ":Attribute không được có trong dữ liệu gửi lên trừ khi :other là :value."},
	{"The :attribute field must be missing when :other is :value.", ":Attribute không được có trong dữ liệu gửi lên khi :other là :value."},
}

type validationCapture struct {
	name  string
	value string
}

// validationMessage translates one framework default validation message into locale.
//
// For En, it returns text unchanged. For Vi, it matches text against the whole English default
// templates in validationTemplates and substitutes label (when non-empty) for :attribute / :Attribute,
// falling back to the value captured from text. Custom .Message("…") overrides and Tinoleaf's own
// messages do not match any template and stay unchanged.
func validationMessage(locale Locale, label, text string) string {
	if locale == En {
		return text
	}
	label = strings.TrimSpace(label)
	for _, entry := range validationTemplates {
		if captures, ok := matchValidationTemplate(entry.en, text); ok {
			return renderVietnameseValidation(entry.vi, label, captures)
		}
	}
	return text
}

// translateInputError translates every field message in inputErr using labels (keyed by form or
// action-dialog field name).
func translateInputError(locale Locale, labels map[string]string, stripDataPrefix bool, inputErr *web.InputError) *web.InputError {
	if locale == En || inputErr == nil {
		return inputErr
	}
	translated := make(validation.Errors, len(inputErr.Fields))
	for i, fieldErr := range inputErr.Fields {
		label := lookupValidationLabel(labels, fieldErr.Field, stripDataPrefix)
		msgs := make([]string, len(fieldErr.Messages))
		for j, msg := range fieldErr.Messages {
			msgs[j] = validationMessage(locale, label, msg)
		}
		translated[i] = validation.FieldError{
			Field:    fieldErr.Field,
			Messages: msgs,
		}
	}
	return &web.InputError{Fields: translated, Bag: inputErr.Bag}
}

// validationLocale translates 422 *web.InputError responses on the panel's data route group into the
// panel's locale. Sign-in, sign-out, and /_me sit outside this group and keep their own messages.
type validationLocale[U auth.Authenticatable] struct {
	panel *Panel[U]
}

func (m validationLocale[U]) Handle(r *web.Request, next web.Next) *web.Response {
	res := next(r)
	if m.panel.locale == En || res == nil || res.Status != http.StatusUnprocessableEntity {
		return res
	}
	var inputErr *web.InputError
	if !errors.As(res.Cause(), &inputErr) {
		return res
	}
	labels, isAction := m.panel.validationFieldLabels(r)
	translated := translateInputError(m.panel.locale, labels, isAction, inputErr)
	return web.Fail(translated)
}

func (p *Panel[U]) validationFieldLabels(r *web.Request) (map[string]string, bool) {
	slug := r.PathValue("resource")
	if slug == "" {
		return nil, false
	}
	res := p.findResource(slug)
	if res == nil {
		return nil, false
	}
	if action := r.PathValue("action"); action != "" {
		return fieldLabelMap(res.actionFields(action)), true
	}
	if form := res.meta().form; form != nil {
		return fieldLabelMap(form.fields), false
	}
	return nil, false
}

func fieldLabelMap(fields []compiledField) map[string]string {
	if len(fields) == 0 {
		return nil
	}
	labels := make(map[string]string, len(fields))
	for _, f := range fields {
		if f.label != "" {
			labels[f.name] = f.label
		}
	}
	return labels
}

// lookupValidationLabel finds the display label for an error key: exact match, data.<field> for
// action dialogs, then the root segment before the first '.' (so items.0.name uses items's label).
func lookupValidationLabel(labels map[string]string, key string, stripDataPrefix bool) string {
	if len(labels) == 0 {
		return ""
	}
	if label, ok := labels[key]; ok {
		return label
	}
	if stripDataPrefix {
		if inner, ok := strings.CutPrefix(key, "data."); ok {
			if label, ok := labels[inner]; ok {
				return label
			}
			root, _, _ := strings.Cut(inner, ".")
			if label, ok := labels[root]; ok {
				return label
			}
		}
	}
	root, _, _ := strings.Cut(key, ".")
	return labels[root]
}

func matchValidationTemplate(template, text string) ([]validationCapture, bool) {
	literals, names := splitValidationTemplate(template)
	count := len(names)
	if count == 0 {
		return nil, text == literals[0]
	}
	prefix, suffix := literals[0], literals[count]
	rest, ok := strings.CutPrefix(text, prefix)
	if !ok {
		return nil, false
	}
	inner, ok := strings.CutSuffix(rest, suffix)
	if !ok || inner == "" {
		return nil, false
	}

	captures := make([]validationCapture, 0, count)
	pos := 0
	for i := 1; i < count; i++ {
		if pos >= len(inner) {
			return nil, false
		}
		_, size := utf8.DecodeRuneInString(inner[pos:])
		searchFrom := pos + size
		offset := strings.Index(inner[searchFrom:], literals[i])
		if offset < 0 {
			return nil, false
		}
		end := searchFrom + offset
		captures = append(captures, validationCapture{name: names[i-1], value: inner[pos:end]})
		pos = end + len(literals[i])
	}
	if pos >= len(inner) {
		return nil, false
	}
	captures = append(captures, validationCapture{name: names[count-1], value: inner[pos:]})

	for i, cap := range captures {
		for _, prev := range captures[:i] {
			if prev.name == cap.name && prev.value != cap.value {
				return nil, false
			}
		}
		if !captureFitsPlaceholder(template, cap.name, cap.value) {
			return nil, false
		}
	}
	return captures, true
}

func splitValidationTemplate(template string) (literals []string, names []string) {
	litStart := 0
	for i := 0; i < len(template); {
		if template[i] == ':' {
			end := i + 1
			for end < len(template) && isASCIIIdent(template[end]) {
				end++
			}
			if end > i+1 {
				literals = append(literals, template[litStart:i])
				names = append(names, template[i+1:end])
				litStart = end
				i = end
				continue
			}
		}
		i++
	}
	literals = append(literals, template[litStart:])
	return literals, names
}

func isASCIIIdent(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') || b == '_'
}

func captureFitsPlaceholder(template, name, value string) bool {
	switch name {
	case "digits":
		return isASCIIDigits(value)
	case "decimal":
		return isDecimalSpec(value)
	case "size":
		return isNumberText(value)
	case "min", "max":
		if template != "The :attribute field must not have more than :max items." {
			return isNumberText(value)
		}
	case "value":
		if template == "The :attribute field must be a multiple of :value." {
			return isNumberText(value)
		}
	}
	return true
}

func isASCIIDigits(s string) bool {
	if s == "" {
		return false
	}
	for i := range len(s) {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}

func isDecimalSpec(s string) bool {
	if min, max, ok := strings.Cut(s, "-"); ok {
		return isASCIIDigits(min) && isASCIIDigits(max)
	}
	return isASCIIDigits(s)
}

func isNumberText(s string) bool {
	if s == "" {
		return false
	}
	if s[0] == '+' || s[0] == '-' {
		s = s[1:]
	}
	mantissa := s
	hasExp := false
	exp := ""
	if idx := strings.IndexAny(s, "eE"); idx >= 0 {
		mantissa, exp, hasExp = s[:idx], s[idx+1:], true
	}
	integer, fraction, hasDot := strings.Cut(mantissa, ".")
	if (integer == "" && fraction == "") || (integer != "" && !isASCIIDigits(integer)) || (hasDot && fraction != "" && !isASCIIDigits(fraction)) {
		return false
	}
	if hasExp {
		if exp != "" && (exp[0] == '+' || exp[0] == '-') {
			exp = exp[1:]
		}
		if !isASCIIDigits(exp) {
			return false
		}
	}
	return true
}

// renderVietnameseValidation substitutes placeholders in vi in one left-to-right pass so captured
// values are never re-scanned.
func renderVietnameseValidation(vi, label string, captures []validationCapture) string {
	var b strings.Builder
	b.Grow(len(vi) + 32)
	rest := vi
	for {
		colon := strings.IndexByte(rest, ':')
		if colon < 0 {
			b.WriteString(rest)
			return b.String()
		}
		b.WriteString(rest[:colon])
		rest = rest[colon+1:]
		end := 0
		for end < len(rest) && isASCIIIdent(rest[end]) {
			end++
		}
		name := rest[:end]
		switch name {
		case "Attribute":
			attr := label
			if attr == "" {
				attr = validationCaptureOf(captures, "attribute")
			}
			b.WriteString(upperFirstRune(attr))
		case "attribute":
			attr := label
			if attr == "" {
				attr = validationCaptureOf(captures, "attribute")
			}
			b.WriteString(lowerFirstUnlessAcronym(attr))
		default:
			if val, ok := validationCaptureFound(captures, name); ok {
				b.WriteString(val)
			} else {
				b.WriteByte(':')
				b.WriteString(name)
			}
		}
		rest = rest[end:]
	}
}

func validationCaptureOf(captures []validationCapture, name string) string {
	val, _ := validationCaptureFound(captures, name)
	return val
}

func validationCaptureFound(captures []validationCapture, name string) (string, bool) {
	for _, cap := range captures {
		if cap.name == name {
			return cap.value, true
		}
	}
	return "", false
}

func upperFirstRune(s string) string {
	r, size := utf8.DecodeRuneInString(s)
	if size == 0 {
		return ""
	}
	return string(unicode.ToUpper(r)) + s[size:]
}

// lowerFirstUnlessAcronym lowercases the leading rune for mid-sentence :attribute ("Tên sản phẩm"
// -> "tên sản phẩm") while keeping acronyms such as "SKU", "URL", "IPv4" intact.
func lowerFirstUnlessAcronym(s string) string {
	first, size1 := utf8.DecodeRuneInString(s)
	if size1 == 0 || size1 >= len(s) {
		return s
	}
	second, _ := utf8.DecodeRuneInString(s[size1:])
	if unicode.IsUpper(first) && unicode.IsLower(second) {
		return string(unicode.ToLower(first)) + s[size1:]
	}
	return s
}
