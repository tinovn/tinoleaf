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
/// request.
pub(super) fn folded_column(table: &str, column: &str) -> Expr {
    let safe = |name: &str| name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_');
    assert!(
        safe(table) && safe(column),
        "a searched column is a model column, not `{table}.{column}`"
    );
    let mut sql = format!("lower(\"{table}\".\"{column}\")");
    for mark in MARKS {
        sql = format!("replace({sql}, '{mark}', '')");
    }
    for (plain, marked) in FOLD {
        for letter in marked.chars() {
            sql = format!("replace({sql}, '{letter}', '{plain}')");
        }
    }
    Expr::from(laravel::db::raw!(AssertSqlSafe(sql)))
}
