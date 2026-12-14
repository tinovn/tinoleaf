use laravel::db::{AssertSqlSafe, Expr};

use super::normalize::FOLD;

/// The combining marks of Vietnamese, for text stored decomposed (NFD): grave, acute, circumflex,
/// tilde, breve, hook above, horn, dot below.
const MARKS: [char; 8] = [
    '\u{0300}', '\u{0301}', '\u{0302}', '\u{0303}', '\u{0306}', '\u{0309}', '\u{031B}', '\u{0323}',
];

/// `lower("table"."column")` without combining marks, wrapped in one `replace()` per marked letter of
/// `FOLD`, so the column folds like the search text, for SQLite. SQLite's `lower()` changes only ASCII
/// letters, which is why upper-case marked letters are in the table. It reads every row (no index),
/// which suits the small tables of an admin panel in 0.1.0.
///
/// `table` and `column` are names from the model's metadata and typed columns, never text from a
/// request. A name that is not a plain identifier is an error (`Panel::check` refuses such a searchable
/// column at boot; a table renamed with `#[model(table = ..)]` would reach this check).
pub(super) fn folded_column(table: &str, column: &str) -> laravel::Result<Expr> {
    if !(plain_identifier(table) && plain_identifier(column)) {
        return Err(laravel::abort_with(
            500,
            format!("Tinoleaf search: `{table}.{column}` is not a plain table and column name."),
        ));
    }
    let mut sql = format!("lower(\"{table}\".\"{column}\")");
    for mark in MARKS {
        sql = format!("replace({sql}, '{mark}', '')");
    }
    for (plain, marked) in FOLD {
        for letter in marked.chars() {
            sql = format!("replace({sql}, '{letter}', '{plain}')");
        }
    }
    Ok(Expr::from(laravel::db::raw!(AssertSqlSafe(sql))))
}

/// ASCII letters, digits and `_`: safe to quote into SQL as is.
pub(crate) fn plain_identifier(name: &str) -> bool {
    !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
}
