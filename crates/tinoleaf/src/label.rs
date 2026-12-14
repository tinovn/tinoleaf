/// Default label of a column or field: `category_id` → `Category`, `published_at` → `Published at`.
/// Panels in Vietnamese set their own with `.label(..)`.
pub(crate) fn default_label(column: &str) -> String {
    let spaced = column.strip_suffix("_id").unwrap_or(column).replace('_', " ");
    let mut chars = spaced.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}

/// Row key of a column shown through a relationship: `category_id` + `name` → `category.name`.
pub(crate) fn relation_key(foreign_key: &str, title: &str) -> String {
    format!("{}.{title}", foreign_key.strip_suffix("_id").unwrap_or(foreign_key))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn labels_and_relation_keys() {
        assert_eq!(default_label("category_id"), "Category");
        assert_eq!(default_label("published_at"), "Published at");
        assert_eq!(default_label("id"), "Id");
        assert_eq!(relation_key("category_id", "name"), "category.name");
        assert_eq!(relation_key("owner", "email"), "owner.email");
    }
}
