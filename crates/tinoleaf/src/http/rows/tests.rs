//! Unit tests of `page_size` (written in task tl-p04-normalize).

use super::page_size;

const ALLOWED: [u64; 4] = [10, 25, 50, 100];
const OTHER: [Option<u64>; 9] = [
    Some(0),
    Some(1),
    Some(24),
    Some(26),
    Some(99),
    Some(101),
    Some(1000),
    Some(u64::MAX),
    None,
];
const TABLE_SIZES: [Option<u32>; 5] = [None, Some(10), Some(25), Some(50), Some(100)];

#[test]
fn allowed_sizes_are_kept_whatever_the_table_size() {
    for size in ALLOWED {
        for table in TABLE_SIZES {
            assert_eq!(page_size(Some(size), table), size, "per_page {size}, table {table:?}");
        }
    }
}

#[test]
fn other_sizes_use_the_table_size() {
    for requested in OTHER {
        assert_eq!(page_size(requested, Some(50)), 50, "per_page {requested:?}");
        assert_eq!(page_size(requested, Some(10)), 10, "per_page {requested:?}");
    }
}

#[test]
fn other_sizes_use_25_when_the_table_has_no_size() {
    for requested in OTHER {
        assert_eq!(page_size(requested, None), 25, "per_page {requested:?}");
    }
}
