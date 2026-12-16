//! Conditional field locking (`disabled_when`) and visibility (`visible_when`): builder [`When`]
//! and runtime evaluators.

use std::collections::HashMap;
use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::{Map, Number, Value};

use super::{FieldSpec, Untyped};
use crate::schema::{ConditionOp, ConditionValue, FieldCondition};

/// A scalar literal accepted by [`When::eq`], [`When::neq`], [`When::is_in`] and [`When::not_in`]:
/// `bool`, strings (`&str`, `String`), integers, and finite floats (`f32`, `f64`).
pub trait IntoConditionValue {
    /// Converts into a schema [`ConditionValue`]. Returns `None` for non-finite floats (`NaN`, `±Inf`),
    /// which `Panel::check` rejects at boot with an actionable error.
    #[doc(hidden)]
    fn into_condition_value(self) -> Option<ConditionValue>;
}

impl IntoConditionValue for bool {
    fn into_condition_value(self) -> Option<ConditionValue> {
        Some(ConditionValue::Bool(self))
    }
}

impl IntoConditionValue for &str {
    fn into_condition_value(self) -> Option<ConditionValue> {
        Some(ConditionValue::String(self.to_owned()))
    }
}

impl IntoConditionValue for String {
    fn into_condition_value(self) -> Option<ConditionValue> {
        Some(ConditionValue::String(self))
    }
}

impl IntoConditionValue for &String {
    fn into_condition_value(self) -> Option<ConditionValue> {
        Some(ConditionValue::String(self.clone()))
    }
}

macro_rules! condition_int {
    ($($t:ty),*) => {
        $(
            impl IntoConditionValue for $t {
                fn into_condition_value(self) -> Option<ConditionValue> {
                    Some(ConditionValue::Number(self.into()))
                }
            }
        )*
    };
}

condition_int!(i8, i16, i32, i64, u8, u16, u32, u64);

impl IntoConditionValue for f64 {
    fn into_condition_value(self) -> Option<ConditionValue> {
        float_to_number(self).map(ConditionValue::Number)
    }
}

impl IntoConditionValue for f32 {
    fn into_condition_value(self) -> Option<ConditionValue> {
        if !self.is_finite() {
            return None;
        }
        // Preserve the shortest decimal representation of f32 when widening to f64.
        let widened = self.to_string().parse::<f64>().unwrap_or(f64::from(self));
        float_to_number(widened).map(ConditionValue::Number)
    }
}

fn float_to_number(value: f64) -> Option<Number> {
    if !value.is_finite() {
        return None;
    }
    #[allow(
        clippy::cast_possible_truncation,
        reason = "only whole numbers inside the exact i64 range are cast"
    )]
    if value.fract() == 0.0 && value.abs() < 9.0e15 {
        return Some((value as i64).into());
    }
    Number::from_f64(value)
}

/// A condition on another column of model `M` (or an untyped field name for [`When<Untyped>`]),
/// passed to `.disabled_when(..)` or `.visible_when(..)`:
///
/// ```ignore
/// MoneyInput::make(Product::sale_price)
///     .disabled_when(When::eq(Product::on_sale, false))
/// ```
///
/// The column belongs to `M` (checked at compile time). Presence in the same scope, absence of cycles
/// (and absence of `disabled_when` chaining), value type compatibility, and static choice membership are
/// checked when the panel boots.
#[derive(Clone, Debug, PartialEq)]
pub struct When<M> {
    pub(crate) condition: FieldCondition,
    pub(crate) non_finite: bool,
    model: PhantomData<fn() -> M>,
}

impl<M: Model> When<M> {
    /// True when `column`'s JSON value equals `value`.
    pub fn eq<T>(column: Column<M, T>, value: impl IntoConditionValue) -> Self {
        Self::single(column.name().to_owned(), ConditionOp::Eq, value)
    }

    /// True when `column`'s JSON value does not equal `value` (including when blank/null).
    pub fn neq<T>(column: Column<M, T>, value: impl IntoConditionValue) -> Self {
        Self::single(column.name().to_owned(), ConditionOp::Neq, value)
    }

    /// True when `column`'s JSON value equals any item in `values` (1 to 50 items).
    pub fn is_in<T, I, V>(column: Column<M, T>, values: I) -> Self
    where
        I: IntoIterator<Item = V>,
        V: IntoConditionValue,
    {
        Self::many(column.name().to_owned(), ConditionOp::In, values)
    }

    /// True when `column`'s JSON value equals none of `values` (1 to 50 items; true when blank/null).
    pub fn not_in<T, I, V>(column: Column<M, T>, values: I) -> Self
    where
        I: IntoIterator<Item = V>,
        V: IntoConditionValue,
    {
        Self::many(column.name().to_owned(), ConditionOp::NotIn, values)
    }

    /// True when `column` is non-null, a non-empty string, or a non-empty array.
    pub fn filled<T>(column: Column<M, T>) -> Self {
        Self::unary(column.name().to_owned(), ConditionOp::Filled)
    }

    /// True when `column` is null, an empty/whitespace-only string, or an empty array.
    pub fn blank<T>(column: Column<M, T>) -> Self {
        Self::unary(column.name().to_owned(), ConditionOp::Blank)
    }
}

