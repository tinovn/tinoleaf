//! Kinds of model value a builder accepts, so that a column of the wrong type fails `cargo build`
//! (`MoneyColumn` on a `String`, `Toggle` on an `i64`). `Option<T>` is accepted wherever `T` is.

use laravel::time::Timestamp;
use laravel::time::civil::Date;

use crate::schema::DateFormat;

mod sealed {
    pub trait Sealed {}
}

/// Text: `String`.
pub trait TextValue: sealed::Sealed {}

/// Any number: integers, `f32`, `f64`.
pub trait NumberValue: sealed::Sealed {}

/// Whole numbers, as money is stored (VND in dong, other currencies in their smallest unit).
pub trait IntegerValue: NumberValue {}

/// `bool`.
pub trait BoolValue: sealed::Sealed {}

/// A date (`civil::Date`) or a moment in time (`Timestamp`).
pub trait TemporalValue: sealed::Sealed {
    /// How the renderer shows the value.
    const FORMAT: DateFormat;
}

/// A calendar date: `civil::Date`. For `DatePicker`.
pub trait DateValue: TemporalValue {}

/// A moment in time: `Timestamp`. For `DateTimePicker`.
pub trait DateTimeValue: TemporalValue {}

/// A number written in a builder, such as `.min(0)` or `.step(0.5)`: an integer or a finite `f64`.
pub trait NumberLiteral: sealed::Sealed + Copy {
    /// The number as JSON; a whole `f64` becomes an integer (`0.0` → `0`).
    ///
    /// # Panics
    ///
    /// On NaN or infinity, when the panel boots.
    fn to_json(self) -> serde_json::Number;

    /// False for NaN and infinity, which have no JSON form.
    fn is_finite(self) -> bool {
        true
    }
}

macro_rules! sealed {
    ($($t:ty),*) => {
        $(
            impl sealed::Sealed for $t {}
            impl sealed::Sealed for Option<$t> {}
        )*
    };
}

macro_rules! kind {
    ($kind:ident: $($t:ty),*) => {
        $(
            impl $kind for $t {}
            impl $kind for Option<$t> {}
        )*
    };
}

macro_rules! temporal {
    ($($t:ty => $format:expr),*) => {
        $(
            impl TemporalValue for $t {
                const FORMAT: DateFormat = $format;
            }
            impl TemporalValue for Option<$t> {
                const FORMAT: DateFormat = $format;
            }
        )*
    };
}

sealed!(
    String, bool, i8, i16, i32, i64, u8, u16, u32, u64, f32, f64, Date, Timestamp
);
kind!(TextValue: String);
kind!(NumberValue: i8, i16, i32, i64, u8, u16, u32, u64, f32, f64);
kind!(IntegerValue: i8, i16, i32, i64, u8, u16, u32, u64);
kind!(BoolValue: bool);
temporal!(Date => DateFormat::Date, Timestamp => DateFormat::Datetime);
kind!(DateValue: Date);
kind!(DateTimeValue: Timestamp);

macro_rules! integer_literal {
    ($($t:ty),*) => {
        $(
            impl NumberLiteral for $t {
                fn to_json(self) -> serde_json::Number {
                    self.into()
                }
            }
        )*
    };
}

integer_literal!(i32, i64, u32, u64);

impl NumberLiteral for f64 {
    fn to_json(self) -> serde_json::Number {
        #[allow(
            clippy::cast_possible_truncation,
            reason = "only whole numbers inside the i64 range are cast"
        )]
        if self.fract() == 0.0 && self.abs() < 9.0e15 {
            return (self as i64).into();
        }
        serde_json::Number::from_f64(self).expect("a number in a Tinoleaf builder must be finite")
    }

    fn is_finite(self) -> bool {
        f64::is_finite(self)
    }
}

#[cfg(test)]
mod tests {
    use super::NumberLiteral;

    #[test]
    fn whole_floats_become_integers() {
        assert_eq!(serde_json::json!(0.0_f64.to_json()), serde_json::json!(0));
        assert_eq!(serde_json::json!(99.5_f64.to_json()), serde_json::json!(99.5));
        assert_eq!(serde_json::json!((-3_i64).to_json()), serde_json::json!(-3));
    }
}
