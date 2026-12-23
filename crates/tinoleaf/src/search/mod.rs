//! Case-insensitive and Vietnamese accent-insensitive "contains" search over the searchable columns of
//! a table, joined by OR (`schema/v1/http-contract.md` §5). Both sides lose Vietnamese diacritics,
//! `đ`/`Đ`, and combining marks (`U+0300`..`U+0323`) with the same folding table on SQLite, PostgreSQL,
//! and MySQL / MariaDB.

mod normalize;
pub(crate) mod sql;

use laravel::db::{Condition, Driver};
use laravel::model::Model;

pub(crate) use normalize::fold;

/// Longest search text, in characters.
pub(crate) const MAX_QUERY_CHARS: usize = 100;

/// Driver of `connection` (or the default connection for `None`).
pub(crate) fn connection_driver(connection: Option<&str>) -> laravel::Result<Driver> {
    let connection = match connection {
        Some(name) => laravel::db::connection(name)?,
        None => laravel::db::default_connection()?,
    };
    Ok(connection.driver())
}

/// `table.column`, as the query builder quotes it: a `query(user)` that joins another table must not
/// make a column name ambiguous.
pub(crate) fn qualified(table: &str, column: &str) -> String {
    format!("{table}.{column}")
}

/// The condition matching rows of model `M` where any of `columns` contains `text`; `None` when there is
/// nothing to search. Column names come from the table's typed columns, never from the request; the
/// text is always folded and bound, with `%`, `_` and `\` matching only themselves.
pub(crate) fn condition<M: Model>(columns: &[&'static str], text: &str) -> laravel::Result<Option<Condition>> {
    let text = text.trim();
    if text.is_empty() {
        return Ok(None);
    }
    let driver = connection_driver(M::META.connection)?;
    let folded = fold(text);
    let table = M::META.table;
    let conditions = columns
        .iter()
        .map(|column| Ok(sql::folded_column(driver, table, column)?.contains(&folded)))
        .collect::<laravel::Result<Vec<_>>>()?;
    Ok(conditions.into_iter().reduce(|any, next| any | next))
}
