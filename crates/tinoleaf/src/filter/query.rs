//! Request parser, security validator, and SQL `Condition` compiler for `DateRangeFilter`
//! (`filter[name]=from..to`) and sentence-based `FilterQuery` (`rules=<JSON>`).
//!
//! Security invariants:
//! - Every field in `rules` must exist in `table.advanced_filters` (sensitive/undeclared fields -> `422`).
//! - `belongs_to` fields require `TargetResource::can_view_any(user)` and query strictly through
//!   `TargetResource::query(user)` (live rows only).
//! - Operators are strictly allowlisted per `FilterFieldKind`; all values are bound parameters.
//! - The entire `FilterQuery` compiles into a single grouped `Condition` (`laravel::db::all` or
//!   `laravel::db::any`), so `match: "any"` (`OR`) is parenthesized as `AND (rule_1 OR rule_2 ...)`
//!   after `R::query(user)` and `deleted_at`.

use laravel::db::{Condition, Expr, col};
use laravel::model::Model;
use laravel::time::civil::Date;
use laravel::time::{Timestamp, ToSpan};
use serde_json::Value;

use super::advanced::AdvancedFilterSpec;
use super::date_range::parse_iso_date;
use super::{FilterEvaluator, FilterSpec};
use crate::column::Relation;
use crate::panel::Panel;
use crate::schema::{DateFormat, FilterFieldKind, FilterMatch, FilterQuery, FilterRule, FilterRuleOp};
use crate::search::{self, qualified};
use crate::table::TableSpec;

/// Maximum UTF-8 byte length of `?rules=` (`schema/v1/http-contract.md` §5).
pub(crate) const MAX_RULES_BYTES: usize = 2048;

/// Maximum number of rules in a [`FilterQuery`].
pub(crate) const MAX_RULES_COUNT: usize = 10;

/// Maximum Unicode scalar count for any string rule value.
pub(crate) const MAX_RULE_VALUE_CHARS: usize = 200;

/// Largest number of days of a `next_days` rule.
const MAX_NEXT_DAYS: i64 = 3650;

/// Evaluates one `filter[name]=value` entry against `filters`.
///
/// Returns `Ok(None)` when the filter value is empty (or `".."` on a `DateRangeFilter`),
/// `Ok(Some(cond))` when valid, or `Err(())` when the filter name or value is invalid (`422`).
pub(crate) fn evaluate_table_filter(
    filters: &[FilterSpec],
    model_table: &str,
    timezone: &str,
    name: &str,
    value: &Value,
) -> Result<Option<Condition>, ()> {
    let raw = match value {
        Value::Null => return Ok(None),
        Value::String(text) if text.is_empty() => return Ok(None),
        Value::String(text) => text.as_str(),
        _ => return Err(()),
    };
    let filter = filters.iter().find(|f| f.schema.name == name).ok_or(())?;
    if let crate::schema::FilterKind::Select {
        options: Some(options), ..
    } = &filter.schema.kind
        && !options.is_empty()
        && !options.iter().any(|opt| opt.value == raw)
    {
        return Err(());
    }
    let expr = col(qualified(model_table, filter.column));
    match filter.evaluator {
        FilterEvaluator::Equals(equals) => equals(expr, raw).map(Some).ok_or(()),
        FilterEvaluator::DateRange {
            format,
            min_date,
            max_date,
        } => evaluate_date_range(expr, format, timezone, raw, min_date, max_date),
    }
}

