use laravel::db::{AssertSqlSafe, Driver, Expr};

use super::normalize::{FOLD, MARKS, translate_tables};

/// Quotes `table.column` using the identifier quotes of `driver`.
fn quote_column(driver: Driver, table: &str, column: &str) -> String {
    match driver {
        Driver::MySql | Driver::MariaDb => format!("`{table}`.`{column}`"),
        Driver::Postgres | Driver::Sqlite => format!("\"{table}\".\"{column}\""),
    }
}

/// Builds the SQL expression that folds `table.column` the same way [`super::fold`] folds search text:
/// - SQLite: `lower("table"."column")` wrapped in `replace()` over `MARKS` and `FOLD`.
/// - PostgreSQL: a single `translate(lower(cast("table"."column" as text)), '<from>', '<to>')`.
/// - MySQL / MariaDB: `lower(cast(\`table\`.\`column\` as char))` wrapped in `replace()` over `MARKS`
///   and `FOLD`.
///
/// `table` and `column` come from model metadata and typed columns, never from a request. Any name
/// that is not a plain identifier is refused.
pub(super) fn folded_column_sql(driver: Driver, table: &str, column: &str) -> laravel::Result<String> {
    if !(plain_identifier(table) && plain_identifier(column)) {
        return Err(laravel::abort_with(
            500,
            format!("Tinoleaf search: `{table}.{column}` is not a plain table and column name."),
        ));
    }
    let quoted = quote_column(driver, table, column);
    match driver {
        Driver::Postgres => {
            let (from, to) = translate_tables();
            Ok(format!("translate(lower(cast({quoted} as text)), '{from}', '{to}')"))
        }
        Driver::Sqlite => Ok(nested_replace(format!("lower({quoted})"))),
        Driver::MySql | Driver::MariaDb => Ok(nested_replace(format!("lower(cast({quoted} as char))"))),
    }
}

/// Wraps `base` in `replace()` calls removing every combining mark in `MARKS` and mapping every marked
/// letter in `FOLD` to its plain ASCII letter.
fn nested_replace(mut sql: String) -> String {
    for mark in MARKS {
        sql = format!("replace({sql}, '{mark}', '')");
    }
    for (plain, marked) in FOLD {
        for letter in marked.chars() {
            sql = format!("replace({sql}, '{letter}', '{plain}')");
        }
    }
    sql
}

/// Returns [`folded_column_sql`] as a query-builder [`Expr`].
pub(super) fn folded_column(driver: Driver, table: &str, column: &str) -> laravel::Result<Expr> {
    let sql = folded_column_sql(driver, table, column)?;
    Ok(Expr::from(laravel::db::raw!(AssertSqlSafe(sql))))
}

/// On PostgreSQL, `"table"."column" desc nulls last, "table"."key"`, to be ordered descending: the query builder has
/// no `nulls last` of its own. `None` where NULL already comes last in descending order.
pub(crate) fn desc_nulls_last(driver: Driver, table: &str, column: &str, key: &str) -> Option<Expr> {
    if driver != Driver::Postgres || ![table, column, key].into_iter().all(plain_identifier) {
        return None;
    }
    let (column, key) = (quote_column(driver, table, column), quote_column(driver, table, key));
    let sql = format!("{column} desc nulls last, {key}");
    Some(Expr::from(laravel::db::raw!(AssertSqlSafe(sql))))
}

