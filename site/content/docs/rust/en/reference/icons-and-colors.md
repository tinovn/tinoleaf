---
title: Icons, colors and layout tokens
navTitle: Icons and colors
description: Reference all 48 two-layer Icon variants, 5 semantic Color tokens, Breakpoint widths, WidgetSpan sizes, and Locale enums in Rust.
order: 123
---

Tinoleaf exposes typed enums in `tinoleaf::schema` (and re-exports them in `tinoleaf::prelude::*`) corresponding directly to Tino Design System v2 tokens.

## Semantic colors, breakpoints, spans, and locales {#enums}

| Enum | Variants | Meaning |
| --- | --- | --- |
| `Color` | `Success`, `Warning`, `Danger`, `Info`, `Neutral` | Semantic palette tones for `BadgeColumn`, `Stat::color`, and `StatValue::badge` |
| `Breakpoint` | `Md` (`768 px`), `Lg` (`1024 px`), `Xl` (`1280 px`) | Viewport width threshold below which `.hide_below(..)` hides a table column |
| `WidgetSpan` | `Full`, `Main` (2/3), `Side` (1/3) | Dashboard grid column span on `StatsWidget` and `TableWidget` |
| `SortDirection` | `Asc`, `Desc` | Default sort direction passed to `Table::default_sort` |
| `Locale` | `Vi` (default), `En` | Panel UI and server validation language |

## All 48 two-layer `Icon` variants {#icons}

Use `Icon::<Variant>` on `Resource::ICON` and `Stat::icon(..)`:

```rust check="Icon,Activity,Badge,Bars,Bell,Blocks,Bolt,Bot,Calendar,Card,Chat,Check,Clipboard,Clock,Code,Coins,Cpu,Crown,Cube,Doc,Filter,Flag,Flow,Gauge,Gear,Globe,Grid,Help,Hourglass,Inbox,Key,Layers,List,Lock,Mail,Moon,Pie,Plug,Radar,Send,Server,Shield,Sliders,Sun,Tag,Template,User,Users,Warning"
const SAMPLE_ICONS: [Icon; 6] = [
    Icon::Cube,
    Icon::Clipboard,
    Icon::Users,
    Icon::Tag,
    Icon::Coins,
    Icon::Shield,
];
```

| Group | `Icon` variants (`tinoleaf::schema::Icon`) |
| --- | --- |
| Commerce & records | `Badge`, `Bars`, `Calendar`, `Card`, `Clipboard`, `Coins`, `Cube`, `Doc`, `Inbox`, `Layers`, `List`, `Pie`, `Tag`, `Template` |
| People & security | `Crown`, `Key`, `Lock`, `Shield`, `User`, `Users`, `Warning` |
| System & status | `Activity`, `Bell`, `Blocks`, `Bolt`, `Bot`, `Chat`, `Check`, `Clock`, `Code`, `Cpu`, `Filter`, `Flag`, `Flow`, `Gauge`, `Gear`, `Globe`, `Grid`, `Help`, `Hourglass`, `Mail`, `Moon`, `Plug`, `Radar`, `Send`, `Server`, `Sliders`, `Sun` |

:::cards
- resources/navigation-and-labels | Labels, URLs and menu badges | Set `Resource::ICON` and menu groups.
- tables/columns | Columns | Use `Color` and `Breakpoint` on `BadgeColumn` and table columns.
:::
