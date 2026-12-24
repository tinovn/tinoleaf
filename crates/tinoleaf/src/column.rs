//! Table columns. Each builder takes a typed column of the model (`Product::name`), so a typo or a column
//! of another model fails `cargo build`. `TextColumn` is the pattern the other column builders follow.

mod badge;
mod date;
mod image;
mod money;
mod number;
mod toggle;

pub use badge::BadgeColumn;
pub use date::DateColumn;
pub use image::ImageColumn;
pub use money::MoneyColumn;
pub use number::NumberColumn;
pub use toggle::ToggleColumn;

use std::any::TypeId;
use std::marker::PhantomData;

use laravel::model::{Column, Model};

use crate::label::{default_label, relation_key};
use crate::link_url::{ErasedUrlResolver, LinkScope};
use crate::row_extra::ErasedRecordFn;
use crate::schema::{
    self, Breakpoint, CellNote, Choice, ColumnKind, EditableCellKind, EditableCellSpec, Hue, Icon, RowTile, TextLink,
};
use crate::vn_rules::MaskMode;

/// A `belongs_to` link used to show or choose a related record: the server reads `title` of the record
/// of model `model` whose key is in `foreign_key`, through that model's resource (its `query(user)` and
/// policy apply).
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Relation {
    pub(crate) foreign_key: &'static str,
    pub(crate) model: TypeId,
    pub(crate) model_name: &'static str,
    pub(crate) title: &'static str,
    pub(crate) title_is_text: bool,
}

impl Relation {
    pub(crate) fn new<R: Model, V>(foreign_key: &'static str, title: Column<R, V>) -> Self {
        Self {
            foreign_key,
            model: TypeId::of::<R>(),
            model_name: R::META.name,
            title: title.name(),
            title_is_text: true,
        }
    }

    pub(crate) fn for_column<R: Model, V: 'static>(foreign_key: &'static str, title: Column<R, V>) -> Self {
        let title_is_text =
            TypeId::of::<V>() == TypeId::of::<String>() || TypeId::of::<V>() == TypeId::of::<Option<String>>();
        Self {
            foreign_key,
            model: TypeId::of::<R>(),
            model_name: R::META.name,
            title: title.name(),
            title_is_text,
        }
    }
}

/// A column with what the server needs besides its schema.
#[derive(Clone, Debug)]
pub(crate) struct ColumnSpec {
    pub(crate) schema: schema::Column,
    /// Model column the value comes from (the foreign key for a relationship column).
    pub(crate) source: &'static str,
    pub(crate) note: Option<ErasedRecordFn<CellNote>>,
    pub(crate) tile: Option<ErasedRecordFn<RowTile>>,
    /// The `belongs_to` link whose title is the second line (`TextColumn::description_related`).
    pub(crate) description_relation: Option<Relation>,
    /// Whether `source` may be NULL, by the type of the model field.
    pub(crate) nullable: bool,
    pub(crate) relation: Option<Relation>,
    /// Optional per-record safe relative link URL resolver (`TextColumn::url`).
    pub(crate) url: Option<ErasedUrlResolver>,
    /// Whether `.editable()` was declared on this column.
    pub(crate) editable: bool,
    /// Optional subset of choices declared via `BadgeColumn::editable_options`.
    pub(crate) editable_options: Option<Vec<Choice>>,
    /// Optional server-side PII masking rule (`TextColumn::mask*`).
    pub(crate) mask: Option<MaskMode>,
}

impl ColumnSpec {
    /// The `belongs_to` links whose titles the cells show: the column's own and its second line's.
    pub(crate) fn relations(&self) -> impl Iterator<Item = &Relation> {
        self.relation.iter().chain(&self.description_relation)
    }
}

/// A column of a table of model `M`, as [`Table::column`](crate::Table::column) takes it. Every column
/// builder converts into it.
#[derive(Clone, Debug)]
pub struct TableColumn<M> {
    pub(crate) spec: ColumnSpec,
    model: PhantomData<fn() -> M>,
}

impl<M> TableColumn<M> {
    pub(crate) fn new(spec: ColumnSpec) -> Self {
        Self {
            spec,
            model: PhantomData,
        }
    }
}

