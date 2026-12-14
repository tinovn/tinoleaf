//! Case-insensitive "contains" search over the searchable columns of a table, joined by OR
//! (`schema/v1/http-contract.md` §5). On SQLite it also ignores Vietnamese marks: both sides lose them
//! and `đ`, the text in Rust and the column in SQL with the same table (spike S5). Other databases use
//! the framework's `contains` in 0.1.0, and boot says so.

mod normalize;
pub(crate) mod sql;

use laravel::db::{Condition, Driver, col};
use laravel::model::Model;

pub(crate) use normalize::fold;

/// Longest search text, in characters: every searched column is wrapped in about 140 `replace()` calls.
pub(crate) const MAX_QUERY_CHARS: usize = 100;

/// Whether a connection (the default one for `None`) folds marks in SQL (SQLite in 0.1.0).
pub(crate) fn folds_marks(connection: Option<&str>) -> laravel::Result<bool> {
    let connection = match connection {
        Some(name) => laravel::db::connection(name)?,
        None => laravel::db::default_connection()?,
    };
    Ok(connection.driver() == Driver::Sqlite)
}

/// `table.column`, as the query builder quotes it: a `query(user)` that joins another table must not
/// make a column name ambiguous.
pub(crate) fn qualified(table: &str, column: &str) -> String {
    format!("{table}.{column}")
}

/// The condition matching rows of model `M` where any of `columns` contains `text`; `None` when there is
/// nothing to search. Column names come from the table's typed columns, never from the request; the
/// text is always bound, with `%`, `_` and `\` matching only themselves.
pub(crate) fn condition<M: Model>(columns: &[&'static str], text: &str) -> laravel::Result<Option<Condition>> {
    let text = text.trim();
    if text.is_empty() {
        return Ok(None);
    }
    let fold_marks = folds_marks(M::META.connection)?;
    let folded = fold(text);
    let table = M::META.table;
    let conditions = columns
        .iter()
        .map(|column| match fold_marks {
            true => Ok(sql::folded_column(table, column)?.contains(&folded)),
            false => Ok(col(qualified(table, column)).contains(text)),
        })
        .collect::<laravel::Result<Vec<_>>>()?;
    Ok(conditions.into_iter().reduce(|any, next| any | next))
}
