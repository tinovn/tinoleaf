//! Console commands: `tinoleaf:install` and `make:tinoleaf-resource`. They write new files under the
//! app's `base_path` and never overwrite one: for a file that exists, or a line to add to a file the
//! app already has (`src/lib.rs`, `src/app.rs`), they print the code to paste.

mod install;
mod make_resource;
mod model_parser;
mod sensitive_fields;

use std::path::Path;

use laravel::console::{Console, clap};

/// Language of the messages and of the comments in generated code.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, clap::ValueEnum)]
pub(crate) enum Lang {
    #[default]
    Vi,
    En,
}

impl Lang {
    pub(crate) fn pick<'a>(self, vi: &'a str, en: &'a str) -> &'a str {
        match self {
            Lang::Vi => vi,
            Lang::En => en,
        }
    }
}

/// Writes `contents` to `relative` under `base` unless the file exists, then runs `rustfmt` on it when
/// `rustfmt` is installed. A file that exists is left alone and its new contents are printed.
/// Returns whether the file was written.
pub(crate) fn write_new(
    console: &mut Console,
    lang: Lang,
    base: &Path,
    relative: &str,
    contents: &str,
) -> laravel::Result<bool> {
    let path = base.join(relative);
    if path.exists() {
        console.warn(match lang {
            Lang::Vi => format!("{relative} đã có, không ghi đè. Nội dung lệnh định ghi:"),
            Lang::En => format!("{relative} exists and was not overwritten. What the command would write:"),
        });
        console.line(contents);
        return Ok(false);
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&path, contents)?;
    // Templates are already formatted; rustfmt applies the app's own `rustfmt.toml`, if any.
    let _ = std::process::Command::new("rustfmt")
        .args(["--edition", "2024"])
        .arg(&path)
        .output();
    console.success(match lang {
        Lang::Vi => format!("Đã tạo {relative}"),
        Lang::En => format!("Created {relative}"),
    });
    Ok(true)
}

/// Fills `{{name}}` placeholders of a template.
pub(crate) fn fill(template: &str, values: &[(&str, &str)]) -> String {
    let mut text = template.to_owned();
    for (name, value) in values {
        text = text.replace(&format!("{{{{{name}}}}}"), value);
    }
    debug_assert!(!text.contains("{{"), "a placeholder is left in:\n{text}");
    text
}

/// `OrderItem` → `order_item`.
pub(crate) fn snake(name: &str) -> String {
    let mut snake = String::new();
    for (index, letter) in name.chars().enumerate() {
        if letter.is_uppercase() {
            if index > 0 {
                snake.push('_');
            }
            snake.extend(letter.to_lowercase());
        } else {
            snake.push(letter);
        }
    }
    snake
}

/// English plural of a lowercase word: `category` → `categories`, `box` → `boxes`.
pub(crate) fn plural(word: &str) -> String {
    if word.ends_with('y') && !matches!(word.chars().rev().nth(1), Some('a' | 'e' | 'i' | 'o' | 'u')) {
        return format!("{}ies", &word[..word.len() - 1]);
    }
    if ["s", "x", "z", "ch", "sh"].iter().any(|end| word.ends_with(end)) {
        return format!("{word}es");
    }
    format!("{word}s")
}

#[cfg(test)]
mod tests {
    use super::{fill, plural, snake};

    #[test]
    fn names_follow_the_model() {
        assert_eq!(snake("Product"), "product");
        assert_eq!(snake("OrderItem"), "order_item");
        assert_eq!(plural("category"), "categories");
        assert_eq!(plural("day"), "days");
        assert_eq!(plural("box"), "boxes");
        assert_eq!(plural("order_item"), "order_items");
        assert_eq!(fill("a {{x}} b {{x}}", &[("x", "1")]), "a 1 b 1");
    }
}
