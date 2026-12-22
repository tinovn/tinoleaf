use std::marker::PhantomData;

use laravel::model::{Column, Model};

use super::{ActionField, FieldBase, FormField, Untyped, field_options, keep_on_create_another_option};
use crate::schema::{ChoiceWithDescription, FieldKind};
use crate::value::{StringListValue, serialize_string_list};

/// A checklist choosing multiple values with optional descriptions and multi-column layout.
#[derive(Clone, Debug)]
pub struct CheckboxList<M> {
    base: FieldBase,
    options: Vec<ChoiceWithDescription>,
    columns: Option<u8>,
    bulk_toggleable: bool,
    min_items: Option<u16>,
    max_items: Option<u16>,
    model: PhantomData<fn() -> M>,
}

field_options!(CheckboxList);
keep_on_create_another_option!(CheckboxList);

impl<M: Model> CheckboxList<M> {
    /// Takes a JSON string-list column (`Vec<String>`, `Option<Vec<String>>`, or `Json<Vec<String>>`).
    pub fn make<T: StringListValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            options: Vec::new(),
            columns: None,
            bulk_toggleable: false,
            min_items: None,
            max_items: None,
            model: PhantomData,
        }
    }
}

impl CheckboxList<Untyped> {
    /// An untyped checklist for a repeater item or custom action dialog:
    /// `CheckboxList::make_untyped("channels").options([("web", "Web")])`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            options: Vec::new(),
            columns: None,
            bulk_toggleable: false,
            min_items: None,
            max_items: None,
            model: PhantomData,
        }
    }
}

impl<M> CheckboxList<M> {
    /// Replaces the choices with `(value, label)` pairs.
    #[must_use]
    pub fn options<I, V, L>(mut self, options: I) -> Self
    where
        I: IntoIterator<Item = (V, L)>,
        V: Into<String>,
        L: Into<String>,
    {
        self.options = options
            .into_iter()
            .map(|(value, label)| ChoiceWithDescription {
                value: value.into(),
                label: label.into(),
                description: None,
                icon: None,
                color: None,
            })
            .collect();
        self
    }

    /// Replaces the choices with `(value, label, description)` triples. An empty description is omitted.
    #[must_use]
    pub fn options_with_description<I, V, L, D>(mut self, options: I) -> Self
    where
        I: IntoIterator<Item = (V, L, D)>,
        V: Into<String>,
        L: Into<String>,
        D: Into<String>,
    {
        self.options = options
            .into_iter()
            .map(|(value, label, description)| {
                let description = description.into();
                ChoiceWithDescription {
                    value: value.into(),
                    label: label.into(),
                    description: (!description.is_empty()).then_some(description),
                    icon: None,
                    color: None,
                }
            })
            .collect();
        self
    }

    /// Appends one choice without a helper description.
    #[must_use]
    pub fn option(mut self, value: impl Into<String>, label: impl Into<String>) -> Self {
        self.options.push(ChoiceWithDescription {
            value: value.into(),
            label: label.into(),
            description: None,
            icon: None,
            color: None,
        });
        self
    }

    /// Appends one choice with a helper description. An empty description is omitted.
    #[must_use]
    pub fn option_with_description(
        mut self,
        value: impl Into<String>,
        label: impl Into<String>,
        description: impl Into<String>,
    ) -> Self {
        let description = description.into();
        self.options.push(ChoiceWithDescription {
            value: value.into(),
            label: label.into(),
            description: (!description.is_empty()).then_some(description),
            icon: None,
            color: None,
        });
        self
    }

    /// Number of columns to lay out the checkboxes (`1`, `2`, or `3`). Default `1`.
    #[must_use]
    pub fn columns(mut self, columns: u8) -> Self {
        self.columns = Some(columns);
        self
    }

    /// Shows a "Select all / Deselect all" toggle above the checklist.
    #[must_use]
    pub fn bulk_toggleable(mut self) -> Self {
        self.bulk_toggleable = true;
        self
    }

    /// Minimum number of checked items (`1..=100`); keep it equal to the input type's rule.
    #[must_use]
    pub fn min_items(mut self, min_items: u16) -> Self {
        self.min_items = Some(min_items);
        self
    }

    /// Maximum number of checked items (`1..=100`); keep it equal to the input type's rule.
    #[must_use]
    pub fn max_items(mut self, max_items: u16) -> Self {
        self.max_items = Some(max_items);
        self
    }

    /// Values checked at first on the create form.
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

impl<M> From<CheckboxList<M>> for FormField<M> {
    fn from(field: CheckboxList<M>) -> Self {
        let kind = FieldKind::CheckboxList {
            options: field.options,
            columns: field.columns,
            bulk_toggleable: field.bulk_toggleable,
            min_items: field.min_items,
            max_items: field.max_items,
        };
        FormField::new(field.base.spec(kind, None))
    }
}

impl<M> From<CheckboxList<M>> for ActionField {
    fn from(field: CheckboxList<M>) -> Self {
        FormField::from(field).into()
    }
}
