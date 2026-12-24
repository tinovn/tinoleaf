use std::marker::PhantomData;

use laravel::model::Model;
use serde::Serialize;

use super::{EntrySpec, InfolistEntry};
use crate::app_component::ErasedRecordProps;
use crate::schema::{self, EntryKind};

/// A React component of the app on the view page and in the quick view, over the whole row:
///
/// ```ignore
/// infolist.entry(
///     AppEntry::new("support.documents", |order: &Order, user: &User| {
///         json!({ "order": order.id, "can_upload": OrderPolicy::update(user, order) })
///     })
///     .label("Chứng từ"),
/// )
/// ```
///
/// The app registers the component under that name in `mount({ blocks })`; a name it did not register shows an
/// "unsupported" box and the rest of the page works. The closure runs on each read of a record the user may view,
/// and its props reach the browser: give it only what this user may see. They are a JSON object (`()` for none).
#[derive(Clone, Debug)]
pub struct AppEntry<M> {
    component: String,
    name: String,
    label: Option<String>,
    props: ErasedRecordProps,
    model: PhantomData<fn() -> M>,
}

impl<M: Model> AppEntry<M> {
    /// `component` is lowercase letters and digits in parts joined by `.` or `-`, such as `support.documents`.
    pub fn new<U, P>(component: impl Into<String>, props: impl Fn(&M, &U) -> P + Send + Sync + 'static) -> Self
    where
        U: 'static,
        P: Serialize,
    {
        let component = component.into();
        Self {
            name: component.replace('-', "_"),
            label: None,
            props: ErasedRecordProps::new(component.clone(), props),
            component,
            model: PhantomData,
        }
    }

    /// The entry's key in the infolist, needed when one component is there twice. Default: the component's name,
    /// with `_` for `-`.
    #[must_use]
    pub fn name(mut self, name: impl Into<String>) -> Self {
        self.name = name.into();
        self
    }

    /// Heading above the component. Default: none.
    #[must_use]
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = Some(label.into());
        self
    }
}

impl<M> From<AppEntry<M>> for InfolistEntry<M> {
    fn from(entry: AppEntry<M>) -> Self {
        InfolistEntry::new(EntrySpec {
            schema: schema::Entry {
                name: entry.name,
                label: entry.label,
                span: None,
                kind: EntryKind::App {
                    component: entry.component,
                },
            },
            source: "",
            relation: None,
            json_storage: None,
            url: None,
            props: Some(entry.props),
            display: None,
            color: None,
            related: None,
        })
    }
}
