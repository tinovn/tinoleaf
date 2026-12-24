use serde::{Deserialize, Serialize};

use super::common::{Color, Icon, is_false};
use super::form::Field;

/// Confirmation style shown before running a custom action.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ActionConfirmKind {
    Confirm,
    TypeName,
    Reason,
}

/// Confirmation dialog shown before running a custom action.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ActionConfirm {
    pub kind: ActionConfirmKind,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub confirm_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cancel_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_reason: Option<u16>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct CustomActionWire {
    name: String,
    label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    icon: Option<Icon>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    color: Option<Color>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    confirm: Option<ActionConfirm>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    fields: Vec<Field>,
    #[serde(default, skip_serializing_if = "is_false")]
    link: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    url: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    new_tab: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    external: bool,
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum CustomActionRef<'a> {
    Custom {
        name: &'a str,
        label: &'a str,
        #[serde(skip_serializing_if = "Option::is_none")]
        icon: Option<Icon>,
        #[serde(skip_serializing_if = "Option::is_none")]
        color: Option<Color>,
        #[serde(skip_serializing_if = "Option::is_none")]
        confirm: Option<&'a ActionConfirm>,
        #[serde(skip_serializing_if = "<[_]>::is_empty")]
        fields: &'a [Field],
        #[serde(skip_serializing_if = "is_false")]
        link: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        url: Option<&'a str>,
        #[serde(skip_serializing_if = "is_false")]
        new_tab: bool,
        #[serde(skip_serializing_if = "is_false")]
        external: bool,
    },
}

/// Server-declared custom action on a row, page header, or bulk selection.
#[derive(Clone, Debug, PartialEq)]
pub struct CustomAction {
    pub name: String,
    pub label: String,
    pub icon: Option<Icon>,
    pub color: Option<Color>,
    pub confirm: Option<ActionConfirm>,
    pub fields: Vec<Field>,
    /// True when the action is a plain `<a href>` link rather than a `POST _action` call.
    pub link: bool,
    /// Address computed for the current record; present only in `Page.actions`.
    pub url: Option<String>,
    /// True when a link action opens in a new browser tab.
    pub new_tab: bool,
    /// True when a link action of a record opens another site: its address is a complete `https://` one
    /// (`schema/v1` 1.23).
    pub external: bool,
}

impl From<CustomActionWire> for CustomAction {
    fn from(wire: CustomActionWire) -> Self {
        Self {
            name: wire.name,
            label: wire.label,
            icon: wire.icon,
            color: wire.color,
            confirm: wire.confirm,
            fields: wire.fields,
            link: wire.link,
            url: wire.url,
            new_tab: wire.new_tab,
            external: wire.external,
        }
    }
}

impl Serialize for CustomAction {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        CustomActionRef::Custom {
            name: &self.name,
            label: &self.label,
            icon: self.icon,
            color: self.color,
            confirm: self.confirm.as_ref(),
            fields: &self.fields,
            link: self.link,
            url: self.url.as_deref(),
            new_tab: self.new_tab,
            external: self.external,
        }
        .serialize(serializer)
    }
}

impl<'de> Deserialize<'de> for CustomAction {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(tag = "type", rename_all = "snake_case")]
        enum Wire {
            Custom(CustomActionWire),
        }
        let Wire::Custom(wire) = Wire::deserialize(deserializer)?;
        Ok(wire.into())
    }
}

// Keeping `CustomAction` unboxed preserves the public v0.2 `RowAction::Custom(CustomAction)` variant signature.
#[allow(clippy::large_enum_variant)]
#[derive(Clone, Debug, PartialEq)]
pub enum RowAction {
    View,
    Edit,
    Delete,
    Restore,
    ForceDelete,
    Custom(CustomAction),
}

impl Serialize for RowAction {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        #[derive(Serialize)]
        #[serde(tag = "type", rename_all = "snake_case")]
        enum Builtin {
            View,
            Edit,
            Delete,
            Restore,
            ForceDelete,
        }
        match self {
            Self::View => Builtin::View.serialize(serializer),
            Self::Edit => Builtin::Edit.serialize(serializer),
            Self::Delete => Builtin::Delete.serialize(serializer),
            Self::Restore => Builtin::Restore.serialize(serializer),
            Self::ForceDelete => Builtin::ForceDelete.serialize(serializer),
            Self::Custom(action) => action.serialize(serializer),
        }
    }
}

impl<'de> Deserialize<'de> for RowAction {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(tag = "type", rename_all = "snake_case")]
        enum Wire {
            View,
            Edit,
            Delete,
            Restore,
            ForceDelete,
            Custom(Box<CustomActionWire>),
        }
        match Wire::deserialize(deserializer)? {
            Wire::View => Ok(Self::View),
            Wire::Edit => Ok(Self::Edit),
            Wire::Delete => Ok(Self::Delete),
            Wire::Restore => Ok(Self::Restore),
            Wire::ForceDelete => Ok(Self::ForceDelete),
            Wire::Custom(wire) => Ok(Self::Custom((*wire).into())),
        }
    }
}

// Keeping `CustomAction` unboxed preserves the public v0.2 `BulkAction::Custom(CustomAction)` variant signature.
#[allow(clippy::large_enum_variant)]
#[derive(Clone, Debug, PartialEq)]
pub enum BulkAction {
    BulkDelete,
    BulkRestore,
    BulkForceDelete,
    Custom(CustomAction),
}

impl Serialize for BulkAction {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        #[derive(Serialize)]
        #[serde(tag = "type", rename_all = "snake_case")]
        enum Builtin {
            #[serde(rename = "bulk_delete")]
            Delete,
            #[serde(rename = "bulk_restore")]
            Restore,
            #[serde(rename = "bulk_force_delete")]
            ForceDelete,
        }
        match self {
            Self::BulkDelete => Builtin::Delete.serialize(serializer),
            Self::BulkRestore => Builtin::Restore.serialize(serializer),
            Self::BulkForceDelete => Builtin::ForceDelete.serialize(serializer),
            Self::Custom(action) => action.serialize(serializer),
        }
    }
}

impl<'de> Deserialize<'de> for BulkAction {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(tag = "type", rename_all = "snake_case")]
        enum Wire {
            BulkDelete,
            BulkRestore,
            BulkForceDelete,
            Custom(Box<CustomActionWire>),
        }
        match Wire::deserialize(deserializer)? {
            Wire::BulkDelete => Ok(Self::BulkDelete),
            Wire::BulkRestore => Ok(Self::BulkRestore),
            Wire::BulkForceDelete => Ok(Self::BulkForceDelete),
            Wire::Custom(wire) => Ok(Self::Custom((*wire).into())),
        }
    }
}
