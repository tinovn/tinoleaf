use std::future::Future;
use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::Value;

use super::{
    ActionField, ErasedOptionsProvider, FieldBase, FormField, OptionsContext, Untyped, field_options,
    keep_on_create_another_option,
};
use crate::column::Relation;
use crate::schema::{Choice, FieldKind};

/// A field choosing one value: fixed `options(..)`, server-computed `options_using(..)`, or a related record,
/// `Select::make(Product::category_id).relationship(Category::name)`.
#[derive(Clone, Debug)]
pub struct Select<M> {
    base: FieldBase,
    options: Option<Vec<Choice>>,
    relation: Option<Relation>,
    options_provider: Option<ErasedOptionsProvider>,
    depends_on: Vec<String>,
    searchable: bool,
    model: PhantomData<fn() -> M>,
}

field_options!(Select);
keep_on_create_another_option!(Select);

impl<M: Model> Select<M> {
    /// Takes the model column the chosen value is stored in.
    pub fn make<T>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            options: None,
            relation: None,
            options_provider: None,
            depends_on: Vec::new(),
            searchable: false,
            model: PhantomData,
        }
    }
}

impl Select<Untyped> {
    /// An untyped select field for a custom action dialog or repeater item: `Select::make_untyped("carrier")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            options: None,
            relation: None,
            options_provider: None,
            depends_on: Vec::new(),
            searchable: false,
            model: PhantomData,
        }
    }
}

impl<M> Select<M> {
    /// Fixed choices as `(value, label)` pairs; replaces an earlier `relationship(..)`.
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
        self
    }

    /// Choices are the records of the related model, shown by `title`:
    /// `.relationship(Category::name)`. Replaces earlier `options(..)`; the related model needs a resource
    /// in the panel.
    #[must_use]
    pub fn relationship<R: Model, V>(mut self, title: Column<R, V>) -> Self {
        self.relation = Some(Relation::new(self.base.column, title));
        self.options = None;
        self
    }

    /// Computes choices dynamically on the server via `POST {path}/_options/{resource}/{field_path}`
    /// and re-validates submitted values on save. Cannot be combined with `.options(..)` or `.relationship(..)`.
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

    /// Adds a search box to the list of choices.
    #[must_use]
    pub fn searchable(mut self) -> Self {
        self.searchable = true;
        self
    }

    /// Value chosen at first on the create form.
    #[must_use]
    pub fn default(mut self, value: impl Into<String>) -> Self {
        self.base.default = Some(Value::String(value.into()));
        self
    }
}

impl<M> From<Select<M>> for FormField<M> {
    fn from(field: Select<M>) -> Self {
        let options_from_server = field.options_provider.is_some();
        let kind = FieldKind::Select {
            options: field.options,
            searchable: field.searchable,
            options_from_server,
            depends_on: field.depends_on,
        };
        let mut spec = field.base.spec(kind, field.relation);
        spec.options_provider = field.options_provider;
        FormField::new(spec)
    }
}

impl<M> From<Select<M>> for ActionField {
    fn from(field: Select<M>) -> Self {
        FormField::from(field).into()
    }
}
