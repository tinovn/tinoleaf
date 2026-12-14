//! Case-insensitive "contains" search over the searchable columns of a table, joined by OR
//! (`schema/v1/http-contract.md` §5). On SQLite it also ignores Vietnamese marks: both sides lose them
//! and `đ`, the text in Rust and the column in SQL with the same table (spike S5). Other databases use
//! the framework's `contains` in 0.1.0, and boot says so.

mod normalize;
mod sql;

use laravel::db::{Condition, Driver, col};

pub(crate) use normalize::fold;

/// Longest search text, in characters: every searched column is wrapped in 134 `replace()` calls.
pub(crate) const MAX_QUERY_CHARS: usize = 100;

/// Whether the default connection folds marks in SQL (SQLite in 0.1.0).
pub(crate) fn folds_marks() -> laravel::Result<bool> {
    Ok(laravel::db::default_connection()?.driver() == Driver::Sqlite)
}

/// The condition matching rows where any of `columns` contains `text`; `None` when there is nothing to
/// search. Column names come from the table's typed columns, never from the request; the text is
/// always bound, with `%`, `_` and `\` matching only themselves.
pub(crate) fn condition(columns: &[&'static str], text: &str, fold_marks: bool) -> Option<Condition> {
    let text = text.trim();
    if text.is_empty() {
        return None;
    }
    let folded = fold(text);
    columns
        .iter()
        .map(|column| match fold_marks {
            true => sql::folded_column(column).contains(&folded),
            false => col(*column).contains(text),
        })
        .reduce(|any, next| any | next)
}