fn evaluate_date_range(
    expr: Expr,
    format: DateFormat,
    timezone: &str,
    raw: &str,
    min_date: Option<Date>,
    max_date: Option<Date>,
) -> Result<Option<Condition>, ()> {
    if raw.is_empty() || raw == ".." {
        return Ok(None);
    }
    let (left, right) = raw.split_once("..").ok_or(())?;
    let from = if left.is_empty() {
        None
    } else {
        Some(parse_iso_date(left).ok_or(())?)
    };
    let to = if right.is_empty() {
        None
    } else {
        Some(parse_iso_date(right).ok_or(())?)
    };
    if let (Some(f), Some(t)) = (from, to)
        && f > t
    {
        return Err(());
    }
    if let Some(min) = min_date
        && (from.is_some_and(|d| d < min) || to.is_some_and(|d| d < min))
    {
        return Err(());
    }
    if let Some(max) = max_date
        && (from.is_some_and(|d| d > max) || to.is_some_and(|d| d > max))
    {
        return Err(());
    }
    let mut parts = Vec::with_capacity(2);
    match format {
        DateFormat::Date => {
            if let Some(f) = from {
                parts.push(expr.clone().ge(f));
            }
            if let Some(t) = to {
                parts.push(expr.le(t));
            }
        }
        DateFormat::Datetime => {
            if let Some(f) = from {
                let start = day_start_utc(f, timezone).ok_or(())?;
                parts.push(expr.clone().ge(start));
            }
            if let Some(t) = to {
                let end = day_end_utc(t, timezone).ok_or(())?;
                parts.push(expr.lt(end));
            }
        }
    }
    Ok(parts.into_iter().reduce(|a, b| a & b))
}

/// Evaluates `?rules=<JSON>` into a single grouped `Condition` for model `M`.
///
/// Returns `Ok(None)` when `rules` is omitted or blank, `Ok(Some(cond))` when valid, or `Err(())`
/// when validation fails (`422` at `rules`).
pub(crate) fn evaluate_rules<M: Model, U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    table: &TableSpec,
    raw_rules: Option<&Value>,
) -> laravel::Result<Result<Option<Condition>, ()>> {
    let raw = match raw_rules {
        None | Some(Value::Null) => return Ok(Ok(None)),
        Some(Value::String(s)) if s.trim().is_empty() => return Ok(Ok(None)),
        Some(Value::String(s)) => s.as_str(),
        Some(_) => return Ok(Err(())),
    };
    if raw.len() > MAX_RULES_BYTES || table.advanced_filters.is_empty() {
        return Ok(Err(()));
    }
    let Ok(parsed) = serde_json::from_str::<FilterQuery>(raw) else {
        return Ok(Err(()));
    };
    if !(1..=MAX_RULES_COUNT).contains(&parsed.rules.len()) {
        return Ok(Err(()));
    }
    let mut conditions = Vec::with_capacity(parsed.rules.len());
    for rule in &parsed.rules {
        let Some(spec) = table.advanced_filters.iter().find(|s| s.schema.name == rule.field) else {
            return Ok(Err(()));
        };
        match compile_rule::<M, U>(panel, user, spec, rule)? {
            Ok(cond) => conditions.push(cond),
            Err(()) => return Ok(Err(())),
        }
    }
    let grouped = match parsed.match_mode {
        FilterMatch::All => laravel::db::all(conditions),
        FilterMatch::Any => laravel::db::any(conditions),
    };
    Ok(Ok(Some(grouped)))
}

fn compile_rule<M: Model, U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    spec: &AdvancedFilterSpec,
    rule: &FilterRule,
) -> laravel::Result<Result<Condition, ()>> {
    let has_value = matches!(&rule.value, Some(v) if !v.is_null());
    let has_value_to = matches!(&rule.value_to, Some(v) if !v.is_null());
    match rule.op {
        FilterRuleOp::IsEmpty
        | FilterRuleOp::IsNotEmpty
        | FilterRuleOp::Today
        | FilterRuleOp::Past
        | FilterRuleOp::Upcoming => {
            if has_value || has_value_to {
                return Ok(Err(()));
            }
        }
        FilterRuleOp::Between => {
            if !has_value || !has_value_to {
                return Ok(Err(()));
            }
        }
        _ => {
            if !has_value || has_value_to {
                return Ok(Err(()));
            }
        }
    }

    let model_table = M::META.table;
    let expr = col(qualified(model_table, spec.column));

    match spec.schema.kind {
        FilterFieldKind::Text => compile_text_rule::<M, U>(panel, user, spec, expr, rule),
        FilterFieldKind::Number => Ok(compile_number_rule(expr, rule)),
        FilterFieldKind::Money => Ok(compile_money_rule(expr, rule)),
        FilterFieldKind::Date => Ok(compile_date_rule(
            expr,
            spec.temporal_format.unwrap_or(DateFormat::Date),
            &panel.timezone,
            rule,
        )),
        FilterFieldKind::Select => Ok(compile_select_rule(spec, expr, rule)),
        FilterFieldKind::Boolean => Ok(compile_boolean_rule(expr, rule)),
    }
}

