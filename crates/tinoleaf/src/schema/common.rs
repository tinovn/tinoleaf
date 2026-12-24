use serde::{Deserialize, Serialize};

/// Language of the panel.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Locale {
    Vi,
    En,
}

/// Semantic color; the renderer maps it to its palette.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Color {
    Success,
    Warning,
    Danger,
    Info,
    Neutral,
}

/// Color of an icon tile: it tells kinds apart and says nothing about status (`schema/v1` 1.23).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Hue {
    Green,
    Blue,
    Violet,
    Amber,
    Red,
    Teal,
    Slate,
}

/// Hide a table column below this width: `md` = 768 px, `lg` = 1024 px, `xl` = 1280 px.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Breakpoint {
    Md,
    Lg,
    /// For tables only (`schema/v1` 1.25): the column stays on the cards that phones show below 768 px, and shows again
    /// for a user who turns it on in the column menu.
    Xl,
}

/// Two-layer icon of Tino Design System v2.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Icon {
    Activity,
    Badge,
    Bars,
    Bell,
    Blocks,
    Bolt,
    Bot,
    Calendar,
    Card,
    Chat,
    Check,
    Clipboard,
    Clock,
    Code,
    Coins,
    Cpu,
    Crown,
    Cube,
    Doc,
    Filter,
    Flag,
    Flow,
    Gauge,
    Gear,
    Globe,
    Grid,
    Help,
    Hourglass,
    Inbox,
    Key,
    Layers,
    List,
    Lock,
    Mail,
    Moon,
    Pie,
    Plug,
    Radar,
    Send,
    Server,
    Shield,
    Sliders,
    Sun,
    Tag,
    Template,
    User,
    Users,
    Warning,
}

impl Icon {
    /// Every icon, in the order of the JSON Schema.
    pub const ALL: [Icon; 48] = [
        Icon::Activity,
        Icon::Badge,
        Icon::Bars,
        Icon::Bell,
        Icon::Blocks,
        Icon::Bolt,
        Icon::Bot,
        Icon::Calendar,
        Icon::Card,
        Icon::Chat,
        Icon::Check,
        Icon::Clipboard,
        Icon::Clock,
        Icon::Code,
        Icon::Coins,
        Icon::Cpu,
        Icon::Crown,
        Icon::Cube,
        Icon::Doc,
        Icon::Filter,
        Icon::Flag,
        Icon::Flow,
        Icon::Gauge,
        Icon::Gear,
        Icon::Globe,
        Icon::Grid,
        Icon::Help,
        Icon::Hourglass,
        Icon::Inbox,
        Icon::Key,
        Icon::Layers,
        Icon::List,
        Icon::Lock,
        Icon::Mail,
        Icon::Moon,
        Icon::Pie,
        Icon::Plug,
        Icon::Radar,
        Icon::Send,
        Icon::Server,
        Icon::Shield,
        Icon::Sliders,
        Icon::Sun,
        Icon::Tag,
        Icon::Template,
        Icon::User,
        Icon::Users,
        Icon::Warning,
    ];
}

/// One choice of a select field or filter.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Choice {
    pub value: String,
    pub label: String,
}

impl Choice {
    /// Creates a choice with wire `value` and display `label`.
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
        }
    }
}

/// One choice with an optional helper description, icon, and semantic color (checkbox list and radio fields).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChoiceWithDescription {
    pub value: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Optional icon displayed in `ChoiceButtons` (`schema/v1` 1.20).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    /// Optional semantic color displayed in `ChoiceButtons` (`schema/v1` 1.20).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<Color>,
}

impl ChoiceWithDescription {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            value: value.into(),
            label: label.into(),
            description: None,
            icon: None,
            color: None,
        }
    }

    #[must_use]
    pub fn description(mut self, description: impl Into<String>) -> Self {
        let description = description.into();
        self.description = (!description.is_empty()).then_some(description);
        self
    }

    #[must_use]
    pub fn icon(mut self, icon: Icon) -> Self {
        self.icon = Some(icon);
        self
    }

    #[must_use]
    pub fn color(mut self, color: Color) -> Self {
        self.color = Some(color);
        self
    }
}

pub(crate) fn is_false(flag: &bool) -> bool {
    !*flag
}

pub(crate) fn deserialize_const_true<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<bool, D::Error> {
    let flag = bool::deserialize(deserializer)?;
    if !flag {
        return Err(serde::de::Error::invalid_value(
            serde::de::Unexpected::Bool(false),
            &"true",
        ));
    }
    Ok(true)
}
