use laravel::db::{AssertSqlSafe, Expr};

use super::normalize::FOLD;

/// `lower("column")` wrapped in one `replace()` per marked letter of `FOLD`, so the column folds like the
/// search text, for SQLite. SQLite's `lower()` changes only ASCII letters, which is why upper-case
/// marked letters are in the table. It reads every row (no index), which suits the small tables of an
/// admin panel in 0.1.0.
///
/// `column` is a model column name from a typed column, never text from a request.
pub(super) fn folded_column(column: &str) -> Expr {
    debug_assert!(
        column.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_'),
        "column name `{column}`"
    );
    let mut sql = format!("lower(\"{column}\")");
    for (plain, marked) in FOLD {
        for letter in marked.chars() {
            sql = format!("replace({sql}, '{letter}', '{plain}')");
        }
    }
    Expr::from(laravel::db::raw!(AssertSqlSafe(sql)))
}