fn compile_text_rule<M: Model, U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    spec: &AdvancedFilterSpec,
    expr: Expr,
    rule: &FilterRule,
) -> laravel::Result<Result<Condition, ()>> {
    if let Some(relation) = &spec.relation {
        return compile_belongs_to_text_rule(panel, user, relation, M::META.table, rule);
    }
    match rule.op {
        FilterRuleOp::IsEmpty => Ok(Ok(expr.clone().is_null() | expr.eq(String::new()))),
        FilterRuleOp::IsNotEmpty => Ok(Ok(expr.clone().is_not_null() & expr.ne(String::new()))),
        FilterRuleOp::Eq => {
            let Some(text) = extract_non_empty_str(rule.value.as_ref()) else {
                return Ok(Err(()));
            };
            Ok(Ok(expr.eq(text.to_owned())))
        }
        FilterRuleOp::Neq => {
            let Some(text) = extract_non_empty_str(rule.value.as_ref()) else {
                return Ok(Err(()));
            };
            Ok(Ok(expr.clone().is_null() | expr.ne(text.to_owned())))
        }
        FilterRuleOp::Contains => {
            let Some(text) = extract_non_empty_str(rule.value.as_ref()) else {
                return Ok(Err(()));
            };
            if let Some(own) = &spec.contains_using {
                let text = text.trim();
                return Ok(if text.is_empty() { Err(()) } else { Ok((own.0)(text)) });
            }
            let Some(cond) = search::condition::<M>(&[spec.column], text)? else {
                return Ok(Err(()));
            };
            Ok(Ok(cond))
        }
        _ => Ok(Err(())),
    }
}

fn compile_belongs_to_text_rule<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    relation: &Relation,
    main_table: &str,
    rule: &FilterRule,
) -> laravel::Result<Result<Condition, ()>> {
    let Some(related) = panel.resources().find(|r| r.model().0 == relation.model) else {
        return Ok(Err(()));
    };
    if !related.can_view_any(user) {
        return Ok(Err(()));
    }
    let fk = col(qualified(main_table, relation.foreign_key));
    match rule.op {
        FilterRuleOp::IsEmpty => {
            let live_ids = related.scoped_live_ids(user);
            Ok(Ok(fk.clone().is_null() | fk.is_not_in(live_ids)))
        }
        FilterRuleOp::IsNotEmpty => {
            let live_ids = related.scoped_live_ids(user);
            Ok(Ok(fk.is_in(live_ids)))
        }
        FilterRuleOp::Eq => {
            let Some(text) = extract_non_empty_str(rule.value.as_ref()) else {
                return Ok(Err(()));
            };
            let ids = related.scoped_title_eq_ids(user, relation.title, text);
            Ok(Ok(fk.is_in(ids)))
        }
        FilterRuleOp::Neq => {
            let Some(text) = extract_non_empty_str(rule.value.as_ref()) else {
                return Ok(Err(()));
            };
            let ids = related.scoped_title_eq_ids(user, relation.title, text);
            Ok(Ok(fk.clone().is_null() | fk.is_not_in(ids)))
        }
        FilterRuleOp::Contains => {
            let Some(text) = extract_non_empty_str(rule.value.as_ref()) else {
                return Ok(Err(()));
            };
            if text.trim().is_empty() {
                return Ok(Err(()));
            }
            let Some(cond) = relation.search_condition(panel, user, main_table, text)? else {
                return Ok(Err(()));
            };
            Ok(Ok(cond))
        }
        _ => Ok(Err(())),
    }
}

#[derive(Clone, Copy)]
enum NumericBound {
    Int(i64),
    Float(f64),
}

impl NumericBound {
    fn as_f64(self) -> f64 {
        match self {
            Self::Int(n) => n as f64,
            Self::Float(f) => f,
        }
    }

    fn le(self, other: Self) -> bool {
        match (self, other) {
            (Self::Int(a), Self::Int(b)) => a <= b,
            _ => self.as_f64() <= other.as_f64(),
        }
    }
}