/// Whether a model field of type `T` holds NULL. The column builders put no bound on `T`, so the name of the type is
/// all there is to ask; `a_field_that_may_be_null_is_told_by_its_type` keeps this true.
pub(crate) fn is_nullable<T>() -> bool {
    std::any::type_name::<T>().starts_with("core::option::Option<")
}

/// Options every column builder has. A builder keeps one in `base` and gets the methods from
/// `column_options!`.
#[derive(Clone, Debug)]
pub(crate) struct ColumnBase {
    pub(crate) column: &'static str,
    pub(crate) nullable: bool,
    pub(crate) label: Option<String>,
    pub(crate) sortable: bool,
    pub(crate) searchable: bool,
    pub(crate) hide_below: Option<Breakpoint>,
    pub(crate) note: Option<ErasedRecordFn<CellNote>>,
}

impl ColumnBase {
    pub(crate) fn new<M, T>(column: &Column<M, T>) -> Self {
        Self {
            column: column.name(),
            nullable: is_nullable::<T>(),
            label: None,
            sortable: false,
            searchable: false,
            hide_below: None,
            note: None,
        }
    }

    /// The column's schema under `name` (the row key), with the default label when none was set.
    pub(crate) fn spec(self, name: String, kind: ColumnKind, relation: Option<Relation>) -> ColumnSpec {
        ColumnSpec {
            schema: schema::Column {
                name,
                label: self.label.unwrap_or_else(|| default_label(self.column)),
                sortable: self.sortable,
                searchable: self.searchable,
                hide_below: self.hide_below,
                note: self.note.is_some(),
                tile: false,
                kind,
            },
            source: self.column,
            note: self.note,
            tile: None,
            description_relation: None,
            nullable: self.nullable,
            relation,
            url: None,
            editable: false,
            editable_options: None,
            mask: None,
        }
    }
}

/// `label`, `sortable`, `hide_below` and `note` for a column builder with a `base: ColumnBase` field.
macro_rules! column_options {
    ($builder:ident) => {
        impl<M: laravel::model::Model> $builder<M> {
            /// A short text under each cell, computed for the record and today's date in the panel's time zone
            /// (`schema/v1` 1.23): "3 days left" in [`Color::Warning`](crate::schema::Color::Warning). `None` or a
            /// blank text shows nothing. CSV exports leave it out.
            ///
            /// ```ignore
            /// DateColumn::make(Order::due_on).note(|order: &Order, today| {
            ///     (order.due_on < today).then(|| CellNote::new("Quá hạn").color(Color::Danger))
            /// })
            /// ```
            #[must_use]
            pub fn note<F>(mut self, note: F) -> Self
            where
                F: Fn(&M, laravel::time::civil::Date) -> Option<$crate::schema::CellNote> + Send + Sync + 'static,
            {
                self.base.note = Some($crate::row_extra::ErasedRecordFn::new(note));
                self
            }
        }

        impl<M> $builder<M> {
            /// Header label. Default: from the column name (`category_id` → `Category`).
            #[must_use]
            pub fn label(mut self, label: impl Into<String>) -> Self {
                self.base.label = Some(label.into());
                self
            }

            /// Lets the user sort the rows by this column.
            #[must_use]
            pub fn sortable(mut self) -> Self {
                self.base.sortable = true;
                self
            }

            /// Hides the column on screens narrower than `breakpoint`.
            #[must_use]
            pub fn hide_below(mut self, breakpoint: $crate::schema::Breakpoint) -> Self {
                self.base.hide_below = Some(breakpoint);
                self
            }
        }
    };
}
pub(crate) use column_options;

/// A column shown as text: `TextColumn::make(Product::name)`.
#[derive(Clone, Debug)]
pub struct TextColumn<M> {
    base: ColumnBase,
    description: Option<&'static str>,
    description_relation: Option<Relation>,
    tile: Option<ErasedRecordFn<RowTile>>,
    mono: bool,
    copyable: bool,
    limit: Option<u16>,
    lines: Option<u8>,
    min_width: Option<u16>,
    relation: Option<Relation>,
    url: Option<ErasedUrlResolver>,
    download: bool,
    external: Option<LinkScope>,
    editable: bool,
    mask: Option<MaskMode>,
    month: bool,
    model: PhantomData<fn() -> M>,
}

