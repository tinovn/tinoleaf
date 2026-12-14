//! Unit tests of `fold` and the `FOLD` table (written in task tl-p04-normalize).

use std::collections::HashSet;

use super::{FOLD, fold};

// Every Vietnamese letter with marks, written out here rather than read from `FOLD`, so a letter missing
// from the table fails a test. One array per plain letter: lower case, then upper case.
#[rustfmt::skip]
const A: [char; 34] = [
    'à', 'á', 'ạ', 'ả', 'ã', 'â', 'ầ', 'ấ', 'ậ', 'ẩ', 'ẫ', 'ă', 'ằ', 'ắ', 'ặ', 'ẳ', 'ẵ',
    'À', 'Á', 'Ạ', 'Ả', 'Ã', 'Â', 'Ầ', 'Ấ', 'Ậ', 'Ẩ', 'Ẫ', 'Ă', 'Ằ', 'Ắ', 'Ặ', 'Ẳ', 'Ẵ',
];
#[rustfmt::skip]
const E: [char; 22] = [
    'è', 'é', 'ẹ', 'ẻ', 'ẽ', 'ê', 'ề', 'ế', 'ệ', 'ể', 'ễ',
    'È', 'É', 'Ẹ', 'Ẻ', 'Ẽ', 'Ê', 'Ề', 'Ế', 'Ệ', 'Ể', 'Ễ',
];
#[rustfmt::skip]
const I: [char; 10] = [
    'ì', 'í', 'ị', 'ỉ', 'ĩ',
    'Ì', 'Í', 'Ị', 'Ỉ', 'Ĩ',
];
#[rustfmt::skip]
const O: [char; 34] = [
    'ò', 'ó', 'ọ', 'ỏ', 'õ', 'ô', 'ồ', 'ố', 'ộ', 'ổ', 'ỗ', 'ơ', 'ờ', 'ớ', 'ợ', 'ở', 'ỡ',
    'Ò', 'Ó', 'Ọ', 'Ỏ', 'Õ', 'Ô', 'Ồ', 'Ố', 'Ộ', 'Ổ', 'Ỗ', 'Ơ', 'Ờ', 'Ớ', 'Ợ', 'Ở', 'Ỡ',
];
#[rustfmt::skip]
const U: [char; 22] = [
    'ù', 'ú', 'ụ', 'ủ', 'ũ', 'ư', 'ừ', 'ứ', 'ự', 'ử', 'ữ',
    'Ù', 'Ú', 'Ụ', 'Ủ', 'Ũ', 'Ư', 'Ừ', 'Ứ', 'Ự', 'Ử', 'Ữ',
];
#[rustfmt::skip]
const Y: [char; 10] = [
    'ỳ', 'ý', 'ỵ', 'ỷ', 'ỹ',
    'Ỳ', 'Ý', 'Ỵ', 'Ỷ', 'Ỹ',
];
#[rustfmt::skip]
const D: [char; 2] = ['đ', 'Đ'];

const MARKED: [(char, &[char]); 7] = [
    ('a', &A),
    ('e', &E),
    ('i', &I),
    ('o', &O),
    ('u', &U),
    ('y', &Y),
    ('d', &D),
];

#[test]
fn table_has_134_distinct_non_ascii_letters() {
    let letters: Vec<char> = FOLD.iter().flat_map(|(_, marked)| marked.chars()).collect();
    assert_eq!(letters.len(), 134);
    let distinct: HashSet<char> = letters.iter().copied().collect();
    assert_eq!(distinct.len(), letters.len(), "a letter is in the table twice");
    assert!(
        letters.iter().all(|letter| !letter.is_ascii()),
        "an ASCII letter is in the table"
    );
}

#[test]
fn every_marked_letter_folds_to_its_plain_lower_case_letter() {
    let count: usize = MARKED.iter().map(|(_, letters)| letters.len()).sum();
    assert_eq!(count, 134);
    for (plain, letters) in MARKED {
        for letter in letters {
            assert_eq!(fold(&letter.to_string()), plain.to_string(), "`{letter}`");
        }
    }
}

#[test]
fn upper_case_ascii_is_lowered_and_digits_spaces_punctuation_are_kept() {
    assert_eq!(fold("Bánh KEM Đặc biệt 20cm!"), "banh kem dac biet 20cm!");
    assert_eq!(fold("ĐỒ UỐNG"), "do uong");
    assert_eq!(fold("ABCDEFGHIJKLMNOPQRSTUVWXYZ"), "abcdefghijklmnopqrstuvwxyz");
    assert_eq!(
        fold("0123456789 .,;:!?'\"-+*/=()[]{}<>@#$&|~^`"),
        "0123456789 .,;:!?'\"-+*/=()[]{}<>@#$&|~^`"
    );
}

#[test]
fn decomposed_text_folds_like_composed_text() {
    assert_eq!(fold("Ba\u{0301}nh"), fold("Bánh"));
    assert_eq!(fold("Ba\u{0301}nh"), "banh");
    assert_eq!(fold("Đo\u{0302}\u{0300}"), fold("Đồ"));
    assert_eq!(fold("Đo\u{0302}\u{0300}"), "do");
    assert_eq!(fold("Tie\u{0302}\u{0301}ng Vie\u{0323}\u{0302}t"), fold("Tiếng Việt"));
    assert_eq!(fold("U\u{031B}\u{0301}NG Đa\u{0306}\u{0323}c"), fold("ỨNG Đặc"));
}

#[test]
fn every_combining_mark_is_dropped_and_its_neighbours_are_kept() {
    let marks: String = ('\u{0300}'..='\u{036F}').collect();
    assert_eq!(fold(&format!("a{marks}b")), "ab");
    assert_eq!(fold("\u{02FF}\u{0371}"), "\u{02FF}\u{0371}");
}

#[test]
fn empty_text_stays_empty_and_whitespace_is_not_trimmed() {
    assert_eq!(fold(""), "");
    assert_eq!(fold(" "), " ");
    assert_eq!(fold("  Bánh \t KEM\n"), "  banh \t kem\n");
}

#[test]
fn like_wildcards_and_backslash_are_kept() {
    assert_eq!(fold("100%_a\\b"), "100%_a\\b");
    assert_eq!(fold("%Đ_\\"), "%d_\\");
}

#[test]
fn letters_of_other_languages_are_only_lowered() {
    assert_eq!(fold("Ñ"), "ñ");
    assert_eq!(fold("Straße"), "straße");
}
