/// Vietnamese letters with marks, upper and lower case, by the plain letter they fold to: 132 letters,
/// plus `đ` and `Đ`. `sql.rs` folds columns with the same table, so both sides agree.
pub(super) const FOLD: &[(char, &str)] = &[
    ('a', "àáạảãâầấậẩẫăằắặẳẵÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴ"),
    ('e', "èéẹẻẽêềếệểễÈÉẸẺẼÊỀẾỆỂỄ"),
    ('i', "ìíịỉĩÌÍỊỈĨ"),
    ('o', "òóọỏõôồốộổỗơờớợởỡÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠ"),
    ('u', "ùúụủũưừứựửữÙÚỤỦŨƯỪỨỰỬỮ"),
    ('y', "ỳýỵỷỹỲÝỴỶỸ"),
    ('d', "đĐ"),
];

/// The combining marks of Vietnamese, for text stored decomposed (NFD): grave, acute, circumflex,
/// tilde, breve, hook above, horn, dot below (`U+0300`..`U+0323`).
pub(super) const MARKS: [char; 8] = [
    '\u{0300}', '\u{0301}', '\u{0302}', '\u{0303}', '\u{0306}', '\u{0309}', '\u{031B}', '\u{0323}',
];

/// `(from, to)` arguments for PostgreSQL `translate(lower(cast(col as text)), from, to)`, derived from
/// [`FOLD`] and [`MARKS`]: every marked letter maps to its plain ASCII letter, and the trailing
/// combining marks in `from` (past the end of `to`) are deleted by `translate()`.
pub(super) fn translate_tables() -> (String, String) {
    let mut from = String::new();
    let mut to = String::new();
    for &(plain, marked) in FOLD {
        for letter in marked.chars() {
            from.push(letter);
            to.push(plain);
        }
    }
    for mark in MARKS {
        from.push(mark);
    }
    (from, to)
}

/// Folds text for search: Vietnamese marks and `đ` removed, combining marks (text typed in decomposed
/// form) dropped, lower case. `"Bánh KEM Đặc"` → `"banh kem dac"`.
pub(crate) fn fold(text: &str) -> String {
    text.chars()
        .filter(|c| !('\u{0300}'..='\u{036F}').contains(c))
        .map(|c| {
            FOLD.iter()
                .find(|(_, marked)| marked.contains(c))
                .map_or(c, |(plain, _)| *plain)
        })
        .flat_map(char::to_lowercase)
        .collect()
}

#[cfg(test)]
mod tests;
