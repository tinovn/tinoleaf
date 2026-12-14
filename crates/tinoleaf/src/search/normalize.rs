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
mod tests {
    use super::{FOLD, fold};

    #[test]
    fn the_table_has_134_letters() {
        assert_eq!(
            FOLD.iter().map(|(_, marked)| marked.chars().count()).sum::<usize>(),
            134
        );
    }

    #[test]
    fn folds_marks_case_and_decomposed_text() {
        assert_eq!(fold("Bánh KEM Đặc biệt"), "banh kem dac biet");
        assert_eq!(fold("Ba\u{0301}nh"), "banh");
        assert_eq!(fold("100% GG_01"), "100% gg_01");
    }
}
