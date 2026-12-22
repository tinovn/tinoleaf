---
title: Panel appearance
navTitle: Appearance
description: Configure default colour palettes, UI fonts, corner styles, and an optional user Appearance drawer on a Rust Panel.
order: 84
---

Each `Panel<U>` can declare a default colour palette, sans-serif UI font, and corner radius style through `.appearance(Appearance::make()..)`, and optionally enable `.user_choice()` so signed-in users can customize their view live from the account menu without reloading the page. When `.appearance(..)` is omitted, `Boot` JSON and the rendered panel stay byte-for-byte identical to the default.

## Declaring defaults and enabling user choice {#declaring}

```rust check="Panel,make,appearance,Appearance,palette,Palette,Ocean,font,PanelFont,Nunito,corners,Corners,Soft,user_choice,access"
Panel::make("admin")
    .brand("Shop")
    .appearance(
        Appearance::make()
            .palette(Palette::Ocean)
            .font(PanelFont::Nunito)
            .corners(Corners::Soft)
            .user_choice(),
    )
    .access(AdminPolicy::view_panel)
```

Every field on `Appearance` is optional. You can enable `.user_choice()` alone while keeping the panel's existing default colours (including custom `.brand_color(..)` or `.chrome_color(..)`):

```rust check="Panel,make,appearance,Appearance,user_choice,access"
Panel::make("admin")
    .brand("Shop")
    .appearance(Appearance::make().user_choice())
    .access(AdminPolicy::view_panel)
```

## Colour palettes (`Palette`) {#palettes}

The server sends only the palette key; the renderer owns the palette table and feeds each pair through the existing WCAG 2.1 AA (≥ 4.5:1) token generators in both light and dark modes. In dark mode, the seven non-`leaf` palettes also subtly tint dark content surfaces (`canvas`, `panel`, borders) to match the palette hue while leaving light mode, `leaf`, and `brand_color`/`chrome_color`-only panels unchanged. Semantic status colours (`ok`, `warn`, `bad`, `info`) never change with the palette, and no red palette is included so primary buttons are never mistaken for destructive actions.

| JSON key | Rust variant | UI label |
| --- | --- | --- |
| `leaf` | `Palette::Leaf` | Green (original Tino green) |
| `ocean` | `Palette::Ocean` | Blue |
| `indigo` | `Palette::Indigo` | Indigo |
| `violet` | `Palette::Violet` | Violet |
| `lotus` | `Palette::Lotus` | Pink |
| `amber` | `Palette::Amber` | Orange |
| `teal` | `Palette::Teal` | Teal |
| `slate` | `Palette::Slate` | Slate |

## Fonts (`PanelFont`) and corners (`Corners`) {#fonts-and-corners}

All optional fonts are self-hosted `.woff2` variable subsets inside the embedded renderer bundle (keeping CSP `font-src 'self'`), with complete Vietnamese diacritics and equal-width tabular digits so money columns align vertically. Browsers fetch a font file only when it is actually used; default panels request zero extra fonts.

| JSON key | Rust variant | Description |
| --- | --- | --- |
| `inter` | `PanelFont::Inter` | Inter (default) |
| `nunito` | `PanelFont::Nunito` | Nunito (rounded) |
| `plex` | `PanelFont::Plex` | IBM Plex Sans (technical) |
| `source` | `PanelFont::Source` | Source Sans 3 (compact) |
| `system` | `PanelFont::System` | System font |

Corner styles are `Corners::Round` (`"round"`, default pill controls) and `Corners::Soft` (`"soft"`, compact radii via `data-corner="soft"`).

## Storage scope and boot checks {#storage-and-checks}

- **Per-panel browser storage:** when `.user_choice()` is enabled, an **Appearance** item appears next to **Profile** in the account menu. Changes apply immediately and persist only the overridden keys in `localStorage` under `tinoleaf.appearance.<panel id>` (light/dark/system mode continues using `tinoleaf.theme`). Disabling `.user_choice()` ignores any previously stored values.
- **Auth screens keep panel defaults:** sign-in, forgot-password, and reset-password pages always render with the panel's declared defaults and ignore personal browser choices.
- **Boot validation (`Panel::check`):** combining `Appearance::palette(..)` with `Panel::brand_color(..)` or `Panel::chrome_color(..)` halts boot with an explicit error asking you to remove one of them.

:::cards
- panels | Panels | Review all `Panel` configuration methods.
- panels/boot-checks | Boot checks | See every startup validation `Panel::check` runs before serving requests.
- panels/multiple-panels | Multiple panels | Each panel keeps its own appearance defaults and browser storage key by `panel.id`.
:::
