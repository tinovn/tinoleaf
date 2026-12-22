use std::future::Future;
use std::marker::PhantomData;

use laravel::model::{Column, IntoKeys, JoinItem, ManyToMany, Model};

use super::{
    ActionField, ErasedOptionsProvider, FieldBase, FieldSpec, FormField, OptionsContext, Untyped, field_options,
    keep_on_create_another_option,
};
use crate::column::Relation;
use crate::join::Join;
use crate::schema::{Choice, FieldKind};
use crate::value::{StringListValue, serialize_string_list};

/// A field choosing multiple values: fixed `options(..)`, server-computed `options_using(..)` on a JSON
/// string-list column, or a `#[belongs_to_many]` relationship
/// (`MultiSelect::belongs_to_many("tag_ids", Product::tags, Tag::name)`).
#[derive(Clone, Debug)]
pub struct MultiSelect<M> {
    base: FieldBase,
    options: Option<Vec<Choice>>,
    relation: Option<Relation>,
    join: Option<Join>,
    options_provider: Option<ErasedOptionsProvider>,
    depends_on: Vec<String>,
    searchable: bool,
    min_items: Option<u16>,
    max_items: Option<u16>,
    model: PhantomData<fn() -> M>,
}

field_options!(MultiSelect);
keep_on_create_another_option!(MultiSelect);

impl<M: Model> MultiSelect<M> {
    /// Takes a JSON string-list column (`Vec<String>`, `Option<Vec<String>>`, or `Json<Vec<String>>`).
    pub fn make<T: StringListValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            options: None,
            relation: None,
            join: None,
            options_provider: None,
            depends_on: Vec::new(),
            searchable: false,
            min_items: None,
            max_items: None,
            model: PhantomData,
        }
    }

    /// Chooses multiple related records through a `#[belongs_to_many]` relation method of `M`,
    /// sent under `name` (such as `"tag_ids"`) and shown by `title` (`Tag::name`). The keys are read from
    /// and saved to the join table, within the related resource's `query(user)`: a save leaves joined
    /// records the user may not see in place.
    pub fn belongs_to_many<R, J, F, V>(name: &'static str, relation: F, title: Column<R, V>) -> Self
    where
        R: Model,
        J: JoinItem<R>,
        F: Fn(&M) -> ManyToMany<M, R, J> + Copy + Send + Sync + 'static,
        Vec<R::Key>: IntoKeys<R, J::Values>,
    {
        Self {
            base: FieldBase::new(name),
            options: None,
            relation: Some(Relation::new(name, title)),
            join: Some(Join::new(relation)),
            options_provider: None,
            depends_on: Vec::new(),
            searchable: false,
            min_items: None,
            max_items: None,
            model: PhantomData,
        }
    }
}

impl MultiSelect<Untyped> {
    /// An untyped multi-select field for a repeater item or custom action dialog:
    /// `MultiSelect::make_untyped("allergens").options([("milk", "Milk")])`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            options: None,
            relation: None,
            join: None,
            options_provider: None,
            depends_on: Vec::new(),
            searchable: false,
            min_items: None,
            max_items: None,
            model: PhantomData,
        }
    }
}

impl<M> MultiSelect<M> {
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
        self.join = None;
        self
    }

    /// Choices are records of the related model, shown by `title`. Replaces earlier `options(..)`.
    #[must_use]
    pub fn relationship<R: Model, V>(mut self, title: Column<R, V>) -> Self {
        self.relation = Some(Relation::new(self.base.column, title));
        self.join = None;
        self.options = None;
        self
    }

    /// Computes choices dynamically on the server via `POST {path}/_options/{resource}/{field_path}`
    /// and re-validates every submitted value on save. Cannot be combined with `.options(..)`,
    /// `.relationship(..)`, or `belongs_to_many`.
    #[must_use]
    pub fn options_using<U, F, Fut>(mut self, loader: F) -> Self
    where
        U: Send + Sync + 'static,
        F: Fn(OptionsContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<Vec<Choice>>> + Send + 'static,
    {
        self.options_provider = Some(ErasedOptionsProvider::new(loader));
        self
    }

    /// Sibling field names in the same scope whose changes cause the renderer to re-fetch choices from
    /// `.options_using(..)`.
    #[must_use]
    pub fn depends_on<I, S>(mut self, fields: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        self.depends_on = fields.into_iter().map(Into::into).collect();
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
        let options_from_server = field.options_provider.is_some();
        let kind = FieldKind::MultiSelect {
            options: field.options,
            searchable: field.searchable,
            min_items: field.min_items,
            max_items: field.max_items,
            options_from_server,
            depends_on: field.depends_on,
        };
        let mut spec: FieldSpec = field.base.spec(kind, field.relation);
        spec.join = field.join;
        spec.options_provider = field.options_provider;
        FormField::new(spec)
    }
}

impl<M> From<MultiSelect<M>> for ActionField {
    fn from(field: MultiSelect<M>) -> Self {
        FormField::from(field).into()
    }
}
