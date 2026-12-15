use std::any::TypeId;
use std::marker::PhantomData;

use laravel::model::{Column, ManyToMany, Model};

use super::{FieldBase, FieldSpec, FormField, field_options};
use crate::column::Relation;
use crate::schema::{Choice, FieldKind};
use crate::value::{StringListValue, serialize_string_list};

/// A field choosing multiple values: fixed `options(..)` on a JSON string-list column, or a
/// `#[belongs_to_many]` relationship (`MultiSelect::belongs_to_many("tag_ids", Product::tags, Tag::name)`).
#[derive(Clone, Debug)]
pub struct MultiSelect<M> {
    base: FieldBase,
    options: Option<Vec<Choice>>,
    relation: Option<Relation>,
    many_to_many_method: Option<TypeId>,
    searchable: bool,
    min_items: Option<u16>,
    max_items: Option<u16>,
    model: PhantomData<fn() -> M>,
}

field_options!(MultiSelect);

impl<M: Model> MultiSelect<M> {
    /// Takes a JSON string-list column (`Vec<String>`, `Option<Vec<String>>`, or `Json<Vec<String>>`).
    pub fn make<T: StringListValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            options: None,
            relation: None,
            many_to_many_method: None,
            searchable: false,
            min_items: None,
            max_items: None,
            model: PhantomData,
        }
    }

    /// Chooses multiple related records through a `#[belongs_to_many]` relation method of `M`,
    /// sent under `name` (such as `"tag_ids"`) and shown by `title` (`Tag::name`).
    pub fn belongs_to_many<R, J, F, V>(name: &'static str, _relation: F, title: Column<R, V>) -> Self
    where
        R: Model,
        F: Fn(&M) -> ManyToMany<M, R, J> + Copy + Send + Sync + 'static,
    {
        Self {
            base: FieldBase::new(name),
            options: None,
            relation: Some(Relation::new(name, title)),
            many_to_many_method: Some(TypeId::of::<F>()),
            searchable: false,
            min_items: None,
            max_items: None,
            model: PhantomData,
        }
    }

    /// Fixed choices as `(value, label)` pairs; replaces an earlier relationship.
    #[must_use]
    pub fn options<I, V, L>(mut self, options: I) -> Self
    where
        I: IntoIterator<Item = (V, L)>,
        V: Into<String>,
        L: Into<String>,
    {
        let choices = options.into_iter().map(|(value, label)| Choice {
            value: value.into(),
            label: label.into(),
        });
        self.options = Some(choices.collect());
        self.relation = None;
        self.many_to_many_method = None;
        self
    }

    /// Choices are records of the related model, shown by `title`. Replaces earlier `options(..)`.
    #[must_use]
    pub fn relationship<R: Model, V>(mut self, title: Column<R, V>) -> Self {
        self.relation = Some(Relation::new(self.base.column, title));
        self.many_to_many_method = None;
        self.options = None;
        self
    }

    /// Adds a search box to the dropdown list of choices.
    #[must_use]
    pub fn searchable(mut self) -> Self {
        self.searchable = true;
        self
    }

    /// Minimum number of selected items (`1..=100`); keep it equal to the input type's rule.
    #[must_use]
    pub fn min_items(mut self, min_items: u16) -> Self {
        self.min_items = Some(min_items);
        self
    }

    /// Maximum number of selected items (`1..=100`); keep it equal to the input type's rule.
    #[must_use]
    pub fn max_items(mut self, max_items: u16) -> Self {
        self.max_items = Some(max_items);
        self
    }

    /// Values chosen at first on the create form.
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

impl<M> From<MultiSelect<M>> for FormField<M> {
    fn from(field: MultiSelect<M>) -> Self {
        let kind = FieldKind::MultiSelect {
            options: field.options,
            searchable: field.searchable,
            min_items: field.min_items,
            max_items: field.max_items,
        };
        let mut spec: FieldSpec = field.base.spec(kind, field.relation);
        spec.many_to_many_method = field.many_to_many_method;
        FormField::new(spec)
    }
}