fn compile_number_rule(expr: Expr, rule: &FilterRule) -> Result<Condition, ()> {
    match rule.op {
        FilterRuleOp::IsEmpty => Ok(expr.is_null()),
        FilterRuleOp::IsNotEmpty => Ok(expr.is_not_null()),
        FilterRuleOp::Eq
        | FilterRuleOp::Neq
        | FilterRuleOp::Gt
        | FilterRuleOp::Gte
        | FilterRuleOp::Lt
        | FilterRuleOp::Lte => {
            let val = parse_numeric_bound(rule.value.as_ref()).ok_or(())?;
            Ok(compare_numeric(expr, rule.op, val))
        }
        FilterRuleOp::Between => {
            let low = parse_numeric_bound(rule.value.as_ref()).ok_or(())?;
            let high = parse_numeric_bound(rule.value_to.as_ref()).ok_or(())?;
            if !low.le(high) {
                return Err(());
            }
            Ok(compare_numeric(expr.clone(), FilterRuleOp::Gte, low) & compare_numeric(expr, FilterRuleOp::Lte, high))
        }
        _ => Err(()),
    }
}

fn compare_numeric(expr: Expr, op: FilterRuleOp, bound: NumericBound) -> Condition {
    match (op, bound) {
        (FilterRuleOp::Eq, NumericBound::Int(n)) => expr.eq(n),
        (FilterRuleOp::Eq, NumericBound::Float(f)) => expr.eq(f),
        (FilterRuleOp::Neq, NumericBound::Int(n)) => expr.clone().is_null() | expr.ne(n),
        (FilterRuleOp::Neq, NumericBound::Float(f)) => expr.clone().is_null() | expr.ne(f),
        (FilterRuleOp::Gt, NumericBound::Int(n)) => expr.gt(n),
        (FilterRuleOp::Gt, NumericBound::Float(f)) => expr.gt(f),
        (FilterRuleOp::Gte, NumericBound::Int(n)) => expr.ge(n),
        (FilterRuleOp::Gte, NumericBound::Float(f)) => expr.ge(f),
        (FilterRuleOp::Lt, NumericBound::Int(n)) => expr.lt(n),
        (FilterRuleOp::Lt, NumericBound::Float(f)) => expr.lt(f),
        (FilterRuleOp::Lte, NumericBound::Int(n)) => expr.le(n),
        (FilterRuleOp::Lte, NumericBound::Float(f)) => expr.le(f),
        _ => unreachable!(),
    }
}

fn compile_money_rule(expr: Expr, rule: &FilterRule) -> Result<Condition, ()> {
    match rule.op {
        FilterRuleOp::IsEmpty => Ok(expr.is_null()),
        FilterRuleOp::IsNotEmpty => Ok(expr.is_not_null()),
        FilterRuleOp::Eq => Ok(expr.eq(parse_i64_scalar(rule.value.as_ref()).ok_or(())?)),
        FilterRuleOp::Neq => {
            let n = parse_i64_scalar(rule.value.as_ref()).ok_or(())?;
            Ok(expr.clone().is_null() | expr.ne(n))
        }
        FilterRuleOp::Gt => Ok(expr.gt(parse_i64_scalar(rule.value.as_ref()).ok_or(())?)),
        FilterRuleOp::Gte => Ok(expr.ge(parse_i64_scalar(rule.value.as_ref()).ok_or(())?)),
        FilterRuleOp::Lt => Ok(expr.lt(parse_i64_scalar(rule.value.as_ref()).ok_or(())?)),
        FilterRuleOp::Lte => Ok(expr.le(parse_i64_scalar(rule.value.as_ref()).ok_or(())?)),
        FilterRuleOp::Between => {
            let low = parse_i64_scalar(rule.value.as_ref()).ok_or(())?;
            let high = parse_i64_scalar(rule.value_to.as_ref()).ok_or(())?;
            if low > high {
                return Err(());
            }
            Ok(expr.clone().ge(low) & expr.le(high))
        }
        _ => Err(()),
    }
}

