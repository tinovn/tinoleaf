//! [`RecordTitle`]: what names a record of a resource.

use std::marker::PhantomData;

use laravel::model::{Column, Model};

use crate::column::Relation;

#[derive(Clone, Debug)]
pub(crate) enum TitlePart {
    Column(&'static str),
    Related(Relation),
}

impl TitlePart {
    pub(crate) fn relation(&self) -> Option<&Relation> {
        match self {
            Self::Related(relation) => Some(relation),
            Self::Column(_) => None,
        }
    }
}

/// What names a record, for [`Resource::record_title`](crate::Resource::record_title): the parts are joined by a comma,
/// and an empty part is left out.
///
/// ```ignore
/// // "Trần Thu Hà, 21/12/2026"
/// RecordTitle::new()
///     .related(DailyReport::person_id, Person::name)
///     .column(DailyReport::day)
/// ```
#[derive(Clone, Debug)]
pub struct RecordTitle<M> {
    pub(crate) parts: Vec<TitlePart>,
    model: PhantomData<fn() -> M>,
}

impl<M> Default for RecordTitle<M> {
    fn default() -> Self {
        Self {
            parts: Vec::new(),
            model: PhantomData,
        }
    }
}

impl<M: Model> RecordTitle<M> {
    /// Without parts: the first table column a person can read, never a UUID.
    pub fn new() -> Self {
        Self::default()
    }

    /// A field of the record: a date in the panel's language, a badge by its label, masked when the table masks it.
    #[must_use]
    pub fn column<T>(mut self, column: Column<M, T>) -> Self {
        self.parts.push(TitlePart::Column(column.name()));
        self
    }

    /// The title of a `belongs_to` record, within what the user may see in its resource.
    #[must_use]
    pub fn related<K, R: Model, V: 'static>(mut self, key: Column<M, K>, title: Column<R, V>) -> Self {
        self.parts
            .push(TitlePart::Related(Relation::for_column(key.name(), title)));
        self
    }
}
