//! Vietnamese tax code, 12-digit citizen ID, phone validation/normalization, and server-side PII masking.
//!
//! All rules in this module are pure functions tested against the shared cross-language vector suite
//! `schema/v1/fixtures/vn-validation-vectors.json`. Never embed raw user input in error messages.

use std::fmt;

use crate::schema::{Locale, VnTextFormat};

/// Validation failure category for Vietnamese formatted text inputs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum VnRuleError {
    InvalidTaxCode,
    InvalidIdCard,
    InvalidPhone,
}

impl fmt::Display for VnRuleError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidTaxCode => f.write_str("invalid Vietnamese tax identification number"),
            Self::InvalidIdCard => f.write_str("invalid 12-digit Vietnamese ID number"),
            Self::InvalidPhone => f.write_str("invalid Vietnamese phone number"),
        }
    }
}

impl std::error::Error for VnRuleError {}

/// Server-side masking rule attached to a [`TextColumn`](crate::TextColumn).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum MaskMode {
    Custom { keep_start: usize, keep_end: usize },
    VnId,
    VnPhone,
}

impl MaskMode {
    pub(crate) fn apply(self, raw: &str) -> String {
        match self {
            Self::Custom { keep_start, keep_end } => mask_text(raw, keep_start, keep_end),
            Self::VnId => mask_vn_id(raw),
            Self::VnPhone => mask_vn_phone(raw),
        }
    }
}

const MST_WEIGHTS: [u32; 9] = [31, 29, 23, 19, 17, 13, 7, 5, 3];

fn is_valid_enterprise_10(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || !b.iter().all(u8::is_ascii_digit) {
        return false;
    }
    if &s[0..2] == "00" || &s[2..9] == "0000000" {
        return false;
    }
    let sum: u32 = MST_WEIGHTS
        .iter()
        .zip(&b[0..9])
        .map(|(w, d)| w * u32::from(d - b'0'))
        .sum();
    let rem = sum % 11;
    rem != 0 && (10 - rem) == u32::from(b[9] - b'0')
}

/// Validates and normalizes a 12-digit Vietnamese citizen ID (`Căn cước` / `CCCD`).
///
/// Strips leading/trailing whitespace and ASCII grouping spaces (`' '`), then checks:
/// - Exactly 12 ASCII digits (`0..=9`);
/// - First 3 digits are not `"000"`;
/// - 4th digit (century & gender code) is in `'0'..='3'`.
///
/// Does not hardcode a province code list so newly assigned or reorganized administrative codes
/// and overseas birth registration codes remain valid.
pub fn validate_vn_id_card(raw: &str) -> Result<String, VnRuleError> {
    let cleaned: String = raw.trim().chars().filter(|&c| c != ' ').collect();
    let b = cleaned.as_bytes();
    if b.len() != 12 || !b.iter().all(u8::is_ascii_digit) {
        return Err(VnRuleError::InvalidIdCard);
    }
    if &cleaned[0..3] == "000" || !matches!(b[3], b'0'..=b'3') {
        return Err(VnRuleError::InvalidIdCard);
    }
    Ok(cleaned)
}

/// Validates and normalizes a Vietnamese tax identification number (`Mã số thuế`):
/// - 10-digit enterprise code with modulo-11 weighted check digit (`r == 0` rejected);
/// - 13-digit branch code `NNNNNNNNNN-MMM` (`MMM` in `001..=999`);
/// - When `allow_personal_id` is `true` (Circular 86/2024/TT-BTC), also accepts a valid 12-digit citizen ID.
pub fn validate_vn_tax_code(raw: &str, allow_personal_id: bool) -> Result<String, VnRuleError> {
    let trimmed = raw.trim();
    if let Some((left, right)) = trimmed.split_once('-') {
        if right.contains('-') {
            return Err(VnRuleError::InvalidTaxCode);
        }
        let left_clean: String = left.trim().chars().filter(|&c| c != ' ').collect();
        let right_clean = right.trim_matches(' ');
        if !is_valid_enterprise_10(&left_clean) {
            return Err(VnRuleError::InvalidTaxCode);
        }
        if right_clean.len() != 3 || !right_clean.bytes().all(|b| b.is_ascii_digit()) || right_clean == "000" {
            return Err(VnRuleError::InvalidTaxCode);
        }
        return Ok(format!("{left_clean}-{right_clean}"));
    }

    let cleaned: String = trimmed.chars().filter(|&c| c != ' ').collect();
    if cleaned.len() == 10 {
        if is_valid_enterprise_10(&cleaned) {
            return Ok(cleaned);
        }
        return Err(VnRuleError::InvalidTaxCode);
    }
    if cleaned.len() == 12 && allow_personal_id {
        return validate_vn_id_card(&cleaned).map_err(|_| VnRuleError::InvalidTaxCode);
    }
    Err(VnRuleError::InvalidTaxCode)
}

