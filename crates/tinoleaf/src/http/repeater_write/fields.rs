//! Per-sub-field type and constraint validation for visible, enabled sub-fields inside a `Repeater` item.

use std::cmp::Ordering;

use laravel::time::Timestamp;
use laravel::time::civil::Date;
use laravel::validation::InvalidInput;
use serde_json::{Map, Number, Value};

use crate::field::{FieldSpec, is_blank};
use crate::i18n::{self, Text};
use crate::schema::{FieldKind, Locale};
use crate::value::{StringListError, StringListViolation, parse_string_list, validate_string_list};

pub(super) fn validate_sub_field(
    locale: Locale,
    sub_path: &str,
    sub: &FieldSpec,
    submitted: Option<&Value>,
    out: &mut Map<String, Value>,
    errors: &mut InvalidInput,
) {
    let name = &sub.schema.name;
    let required = sub.schema.required;
    match &sub.schema.kind {
        FieldKind::Text {
            max_length,
            vn_format,
            phone_e164,
            ..
        } => {
            if let Some(fmt) = vn_format
                && let Some(val @ Value::String(s)) = submitted
                && !is_blank(val)
            {
                match crate::vn_rules::normalize_vn_text(*fmt, *phone_e164, s) {
                    Ok(normalized) => {
                        if let Some(max) = max_length
                            && normalized.chars().count() > *max as usize
                        {
                            errors.add(sub_path.to_owned(), i18n::repeater::max_length(locale, *max));
                        }
                        out.insert(name.clone(), Value::String(normalized));
                    }
                    Err(_) => {
                        errors.add(
                            sub_path.to_owned(),
                            crate::vn_rules::vn_error_message(locale, *fmt, &sub.schema.label),
                        );
                        out.insert(name.clone(), val.clone());
                    }
                }
                return;
            }
            validate_string_sub(locale, sub_path, name, required, submitted, out, errors, |s| {
                if let Some(max) = max_length
                    && s.chars().count() > *max as usize
                {
                    return Err(i18n::repeater::max_length(locale, *max));
                }
                Ok(())
            });
        }
        FieldKind::Textarea { max_length, .. } => {
            validate_string_sub(locale, sub_path, name, required, submitted, out, errors, |s| {
                if let Some(max) = max_length
                    && s.chars().count() > *max as usize
                {
                    return Err(i18n::repeater::max_length(locale, *max));
                }
                Ok(())
            });
        }
        FieldKind::Select { options, .. } => {
            validate_string_sub(locale, sub_path, name, required, submitted, out, errors, |s| {
                if let Some(opts) = options
                    && !opts.iter().any(|o| o.value == s)
                {
                    return Err(Text::ChoiceNotAllowed.get(locale).to_owned());
                }
                Ok(())
            });
        }
        FieldKind::Radio { options, .. } => {
            validate_string_sub(locale, sub_path, name, required, submitted, out, errors, |s| {
                if !options.iter().any(|o| o.value == s) {
                    return Err(Text::ChoiceNotAllowed.get(locale).to_owned());
                }
                Ok(())
            });
        }
        FieldKind::Date { .. } => {
            validate_string_sub(locale, sub_path, name, required, submitted, out, errors, |s| {
                let bytes = s.as_bytes();
                let valid = bytes.len() == 10 && bytes[4] == b'-' && bytes[7] == b'-' && s.parse::<Date>().is_ok();
                if !valid {
                    return Err(i18n::repeater::expect_date(locale).to_owned());
                }
                Ok(())
            });
        }
        FieldKind::Datetime { .. } => {
            validate_string_sub(locale, sub_path, name, required, submitted, out, errors, |s| {
                if s.parse::<Timestamp>().is_err() {
                    return Err(i18n::repeater::expect_datetime(locale).to_owned());
                }
                Ok(())
            });
        }
        FieldKind::Number { min, max, .. } => match submitted {
            None | Some(Value::Null) => {
                if required {
                    errors.add(sub_path.to_owned(), i18n::repeater::required(locale));
                } else if submitted.is_some() {
                    out.insert(name.clone(), Value::Null);
                }
            }
            Some(Value::Number(n)) => {
                if let Some(lo) = min
                    && compare_numbers(n, lo) == Some(Ordering::Less)
                {
                    errors.add(sub_path.to_owned(), i18n::repeater::min_value(locale, &lo.to_string()));
                }
                if let Some(hi) = max
                    && compare_numbers(n, hi) == Some(Ordering::Greater)
                {
                    errors.add(sub_path.to_owned(), i18n::repeater::max_value(locale, &hi.to_string()));
                }
                out.insert(name.clone(), Value::Number(n.clone()));
            }
            Some(_) => {
                errors.add(sub_path.to_owned(), i18n::repeater::expect_number(locale));
            }
        },
        FieldKind::Money { min, max, .. } => match submitted {
            None | Some(Value::Null) => {
                if required {
                    errors.add(sub_path.to_owned(), i18n::repeater::required(locale));
                } else if submitted.is_some() {
                    out.insert(name.clone(), Value::Null);
                }
            }
            Some(Value::Number(n)) => {
                let Some(val) = n.as_i64() else {
                    errors.add(sub_path.to_owned(), i18n::repeater::expect_integer(locale));
                    return;
                };
                if let Some(lo) = min
                    && val < *lo
                {
                    errors.add(sub_path.to_owned(), i18n::repeater::min_value(locale, &lo.to_string()));
                }
                if let Some(hi) = max
                    && val > *hi
                {
                    errors.add(sub_path.to_owned(), i18n::repeater::max_value(locale, &hi.to_string()));
                }
                out.insert(name.clone(), Value::Number(n.clone()));
            }
            Some(_) => {
                errors.add(sub_path.to_owned(), i18n::repeater::expect_integer(locale));
            }
        },
        FieldKind::Toggle => match submitted {
            None | Some(Value::Null) => {
                if required {
                    errors.add(sub_path.to_owned(), i18n::repeater::required(locale));
                } else if submitted.is_some() {
                    out.insert(name.clone(), Value::Null);
                }
            }
            Some(Value::Bool(flag)) => {
                out.insert(name.clone(), Value::Bool(*flag));
            }
            Some(_) => {
                errors.add(sub_path.to_owned(), i18n::repeater::expect_bool(locale));
            }
        },
        FieldKind::Tags {
            max_items,
            max_tag_length,
            ..
        } => {
            validate_string_list_sub(
                locale,
                sub_path,
                name,
                required,
                None,
                *max_items,
                *max_tag_length,
                None,
                submitted,
                out,
                errors,
            );
        }
        FieldKind::MultiSelect {
            options,
            min_items,
            max_items,
            ..
        } => {
            let allowed: Option<Vec<&str>> = options
                .as_ref()
                .map(|opts| opts.iter().map(|o| o.value.as_str()).collect());
            validate_string_list_sub(
                locale,
                sub_path,
                name,
                required,
                *min_items,
                *max_items,
                None,
                allowed.as_deref(),
                submitted,
                out,
                errors,
            );
        }
        FieldKind::CheckboxList {
            options,
            min_items,
            max_items,
            ..
        } => {
            let allowed: Vec<&str> = options.iter().map(|o| o.value.as_str()).collect();
            validate_string_list_sub(
                locale,
                sub_path,
                name,
                required,
                *min_items,
                *max_items,
                None,
                Some(&allowed),
                submitted,
                out,
                errors,
            );
        }
        FieldKind::FileUpload { .. } | FieldKind::Json { .. } | FieldKind::Repeater(_) => {}
    }
}

