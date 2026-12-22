use std::marker::PhantomData;

use crate::field::{FieldSpec, FormField};
use crate::schema::{self, Icon};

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
#[derive(Debug)]
pub struct Form<M> {
    columns: Option<u8>,
    sections: Vec<SectionSpec>,
    tabs: Vec<TabSpec>,
    unsaved_warning: bool,
    floating_save_bar: bool,
    model: PhantomData<fn() -> M>,
}

impl<M> Clone for Form<M> {
    fn clone(&self) -> Self {
        Self {
            columns: self.columns,
            sections: self.sections.clone(),
            tabs: self.tabs.clone(),
            unsaved_warning: self.unsaved_warning,
            floating_save_bar: self.floating_save_bar,
            model: PhantomData,
        }
    }
}

impl<M> Default for Form<M> {
    fn default() -> Self {
        Self {
            columns: None,
            sections: Vec::new(),
            tabs: Vec::new(),
            unsaved_warning: true,
            floating_save_bar: true,
            model: PhantomData,
        }
    }
}

impl<M> Form<M> {
    pub fn new() -> Self {
        Self::default()
    }

    /// 1 to 4 columns of fields. Default 1.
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

    /// Adds one tab to a multi-tab form. Do not mix top-level sections/fields with tabs.
    #[must_use]
    pub fn tab(mut self, tab: Tab<M>) -> Self {
        self.tabs.push(tab.spec);
        self
    }

    /// Adds tabs to a multi-tab form (accepts an array/vec of [`Tab`] or [`Tabs`]).
    /// Do not mix top-level sections/fields with tabs.
    #[must_use]
    pub fn tabs(mut self, tabs: impl IntoIterator<Item = Tab<M>>) -> Self {
        self.tabs.extend(tabs.into_iter().map(|tab| tab.spec));
        self
    }

    /// A field outside any titled section: it goes to the last section when that one has no title, is not
    /// aside, and has no explicit column count, otherwise to a new untitled section.
    #[must_use]
    pub fn field(mut self, field: impl Into<FormField<M>>) -> Self {
        push_field(&mut self.sections, field.into().spec);
        self
    }

    /// Enables or disables the unsaved-changes leave confirmation on this form. Default: `true`.
    /// Only `false` emits `"no_unsaved_warning": true` in JSON.
    #[must_use]
    pub fn unsaved_warning(mut self, enabled: bool) -> Self {
        self.unsaved_warning = enabled;
        self
    }

    /// Enables or disables the floating save bar when the footer SaveBar scrolls out of view
    /// while the form is dirty. Default: `true`. Only `false` emits `"no_floating_save_bar": true`.
    #[must_use]
    pub fn floating_save_bar(mut self, enabled: bool) -> Self {
        self.floating_save_bar = enabled;
        self
    }

    /// The form as schema v1.
    pub fn schema(&self) -> schema::Form {
        self.clone().into_spec().schema
    }

    pub(crate) fn into_spec(self) -> FormSpec {
        let schema = schema::Form {
            columns: self.columns,
            sections: self.sections.iter().map(section_to_schema).collect(),
            tabs: self.tabs.iter().map(tab_to_schema).collect(),
            create_another: false,
            no_unsaved_warning: !self.unsaved_warning,
            no_floating_save_bar: !self.floating_save_bar,
        };
        let mut fields = Vec::new();
        for section in self.sections {
            collect_section_fields(section, &mut fields);
        }
        for tab in self.tabs {
            for section in tab.sections {
                collect_section_fields(section, &mut fields);
            }
        }
        FormSpec { schema, fields }
    }
}

/// A collection of [`Tab`] values passed to [`Form::tabs`].
#[derive(Clone, Debug)]
pub struct Tabs<M> {
    tabs: Vec<Tab<M>>,
}

impl<M> Default for Tabs<M> {
    fn default() -> Self {
        Self { tabs: Vec::new() }
    }
}

impl<M> Tabs<M> {
    pub fn new() -> Self {
        Self::default()
    }

    #[must_use]
    pub fn tab(mut self, tab: Tab<M>) -> Self {
        self.tabs.push(tab);
        self
    }
}

impl<M> IntoIterator for Tabs<M> {
    type Item = Tab<M>;
    type IntoIter = std::vec::IntoIter<Tab<M>>;

    fn into_iter(self) -> Self::IntoIter {
        self.tabs.into_iter()
    }
}

/// One tab of a multi-tab form.
#[derive(Clone, Debug)]
pub struct Tab<M> {
    spec: TabSpec,
    model: PhantomData<fn() -> M>,
}

#[derive(Clone, Debug)]
struct TabSpec {
    id: String,
    label: String,
    icon: Option<Icon>,
    sections: Vec<SectionSpec>,
}

impl<M> Tab<M> {
    pub fn make(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            spec: TabSpec {
                id: id.into(),
                label: label.into(),
                icon: None,
                sections: Vec::new(),
            },
            model: PhantomData,
        }
    }

    #[must_use]
    pub fn icon(mut self, icon: Icon) -> Self {
        self.spec.icon = Some(icon);
        self
    }

    #[must_use]
    pub fn section(mut self, section: Section<M>) -> Self {
        self.spec.sections.push(section.spec);
        self
    }

    /// A field outside any titled section inside this tab.
    #[must_use]
    pub fn field(mut self, field: impl Into<FormField<M>>) -> Self {
        push_field(&mut self.spec.sections, field.into().spec);
        self
    }
}

