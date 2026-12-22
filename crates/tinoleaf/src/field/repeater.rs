use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::Value;

use super::{FieldBase, FieldSpec, FormField, Untyped, When, keep_on_create_another_option};
use crate::schema::{FieldKind, FieldSpan, RepeaterField, RepeaterItem};
use crate::value::RepeaterValue;

/// A repeatable list of structured sub-fields stored in a JSON column:
/// `Repeater::make(Product::option_groups).field(TextInput::make_untyped("name").required())`.
///
/// Supports up to two nesting levels (`Repeater::make_untyped("values")` inside a top-level
/// repeater), server-owned `item_key` and `lock_field`, conditional sub-field locking/visibility,
/// and drag-and-drop reordering (`reorderable` defaults to `true`).
#[derive(Clone, Debug)]
pub struct Repeater<M> {
    base: FieldBase,
    fields: Vec<FieldSpec>,
    add_label: Option<String>,
    item_key: Option<String>,
    item_label: Option<String>,
    lock_field: Option<String>,
    reorderable: bool,
    collapsible: bool,
    cloneable: bool,
    min_items: Option<u16>,
    max_items: Option<u16>,
    columns: Option<u8>,
    model: PhantomData<fn() -> M>,
}

keep_on_create_another_option!(Repeater);

impl<M: Model> Repeater<M> {
    /// Takes a JSON column (`serde_json::Value`, `laravel::db::Json<T>`, or their `Option`s).
    /// Plain `String` columns are rejected at compile time.
    pub fn make<T: RepeaterValue>(column: Column<M, T>) -> Self {
        Self::new(column.name())
    }
}

impl Repeater<Untyped> {
    /// An untyped nested repeater inside a parent `Repeater`: `Repeater::make_untyped("values")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self::new(name)
    }
}

impl<M> Repeater<M> {
    fn new(column: &'static str) -> Self {
        Self {
            base: FieldBase::new(column),
            fields: Vec::new(),
            add_label: None,
            item_key: None,
            item_label: None,
            lock_field: None,
            reorderable: true,
            collapsible: false,
            cloneable: false,
            min_items: None,
            max_items: None,
            columns: None,
            model: PhantomData,
        }
    }

    /// Label above the repeater. Default: from the column name (`option_groups` → `Option groups`).
    #[must_use]
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.base.label = Some(label.into());
        self
    }

    /// Requires at least one item on save.
    #[must_use]
    pub fn required(mut self) -> Self {
        self.base.required = true;
        self
    }

    /// Shown but not editable.
    #[must_use]
    pub fn disabled(mut self) -> Self {
        self.base.disabled = true;
        self
    }

    /// Locks this repeater when `condition` holds on another field of the same scope.
    #[must_use]
    pub fn disabled_when(mut self, condition: When<M>) -> Self {
        self.base.disabled_when = Some(Box::new(condition.condition));
        self.base.condition_non_finite = condition.non_finite;
        self
    }

    /// Shows this repeater only when `condition` holds on another field of the same scope.
    #[must_use]
    pub fn visible_when(mut self, condition: When<M>) -> Self {
        self.base.visible_when = Some(Box::new(condition.condition));
        self.base.visible_condition_non_finite = condition.non_finite;
        self
    }

    /// Help text under the repeater.
    #[must_use]
    pub fn hint(mut self, hint: impl Into<String>) -> Self {
        self.base.hint = Some(hint.into());
        self
    }

    /// Takes the whole row of a multi-column form or parent repeater.
    #[must_use]
    pub fn column_span_full(mut self) -> Self {
        self.base.span = Some(FieldSpan::Full);
        self
    }

    /// Spans `columns` columns (`1..=4`) of a multi-column form, section, fieldset, or parent repeater.
    #[must_use]
    pub fn column_span(mut self, columns: u8) -> Self {
        self.base.span = Some(FieldSpan::Columns(columns));
        self
    }

    /// Initial list of items on the create form.
    #[must_use]
    pub fn default(mut self, items: impl IntoIterator<Item = RepeaterItem>) -> Self {
        let values = items.into_iter().map(Value::Object).collect();
        self.base.default = Some(Value::Array(values));
        self
    }

    /// Appends one untyped sub-field (`TextInput::make_untyped(..)`, `Select::make_untyped(..)`,
    /// `Repeater::make_untyped(..)`, …) to each item.
    #[must_use]
    pub fn field(mut self, field: impl Into<FormField<Untyped>>) -> Self {
        self.fields.push(field.into().spec);
        self
    }

    /// Label of the button that appends a new item.
    #[must_use]
    pub fn add_label(mut self, label: impl Into<String>) -> Self {
        self.add_label = Some(label.into());
        self
    }

    /// Server-owned string key matching existing items on update (new items have no key until set by the app).
    #[must_use]
    pub fn item_key(mut self, key: impl Into<String>) -> Self {
        self.item_key = Some(key.into());
        self
    }

    /// Sub-field name shown as each item's heading (must name a declared non-repeater sub-field).
    #[must_use]
    pub fn item_label(mut self, label_field: impl Into<String>) -> Self {
        self.item_label = Some(label_field.into());
        self
    }

    /// Server-owned boolean flag marking locked items (client values are ignored; locked items cannot be removed).
    #[must_use]
    pub fn lock_field(mut self, field: impl Into<String>) -> Self {
        self.lock_field = Some(field.into());
        self
    }

    /// Enables or disables drag-and-drop and move-up/move-down reordering (enabled by default).
    #[must_use]
    pub fn reorderable(mut self, reorderable: bool) -> Self {
        self.reorderable = reorderable;
        self
    }

    /// Allows items to be collapsed and expanded.
    #[must_use]
    pub fn collapsible(mut self, collapsible: bool) -> Self {
        self.collapsible = collapsible;
        self
    }

    /// Allows duplicating an item (the clone is created as a new unlocked item without `item_key`).
    #[must_use]
    pub fn cloneable(mut self, cloneable: bool) -> Self {
        self.cloneable = cloneable;
        self
    }

    /// Minimum number of items required on save (`0..=200`).
    #[must_use]
    pub fn min_items(mut self, min_items: u16) -> Self {
        self.min_items = Some(min_items);
        self
    }

    /// Maximum number of items allowed on save (`1..=200`; server defaults to `200` when omitted).
    #[must_use]
    pub fn max_items(mut self, max_items: u16) -> Self {
        self.max_items = Some(max_items);
        self
    }

    /// Grid columns for sub-fields inside each item (`1..=4`, default `1`).
    #[must_use]
    pub fn columns(mut self, columns: u8) -> Self {
        self.columns = Some(columns);
        self
    }
}

impl<M> From<Repeater<M>> for FormField<M> {
    fn from(field: Repeater<M>) -> Self {
        let schema_fields = field.fields.iter().map(|sub| sub.schema.clone()).collect();
        let kind = FieldKind::Repeater(Box::new(RepeaterField {
            fields: schema_fields,
            add_label: field.add_label,
            item_key: field.item_key,
            item_label: field.item_label,
            lock_field: field.lock_field,
            reorderable: field.reorderable,
            collapsible: field.collapsible,
            cloneable: field.cloneable,
            min_items: field.min_items,
            max_items: field.max_items,
            columns: field.columns,
        }));
        let mut spec = field.base.spec(kind, None);
        spec.repeater_fields = field.fields;
        FormField::new(spec)
    }
}
