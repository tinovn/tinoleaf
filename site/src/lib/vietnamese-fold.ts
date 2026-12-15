// Accent-insensitive Vietnamese text normalization matching crates/tinoleaf/src/search and go/fold.
// Folds Unicode combining marks (U+0300..U+036F), đ/Đ -> d, and lowercases for client/build docs search.

export function foldVietnamese(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}