/// Validates and normalizes a Vietnamese phone number:
/// - Strips spaces, tabs, `.`, `-`, `(`, `)`;
/// - Accepts `0...` or `+84...`;
/// - Mobile: 9 national digits starting with `3`, `5`, `7`, `8`, or `9`;
/// - Fixed landline (when `allow_landline` is `true`): 10 national digits starting with `2`;
/// - Outputs `+84...` when `e164` is `true`, otherwise `0...`.
pub fn validate_vn_phone(raw: &str, allow_landline: bool, e164: bool) -> Result<String, VnRuleError> {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|&c| !matches!(c, ' ' | '\t' | '.' | '-' | '(' | ')'))
        .collect();
    let nat = if let Some(rest) = cleaned.strip_prefix("+84") {
        rest
    } else if let Some(rest) = cleaned.strip_prefix('0') {
        rest
    } else {
        return Err(VnRuleError::InvalidPhone);
    };
    let b = nat.as_bytes();
    if b.is_empty() || !b.iter().all(u8::is_ascii_digit) {
        return Err(VnRuleError::InvalidPhone);
    }
    let valid_mobile = b.len() == 9 && matches!(b[0], b'3' | b'5' | b'7' | b'8' | b'9');
    let valid_landline = allow_landline && b.len() == 10 && b[0] == b'2';
    if !valid_mobile && !valid_landline {
        return Err(VnRuleError::InvalidPhone);
    }
    if e164 {
        Ok(format!("+84{nat}"))
    } else {
        Ok(format!("0{nat}"))
    }
}

/// Masks a string by keeping `keep_start` leading and `keep_end` trailing Unicode scalar values,
/// replacing the middle with `*`. Empty strings stay empty; strings of length `<= keep_start + keep_end`
/// are replaced completely with `max(len, 4)` asterisks.
pub fn mask_text(raw: &str, keep_start: usize, keep_end: usize) -> String {
    let chars: Vec<char> = raw.chars().collect();
    if chars.is_empty() {
        return String::new();
    }
    if chars.len() <= keep_start.saturating_add(keep_end) {
        return "*".repeat(chars.len().max(4));
    }
    let mid = chars.len() - keep_start - keep_end;
    let mut out = String::with_capacity(raw.len());
    out.extend(&chars[..keep_start]);
    out.extend(std::iter::repeat_n('*', mid));
    out.extend(&chars[chars.len() - keep_end..]);
    out
}

/// Masks a Vietnamese citizen ID: keeps only the last 4 characters (`079201001234` -> `********1234`).
pub fn mask_vn_id(raw: &str) -> String {
    mask_text(raw, 0, 4)
}

/// Masks a Vietnamese phone number:
/// - `+84...` (`>= 11` chars): keeps 5 leading and 4 trailing characters (`+84901234567` -> `+8490***4567`);
/// - `0...` (`>= 9` chars): keeps 3 leading and 4 trailing characters (`0901234567` -> `090***4567`);
/// - Short strings `<= 4` chars: `"****"`;
/// - Short strings `5..=7` chars: keeps 2 trailing characters;
/// - Other strings `>= 8` chars: keeps 4 trailing characters.
pub fn mask_vn_phone(raw: &str) -> String {
    let len = raw.chars().count();
    if len == 0 {
        return String::new();
    }
    if raw.starts_with("+84") && len >= 11 {
        return mask_text(raw, 5, 4);
    }
    if raw.starts_with('0') && len >= 9 {
        return mask_text(raw, 3, 4);
    }
    if len <= 4 {
        return "****".to_owned();
    }
    if len < 8 {
        return mask_text(raw, 0, 2);
    }
    mask_text(raw, 0, 4)
}

