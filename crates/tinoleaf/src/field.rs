//! Form fields. Each builder takes a typed column of the model, so a typo or a column of another model
//! fails `cargo build`. `TextInput` is the pattern the other field builders follow.

mod checkbox_list;
mod condition;
mod date;
mod json;
mod money;
mod multi_select;
mod number;
mod options;
mod radio;
mod repeater;
mod select;
mod tags;
mod textarea;
mod toggle;
mod upload;

pub use checkbox_list::CheckboxList;
pub(crate) use condition::{EvaluatedFields, evaluate_field_states, is_blank};
pub use condition::{IntoConditionValue, When};
pub use date::{DatePicker, DateTimePicker};
pub use json::JsonInput;
pub(crate) use json::{format_json_for_read, parse_json_input};
pub use money::MoneyInput;
pub use multi_select::MultiSelect;
pub use number::NumberInput;
pub(crate) use options::ErasedOptionsProvider;
pub use options::OptionsContext;
pub use radio::Radio;
pub use repeater::Repeater;
pub use select::Select;
pub use tags::TagsInput;
pub use textarea::Textarea;
pub use toggle::Toggle;
pub use upload::FileUpload;
pub(crate) use upload::UploadSpec;

use std::marker::PhantomData;

use laravel::model::{Column, Model};
use serde_json::Value;

use crate::column::Relation;
use crate::join::Join;
use crate::label::default_label;
use crate::schema::{self, FieldCondition, FieldKind, FieldSpan, TextInputType, VnTextFormat};
use crate::value::{JsonStorage, TextValue};

/// Marker model type for fields that are not bound to a model column, such as fields inside a custom action dialog.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Untyped;

/// A field with what the server needs besides its schema.
#[derive(Clone, Debug)]
pub(crate) struct FieldSpec {
    pub(crate) schema: schema::Field,
    /// Choices of a relationship `select` or `multi_select` come from this relation, through the related resource.
    pub(crate) relation: Option<Relation>,
    /// The join table of a `MultiSelect::belongs_to_many` field: the field is not a column, its keys are
    /// read from and saved to the join table, within the related resource's `query(user)`.
    pub(crate) join: Option<Join>,
    /// Server-side dynamic choice callback (`options_using`) for `Select` and `MultiSelect`.
    pub(crate) options_provider: Option<ErasedOptionsProvider>,
    /// Where a `FileUpload` field keeps its files.
    pub(crate) upload: Option<UploadSpec>,
    /// True when `disabled_when` was given a non-finite floating-point value (rejected at boot).
    pub(crate) condition_non_finite: bool,
    /// True when `visible_when` was given a non-finite floating-point value (rejected at boot).
    pub(crate) visible_condition_non_finite: bool,
    /// Storage representation of a `JsonInput` column (`Value` vs serialized `Text`).
    pub(crate) json_storage: Option<JsonStorage>,
    /// Sub-field specs of a `Repeater` field (mirrors `schema::RepeaterField.fields` with server metadata).
    pub(crate) repeater_fields: Vec<FieldSpec>,
}

/// A field of a form of model `M`, as [`Section::field`](crate::Section::field) takes it. Every field
/// builder converts into it.
#[derive(Clone, Debug)]
pub struct FormField<M> {
    pub(crate) spec: FieldSpec,
    model: PhantomData<fn() -> M>,
}

impl<M> FormField<M> {
    pub(crate) fn new(spec: FieldSpec) -> Self {
        Self {
            spec,
            model: PhantomData,
        }
    }
}

/// A field inside a custom action dialog, as [`Action::field`](crate::Action::field) takes it.
/// Built from untyped field builders (`TextInput::make_untyped("code")`, `Textarea::make_untyped("reason")`)
/// or typed model fields (`TextInput::make(Order::code)`).
#[derive(Clone, Debug)]
pub struct ActionField {
    pub(crate) spec: FieldSpec,
}

impl<M> From<FormField<M>> for ActionField {
    fn from(field: FormField<M>) -> Self {
        Self { spec: field.spec }
    }
}

/// Options every field builder has. A builder keeps one in `base` and gets the methods from
/// `field_options!`; its own `default(..)` takes the value type of the field.
#[derive(Clone, Debug)]
pub(crate) struct FieldBase {
    pub(crate) column: &'static str,
    pub(crate) label: Option<String>,
    pub(crate) required: bool,
    pub(crate) disabled: bool,
    pub(crate) disabled_when: Option<Box<FieldCondition>>,
    pub(crate) visible_when: Option<Box<FieldCondition>>,
    pub(crate) condition_non_finite: bool,
    pub(crate) visible_condition_non_finite: bool,
    pub(crate) hint: Option<String>,
    pub(crate) placeholder: Option<String>,
    pub(crate) span: Option<FieldSpan>,
    pub(crate) default: Option<Value>,
    pub(crate) keep_on_create_another: bool,
}

