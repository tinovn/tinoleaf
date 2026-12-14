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
