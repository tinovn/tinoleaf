//! The name of a record: page titles, breadcrumbs, delete dialogs, row labels, and global search all use this one.

use std::collections::{BTreeSet, HashMap};

use laravel::model::Model;
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde_json::{Map, Value};

use super::support::{fields_and_key, related_titles, text};
use crate::column::{ColumnSpec, Relation};
use crate::filter::month::parse_month;
use crate::panel::Panel;
use crate::record_title::TitlePart;
use crate::resource::Resource;
use crate::schema::{ColumnKind, Locale, Row};
use crate::table::{Table, TableSpec};

type Titles<'a> = HashMap<(&'static str, &'static str), HashMap<String, Value>>;

/// The names of `models`, in their order. Titles of related records load in one query per link, within what the user
/// may see.
pub(crate) async fn record_titles<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    models: &[R::Model],
) -> laravel::Result<Vec<String>> {
    let table = R::table(Table::new()).into_spec();
    let parts = R::record_title().parts;
    let mut records = Vec::with_capacity(models.len());
    for model in models {
        records.push(fields_and_key(model, <R::Model as Model>::META.key.name())?);
    }
    let links: Vec<&Relation> = match parts.is_empty() {
        true => table
            .columns
            .iter()
            .filter_map(|column| column.relation.as_ref())
            .collect(),
        false => parts.iter().filter_map(TitlePart::relation).collect(),
    };
    let mut titles = Titles::new();
    for link in links {
        if titles.contains_key(&(link.foreign_key, link.title)) {
            continue;
        }
        let keys: BTreeSet<String> = records
            .iter()
            .filter_map(|(fields, _)| fields.get(link.foreign_key))
            .filter(|key| !key.is_null())
            .map(text)
            .collect();
        let found = related_titles(panel, user, link, keys.into_iter().collect()).await?;
        titles.insert((link.foreign_key, link.title), found);
    }
    let names = Names {
        locale: panel.locale,
        timezone: &panel.timezone,
        table: &table,
        titles: &titles,
    };
    Ok(records
        .iter()
        .map(|(fields, key)| {
            let declared: Vec<String> = parts.iter().filter_map(|part| names.part(part, fields)).collect();
            let name = match declared.is_empty() {
                true => table.columns.iter().find_map(|column| names.column(column, fields)),
                false => Some(declared.join(", ")),
            };
            // A name that opens with its month starts as a sentence does.
            let name = name.map(|name| match name.starts_with("tháng ") {
                true => capitalized(&name),
                false => name,
            });
            name.unwrap_or_else(|| match is_machine_code(key) {
                true => capitalized(R::label()),
                false => format!("{} {key}", R::label()),
            })
        })
        .collect())
}

/// Whether the browser names `rows` well by itself: the first column is text it shows as it is, in every row.
pub(crate) fn browser_names_rows<R: Resource>(table: &TableSpec, rows: &[Row]) -> bool {
    let first = table
        .columns
        .iter()
        .find(|column| !matches!(column.schema.kind, ColumnKind::Image { .. }));
    let Some(first) = first.filter(|column| {
        column.relation.is_none()
            && column.mask.is_none()
            && matches!(column.schema.kind, ColumnKind::Text { month: false, .. })
    }) else {
        return false;
    };
    let readable = |value: Option<&Value>| {
        value.is_some_and(|value| !value.is_null() && !text(value).trim().is_empty() && !is_machine_code(&text(value)))
    };
    R::record_title().parts.is_empty() && rows.iter().all(|row| readable(row.values.get(&first.schema.name)))
}

struct Names<'a> {
    locale: Locale,
    timezone: &'a str,
    table: &'a TableSpec,
    titles: &'a Titles<'a>,
}

