---
title: Icons, colors, and frames
navTitle: Icons & colors
description: Browse all 48 Tinoleaf\Schema\Icon two-tone enum cases, 5 Color tones, Breakpoint, WidgetSpan, SortDirection, and Locale in Tinoleaf PHP.
order: 123
---

Tinoleaf PHP exposes backed enums under `Tinoleaf\Schema\` and `Tinoleaf\Tables\` that map directly to Tino Design System v2 tokens.

## Semantic colors, breakpoints, widget spans, and locales {#enums}

| Enum | Cases | Purpose |
| --- | --- | --- |
| `Tinoleaf\Schema\Color` | `Color::Success`, `Color::Warning`, `Color::Danger`, `Color::Info`, `Color::Neutral` | Five semantic tones for `BadgeColumn`, `BadgeEntry`, `Action::color()`, `Stat::color()`, and `StatValue::badge()` |
| `Tinoleaf\Schema\Breakpoint` | `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`), `Breakpoint::Xl` (`1280 px`) | Viewport threshold below which `->hideBelow(...)` hides a table column |
| `Tinoleaf\Schema\WidgetSpan` | `WidgetSpan::Full`, `WidgetSpan::Main` (2/3), `WidgetSpan::Side` (1/3) | Dashboard grid span for `StatsWidget`, `ChartWidget`, and `TableWidget` |
| `Tinoleaf\Tables\SortDirection` | `SortDirection::Asc`, `SortDirection::Desc` | Default sort direction in `Table::defaultSort()` |
| `Tinoleaf\Schema\Locale` | `Locale::Vi` (default), `Locale::En` | Panel UI and server-message locale |

## All 48 two-tone `Tinoleaf\Schema\Icon` cases {#icon-list}

Use `Icon::<Name>` on `Resource::$icon`, `Panel::cluster()`, `Tab::icon()`, `Action::icon()`, and `Stat::icon()`:

```php check="Icon"
use Tinoleaf\Schema\Icon;

$sampleIcons = [
    Icon::Cube,
    Icon::Clipboard,
    Icon::Users,
    Icon::Tag,
    Icon::Coins,
    Icon::Shield,
];
```

| Group | `Tinoleaf\Schema\Icon` cases |
| --- | --- |
| Business & data | `Badge`, `Bars`, `Calendar`, `Card`, `Clipboard`, `Coins`, `Cube`, `Doc`, `Inbox`, `Layers`, `List`, `Pie`, `Tag`, `Template` |
| Users & security | `Crown`, `Key`, `Lock`, `Shield`, `User`, `Users`, `Warning` |
| System & status | `Activity`, `Bell`, `Blocks`, `Bolt`, `Bot`, `Chat`, `Check`, `Clock`, `Code`, `Cpu`, `Filter`, `Flag`, `Flow`, `Gauge`, `Gear`, `Globe`, `Grid`, `Help`, `Hourglass`, `Mail`, `Moon`, `Plug`, `Radar`, `Send`, `Server`, `Sliders`, `Sun` |

:::cards
- resources/navigation-and-labels | Navigation and labels | Attach `Resource::$icon` and navigation groups to resources.
- tables/columns | Columns | Use `Color` and `Breakpoint` on `BadgeColumn` and table columns.
:::