impl FieldBase {
    pub(crate) fn new(column: &'static str) -> Self {
        Self {
            column,
            label: None,
            required: false,
            disabled: false,
            disabled_when: None,
            visible_when: None,
            condition_non_finite: false,
            visible_condition_non_finite: false,
            hint: None,
            placeholder: None,
            span: None,
            default: None,
            keep_on_create_another: false,
        }
    }

    pub(crate) fn spec(self, kind: FieldKind, relation: Option<Relation>) -> FieldSpec {
        FieldSpec {
            schema: schema::Field {
                name: self.column.to_owned(),
                label: self.label.unwrap_or_else(|| default_label(self.column)),
                required: self.required,
                disabled: self.disabled,
                disabled_when: self.disabled_when,
                visible_when: self.visible_when,
                hint: self.hint,
                placeholder: self.placeholder,
                span: self.span,
                default: self.default,
                keep_on_create_another: self.keep_on_create_another,
                kind,
            },
            relation,
            join: None,
            options_provider: None,
            upload: None,
            condition_non_finite: self.condition_non_finite,
            visible_condition_non_finite: self.visible_condition_non_finite,
            json_storage: None,
            repeater_fields: Vec::new(),
        }
    }
}

/// `label`, `required`, `disabled`, `hint`, `placeholder` and `column_span_full` for a field builder with
/// a `base: FieldBase` field.
macro_rules! field_options {
    ($builder:ident) => {
        impl<M> $builder<M> {
            /// Label above the field. Default: from the column name (`category_id` → `Category`).
            #[must_use]
            pub fn label(mut self, label: impl Into<String>) -> Self {
                self.base.label = Some(label.into());
                self
            }

            /// Marks the field as required in the form. The input type's rules still decide on the server.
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

            /// Locks this field when `condition` holds on another field of the same scope.
            /// On save, values submitted for a locked field are ignored by the server.
            #[must_use]
            pub fn disabled_when(mut self, condition: $crate::field::When<M>) -> Self {
                self.base.disabled_when = Some(Box::new(condition.condition));
                self.base.condition_non_finite = condition.non_finite;
                self
            }

            /// Shows this field only when `condition` holds on another field of the same scope.
            /// When hidden, submitted values are ignored on save and the field counts as `null` for other conditions.
            #[must_use]
            pub fn visible_when(mut self, condition: $crate::field::When<M>) -> Self {
                self.base.visible_when = Some(Box::new(condition.condition));
                self.base.visible_condition_non_finite = condition.non_finite;
                self
            }

            /// Help text under the field.
            #[must_use]
            pub fn hint(mut self, hint: impl Into<String>) -> Self {
                self.base.hint = Some(hint.into());
                self
            }

            #[must_use]
            pub fn placeholder(mut self, placeholder: impl Into<String>) -> Self {
                self.base.placeholder = Some(placeholder.into());
                self
            }

            /// Takes the whole row of a multi-column form.
            #[must_use]
            pub fn column_span_full(mut self) -> Self {
                self.base.span = Some($crate::schema::FieldSpan::Full);
                self
            }

            /// Spans `columns` columns (`1..=4`) of a multi-column form, section or fieldset.
            #[must_use]
            pub fn column_span(mut self, columns: u8) -> Self {
                self.base.span = Some($crate::schema::FieldSpan::Columns(columns));
                self
            }
        }
    };
}
pub(crate) use field_options;

/// Adds `keep_on_create_another()` to non-upload field builders.
macro_rules! keep_on_create_another_option {
    ($builder:ident) => {
        impl<M> $builder<M> {
            /// Retains this field's current value when the user saves via "Save and add another".
            /// Default: `false` (field resets to its initial default).
            #[must_use]
            pub fn keep_on_create_another(mut self) -> Self {
                self.base.keep_on_create_another = true;
                self
            }
        }
    };
}
pub(crate) use keep_on_create_another_option;

/// A one-line text field: `TextInput::make(Product::name)`.
#[derive(Clone, Debug)]
pub struct TextInput<M> {
    base: FieldBase,
    input: Option<TextInputType>,
    max_length: Option<u32>,
    mono: bool,
    suffix: Option<String>,
    vn_format: Option<VnTextFormat>,
    phone_e164: bool,
    character_count: bool,
    model: PhantomData<fn() -> M>,
}

field_options!(TextInput);
keep_on_create_another_option!(TextInput);

