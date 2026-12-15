use std::marker::PhantomData;

use laravel::model::Model;

use crate::field::{FieldSpec, FormField};
use crate::schema;

/// The create and edit form of a resource of model `M`:
///
/// ```ignore
/// form.columns(2)
///     .section(Section::make("Thông tin")
///         .field(TextInput::make(Product::name).label("Tên sản phẩm").required().max_length(120))
///         .field(MoneyInput::make(Product::price).currency("VND").min(0)))
///     .section(Section::make("Hiển thị").aside()
///         .field(Toggle::make(Product::visible).default(true)))
/// ```
///
/// Only data: building a form reads no database. The server validates with the resource's input types;
/// the form only draws the fields.
#[derive(Clone, Debug)]
pub struct Form<M> {
    columns: Option<u8>,
    sections: Vec<SectionSpec>,
    model: PhantomData<fn() -> M>,
}

impl<M> Default for Form<M> {
    fn default() -> Self {
        Self {
            columns: None,
            sections: Vec::new(),
            model: PhantomData,
        }
    }
}

impl<M: Model> Form<M> {
    pub fn new() -> Self {
        Self::default()
    }

    /// 1 or 2 columns of fields. Default 1.
    #[must_use]
    pub fn columns(mut self, columns: u8) -> Self {
        self.columns = Some(columns);
        self
    }

    #[must_use]
    pub fn section(mut self, section: Section<M>) -> Self {
        self.sections.push(section.spec);
        self
    }

    /// A field outside any titled section: it goes to the last section when that one has no title and is
    /// not aside, otherwise to a new untitled section.
    #[must_use]
    pub fn field(mut self, field: impl Into<FormField<M>>) -> Self {
        match self.sections.last_mut() {
            Some(last) if last.title.is_none() && !last.aside => last.fields.push(field.into().spec),
            _ => self.sections.push(SectionSpec {
                fields: vec![field.into().spec],
                ..SectionSpec::default()
            }),
        }
        self
    }

    /// The form as schema v1.
    pub fn schema(&self) -> schema::Form {
        self.clone().into_spec().schema
    }

    pub(crate) fn into_spec(self) -> FormSpec {
        let schema = schema::Form {
            columns: self.columns,
            sections: self
                .sections
                .iter()
                .map(|s| schema::Section {
                    title: s.title.clone(),
                    description: s.description.clone(),
                    aside: s.aside,
                    columns: None,
                    fields: s.fields.iter().map(|f| f.schema.clone()).collect(),
                    items: Vec::new(),
                })
                .collect(),
            tabs: Vec::new(),
        };
        let fields = self.sections.into_iter().flat_map(|s| s.fields).collect();
        FormSpec { schema, fields }
    }
}

/// A group of fields with an optional title; `aside` draws it in the narrow side column.
#[derive(Clone, Debug)]
pub struct Section<M> {
    spec: SectionSpec,
    model: PhantomData<fn() -> M>,
}

#[derive(Clone, Debug, Default)]
struct SectionSpec {
    title: Option<String>,
    description: Option<String>,
    aside: bool,
    fields: Vec<FieldSpec>,
}

impl<M: Model> Section<M> {
    pub fn make(title: impl Into<String>) -> Self {
        Self {
            spec: SectionSpec {
                title: Some(title.into()),
                ..SectionSpec::default()
            },
            model: PhantomData,
        }
    }

    pub fn untitled() -> Self {
        Self {
            spec: SectionSpec::default(),
            model: PhantomData,
        }
    }

    #[must_use]
    pub fn description(mut self, description: impl Into<String>) -> Self {
        self.spec.description = Some(description.into());
        self
    }

    /// Draws the section in the narrow side column.
    #[must_use]
    pub fn aside(mut self) -> Self {
        self.spec.aside = true;
        self
    }

    #[must_use]
    pub fn field(mut self, field: impl Into<FormField<M>>) -> Self {
        self.spec.fields.push(field.into().spec);
        self
    }
}

/// A form without its model type, as a panel keeps it: the schema plus every field in order.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct FormSpec {
    pub(crate) schema: schema::Form,
    pub(crate) fields: Vec<FieldSpec>,
}