/// A rule relative to today, as the same rule on fixed dates. Today is the panel's, from the server's clock.
fn on_fixed_dates(rule: &FilterRule, timezone: &str) -> Result<Option<FilterRule>, ()> {
    let today = || laravel::now().in_tz(timezone).map(|now| now.date()).map_err(|_| ());
    let (op, from, to) = match rule.op {
        FilterRuleOp::Today => (FilterRuleOp::Eq, today()?, None),
        FilterRuleOp::Past => (FilterRuleOp::Lt, today()?, None),
        FilterRuleOp::Upcoming => (FilterRuleOp::Gte, today()?, None),
        FilterRuleOp::NextDays => {
            let days = parse_i64_scalar(rule.value.as_ref())
                .filter(|days| (1..=MAX_NEXT_DAYS).contains(days))
                .ok_or(())?;
            let from = today()?;
            (
                FilterRuleOp::Between,
                from,
                Some(from.checked_add(days.days()).map_err(|_| ())?),
            )
        }
        _ => return Ok(None),
    };
    Ok(Some(FilterRule {
        field: rule.field.clone(),
        op,
        value: Some(Value::from(from.to_string())),
        value_to: to.map(|to| Value::from(to.to_string())),
    }))
}

fn compile_date_rule(expr: Expr, format: DateFormat, timezone: &str, rule: &FilterRule) -> Result<Condition, ()> {
    let fixed = on_fixed_dates(rule, timezone)?;
    let rule = fixed.as_ref().unwrap_or(rule);
    match rule.op {
        FilterRuleOp::IsEmpty => Ok(expr.is_null()),
        FilterRuleOp::IsNotEmpty => Ok(expr.is_not_null()),
        FilterRuleOp::Eq
        | FilterRuleOp::Neq
        | FilterRuleOp::Gt
        | FilterRuleOp::Gte
        | FilterRuleOp::Lt
        | FilterRuleOp::Lte => {
            let d = parse_date_scalar(rule.value.as_ref()).ok_or(())?;
            match format {
                DateFormat::Date => Ok(match rule.op {
                    FilterRuleOp::Eq => expr.eq(d),
                    FilterRuleOp::Neq => expr.clone().is_null() | expr.ne(d),
                    FilterRuleOp::Gt => expr.gt(d),
                    FilterRuleOp::Gte => expr.ge(d),
                    FilterRuleOp::Lt => expr.lt(d),
                    FilterRuleOp::Lte => expr.le(d),
                    _ => unreachable!(),
                }),
                DateFormat::Datetime => {
                    let start = day_start_utc(d, timezone).ok_or(())?;
                    let end = day_end_utc(d, timezone).ok_or(())?;
                    Ok(match rule.op {
                        FilterRuleOp::Eq => expr.clone().ge(start) & expr.lt(end),
                        FilterRuleOp::Neq => expr.clone().is_null() | expr.clone().lt(start) | expr.ge(end),
                        FilterRuleOp::Gt => expr.ge(end),
                        FilterRuleOp::Gte => expr.ge(start),
                        FilterRuleOp::Lt => expr.lt(start),
                        FilterRuleOp::Lte => expr.lt(end),
                        _ => unreachable!(),
                    })
                }
            }
        }
        FilterRuleOp::Between => {
            let low = parse_date_scalar(rule.value.as_ref()).ok_or(())?;
            let high = parse_date_scalar(rule.value_to.as_ref()).ok_or(())?;
            if low > high {
                return Err(());
            }
            match format {
                DateFormat::Date => Ok(expr.clone().ge(low) & expr.le(high)),
                DateFormat::Datetime => {
                    let start = day_start_utc(low, timezone).ok_or(())?;
                    let end = day_end_utc(high, timezone).ok_or(())?;
                    Ok(expr.clone().ge(start) & expr.lt(end))
                }
            }
        }
        _ => Err(()),
    }
}

