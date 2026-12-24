//! Read-only infolist entries for a record view page. Each builder takes a typed column of the model
//! (`TextEntry::make(Order::code)`), so a typo or a column of another model fails `cargo build`.
//! `TextEntry` is the pattern the other entry builders follow.

mod app;
mod badge;
mod boolean;
mod date;
mod image;
mod json;
mod money;
mod number;

pub use app::AppEntry;
pub use badge::BadgeEntry;
pub use boolean::BooleanEntry;
pub use date::DateEntry;
pub use image::ImageEntry;
pub use json::JsonEntry;
pub use money::MoneyEntry;
pub use number::NumberEntry;

use std::marker::PhantomData;

use laravel::model::{Column, Model};

use crate::app_component::ErasedRecordProps;
use crate::column::Relation;
use crate::label::{default_label, relation_key};
use crate::link_url::{ErasedUrlResolver, LinkScope};
use crate::row_extra::ErasedRecordFn;
use crate::schema::{self, Color, EntryKind, EntrySpan, TextLink};
use crate::value::JsonStorage;

/// An infolist entry with what the server needs besides its schema.
#[derive(Clone, Debug)]
pub(crate) struct EntrySpec {
    pub(crate) schema: schema::Entry,
    /// Model column the value comes from (the foreign key for a relationship entry); empty for an `AppEntry`.
    pub(crate) source: &'static str,
    pub(crate) relation: Option<Relation>,
    /// Storage representation of a `JsonEntry` column (`Value` vs serialized `Text`).
    pub(crate) json_storage: Option<JsonStorage>,
    /// Optional per-record safe relative link URL resolver (`TextEntry::url`).
    pub(crate) url: Option<ErasedUrlResolver>,
    /// Props of an `AppEntry`, which has no value of its own.
    pub(crate) props: Option<ErasedRecordProps>,
    /// Text sent in place of the value (`TextEntry::display`).
    pub(crate) display: Option<ErasedRecordFn<String>>,
    pub(crate) color: Option<ErasedRecordFn<Color>>,
    /// The record this entry reads when it is not the open one.
    pub(crate) related: Option<Relation>,
}

impl EntrySpec {
    /// The same entry, read from the record that `related` points to. Its name holds the key column and the model, so
    /// it is never that of another entry of the page.
    pub(crate) fn of_related(mut self, related: &Relation) -> Self {
        self.schema.name = format!("{}.{}.{}", related.foreign_key, related.model_name, self.schema.name);
        self.related = Some(related.clone());
        self
    }
}

/// An entry of an infolist of model `M`, as [`InfolistSection::entry`](crate::InfolistSection::entry) and
/// [`Infolist::entry`](crate::Infolist::entry) take it. Every entry builder converts into it.
#[derive(Clone, Debug)]
pub struct InfolistEntry<M> {
    pub(crate) spec: EntrySpec,
    model: PhantomData<fn() -> M>,
}

impl<M> InfolistEntry<M> {
    pub(crate) fn new(spec: EntrySpec) -> Self {
        Self {
            spec,
            model: PhantomData,
        }
    }
}

/// Options every entry builder has. A builder keeps one in `base` and gets the methods from `entry_options!`.
#[derive(Clone, Debug)]
pub(crate) struct EntryBase {
    pub(crate) column: &'static str,
    pub(crate) label: Option<String>,
    pub(crate) span: Option<EntrySpan>,
    pub(crate) color: Option<ErasedRecordFn<Color>>,
}

impl EntryBase {
    pub(crate) fn new(column: &'static str) -> Self {
        Self {
            column,
            label: None,
            span: None,
            color: None,
        }
    }

    /// The entry's schema under `name` (the infolist data key), with the default label when none was set.
    pub(crate) fn spec(self, name: String, kind: EntryKind, relation: Option<Relation>) -> EntrySpec {
        EntrySpec {
            schema: schema::Entry {
                name,
                label: Some(self.label.unwrap_or_else(|| default_label(self.column))),
                span: self.span,
                kind,
            },
            source: self.column,
            relation,
            json_storage: None,
            url: None,
            props: None,
            display: None,
            color: self.color,
            related: None,
        }
    }
}

/// `label` and `column_span_full` for an entry builder with a `base: EntryBase` field.
macro_rules! entry_options {
    ($builder:ident) => {
        impl<M> $builder<M> {
            /// Label shown beside the value. Default: from the column name (`customer_id` → `Customer`).
            #[must_use]
            pub fn label(mut self, label: impl Into<String>) -> Self {
                self.base.label = Some(label.into());
                self
            }

            /// Takes the whole row of a multi-column infolist section.
            #[must_use]
            pub fn column_span_full(mut self) -> Self {
                self.base.span = Some($crate::schema::EntrySpan::Full);
                self
            }
        }
    };
}
pub(crate) use entry_options;

/// `color` for an entry builder with a `base: EntryBase` field whose value is drawn as text.
macro_rules! entry_color {
    ($builder:ident) => {
        impl<M: laravel::model::Model> $builder<M> {
            /// Colors the value, computed for the record and today's date in the panel's time zone (`schema/v1` 1.23).
            /// `None` keeps the usual color. The color only draws attention: the value has to say it too.
            ///
            /// ```ignore
            /// MoneyEntry::make(Customer::debt).color(|customer: &Customer, _| (customer.debt > 0).then_some(Color::Danger))
            /// ```
            #[must_use]
            pub fn color<F>(mut self, color: F) -> Self
            where
                F: Fn(&M, laravel::time::civil::Date) -> Option<$crate::schema::Color> + Send + Sync + 'static,
            {
                self.base.color = Some($crate::row_extra::ErasedRecordFn::new(color));
                self
            }
        }
    };
}
pub(crate) use entry_color;

