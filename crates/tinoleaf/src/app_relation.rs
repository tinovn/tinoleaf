//! A React component of the host application standing among the relations of a record
//! ([`RelationManager::app`](crate::RelationManager::app)).

use std::fmt;
use std::sync::Arc;

use laravel::model::Model;
use serde::Serialize;
use serde_json::{Map, Value};

use crate::app_component::{RecordProps, props_object};
use crate::relation_manager::{Managed, RelationManager};
use crate::schema::{AppSection, Icon};

/// Boot-time metadata inspected by [`Panel::check`](crate::Panel::check).
pub(crate) struct AppRelationCheckInfo {
    pub(crate) name: String,
    pub(crate) component: String,
    pub(crate) title: String,
}

type Visible<M, U> = Arc<dyn Fn(&M, &U) -> bool + Send + Sync>;

/// A React component as a section of its own on the view page, returned by
/// [`RelationManager::app`](crate::RelationManager::app).
pub struct AppRelation<M, U> {
    pub(crate) name: String,
    component: String,
    pub(crate) title: String,
    icon: Option<Icon>,
    visible: Option<Visible<M, U>>,
    props: RecordProps<M, U>,
}

impl<M, U> Clone for AppRelation<M, U> {
    fn clone(&self) -> Self {
        Self {
            name: self.name.clone(),
            component: self.component.clone(),
            title: self.title.clone(),
            icon: self.icon,
            visible: self.visible.clone(),
            props: Arc::clone(&self.props),
        }
    }
}

impl<M, U> fmt::Debug for AppRelation<M, U> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("AppRelation")
            .field("name", &self.name)
            .field("component", &self.component)
            .finish_non_exhaustive()
    }
}

impl<M: Model, U: Send + Sync + 'static> AppRelation<M, U> {
    pub(crate) fn new<P: Serialize>(
        name: String,
        component: String,
        props: impl Fn(&M, &U) -> P + Send + Sync + 'static,
    ) -> Self {
        let reported = component.clone();
        Self {
            name,
            component,
            title: String::new(),
            icon: None,
            visible: None,
            props: Arc::new(move |record, user| props_object(&reported, props(record, user))),
        }
    }
}

impl<M, U> AppRelation<M, U> {
    /// Text of the tab, or heading of the card. Required.
    #[must_use]
    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.title = title.into();
        self
    }

    /// Icon beside the heading of the card.
    #[must_use]
    pub fn icon(mut self, icon: Icon) -> Self {
        self.icon = Some(icon);
        self
    }

    /// Who sees the section on this record. Anyone else gets neither the tab nor the props. Default: everyone who may
    /// view the record.
    #[must_use]
    pub fn visible(mut self, visible: impl Fn(&M, &U) -> bool + Send + Sync + 'static) -> Self {
        self.visible = Some(Arc::new(visible));
        self
    }

    pub(crate) fn check_info(&self) -> AppRelationCheckInfo {
        AppRelationCheckInfo {
            name: self.name.clone(),
            component: self.component.clone(),
            title: self.title.clone(),
        }
    }

    pub(crate) fn icon_value(&self) -> Option<Icon> {
        self.icon
    }

    pub(crate) fn is_visible(&self, record: &M, user: &U) -> bool {
        self.visible.as_ref().is_none_or(|visible| visible(record, user))
    }

    pub(crate) fn props(&self, record: &M, user: &U) -> Map<String, Value> {
        (self.props)(record, user)
    }

    pub(crate) fn schema(&self, position: usize) -> AppSection {
        AppSection {
            name: self.name.clone(),
            title: self.title.clone(),
            component: self.component.clone(),
            icon: self.icon,
            position,
        }
    }
}

impl<M, U> From<AppRelation<M, U>> for RelationManager<M, U> {
    fn from(section: AppRelation<M, U>) -> Self {
        Self(Managed::App(section))
    }
}