pub(crate) fn normalize_vn_text(format: VnTextFormat, phone_e164: bool, raw: &str) -> Result<String, VnRuleError> {
    match format {
        VnTextFormat::TaxCode => validate_vn_tax_code(raw, true),
        VnTextFormat::EnterpriseTaxCode => validate_vn_tax_code(raw, false),
        VnTextFormat::Cccd => validate_vn_id_card(raw),
        VnTextFormat::Phone => validate_vn_phone(raw, false, phone_e164),
        VnTextFormat::PhoneWithLandline => validate_vn_phone(raw, true, phone_e164),
    }
}

pub(crate) fn vn_error_message(locale: Locale, format: VnTextFormat, label: &str) -> String {
    match (format, locale) {
        (VnTextFormat::TaxCode | VnTextFormat::EnterpriseTaxCode, Locale::Vi) => {
            format!("Trường {label} không phải mã số thuế Việt Nam hợp lệ.")
        }
        (VnTextFormat::TaxCode | VnTextFormat::EnterpriseTaxCode, Locale::En) => {
            format!("The {label} field must be a valid Vietnamese tax identification number.")
        }
        (VnTextFormat::Cccd, Locale::Vi) => {
            format!("Trường {label} phải là số căn cước hợp lệ gồm 12 chữ số.")
        }
        (VnTextFormat::Cccd, Locale::En) => {
            format!("The {label} field must be a valid 12-digit Vietnamese ID number.")
        }
        (VnTextFormat::Phone | VnTextFormat::PhoneWithLandline, Locale::Vi) => {
            format!("Trường {label} không phải số điện thoại Việt Nam hợp lệ.")
        }
        (VnTextFormat::Phone | VnTextFormat::PhoneWithLandline, Locale::En) => {
            format!("The {label} field must be a valid Vietnamese phone number.")
        }
    }
}

pub(crate) fn invalid_unmasked_message(locale: Locale) -> &'static str {
    match locale {
        Locale::Vi => "Tham số unmasked chỉ nhận 0, 1, true hoặc false.",
        Locale::En => "The unmasked parameter must be 0, 1, true, or false.",
    }
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn percent_decode_lossy(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%'
            && i + 2 < bytes.len()
            && let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2]))
        {
            out.push((hi << 4) | lo);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn percent_encode_non_unreserved(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 3);
    for &b in input.as_bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            use std::fmt::Write;
            let _ = write!(&mut out, "%{b:02X}");
        }
    }
    out
}

/// Returns `true` when a generated row link `url` leaks a masked attribute's `raw` value
/// (plain, percent-encoded/decoded, or digits-only, minimum 6 characters).
pub fn masked_url_leaks_raw(url: &str, raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() || url.is_empty() {
        return false;
    }
    let decoded = percent_decode_lossy(url);
    let url_lower = url.to_lowercase();
    let decoded_lower = decoded.to_lowercase();

    if trimmed.chars().count() >= 6 {
        let raw_lower = trimmed.to_lowercase();
        if url_lower.contains(&raw_lower) || decoded_lower.contains(&raw_lower) {
            return true;
        }
        let encoded_lower = percent_encode_non_unreserved(trimmed).to_ascii_lowercase();
        if url_lower.contains(&encoded_lower) {
            return true;
        }
    }

    let digits: String = trimmed.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() >= 6 {
        let stripped_url: String = decoded
            .chars()
            .filter(|c| !matches!(c, ' ' | '-' | '.' | '(' | ')'))
            .collect();
        if url.contains(&digits) || decoded.contains(&digits) || stripped_url.contains(&digits) {
            return true;
        }
        if let Some(rest) = digits.strip_prefix('0')
            && rest.len() >= 6
            && stripped_url.contains(&format!("84{rest}"))
        {
            return true;
        }
        if let Some(rest) = digits.strip_prefix("84")
            && rest.len() >= 6
            && stripped_url.contains(&format!("0{rest}"))
        {
            return true;
        }
    }

    false
}