impl<M: Model> TextInput<M> {
    pub fn make<T: TextValue>(column: Column<M, T>) -> Self {
        Self {
            base: FieldBase::new(column.name()),
            input: None,
            max_length: None,
            mono: false,
            suffix: None,
            vn_format: None,
            phone_e164: false,
            character_count: true,
            model: PhantomData,
        }
    }
}

impl TextInput<Untyped> {
    /// An untyped text field for a custom action dialog: `TextInput::make_untyped("tracking_code")`.
    pub fn make_untyped(name: &'static str) -> Self {
        Self {
            base: FieldBase::new(name),
            input: None,
            max_length: None,
            mono: false,
            suffix: None,
            vn_format: None,
            phone_e164: false,
            character_count: true,
            model: PhantomData,
        }
    }
}

impl<M> TextInput<M> {
    /// Email keyboard and autocomplete.
    #[must_use]
    pub fn email(mut self) -> Self {
        self.input = Some(TextInputType::Email);
        self
    }

    /// Phone keyboard.
    #[must_use]
    pub fn tel(mut self) -> Self {
        self.input = Some(TextInputType::Tel);
        self
    }

    #[must_use]
    pub fn url(mut self) -> Self {
        self.input = Some(TextInputType::Url);
        self
    }

    /// Longest value the field takes, in characters; keep it equal to the input type's rule.
    #[must_use]
    pub fn max_length(mut self, max_length: u32) -> Self {
        self.max_length = Some(max_length);
        self
    }

    /// Monospaced, for codes.
    #[must_use]
    pub fn mono(mut self) -> Self {
        self.mono = true;
        self
    }

    /// Text after the value, such as a unit.
    #[must_use]
    pub fn suffix(mut self, suffix: impl Into<String>) -> Self {
        self.suffix = Some(suffix.into());
        self
    }

    /// Initial value on the create form.
    #[must_use]
    pub fn default(mut self, value: impl Into<String>) -> Self {
        self.base.default = Some(Value::String(value.into()));
        self
    }

    /// Validates and normalizes a Vietnamese tax identification number (10-digit enterprise, 13-digit branch,
    /// or 12-digit personal citizen ID under Circular 86/2024/TT-BTC) on the server before saving.
    #[must_use]
    pub fn vn_tax_code(mut self) -> Self {
        self.vn_format = Some(VnTextFormat::TaxCode);
        self
    }

    /// Validates and normalizes an enterprise-only Vietnamese tax identification number (10-digit or
    /// 13-digit `NNNNNNNNNN-MMM`, rejecting 12-digit personal IDs).
    #[must_use]
    pub fn vn_enterprise_tax_code(mut self) -> Self {
        self.vn_format = Some(VnTextFormat::EnterpriseTaxCode);
        self
    }

    /// Validates and normalizes a 12-digit Vietnamese citizen ID (`Căn cước` / `CCCD`) on the server.
    #[must_use]
    pub fn vn_id_card(mut self) -> Self {
        self.vn_format = Some(VnTextFormat::Cccd);
        self
    }

    /// Validates and normalizes a Vietnamese mobile phone number (`03/05/07/08/09`, 10 local digits).
    #[must_use]
    pub fn vn_phone(mut self) -> Self {
        self.vn_format = Some(VnTextFormat::Phone);
        self
    }

    /// Validates and normalizes a Vietnamese mobile or fixed landline (`02...`, 11 local digits) phone number.
    #[must_use]
    pub fn vn_phone_with_landline(mut self) -> Self {
        self.vn_format = Some(VnTextFormat::PhoneWithLandline);
        self
    }

    /// Stores validated Vietnamese phone numbers in E.164 format (`+84901234567`) instead of local `0901234567`.
    /// Requires `.vn_phone()` or `.vn_phone_with_landline()` (enforced by `Panel::check`).
    #[must_use]
    pub fn vn_phone_e164(mut self) -> Self {
        self.phone_e164 = true;
        self
    }

    /// Shows or hides the `{count} / {max_length}` counter when `max_length` is set. Default: `true`.
    #[must_use]
    pub fn character_count(mut self, enabled: bool) -> Self {
        self.character_count = enabled;
        self
    }
}

impl<M> From<TextInput<M>> for FormField<M> {
    fn from(field: TextInput<M>) -> Self {
        let kind = FieldKind::Text {
            input: field.input,
            max_length: field.max_length,
            mono: field.mono,
            suffix: field.suffix,
            vn_format: field.vn_format,
            phone_e164: field.phone_e164,
            no_character_count: !field.character_count,
        };
        FormField::new(field.base.spec(kind, None))
    }
}

impl<M> From<TextInput<M>> for ActionField {
    fn from(field: TextInput<M>) -> Self {
        FormField::from(field).into()
    }
}
