package tinoleaf

import (
	"fmt"
	"strings"

	"github.com/tinovn/tinoleaf/go/schema"
)

// VnRuleError identifies a validation failure for Vietnamese formatted text inputs.
type VnRuleError string

const (
	// ErrInvalidVNTaxCode indicates an invalid Vietnamese tax identification number.
	ErrInvalidVNTaxCode VnRuleError = "invalid Vietnamese tax identification number"
	// ErrInvalidVNIDCard indicates an invalid 12-digit Vietnamese citizen ID number.
	ErrInvalidVNIDCard VnRuleError = "invalid 12-digit Vietnamese ID number"
	// ErrInvalidVNPhone indicates an invalid Vietnamese phone number.
	ErrInvalidVNPhone VnRuleError = "invalid Vietnamese phone number"
)

func (e VnRuleError) Error() string { return string(e) }

type maskKind uint8

const (
	maskNone maskKind = iota
	maskCustom
	maskVNID
	maskVNPhone
)

type maskSpec struct {
	kind      maskKind
	keepStart int
	keepEnd   int
}

func (m maskSpec) enabled() bool { return m.kind != maskNone }

func (m maskSpec) apply(raw string) string {
	switch m.kind {
	case maskCustom:
		return MaskText(raw, m.keepStart, m.keepEnd)
	case maskVNID:
		return MaskVNID(raw)
	case maskVNPhone:
		return MaskVNPhone(raw)
	default:
		return raw
	}
}

var mstWeights = [9]int{31, 29, 23, 19, 17, 13, 7, 5, 3}

func isValidEnterprise10(s string) bool {
	if len(s) != 10 || !isAllASCIIDigits(s) {
		return false
	}
	if s[:2] == "00" || s[2:9] == "0000000" {
		return false
	}
	sum := 0
	for i := range 9 {
		sum += mstWeights[i] * int(s[i]-'0')
	}
	rem := sum % 11
	return rem != 0 && (10-rem) == int(s[9]-'0')
}