#[allow(clippy::too_many_arguments)]
fn validate_string_sub(
    locale: Locale,
    sub_path: &str,
    name: &str,
    required: bool,
    submitted: Option<&Value>,
    out: &mut Map<String, Value>,
    errors: &mut InvalidInput,
    check: impl FnOnce(&str) -> Result<(), String>,
) {
    match submitted {
        None | Some(Value::Null) => {
            if required {
                errors.add(sub_path.to_owned(), i18n::repeater::required(locale));
            } else if submitted.is_some() {
                out.insert(name.to_owned(), Value::Null);
            }
        }
        Some(val @ Value::String(s)) => {
            if is_blank(val) {
                if required {
                    errors.add(sub_path.to_owned(), i18n::repeater::required(locale));
                }
                out.insert(name.to_owned(), val.clone());
                return;
            }
            if let Err(message) = check(s) {
                errors.add(sub_path.to_owned(), message);
            }
            out.insert(name.to_owned(), val.clone());
        }
        Some(_) => {
            errors.add(sub_path.to_owned(), i18n::repeater::expect_string(locale));
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn validate_string_list_sub(
    locale: Locale,
    sub_path: &str,
    name: &str,
    required: bool,
    min_items: Option<u16>,
    max_items: Option<u16>,
    max_tag_length: Option<u32>,
    allowed_options: Option<&[&str]>,
    submitted: Option<&Value>,
    out: &mut Map<String, Value>,
    errors: &mut InvalidInput,
) {
    match submitted {
        None | Some(Value::Null) => {
            if required {
                errors.add(sub_path.to_owned(), i18n::repeater::required(locale));
            } else if let Some(min) = min_items
                && min > 0
            {
                errors.add(sub_path.to_owned(), i18n::repeater::too_few(locale, min));
            } else if submitted.is_some() {
                out.insert(name.to_owned(), Value::Null);
            }
        }
        Some(val @ Value::Array(_)) => {
            let strings = match parse_string_list(val) {
                Ok(strings) => strings,
                Err(StringListError::TooManyItems { max, .. }) => {
                    errors.add(sub_path.to_owned(), i18n::repeater::too_many(locale, max));
                    return;
                }
                Err(_) => {
                    errors.add(sub_path.to_owned(), i18n::repeater::expect_string_list(locale));
                    return;
                }
            };
            if required && strings.is_empty() {
                errors.add(sub_path.to_owned(), i18n::repeater::required(locale));
            } else if let Err(violation) = validate_string_list(&strings, min_items, max_items, max_tag_length) {
                let message = match violation {
                    StringListViolation::HardCapExceeded { max, .. } => i18n::repeater::too_many(locale, max),
                    StringListViolation::TooFewItems { min, .. } => i18n::repeater::too_few(locale, min),
                    StringListViolation::TooManyItems { max, .. } => i18n::repeater::too_many(locale, usize::from(max)),
                    StringListViolation::TagTooLong { max, .. } => i18n::repeater::tag_too_long(locale, max),
                };
                errors.add(sub_path.to_owned(), message);
            }
            if let Some(allowed) = allowed_options
                && strings.iter().any(|s| !allowed.contains(&s.as_str()))
            {
                errors.add(sub_path.to_owned(), Text::ChoiceNotAllowed.get(locale));
            }
            out.insert(name.to_owned(), val.clone());
        }
        Some(_) => {
            errors.add(sub_path.to_owned(), i18n::repeater::expect_string_list(locale));
        }
    }
}

fn compare_numbers(a: &Number, b: &Number) -> Option<Ordering> {
    if let (Some(ai), Some(bi)) = (a.as_i64(), b.as_i64()) {
        return Some(ai.cmp(&bi));
    }
    if let (Some(au), Some(bu)) = (a.as_u64(), b.as_u64()) {
        return Some(au.cmp(&bu));
    }
    match (a.as_f64(), b.as_f64()) {
        (Some(af), Some(bf)) => af.partial_cmp(&bf),
        _ => None,
    }
}