fn compile_select_rule(spec: &AdvancedFilterSpec, expr: Expr, rule: &FilterRule) -> Result<Condition, ()> {
    match rule.op {
        FilterRuleOp::IsEmpty => Ok(expr.is_null()),
        FilterRuleOp::IsNotEmpty => Ok(expr.is_not_null()),
        FilterRuleOp::Eq | FilterRuleOp::Neq => {
            let raw = extract_non_empty_str(rule.value.as_ref()).ok_or(())?;
            let allowed = spec
                .schema
                .options
                .as_ref()
                .is_some_and(|opts| opts.iter().any(|opt| opt.value == raw));
            if !allowed {
                return Err(());
            }
            let negate = rule.op == FilterRuleOp::Neq;
            if let Some(matcher) = spec.select_matcher {
                return matcher(expr, raw, negate).ok_or(());
            }
            Ok(if negate {
                expr.clone().is_null() | expr.ne(raw.to_owned())
            } else {
                expr.eq(raw.to_owned())
            })
        }
        _ => Err(()),
    }
}

fn compile_boolean_rule(expr: Expr, rule: &FilterRule) -> Result<Condition, ()> {
    if rule.op != FilterRuleOp::Eq {
        return Err(());
    }
    let flag = match rule.value.as_ref() {
        Some(Value::Bool(b)) => *b,
        Some(Value::String(s)) if s == "true" => true,
        Some(Value::String(s)) if s == "false" => false,
        _ => return Err(()),
    };
    Ok(expr.eq(flag))
}

fn extract_non_empty_str(value: Option<&Value>) -> Option<&str> {
    let text = value?.as_str()?;
    if text.is_empty() || text.chars().count() > MAX_RULE_VALUE_CHARS {
        return None;
    }
    Some(text)
}

fn parse_date_scalar(value: Option<&Value>) -> Option<Date> {
    let text = extract_non_empty_str(value)?;
    parse_iso_date(text)
}

fn parse_i64_scalar(value: Option<&Value>) -> Option<i64> {
    match value? {
        Value::Number(num) => {
            if let Some(n) = num.as_i64() {
                return Some(n);
            }
            if let Some(u) = num.as_u64() {
                return i64::try_from(u).ok();
            }
            let f = num.as_f64()?;
            #[allow(
                clippy::cast_possible_truncation,
                reason = "checked fract() == 0.0 and finite bounds within exact i64 f64 range"
            )]
            if f.is_finite() && f.fract() == 0.0 && (-9.0e15..=9.0e15).contains(&f) {
                Some(f as i64)
            } else {
                None
            }
        }
        Value::String(s) => {
            if s.chars().count() > MAX_RULE_VALUE_CHARS {
                return None;
            }
            s.trim().parse::<i64>().ok()
        }
        _ => None,
    }
}

fn parse_numeric_bound(value: Option<&Value>) -> Option<NumericBound> {
    match value? {
        Value::Number(num) => {
            if let Some(n) = num.as_i64() {
                return Some(NumericBound::Int(n));
            }
            if let Some(u) = num.as_u64() {
                return Some(i64::try_from(u).map_or(NumericBound::Float(u as f64), NumericBound::Int));
            }
            let f = num.as_f64()?;
            if !f.is_finite() {
                return None;
            }
            #[allow(
                clippy::cast_possible_truncation,
                reason = "only whole numbers inside exact i64 f64 range become Int"
            )]
            if f.fract() == 0.0 && (-9.0e15..=9.0e15).contains(&f) {
                Some(NumericBound::Int(f as i64))
            } else {
                Some(NumericBound::Float(f))
            }
        }
        Value::String(s) => {
            if s.chars().count() > MAX_RULE_VALUE_CHARS {
                return None;
            }
            let trimmed = s.trim();
            if trimmed.is_empty() {
                return None;
            }
            if let Ok(n) = trimmed.parse::<i64>() {
                return Some(NumericBound::Int(n));
            }
            let f = trimmed.parse::<f64>().ok()?;
            f.is_finite().then_some(NumericBound::Float(f))
        }
        _ => None,
    }
}

fn day_start_utc(date: Date, timezone: &str) -> Option<Timestamp> {
    Some(date.at(0, 0, 0, 0).in_tz(timezone).ok()?.timestamp())
}

fn day_end_utc(date: Date, timezone: &str) -> Option<Timestamp> {
    let next = date.checked_add(1.day()).ok()?;
    Some(next.at(0, 0, 0, 0).in_tz(timezone).ok()?.timestamp())
}