func isAllASCIIDigits(s string) bool {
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

func stripASCIISpaces(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r != ' ' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// ValidateVNIDCard validates and normalizes a 12-digit Vietnamese citizen ID (Căn cước / CCCD).
// It trims whitespace and strips ASCII grouping spaces, then verifies:
//   - Exactly 12 ASCII digits;
//   - First 3 digits != "000";
//   - 4th digit (century & gender code) in '0'..'3'.
//
// It intentionally does not hardcode a province code list so newly assigned or reorganized
// administrative codes and overseas birth registration codes remain valid.
func ValidateVNIDCard(raw string) (string, error) {
	cleaned := stripASCIISpaces(strings.TrimSpace(raw))
	if len(cleaned) != 12 || !isAllASCIIDigits(cleaned) {
		return "", ErrInvalidVNIDCard
	}
	if cleaned[:3] == "000" || cleaned[3] < '0' || cleaned[3] > '3' {
		return "", ErrInvalidVNIDCard
	}
	return cleaned, nil
}

// ValidateVNTaxCode validates and normalizes a Vietnamese tax identification number (Mã số thuế):
//   - 10-digit enterprise code with modulo-11 weighted check digit (r == 0 rejected);
//   - 13-digit branch code NNNNNNNNNN-MMM (MMM in 001..999);
//   - When allowPersonalID is true (Circular 86/2024/TT-BTC), also accepts a valid 12-digit citizen ID.
func ValidateVNTaxCode(raw string, allowPersonalID bool) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if left, right, hasHyphen := strings.Cut(trimmed, "-"); hasHyphen {
		if strings.Contains(right, "-") {
			return "", ErrInvalidVNTaxCode
		}
		leftClean := stripASCIISpaces(strings.TrimSpace(left))
		rightClean := strings.Trim(right, " ")
		if !isValidEnterprise10(leftClean) {
			return "", ErrInvalidVNTaxCode
		}
		if len(rightClean) != 3 || !isAllASCIIDigits(rightClean) || rightClean == "000" {
			return "", ErrInvalidVNTaxCode
		}
		return leftClean + "-" + rightClean, nil
	}

	cleaned := stripASCIISpaces(trimmed)
	if len(cleaned) == 10 {
		if isValidEnterprise10(cleaned) {
			return cleaned, nil
		}
		return "", ErrInvalidVNTaxCode
	}
	if len(cleaned) == 12 && allowPersonalID {
		norm, err := ValidateVNIDCard(cleaned)
		if err != nil {
			return "", ErrInvalidVNTaxCode
		}
		return norm, nil
	}
	return "", ErrInvalidVNTaxCode
}

// ValidateVNPhone validates and normalizes a Vietnamese phone number:
//   - Strips spaces, tabs, '.', '-', '(', ')';
//   - Accepts 0... or +84...;
//   - Mobile: 9 national digits starting with 3, 5, 7, 8, or 9;
//   - Fixed landline (when allowLandline is true): 10 national digits starting with 2;
//   - Outputs +84... when e164 is true, otherwise 0....
func ValidateVNPhone(raw string, allowLandline bool, e164 bool) (string, error) {
	trimmed := strings.TrimSpace(raw)
	var b strings.Builder
	b.Grow(len(trimmed))
	for _, r := range trimmed {
		switch r {
		case ' ', '\t', '.', '-', '(', ')':
		default:
			b.WriteRune(r)
		}
	}
	cleaned := b.String()

	var nat string
	switch {
	case strings.HasPrefix(cleaned, "+84"):
		nat = cleaned[3:]
	case strings.HasPrefix(cleaned, "0"):
		nat = cleaned[1:]
	default:
		return "", ErrInvalidVNPhone
	}
	if !isAllASCIIDigits(nat) {
		return "", ErrInvalidVNPhone
	}
	first := nat[0]
	validMobile := len(nat) == 9 && (first == '3' || first == '5' || first == '7' || first == '8' || first == '9')
	validLandline := allowLandline && len(nat) == 10 && first == '2'
	if !validMobile && !validLandline {
		return "", ErrInvalidVNPhone
	}
	if e164 {
		return "+84" + nat, nil
	}
	return "0" + nat, nil
}

// MaskText masks a UTF-8 string by keeping keepStart leading and keepEnd trailing Unicode scalar
// values and replacing the middle with '*'. Empty strings stay empty; strings of length
// <= keepStart + keepEnd are replaced completely with max(len, 4) asterisks.
func MaskText(raw string, keepStart, keepEnd int) string {
	if raw == "" {
		return ""
	}
	if keepStart < 0 {
		keepStart = 0
	}
	if keepEnd < 0 {
		keepEnd = 0
	}
	runes := []rune(raw)
	n := len(runes)
	if n <= keepStart+keepEnd {
		stars := max(n, 4)
		return strings.Repeat("*", stars)
	}
	var b strings.Builder
	b.Grow(len(raw))
	for _, r := range runes[:keepStart] {
		b.WriteRune(r)
	}
	b.WriteString(strings.Repeat("*", n-keepStart-keepEnd))
	for _, r := range runes[n-keepEnd:] {
		b.WriteRune(r)
	}
	return b.String()
}

// MaskVNID masks a Vietnamese citizen ID by keeping only the last 4 characters (079201001234 -> ********1234).
func MaskVNID(raw string) string {
	return MaskText(raw, 0, 4)
}

// MaskVNPhone masks a Vietnamese phone number:
//   - +84... (>= 11 runes): keeps 5 leading and 4 trailing characters (+84901234567 -> +8490***4567);
//   - 0... (>= 9 runes): keeps 3 leading and 4 trailing characters (0901234567 -> 090***4567);
//   - Short strings <= 4 runes: "****";
//   - Short strings 5..7 runes: keeps 2 trailing characters;
//   - Other strings >= 8 runes: keeps 4 trailing characters.
func MaskVNPhone(raw string) string {
	if raw == "" {
		return ""
	}
	n := len([]rune(raw))
	if strings.HasPrefix(raw, "+84") && n >= 11 {
		return MaskText(raw, 5, 4)
	}
	if strings.HasPrefix(raw, "0") && n >= 9 {
		return MaskText(raw, 3, 4)
	}
	if n <= 4 {
		return "****"
	}
	if n < 8 {
		return MaskText(raw, 0, 2)
	}
	return MaskText(raw, 0, 4)
}

func normalizeVNText(format schema.VNTextFormat, phoneE164 bool, raw string) (string, error) {
	switch format {
	case schema.VNTextFormatTaxCode:
		return ValidateVNTaxCode(raw, true)
	case schema.VNTextFormatEnterpriseTaxCode:
		return ValidateVNTaxCode(raw, false)
	case schema.VNTextFormatCCCD:
		return ValidateVNIDCard(raw)
	case schema.VNTextFormatPhone:
		return ValidateVNPhone(raw, false, phoneE164)
	case schema.VNTextFormatPhoneWithLandline:
		return ValidateVNPhone(raw, true, phoneE164)
	default:
		return raw, nil
	}
}

func vnErrorMessage(locale Locale, format schema.VNTextFormat, label string) string {
	switch format {
	case schema.VNTextFormatTaxCode, schema.VNTextFormatEnterpriseTaxCode:
		if locale == En {
			return fmt.Sprintf("The %s field must be a valid Vietnamese tax identification number.", label)
		}
		return fmt.Sprintf("Trường %s không phải mã số thuế Việt Nam hợp lệ.", label)
	case schema.VNTextFormatCCCD:
		if locale == En {
			return fmt.Sprintf("The %s field must be a valid 12-digit Vietnamese ID number.", label)
		}
		return fmt.Sprintf("Trường %s phải là số căn cước hợp lệ gồm 12 chữ số.", label)
	case schema.VNTextFormatPhone, schema.VNTextFormatPhoneWithLandline:
		if locale == En {
			return fmt.Sprintf("The %s field must be a valid Vietnamese phone number.", label)
		}
		return fmt.Sprintf("Trường %s không phải số điện thoại Việt Nam hợp lệ.", label)
	default:
		return ""
	}
}

func invalidUnmaskedMessage(locale Locale) string {
	if locale == En {
		return "The unmasked parameter must be 0, 1, true, or false."
	}
	return "Tham số unmasked chỉ nhận 0, 1, true hoặc false."
}

func hexNibble(b byte) (byte, bool) {
	switch {
	case b >= '0' && b <= '9':
		return b - '0', true
	case b >= 'a' && b <= 'f':
		return b - 'a' + 10, true
	case b >= 'A' && b <= 'F':
		return b - 'A' + 10, true
	default:
		return 0, false
	}
}

func percentDecodeLossy(s string) string {
	out := make([]byte, 0, len(s))
	for i := 0; i < len(s); i++ {
		if s[i] == '%' && i+2 < len(s) {
			hi, ok1 := hexNibble(s[i+1])
			lo, ok2 := hexNibble(s[i+2])
			if ok1 && ok2 {
				out = append(out, (hi<<4)|lo)
				i += 2
				continue
			}
		}
		out = append(out, s[i])
	}
	return string(out)
}

func percentEncodeNonUnreserved(s string) string {
	const hex = "0123456789ABCDEF"
	var out strings.Builder
	out.Grow(len(s) * 3)
	for i := 0; i < len(s); i++ {
		b := s[i]
		if (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') || (b >= '0' && b <= '9') ||
			b == '-' || b == '_' || b == '.' || b == '~' {
			out.WriteByte(b)
		} else {
			out.WriteByte('%')
			out.WriteByte(hex[b>>4])
			out.WriteByte(hex[b&0x0F])
		}
	}
	return out.String()
}

// MaskedURLLeaksRaw reports whether a generated row link URL embeds a masked attribute's raw value
// in plain, percent-encoded/decoded, or digits-only form (minimum 6 characters).
func MaskedURLLeaksRaw(rawURL, rawValue string) bool {
	trimmed := strings.TrimSpace(rawValue)
	if trimmed == "" || rawURL == "" {
		return false
	}
	decoded := percentDecodeLossy(rawURL)
	urlLower := strings.ToLower(rawURL)
	decodedLower := strings.ToLower(decoded)

	if len([]rune(trimmed)) >= 6 {
		rawLower := strings.ToLower(trimmed)
		if strings.Contains(urlLower, rawLower) || strings.Contains(decodedLower, rawLower) {
			return true
		}
		encodedLower := strings.ToLower(percentEncodeNonUnreserved(trimmed))
		if strings.Contains(urlLower, encodedLower) {
			return true
		}
	}

	var digitsBuilder strings.Builder
	for i := 0; i < len(trimmed); i++ {
		if trimmed[i] >= '0' && trimmed[i] <= '9' {
			digitsBuilder.WriteByte(trimmed[i])
		}
	}
	digits := digitsBuilder.String()
	if len(digits) >= 6 {
		var strippedBuilder strings.Builder
		strippedBuilder.Grow(len(decoded))
		for _, r := range decoded {
			switch r {
			case ' ', '-', '.', '(', ')':
			default:
				strippedBuilder.WriteRune(r)
			}
		}
		stripped := strippedBuilder.String()
		if strings.Contains(rawURL, digits) || strings.Contains(decoded, digits) || strings.Contains(stripped, digits) {
			return true
		}
		if rest, ok := strings.CutPrefix(digits, "0"); ok && len(rest) >= 6 {
			if strings.Contains(stripped, "84"+rest) {
				return true
			}
		} else if rest, ok := strings.CutPrefix(digits, "84"); ok && len(rest) >= 6 {
			if strings.Contains(stripped, "0"+rest) {
				return true
			}
		}
	}

	return false
}