impl When<Untyped> {
    /// True when untyped field `name` (inside a repeater item or action dialog) equals `value`.
    pub fn eq_untyped(name: impl Into<String>, value: impl IntoConditionValue) -> Self {
        Self::single(name.into(), ConditionOp::Eq, value)
    }

    /// True when untyped field `name` does not equal `value` (including when blank/null).
    pub fn neq_untyped(name: impl Into<String>, value: impl IntoConditionValue) -> Self {
        Self::single(name.into(), ConditionOp::Neq, value)
    }

    /// True when untyped field `name` equals any item in `values` (1 to 50 items).
    pub fn is_in_untyped<I, V>(name: impl Into<String>, values: I) -> Self
    where
        I: IntoIterator<Item = V>,
        V: IntoConditionValue,
    {
        Self::many(name.into(), ConditionOp::In, values)
    }

    /// True when untyped field `name` equals none of `values` (1 to 50 items; true when blank/null).
    pub fn not_in_untyped<I, V>(name: impl Into<String>, values: I) -> Self
    where
        I: IntoIterator<Item = V>,
        V: IntoConditionValue,
    {
        Self::many(name.into(), ConditionOp::NotIn, values)
    }

    /// True when untyped field `name` is non-null, a non-empty string, or a non-empty array.
    pub fn filled_untyped(name: impl Into<String>) -> Self {
        Self::unary(name.into(), ConditionOp::Filled)
    }

    /// True when untyped field `name` is null, an empty/whitespace-only string, or an empty array.
    pub fn blank_untyped(name: impl Into<String>) -> Self {
        Self::unary(name.into(), ConditionOp::Blank)
    }
}

impl<M> When<M> {
    fn unary(field: String, op: ConditionOp) -> Self {
        Self {
            condition: FieldCondition {
                field,
                op,
                value: None,
                values: Vec::new(),
            },
            non_finite: false,
            model: PhantomData,
        }
    }

    fn single(field: String, op: ConditionOp, value: impl IntoConditionValue) -> Self {
        let converted = value.into_condition_value();
        Self {
            non_finite: converted.is_none(),
            condition: FieldCondition {
                field,
                op,
                value: converted,
                values: Vec::new(),
            },
            model: PhantomData,
        }
    }

    fn many<I, V>(field: String, op: ConditionOp, values: I) -> Self
    where
        I: IntoIterator<Item = V>,
        V: IntoConditionValue,
    {
        let mut non_finite = false;
        let mut out = Vec::new();
        for item in values {
            match item.into_condition_value() {
                Some(v) => out.push(v),
                None => non_finite = true,
            }
        }
        Self {
            condition: FieldCondition {
                field,
                op,
                value: None,
                values: out,
            },
            non_finite,
            model: PhantomData,
        }
    }
}

/// Outcome of evaluating `visible_when` (in topological dependency order, treating hidden fields as
/// `null`) followed by `disabled_when` across one scope of fields.
pub(crate) struct EvaluatedFields {
    pub(crate) hidden: Vec<bool>,
    pub(crate) locked: Vec<bool>,
}

/// Evaluates `visible_when` in topological order — setting each hidden field to `Value::Null` in
/// `state` before evaluating downstream conditions — and then evaluates `disabled_when` on the
/// resulting state (`schema/v1/http-contract.md` §4).
pub(crate) fn evaluate_field_states(fields: &[FieldSpec], state: &mut Map<String, Value>) -> EvaluatedFields {
    let n = fields.len();
    let index_by_name: HashMap<&str, usize> = fields
        .iter()
        .enumerate()
        .map(|(i, field)| (field.schema.name.as_str(), i))
        .collect();

    // Topological order over `visible_when` edges: a target is evaluated before any field that depends on it.
    let mut visit_state = vec![0_u8; n]; // 0 = unvisited, 1 = visiting, 2 = done
    let mut order = Vec::with_capacity(n);
    for start in 0..n {
        if visit_state[start] != 0 {
            continue;
        }
        let mut stack = vec![(start, false)];
        while let Some((node, expanded)) = stack.pop() {
            if expanded {
                visit_state[node] = 2;
                order.push(node);
                continue;
            }
            if visit_state[node] != 0 {
                continue;
            }
            visit_state[node] = 1;
            stack.push((node, true));
            if let Some(cond) = &fields[node].schema.visible_when
                && let Some(&target) = index_by_name.get(cond.field.as_str())
                && visit_state[target] == 0
            {
                stack.push((target, false));
            }
        }
    }

    let mut hidden = vec![false; n];
    for idx in order {
        let Some(cond) = &fields[idx].schema.visible_when else {
            continue;
        };
        if !evaluate_condition(cond, state) {
            hidden[idx] = true;
            state.insert(fields[idx].schema.name.clone(), Value::Null);
        }
    }

    let mut locked = vec![false; n];
    for (idx, field) in fields.iter().enumerate() {
        if field.schema.disabled
            || field
                .schema
                .disabled_when
                .as_ref()
                .is_some_and(|cond| evaluate_condition(cond, state))
        {
            locked[idx] = true;
        }
    }

    EvaluatedFields { hidden, locked }
}

