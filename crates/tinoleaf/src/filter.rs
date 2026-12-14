//! Table filters, sent as `filter[name]=<value>`. Builders: `SelectFilter`, `TernaryFilter`.

use std::marker::PhantomData;

use crate::column::Relation;
use crate::schema;

/// A filter with what the server needs besides its schema.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct FilterSpec {
    pub(crate) schema: schema::Filter,
    /// Choices of a relationship `select` come from this relation, through the related resource.
    pub(crate) relation: Option<Relation>,
}

/// A filter of a table of model `M`, as [`Table::filter`](crate::Table::filter) takes it. Every filter
/// builder converts into it.
#[derive(Clone, Debug)]
pub struct TableFilter<M> {
    pub(crate) spec: FilterSpec,
    model: PhantomData<fn() -> M>,
}

impl<M> TableFilter<M> {
    #[allow(dead_code, reason = "used by the builders added next to this one")]
    pub(crate) fn new(spec: FilterSpec) -> Self {
        Self {
            spec,
            model: PhantomData,
        }
    }
}
