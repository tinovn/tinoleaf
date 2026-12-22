use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::Value;

use super::{ActionField, FieldBase, FormField, Untyped, field_options, keep_on_create_another_option};
use crate::schema::{ChoiceWithDescription, Color, FieldKind, Icon};

/// A single-choice radio group, rendered as a vertical radio list, `RadioCards` (`.cards()`), or
/// `ChoiceButtons` (`.buttons()`).
#[derive(Clone, Debug)]
pub struct Radio<M> {
    base: FieldBase,
    options: Vec<ChoiceWithDescription>,
    cards: bool,
    buttons: bool,
    model: PhantomData<fn() -> M>,
}

field_options!(Radio);
keep_on_create_another_option!(Radio);

impl<M: Model> Radio<M> {
    /// Takes the model column storing the chosen value (like `Select::make`).
    pub fn make<T>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            options: Vec::new(),
            cards: false,
            buttons: false,
            model: PhantomData,
        }
    }
}

impl Radio<Untyped> {
    /// An untyped radio group for a repeater item or custom action dialog:
    /// `Radio::make_untyped("tier").options([("standard", "Standard")])`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            options: Vec::new(),
            cards: false,
            buttons: false,
            model: PhantomData,
        }
    }
}

impl<M> Radio<M> {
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

    /// Draws the choices as Tino DS `RadioCards`.
    #[must_use]
    pub fn cards(mut self) -> Self {
        self.cards = true;
        self
    }

    /// Draws the choices as compact `ChoiceButtons` (`tino-ui 2.23.0`) with optional icon and semantic color.
    /// Mutually exclusive with `.cards()`; requires 1..=6 options (checked by `Panel::check`).
    #[must_use]
    pub fn buttons(mut self) -> Self {
        self.buttons = true;
        self
    }

    /// Appends one choice with icon and semantic color for `.buttons()`.
    #[must_use]
    pub fn option_button(
        mut self,
        value: impl Into<String>,
        label: impl Into<String>,
        icon: Icon,
        color: Color,
    ) -> Self {
        self.options.push(ChoiceWithDescription {
            value: value.into(),
            label: label.into(),
            description: None,
            icon: Some(icon),
            color: Some(color),
        });
        self
    }

    /// Replaces the choices from full `ChoiceWithDescription` builders.
    #[must_use]
    pub fn choice_options<I>(mut self, options: I) -> Self
    where
        I: IntoIterator<Item = ChoiceWithDescription>,
    {
        self.options = options.into_iter().collect();
        self
    }

    /// Value chosen at first on the create form.
    #[must_use]
    pub fn default(mut self, value: impl Into<String>) -> Self {
        self.base.default = Some(Value::String(value.into()));
        self
    }
}

impl<M> From<Radio<M>> for FormField<M> {
    fn from(field: Radio<M>) -> Self {
        let kind = FieldKind::Radio {
            options: field.options,
            cards: field.cards,
            buttons: field.buttons,
        };
        FormField::new(field.base.spec(kind, None))
    }
}

impl<M> From<Radio<M>> for ActionField {
    fn from(field: Radio<M>) -> Self {
        FormField::from(field).into()
    }
}
