//! React components of the host application drawn on a custom page ([`CustomPage::app`](crate::CustomPage::app))
//! or a record's view page ([`AppEntry`](crate::AppEntry), [`RelationManager::app`](crate::RelationManager::app)): the name they are registered under and their props.

use std::any::{Any, TypeId, type_name};
use std::fmt;
use std::sync::Arc;

use serde::Serialize;
use serde_json::{Map, Value};

/// `^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$`, at most 64 characters (`$defs/AppComponentName`).
pub(crate) fn valid_component(name: &str) -> bool {
    name.len() <= 64
        && name.starts_with(|c: char| c.is_ascii_lowercase())
        && name
            .split(['.', '-'])
            .all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

/// Why a component name is refused at boot, with the name.
pub(crate) fn component_error(name: &str) -> String {
    format!(
        "component `{name}` must be lowercase letters and digits in parts joined by `.` or `-`, such as \
         `support.inbox`, at most 64 characters"
    )
}

/// `props` as the JSON object a component receives; `()` gives an empty one. Anything else is a mistake in the
/// app: it is reported, and the component gets no props rather than the whole page failing.
pub(crate) fn props_object(component: &str, props: impl Serialize) -> Map<String, Value> {
    let error = match serde_json::to_value(props) {
        Ok(Value::Object(props)) => return props,
        Ok(Value::Null) => return Map::new(),
        Ok(_) => laravel::Error::msg("the props are not a JSON object"),
        Err(error) => error.into(),
    };
    laravel::report(error.context(format!("Tinoleaf: props of the component `{component}`")));
    Map::new()
}

pub(crate) type RecordProps<M, U> = Arc<dyn Fn(&M, &U) -> Map<String, Value> + Send + Sync>;

/// The props closure of an [`AppEntry`](crate::AppEntry) without its model and user types, as `EntrySpec` keeps
/// it. [`Panel::check`](crate::Panel::check) compares the user type with the resource's.
#[derive(Clone)]
pub(crate) struct ErasedRecordProps {
    build: Arc<dyn Any + Send + Sync>,
    pub(crate) user: (TypeId, &'static str),
}

impl fmt::Debug for ErasedRecordProps {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ErasedRecordProps").finish_non_exhaustive()
    }
}

impl ErasedRecordProps {
    pub(crate) fn new<M: 'static, U: 'static, P: Serialize>(
        component: String,
        props: impl Fn(&M, &U) -> P + Send + Sync + 'static,
    ) -> Self {
        let build: RecordProps<M, U> = Arc::new(move |record, user| props_object(&component, props(record, user)));
        Self {
            build: Arc::new(build),
            user: (TypeId::of::<U>(), type_name::<U>()),
        }
    }

    pub(crate) fn build<M: 'static, U: 'static>(&self, record: &M, user: &U) -> Option<Map<String, Value>> {
        self.build
            .downcast_ref::<RecordProps<M, U>>()
            .map(|build| build(record, user))
    }
}

#[cfg(test)]
mod tests {
    use super::valid_component;

    #[test]
    fn component_names_follow_the_schema_pattern() {
        for name in ["inbox", "support.inbox", "crm.deal-board2", "a1.b2"] {
            assert!(valid_component(name), "{name}");
        }
        let long = "a".repeat(65);
        for name in [
            "", "Inbox", "1inbox", ".inbox", "inbox.", "a..b", "a_b", "a b", "hộp", &long,
        ] {
            assert!(!valid_component(name), "{name}");
        }
    }
}