column_options!(TextColumn);

impl<M: Model> TextColumn<M> {
    pub fn make<T>(column: Column<M, T>) -> Self {
        Self {
            base: ColumnBase::new(&column),
            description: None,
            description_relation: None,
            tile: None,
            mono: false,
            copyable: false,
            limit: None,
            lines: None,
            min_width: None,
            relation: None,
            url: None,
            download: false,
            external: None,
            editable: false,
            mask: None,
            month: false,
            model: PhantomData,
        }
    }

    /// Searched by the table's search box, ignoring accents and case.
    #[must_use]
    pub fn searchable(mut self) -> Self {
        self.base.searchable = true;
        self
    }

    /// Shows another column of the row as a second line, such as the SKU under the name.
    #[must_use]
    pub fn description<T>(mut self, column: Column<M, T>) -> Self {
        self.description = Some(column.name());
        self
    }

    /// Shows the title of another `belongs_to` record of the row as a second line, such as the company under the
    /// customer: `.description_related(Order::company_id, Company::name)`. Its titles load in one query for the page,
    /// within what the user may see in that resource.
    #[must_use]
    pub fn description_related<K, R: Model, V: 'static>(mut self, key: Column<M, K>, title: Column<R, V>) -> Self {
        self.description_relation = Some(Relation::for_column(key.name(), title));
        self
    }

    /// An icon tile before each cell, computed for the record and today's date in the panel's time zone
    /// (`schema/v1` 1.23). Only on the first column of the table.
    #[must_use]
    pub fn tile<F>(mut self, tile: F) -> Self
    where
        F: Fn(&M, laravel::time::civil::Date) -> Option<(Icon, Hue)> + Send + Sync + 'static,
    {
        self.tile = Some(ErasedRecordFn::new(move |record: &M, today| {
            tile(record, today).map(|(icon, hue)| RowTile { icon, hue })
        }));
        self
    }

    /// Monospaced, for codes.
    #[must_use]
    pub fn mono(mut self) -> Self {
        self.mono = true;
        self
    }

    /// The column holds months as `2026-11`: cells show `11/2026` in the panel's language, while sorting,
    /// [`MonthFilter`](crate::MonthFilter), and CSV exports keep the stored value (`schema/v1` 1.23).
    #[must_use]
    pub fn month(mut self) -> Self {
        self.month = true;
        self
    }

    /// Adds a copy button.
    #[must_use]
    pub fn copyable(mut self) -> Self {
        self.copyable = true;
        self
    }

    /// Shows at most `chars` characters (`1..=500`), then an ellipsis; hovering or focusing shows the full text.
    /// Row data (`_rows`, table widgets and CSV exports) still sends the full value.
    #[must_use]
    pub fn limit(mut self, chars: u16) -> Self {
        self.limit = Some(chars);
        self
    }

    /// Wraps the text by words up to `lines` lines (`2..=4`), then an ellipsis; hovering, tapping, or focusing shows the
    /// full text. For values that must be read in the table, such as the content of a bank transfer. Without it a column
    /// keeps to one line; the cards of a phone show the whole text.
    #[must_use]
    pub fn lines(mut self, lines: u8) -> Self {
        self.lines = Some(lines);
        self
    }

    /// Keeps the text at least `pixels` wide (`80..=600`) in a table, without the tile before it; the second line of
    /// [`description`](Self::description) gets the same room. For a column whose second line is longer than the text
    /// above it, such as an email address under a name. The cards of a phone ignore it.
    #[must_use]
    pub fn min_width(mut self, pixels: u16) -> Self {
        self.min_width = Some(pixels);
        self
    }

    /// Shows `title` of the related record instead of the foreign key:
    /// `TextColumn::make(Product::category_id).relationship(Category::name)`. The related model needs a
    /// resource in the panel.
    #[must_use]
    pub fn relationship<R: Model, V: 'static>(mut self, title: Column<R, V>) -> Self {
        self.relation = Some(Relation::for_column(self.base.column, title));
        self
    }

    /// Shows `title` of the related `belongs_to` record instead of the foreign key:
    /// `TextColumn::make(Order::customer_id).belongs_to(Customer::name).sortable().searchable()`.
    /// Searches and sorts run through the related resource's `can_view_any` and `query(user)`.
    #[must_use]
    pub fn belongs_to<R: Model, V: 'static>(self, title: Column<R, V>) -> Self {
        self.relationship(title)
    }

    /// Turns each cell with a valid relative URL into a plain `<a href>` link (bypassing the SPA router).
    /// URLs must start with `/` (not `//`), contain no `\`, whitespace, or control characters, and be at
    /// most 2048 characters; invalid URLs are dropped and logged once per column. CSV exports keep plain text.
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

    /// Lets `.url(..)` open another site: each cell becomes a link in a new tab, marked as leaving the panel. Only
    /// complete `https://` addresses pass; anything else (`http://`, `javascript:`, an address with a user name or
    /// password, a broken one) stays plain text and is logged once per column in a request. Replaces `.download()`.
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

    /// Enables inline cell editing via a controlled popover backed by `PATCH {path}/_records/{resource}/{key}/_cell`,
    /// inheriting validation rules, `disabled_when`, and `visible_when` from the matching field in `Resource::form`.
    #[must_use]
    pub fn editable(mut self) -> Self {
        self.editable = true;
        self
    }

    /// Masks cell values on the server before returning `_rows`, table widgets, custom page tables,
    /// relation tables, global search, and default CSV exports, keeping `keep_start` leading and
    /// `keep_end` trailing characters.
    #[must_use]
    pub fn mask(mut self, keep_start: usize, keep_end: usize) -> Self {
        self.mask = Some(MaskMode::Custom { keep_start, keep_end });
        self
    }

    /// Masks 12-digit Vietnamese citizen IDs on the server (`********1234`), keeping only the last 4 characters.
    #[must_use]
    pub fn mask_vn_id(mut self) -> Self {
        self.mask = Some(MaskMode::VnId);
        self
    }

    /// Masks Vietnamese phone numbers on the server (`090***4567` or `+8490***4567`).
    #[must_use]
    pub fn mask_vn_phone(mut self) -> Self {
        self.mask = Some(MaskMode::VnPhone);
        self
    }
}