/// Evaluates `condition` against the merged form `state` (`schema/v1/http-contract.md` §4).
pub(crate) fn evaluate_condition(condition: &FieldCondition, state: &Map<String, Value>) -> bool {
    let actual = state.get(&condition.field).unwrap_or(&Value::Null);
    match condition.op {
        ConditionOp::Eq => condition
            .value
            .as_ref()
            .is_some_and(|expected| matches_condition_value(actual, expected)),
        ConditionOp::Neq => !condition
            .value
            .as_ref()
            .is_some_and(|expected| matches_condition_value(actual, expected)),
        ConditionOp::In => condition
            .values
            .iter()
            .any(|expected| matches_condition_value(actual, expected)),
        ConditionOp::NotIn => !condition
            .values
            .iter()
            .any(|expected| matches_condition_value(actual, expected)),
        ConditionOp::Filled => !is_blank(actual),
        ConditionOp::Blank => is_blank(actual),
    }
}

/// Blank means `null`, empty/whitespace string, or empty array; booleans (including `false`), numbers
/// (including `0`) and objects are filled.
pub(crate) fn is_blank(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(text) => text.trim().is_empty(),
        Value::Array(items) => items.is_empty(),
        Value::Bool(_) | Value::Number(_) | Value::Object(_) => false,
    }
}

/// JSON value equality matching the schema contract: bool == bool, string == string, numeric value == numeric value.
pub(crate) fn matches_condition_value(actual: &Value, expected: &ConditionValue) -> bool {
    match (actual, expected) {
        (Value::Bool(a), ConditionValue::Bool(b)) => a == b,
        (Value::String(a), ConditionValue::String(b)) => a == b,
        (Value::Number(a), ConditionValue::Number(b)) => numbers_equal(a, b),
        _ => false,
    }
}

fn numbers_equal(a: &Number, b: &Number) -> bool {
    if let (Some(ai), Some(bi)) = (a.as_i64(), b.as_i64()) {
        return ai == bi;
    }
    if let (Some(au), Some(bu)) = (a.as_u64(), b.as_u64()) {
        return au == bu;
    }
    if let (Some(ai), Some(bu)) = (a.as_i64(), b.as_u64()) {
        return ai >= 0 && u64::try_from(ai).ok() == Some(bu);
    }
    if let (Some(au), Some(bi)) = (a.as_u64(), b.as_i64()) {
        return bi >= 0 && u64::try_from(bi).ok() == Some(au);
    }
    match (a.as_f64(), b.as_f64()) {
        (Some(af), Some(bf)) => af == bf,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{Map, json};

    use super::{evaluate_condition, is_blank, matches_condition_value};
    use crate::schema::{ConditionOp, ConditionValue, FieldCondition};

    #[test]
    fn numeric_equality_treats_int_and_whole_float_as_equal() {
        let zero_int = json!(0);
        let zero_float = json!(0.0);
        let expected_int = ConditionValue::Number(serde_json::Number::from(0));
        let expected_float = ConditionValue::Number(serde_json::Number::from_f64(0.0).unwrap());
        assert!(matches_condition_value(&zero_int, &expected_int));
        assert!(matches_condition_value(&zero_float, &expected_int));
        assert!(matches_condition_value(&zero_int, &expected_float));
        assert!(!matches_condition_value(&json!("0"), &expected_int));
    }

    #[test]
    fn blank_and_filled_follow_schema_contract() {
        assert!(is_blank(&json!(null)));
        assert!(is_blank(&json!("")));
        assert!(is_blank(&json!("   ")));
        assert!(is_blank(&json!([])));
        assert!(!is_blank(&json!(false)));
        assert!(!is_blank(&json!(0)));
        assert!(!is_blank(&json!("x")));
        assert!(!is_blank(&json!(["a"])));
        assert!(!is_blank(&json!({})));
    }

    #[test]
    fn evaluate_covers_all_six_operators() {
        let mut state = Map::new();
        state.insert("on_sale".into(), json!(false));
        state.insert("status".into(), json!("active"));
        state.insert("notes".into(), json!(""));

        assert!(evaluate_condition(
            &FieldCondition {
                field: "on_sale".into(),
                op: ConditionOp::Eq,
                value: Some(ConditionValue::Bool(false)),
                values: Vec::new(),
            },
            &state,
        ));
        assert!(evaluate_condition(
            &FieldCondition {
                field: "status".into(),
                op: ConditionOp::NotIn,
                value: None,
                values: vec![
                    ConditionValue::String("archived".into()),
                    ConditionValue::String("hidden".into()),
                ],
            },
            &state,
        ));
        assert!(evaluate_condition(
            &FieldCondition {
                field: "notes".into(),
                op: ConditionOp::Blank,
                value: None,
                values: Vec::new(),
            },
            &state,
        ));
        assert!(!evaluate_condition(
            &FieldCondition {
                field: "notes".into(),
                op: ConditionOp::Filled,
                value: None,
                values: Vec::new(),
            },
            &state,
        ));
    }
}
