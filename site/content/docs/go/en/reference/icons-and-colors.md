---
title: Icons, colors and layout tokens
navTitle: Icons and colors
description: Reference all 48 two-layer schema.Icon constants, 5 semantic schema.Color tokens, Breakpoint widths, WidgetSpan sizes, and Locale constants in Go.
order: 123
---

Tinoleaf exposes typed constants in `github.com/tinovn/tinoleaf/go/schema` and `github.com/tinovn/tinoleaf/go` corresponding directly to Tino Design System v2 tokens.

## Semantic colors, breakpoints, spans, and locales {#enums}

| Type | Constants | Meaning |
| --- | --- | --- |
| `schema.Color` | `ColorSuccess`, `ColorWarning`, `ColorDanger`, `ColorInfo`, `ColorNeutral` | Semantic palette tones for `NewBadgeColumn`, `Stat.Color`, and `StatValue.Badge` |
| `schema.Breakpoint` | `BreakpointMd` (`768 px`), `BreakpointLg` (`1024 px`), `BreakpointXl` (`1280 px`) | Viewport width threshold below which `.HideBelow(..)` hides a table column |
| `schema.WidgetSpan` | `WidgetSpanFull`, `WidgetSpanMain` (2/3), `WidgetSpanSide` (1/3) | Dashboard grid column span on `StatsWidget` and `TableWidget` |
| `tinoleaf.SortDirection` | `tinoleaf.Asc`, `tinoleaf.Desc` | Default sort direction passed to `Table.DefaultSort` |
| `tinoleaf.Locale` | `tinoleaf.Vi` (default), `tinoleaf.En` | Panel UI and server validation language |

## All 48 two-layer `schema.Icon` constants {#icons}

Use `schema.Icon<Name>` on `Resource.Icon` and `Stat.Icon(..)`:

```go check="Icon,IconActivity,IconBadge,IconBars,IconBell,IconBlocks,IconBolt,IconBot,IconCalendar,IconCard,IconChat,IconCheck,IconClipboard,IconClock,IconCode,IconCoins,IconCpu,IconCrown,IconCube,IconDoc,IconFilter,IconFlag,IconFlow,IconGauge,IconGear,IconGlobe,IconGrid,IconHelp,IconHourglass,IconInbox,IconKey,IconLayers,IconList,IconLock,IconMail,IconMoon,IconPie,IconPlug,IconRadar,IconSend,IconServer,IconShield,IconSliders,IconSun,IconTag,IconTemplate,IconUser,IconUsers,IconWarning"
var sampleIcons = []schema.Icon{
	schema.IconCube,
	schema.IconClipboard,
	schema.IconUsers,
	schema.IconTag,
	schema.IconCoins,
	schema.IconShield,
}
```

| Group | `schema.Icon` constants (`github.com/tinovn/tinoleaf/go/schema`) |
| --- | --- |
| Commerce & records | `IconBadge`, `IconBars`, `IconCalendar`, `IconCard`, `IconClipboard`, `IconCoins`, `IconCube`, `IconDoc`, `IconInbox`, `IconLayers`, `IconList`, `IconPie`, `IconTag`, `IconTemplate` |
| People & security | `IconCrown`, `IconKey`, `IconLock`, `IconShield`, `IconUser`, `IconUsers`, `IconWarning` |
| System & status | `IconActivity`, `IconBell`, `IconBlocks`, `IconBolt`, `IconBot`, `IconChat`, `IconCheck`, `IconClock`, `IconCode`, `IconCpu`, `IconFilter`, `IconFlag`, `IconFlow`, `IconGauge`, `IconGear`, `IconGlobe`, `IconGrid`, `IconHelp`, `IconHourglass`, `IconMail`, `IconMoon`, `IconPlug`, `IconRadar`, `IconSend`, `IconServer`, `IconSliders`, `IconSun` |

:::cards
- resources/navigation-and-labels | Labels, URLs and menu badges | Set `Resource.Icon` and menu groups.
- tables/columns | Columns | Use `schema.Color` and `schema.Breakpoint` on `NewBadgeColumn` and table columns.
:::
