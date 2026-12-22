use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ActionField, FieldBase, FormField, Untyped, field_options, keep_on_create_another_option};
use crate::schema::FieldKind;
use crate::value::{StringListValue, serialize_string_list};

/// A free-text tag list with optional chip suggestions (`TagsInput::make(Product::options)`).
#[derive(Clone, Debug)]
pub struct TagsInput<M> {
    base: FieldBase,
    suggestions: Vec<String>,
    max_items: Option<u16>,
    max_tag_length: Option<u32>,
    model: PhantomData<fn() -> M>,
}

field_options!(TagsInput);
keep_on_create_another_option!(TagsInput);

impl<M: Model> TagsInput<M> {
    /// Takes a JSON string-list column (`Vec<String>`, `Option<Vec<String>>`, or `Json<Vec<String>>`).
    pub fn make<T: StringListValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            suggestions: Vec::new(),
            max_items: None,
            max_tag_length: None,
            model: PhantomData,
        }
    }
}

impl TagsInput<Untyped> {
    /// An untyped tag list for a repeater item or custom action dialog:
    /// `TagsInput::make_untyped("keywords")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            suggestions: Vec::new(),
            max_items: None,
            max_tag_length: None,
            model: PhantomData,
        }
    }
}

impl<M> TagsInput<M> {
    /// Suggested tags shown as clickable chips above or beside the input.
    #[must_use]
    pub fn suggestions<I, S>(mut self, suggestions: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        self.suggestions = suggestions.into_iter().map(Into::into).collect();
        self
    }

    /// Maximum number of tags (`1..=100`); keep it equal to the input type's rule.
    #[must_use]
    pub fn max_items(mut self, max_items: u16) -> Self {
        self.max_items = Some(max_items);
        self
    }

    /// Maximum length of each tag in Unicode characters (`>= 1`); keep it equal to the input type's rule.
    #[must_use]
    pub fn max_tag_length(mut self, max_tag_length: u32) -> Self {
        self.max_tag_length = Some(max_tag_length);
        self
    }

    /// Tags pre-selected on the create form.
    #[must_use]
    pub fn default<I, S>(mut self, values: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        let items: Vec<String> = values.into_iter().map(Into::into).collect();
        self.base.default = Some(serialize_string_list(&items));
        self
    }
}

impl<M> From<TagsInput<M>> for FormField<M> {
    fn from(field: TagsInput<M>) -> Self {
        let kind = FieldKind::Tags {
            suggestions: field.suggestions,
            max_items: field.max_items,
            max_tag_length: field.max_tag_length,
        };
        FormField::new(field.base.spec(kind, None))
    }
}

impl<M> From<TagsInput<M>> for ActionField {
    fn from(field: TagsInput<M>) -> Self {
        FormField::from(field).into()
    }
}