impl Names<'_> {
    fn part(&self, part: &TitlePart, fields: &Map<String, Value>) -> Option<String> {
        match part {
            TitlePart::Column(source) => self.source(source, fields),
            TitlePart::Related(link) => self.related(link, fields),
        }
    }

    /// The value of a table column when a person can read it as a name: text, a date, a label, or a related title. A
    /// masked value names no one.
    fn column(&self, column: &ColumnSpec, fields: &Map<String, Value>) -> Option<String> {
        if let Some(link) = &column.relation {
            return self.related(link, fields);
        }
        if column.mask.is_some() {
            return None;
        }
        match column.schema.kind {
            ColumnKind::Text { .. } | ColumnKind::Date { .. } | ColumnKind::Badge { .. } => {
                self.source(column.source, fields)
            }
            _ => None,
        }
    }

    fn related(&self, link: &Relation, fields: &Map<String, Value>) -> Option<String> {
        let key = text(fields.get(link.foreign_key)?);
        self.readable(self.titles.get(&(link.foreign_key, link.title))?.get(&key)?)
    }

    /// A field as the table shows it: masked, or with the label of its badge.
    fn source(&self, source: &str, fields: &Map<String, Value>) -> Option<String> {
        let value = fields.get(source)?;
        let mut columns = self
            .table
            .columns
            .iter()
            .filter(|column| column.relation.is_none() && column.source == source);
        if let Some((mode, raw)) = columns.clone().find_map(|column| Some((column.mask?, value.as_str()?))) {
            return self.readable(&Value::String(mode.apply(raw)));
        }
        let label = columns.find_map(|column| match &column.schema.kind {
            ColumnKind::Text { month: true, .. } => value.as_str().and_then(|raw| self.month(raw)),
            ColumnKind::Badge { options, .. } => {
                let raw = text(value);
                options
                    .iter()
                    .find(|option| option.value == raw)
                    .map(|option| option.label.clone())
            }
            _ => None,
        });
        label.or_else(|| self.readable(value))
    }

    fn readable(&self, value: &Value) -> Option<String> {
        if value.is_null() {
            return None;
        }
        let raw = text(value);
        let raw = raw.trim();
        if raw.is_empty() || is_machine_code(raw) {
            return None;
        }
        Some(self.date(raw).unwrap_or_else(|| raw.to_owned()))
    }

    /// `2026-11` of a month column, in words that stand well inside a name.
    fn month(&self, raw: &str) -> Option<String> {
        let (year, month) = parse_month(raw)?;
        Some(match self.locale {
            Locale::Vi => format!("tháng {month}/{year}"),
            Locale::En => Date::new(year.parse().ok()?, i8::try_from(month).ok()?, 1)
                .ok()?
                .strftime("%B %Y")
                .to_string(),
        })
    }

    /// `2026-12-21` and moments as a date in the panel's language and time zone.
    fn date(&self, raw: &str) -> Option<String> {
        let date = match raw.len() {
            10 => raw.parse::<Date>().ok()?,
            _ if raw.as_bytes().get(10) == Some(&b'T') => {
                raw.parse::<Timestamp>().ok()?.in_tz(self.timezone).ok()?.date()
            }
            _ => return None,
        };
        Some(match self.locale {
            Locale::Vi => date.strftime("%d/%m/%Y").to_string(),
            Locale::En => date.strftime("%-d %b %Y").to_string(),
        })
    }
}

/// A UUID or a ULID: an identifier no one reads as a name.
fn is_machine_code(raw: &str) -> bool {
    let hex_groups = || {
        let groups: Vec<&str> = raw.split('-').collect();
        groups.iter().map(|group| group.len()).eq([8, 4, 4, 4, 12])
            && groups.iter().all(|group| group.bytes().all(|b| b.is_ascii_hexdigit()))
    };
    let ulid = || {
        raw.len() == 26
            && raw.starts_with(|c: char| ('0'..='7').contains(&c))
            && raw
                .bytes()
                .all(|b| b.is_ascii_digit() || (b.is_ascii_alphabetic() && !b"ilouILOU".contains(&b)))
    };
    hex_groups() || ulid()
}

fn capitalized(label: &str) -> String {
    let mut chars = label.chars();
    chars
        .next()
        .map(|first| first.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::{capitalized, is_machine_code};

    #[test]
    fn identifiers_are_no_names() {
        assert!(is_machine_code("cca022ea-6f0b-4a55-9d43-0d2f7c1be901"));
        assert!(is_machine_code("01JFY7Z9X4M2N8Q6R3T5V7W9YB"));
        for name in [
            "DH-1042",
            "12",
            "cca022ea",
            "Trương Vĩnh Thoại",
            "2026-12-21",
            "BANH-KEM-DAU-TAY-HAI-TANG-20CM",
        ] {
            assert!(!is_machine_code(name), "{name}");
        }
        assert_eq!(capitalized("đơn hàng"), "Đơn hàng");
    }
}