/// A group of fields with an optional title; `aside` draws it in the narrow side column.
#[derive(Clone, Debug)]
pub struct Section<M> {
    spec: SectionSpec,
    model: PhantomData<fn() -> M>,
}

#[derive(Clone, Debug)]
enum SectionItemSpec {
    Field(Box<FieldSpec>),
    Fieldset(FieldsetSpec),
}

#[derive(Clone, Debug, Default)]
struct SectionSpec {
    title: Option<String>,
    description: Option<String>,
    aside: bool,
    columns: Option<u8>,
    items: Vec<SectionItemSpec>,
}

impl<M> Section<M> {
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

    /// 1 to 4 columns of fields inside this section. Default: inherits `Form::columns`.
    #[must_use]
    pub fn columns(mut self, columns: u8) -> Self {
        self.spec.columns = Some(columns);
        self
    }

    #[must_use]
    pub fn field(mut self, field: impl Into<FormField<M>>) -> Self {
        self.spec
            .items
            .push(SectionItemSpec::Field(Box::new(field.into().spec)));
        self
    }

    #[must_use]
    pub fn fieldset(mut self, fieldset: Fieldset<M>) -> Self {
        self.spec.items.push(SectionItemSpec::Fieldset(fieldset.spec));
        self
    }
}

/// Lightweight titled group of fields inside a [`Section`].
#[derive(Clone, Debug)]
pub struct Fieldset<M> {
    spec: FieldsetSpec,
    model: PhantomData<fn() -> M>,
}

#[derive(Clone, Debug)]
struct FieldsetSpec {
    title: String,
    columns: Option<u8>,
    fields: Vec<FieldSpec>,
}

impl<M> Fieldset<M> {
    pub fn make(title: impl Into<String>) -> Self {
        Self {
            spec: FieldsetSpec {
                title: title.into(),
                columns: None,
                fields: Vec::new(),
            },
            model: PhantomData,
        }
    }

    /// 1 to 4 columns of fields inside this fieldset. Default: inherits the section or form columns.
    #[must_use]
    pub fn columns(mut self, columns: u8) -> Self {
        self.spec.columns = Some(columns);
        self
    }

    #[must_use]
    pub fn field(mut self, field: impl Into<FormField<M>>) -> Self {
        self.spec.fields.push(field.into().spec);
        self
    }
}

fn push_field(sections: &mut Vec<SectionSpec>, field: FieldSpec) {
    match sections.last_mut() {
        Some(last) if last.title.is_none() && !last.aside && last.columns.is_none() => {
            last.items.push(SectionItemSpec::Field(Box::new(field)));
        }
        _ => sections.push(SectionSpec {
            items: vec![SectionItemSpec::Field(Box::new(field))],
            ..SectionSpec::default()
        }),
    }
}

fn section_to_schema(section: &SectionSpec) -> schema::Section {
    let has_fieldset = section
        .items
        .iter()
        .any(|item| matches!(item, SectionItemSpec::Fieldset(_)));
    if has_fieldset {
        let items = section
            .items
            .iter()
            .map(|item| match item {
                SectionItemSpec::Field(field) => schema::SectionItem::Field(field.schema.clone()),
                SectionItemSpec::Fieldset(fieldset) => schema::SectionItem::Fieldset(schema::Fieldset {
                    title: fieldset.title.clone(),
                    columns: fieldset.columns,
                    fields: fieldset.fields.iter().map(|f| f.schema.clone()).collect(),
                }),
            })
            .collect();
        schema::Section {
            title: section.title.clone(),
            description: section.description.clone(),
            aside: section.aside,
            columns: section.columns,
            fields: Vec::new(),
            items,
        }
    } else {
        let fields = section
            .items
            .iter()
            .filter_map(|item| match item {
                SectionItemSpec::Field(field) => Some(field.schema.clone()),
                SectionItemSpec::Fieldset(_) => None,
            })
            .collect();
        schema::Section {
            title: section.title.clone(),
            description: section.description.clone(),
            aside: section.aside,
            columns: section.columns,
            fields,
            items: Vec::new(),
        }
    }
}

fn tab_to_schema(tab: &TabSpec) -> schema::FormTab {
    schema::FormTab {
        id: tab.id.clone(),
        label: tab.label.clone(),
        icon: tab.icon,
        sections: tab.sections.iter().map(section_to_schema).collect(),
    }
}

fn collect_section_fields(section: SectionSpec, out: &mut Vec<FieldSpec>) {
    for item in section.items {
        match item {
            SectionItemSpec::Field(field) => out.push(*field),
            SectionItemSpec::Fieldset(fieldset) => out.extend(fieldset.fields),
        }
    }
}

/// A form without its model type, as a panel keeps it: the schema plus every field in order.
#[derive(Clone, Debug)]
pub(crate) struct FormSpec {
    pub(crate) schema: schema::Form,
    pub(crate) fields: Vec<FieldSpec>,
}