impl<M> From<TextColumn<M>> for TableColumn<M> {
    fn from(column: TextColumn<M>) -> Self {
        let name = match &column.relation {
            Some(relation) => relation_key(relation.foreign_key, relation.title),
            None => column.base.column.to_owned(),
        };
        let link = match (column.external, column.download, column.url.is_some()) {
            (Some(_), _, _) => Some(TextLink::External),
            (None, true, _) => Some(TextLink::Download),
            (None, false, true) => Some(TextLink::Page),
            (None, false, false) => None,
        };
        let scope = column.external.unwrap_or_default();
        let editable = column.editable.then_some(EditableCellSpec {
            kind: EditableCellKind::Text,
            required: false,
            min: None,
            max: None,
            step: None,
            max_length: None,
            options: None,
        });
        let kind = ColumnKind::Text {
            description: match &column.description_relation {
                Some(relation) => Some(relation_key(relation.foreign_key, relation.title)),
                None => column.description.map(str::to_owned),
            },
            mono: column.mono,
            copyable: column.copyable,
            limit: column.limit,
            lines: column.lines,
            min_width: column.min_width,
            link,
            editable,
            masked: column.mask.is_some(),
            month: column.month,
        };
        let mut spec = column.base.spec(name, kind, column.relation);
        spec.url = column.url.map(|url| url.with_scope(scope));
        spec.editable = column.editable;
        spec.mask = column.mask;
        spec.schema.tile = column.tile.is_some();
        spec.tile = column.tile;
        spec.description_relation = column.description_relation;
        TableColumn::new(spec)
    }
}

#[cfg(test)]
mod tests {
    use super::is_nullable;

    #[test]
    fn a_field_that_may_be_null_is_told_by_its_type() {
        assert!(is_nullable::<Option<String>>() && is_nullable::<Option<laravel::time::Timestamp>>());
        assert!(!is_nullable::<String>() && !is_nullable::<i64>() && !is_nullable::<Vec<Option<i64>>>());
    }
}