/// A read-only text entry: `TextEntry::make(Order::code).label("Mã đơn").mono().copyable()`.
#[derive(Clone, Debug)]
pub struct TextEntry<M> {
    base: EntryBase,
    mono: bool,
    copyable: bool,
    placeholder: Option<String>,
    relation: Option<Relation>,
    url: Option<ErasedUrlResolver>,
    download: bool,
    external: Option<LinkScope>,
    display: Option<ErasedRecordFn<String>>,
    model: PhantomData<fn() -> M>,
}

entry_options!(TextEntry);
entry_color!(TextEntry);

impl<M: Model> TextEntry<M> {
    pub fn make<T>(column: Column<M, T>) -> Self {
        Self {
            base: EntryBase::new(column.name()),
            mono: false,
            copyable: false,
            placeholder: None,
            relation: None,
            url: None,
            download: false,
            external: None,
            display: None,
            model: PhantomData,
        }
    }

    /// Monospaced, for codes and phone numbers.
    #[must_use]
    pub fn mono(mut self) -> Self {
        self.mono = true;
        self
    }

    /// Adds a copy button next to the value.
    #[must_use]
    pub fn copyable(mut self) -> Self {
        self.copyable = true;
        self
    }

    /// Text shown when the value is null or empty.
    #[must_use]
    pub fn placeholder(mut self, placeholder: impl Into<String>) -> Self {
        self.placeholder = Some(placeholder.into());
        self
    }

    /// Shows `title` of the related record instead of the foreign key:
    /// `TextEntry::make(Order::customer_id).relationship(Customer::name)`. The related model needs a
    /// resource in the panel.
    #[must_use]
    pub fn relationship<R: Model, V>(mut self, title: Column<R, V>) -> Self {
        self.relation = Some(Relation::new(self.base.column, title));
        self
    }

    /// Text built on the server in place of the value: a masked phone number, or several columns in one line. Only this
    /// text is sent, never the value of the column. `None` shows the placeholder. Not together with `.relationship(..)`.
    ///
    /// ```ignore
    /// TextEntry::make(Customer::phone).display(|customer: &Customer| Some(mask_vn_phone(&customer.phone)))
    /// ```
    #[must_use]
    pub fn display<F>(mut self, display: F) -> Self
    where
        F: Fn(&M) -> Option<String> + Send + Sync + 'static,
    {
        self.display = Some(ErasedRecordFn::new(move |record: &M, _| display(record)));
        self
    }

    /// Turns this entry into a plain `<a href>` link (bypassing the SPA router) when the closure returns
    /// a safe relative URL. URLs must start with `/` (not `//`), contain no `\`, whitespace, or control
    /// characters, and be at most 2048 characters; invalid URLs are dropped and logged once per entry.
    #[must_use]
    pub fn url<F>(mut self, url: F) -> Self
    where
        F: Fn(&M) -> Option<String> + Send + Sync + 'static,
    {
        self.url = Some(ErasedUrlResolver::new(url));
        self
    }

    /// Marks the link set by `.url(..)` as a file download (`<a href download>`).
    #[must_use]
    pub fn download(mut self) -> Self {
        self.download = true;
        self.external = None;
        self
    }

    /// Lets `.url(..)` open another site: the value becomes a link in a new tab, marked as leaving the panel. Only
    /// complete `https://` addresses pass; anything else (`http://`, `javascript:`, an address with a user name or
    /// password, a broken one) stays plain text and is logged once per entry in a request. Replaces `.download()`.
    #[must_use]
    pub fn external_url(mut self) -> Self {
        self.external = Some(LinkScope::External { http: false });
        self.download = false;
        self
    }

    /// The same as [`external_url`](Self::external_url), and plain `http://` addresses pass too.
    #[must_use]
    pub fn external_url_with_http(mut self) -> Self {
        self.external = Some(LinkScope::External { http: true });
        self.download = false;
        self
    }
}

impl<M> From<TextEntry<M>> for InfolistEntry<M> {
    fn from(entry: TextEntry<M>) -> Self {
        let name = match &entry.relation {
            Some(relation) => relation_key(relation.foreign_key, relation.title),
            None => entry.base.column.to_owned(),
        };
        let link = match (entry.external, entry.download, entry.url.is_some()) {
            (Some(_), _, _) => Some(TextLink::External),
            (None, true, _) => Some(TextLink::Download),
            (None, false, true) => Some(TextLink::Page),
            (None, false, false) => None,
        };
        let scope = entry.external.unwrap_or_default();
        let kind = EntryKind::Text {
            mono: entry.mono,
            copyable: entry.copyable,
            placeholder: entry.placeholder,
            link,
        };
        let mut spec = entry.base.spec(name, kind, entry.relation);
        spec.url = entry.url.map(|url| url.with_scope(scope));
        spec.display = entry.display;
        InfolistEntry::new(spec)
    }
}