/// ASCII letters, digits and `_`: safe to quote into SQL as is.
pub(crate) fn plain_identifier(name: &str) -> bool {
    !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

#[cfg(test)]
mod tests {
    use laravel::db::Driver;

    use super::{desc_nulls_last, folded_column_sql, plain_identifier};
    use crate::search::normalize::{FOLD, MARKS, fold, translate_tables};

    #[test]
    fn postgres_uses_single_translate_over_cast_to_text() {
        let sql = folded_column_sql(Driver::Postgres, "products", "name").unwrap();
        let (from, to) = translate_tables();
        assert_eq!(
            sql,
            format!("translate(lower(cast(\"products\".\"name\" as text)), '{from}', '{to}')")
        );
        assert!(!sql.contains("replace("));
    }

    #[test]
    fn sqlite_keeps_nested_replace_over_lower() {
        let sql = folded_column_sql(Driver::Sqlite, "products", "name").unwrap();
        assert!(sql.contains("lower(\"products\".\"name\")"), "{sql}");
        assert!(sql.starts_with("replace("), "{sql}");
    }

    #[test]
    fn mysql_and_mariadb_use_backticks_and_cast_as_char() {
        for driver in [Driver::MySql, Driver::MariaDb] {
            let sql = folded_column_sql(driver, "products", "name").unwrap();
            assert!(sql.contains("lower(cast(`products`.`name` as char))"), "{sql}");
            assert!(!sql.contains("\"products\""), "{sql}");
            assert!(sql.starts_with("replace("), "{sql}");
        }
    }

    #[test]
    fn only_postgres_is_told_where_null_goes() {
        let order = |driver| desc_nulls_last(driver, "orders", "due_on", "id");
        let sql = format!("{:?}", order(Driver::Postgres).unwrap());
        assert!(sql.contains("desc nulls last"), "{sql}");
        for driver in [Driver::Sqlite, Driver::MySql, Driver::MariaDb] {
            assert!(order(driver).is_none());
        }
        assert!(desc_nulls_last(Driver::Postgres, "orders", "due_on\" desc --", "id").is_none());
    }

    #[test]
    fn non_plain_identifiers_are_refused_on_every_dialect() {
        for driver in [Driver::Sqlite, Driver::Postgres, Driver::MySql, Driver::MariaDb] {
            assert!(folded_column_sql(driver, "products", "name\" or 1=1 --").is_err());
            assert!(folded_column_sql(driver, "products` or 1=1 --", "name").is_err());
            assert!(folded_column_sql(driver, "", "name").is_err());
        }
        assert!(plain_identifier("products"));
        assert!(!plain_identifier("products.name"));
    }

    #[test]
    fn translate_tables_match_fold_for_every_vietnamese_letter_and_mark() {
        let (from, to) = translate_tables();
        let from_chars: Vec<char> = from.chars().collect();
        let to_chars: Vec<char> = to.chars().collect();

        assert_eq!(to_chars.len(), 134);
        assert_eq!(from_chars.len(), 134 + MARKS.len());
        assert!(!from.contains(['\'', '\\']));
        assert!(!to.contains(['\'', '\\']));

        let simulate_pg = |input: &str| -> String {
            input
                .to_lowercase()
                .chars()
                .filter_map(|c| match from_chars.iter().position(|&f| f == c) {
                    Some(i) => to_chars.get(i).copied(),
                    None => Some(c),
                })
                .collect()
        };

        for &(plain, marked) in FOLD {
            for letter in marked.chars() {
                let s = letter.to_string();
                assert_eq!(simulate_pg(&s), plain.to_string(), "`{letter}`");
                assert_eq!(simulate_pg(&s), fold(&s), "`{letter}`");
            }
        }
        for mark in MARKS {
            let decomposed = format!("a{mark}b");
            assert_eq!(
                simulate_pg(&decomposed),
                fold(&decomposed),
                "mark U+{:04X}",
                mark as u32
            );
        }
        for sample in [
            "Bánh mì Đắk Lắk",
            "Sữa đặc Ông Thọ",
            "Ba\u{0301}nh mi\u{0300}",
            "Đo\u{0302}\u{0300}",
            "Tie\u{0302}\u{0301}ng Vie\u{0323}\u{0302}t",
            "100%",
            "SKU_01",
            "a\\b",
        ] {
            assert_eq!(simulate_pg(sample), fold(sample), "sample `{sample}`");
        }
    }
}
