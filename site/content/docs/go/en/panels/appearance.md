---
title: Panel appearance
navTitle: Appearance
description: Configure default colour palettes, UI fonts, corner styles, and an optional user Appearance drawer on a Go Panel.
order: 84
---

Each `*tinoleaf.Panel[U]` can declare a default colour palette, sans-serif UI font, and corner radius style through `.Appearance(tinoleaf.NewAppearance()..)`, and optionally enable `.UserChoice()` so signed-in users can customize their view live from the account menu without reloading the page. When `.Appearance(..)` is omitted, `Boot` JSON and the rendered panel stay byte-for-byte identical to the default.

## Declaring defaults and enabling user choice {#declaring}

```go check="NewPanel,Brand,Appearance,NewAppearance,Palette,PaletteOcean,Font,FontNunito,Corners,CornersSoft,UserChoice,Access"
tinoleaf.NewPanel[models.User]("admin").
	Brand("Shop").
	Appearance(
		tinoleaf.NewAppearance().
			Palette(tinoleaf.PaletteOcean).
			Font(tinoleaf.FontNunito).
			Corners(tinoleaf.CornersSoft).
			UserChoice(),
	).
	Access(policies.ViewPanel)
```

Every field on `Appearance` is optional. You can enable `.UserChoice()` alone while keeping the panel's existing default colours (including custom `.BrandColor(..)` or `.ChromeColor(..)`):

```go check="NewPanel,Brand,Appearance,NewAppearance,UserChoice,Access"
tinoleaf.NewPanel[models.User]("admin").
	Brand("Shop").
	Appearance(tinoleaf.NewAppearance().UserChoice()).
	Access(policies.ViewPanel)
```

## Colour palettes (`Palette`) {#palettes}

The server sends only the palette key; the renderer owns the palette table and feeds each pair through the existing WCAG 2.1 AA (≥ 4.5:1) token generators in both light and dark modes. In dark mode, the seven non-`leaf` palettes also subtly tint dark content surfaces (`canvas`, `panel`, borders) to match the palette hue while leaving light mode, `leaf`, and `BrandColor`/`ChromeColor`-only panels unchanged. Semantic status colours (`ok`, `warn`, `bad`, `info`) never change with the palette, and no red palette is included so primary buttons are never mistaken for destructive actions.

| JSON key | Go constant | UI label |
| --- | --- | --- |
| `leaf` | `tinoleaf.PaletteLeaf` | Green (original Tino green) |
| `ocean` | `tinoleaf.PaletteOcean` | Blue |
| `indigo` | `tinoleaf.PaletteIndigo` | Indigo |
| `violet` | `tinoleaf.PaletteViolet` | Violet |
| `lotus` | `tinoleaf.PaletteLotus` | Pink |
| `amber` | `tinoleaf.PaletteAmber` | Orange |
| `teal` | `tinoleaf.PaletteTeal` | Teal |
| `slate` | `tinoleaf.PaletteSlate` | Slate |

## Fonts (`PanelFont`) and corners (`Corners`) {#fonts-and-corners}

All optional fonts are self-hosted `.woff2` variable subsets embedded in `go/dist` (keeping CSP `font-src 'self'`), with complete Vietnamese diacritics and equal-width tabular digits so money columns align vertically. Browsers fetch a font file only when it is actually used; default panels request zero extra fonts.

| JSON key | Go constant | Description |
| --- | --- | --- |
| `inter` | `tinoleaf.FontInter` | Inter (default) |
| `nunito` | `tinoleaf.FontNunito` | Nunito (rounded) |
| `plex` | `tinoleaf.FontPlex` | IBM Plex Sans (technical) |
| `source` | `tinoleaf.FontSource` | Source Sans 3 (compact) |
| `system` | `tinoleaf.FontSystem` | System font |

Corner styles are `tinoleaf.CornersRound` (`"round"`, default pill controls) and `tinoleaf.CornersSoft` (`"soft"`, compact radii via `data-corner="soft"`).

## Storage scope and boot checks {#storage-and-checks}

- **Per-panel browser storage:** when `.UserChoice()` is enabled, an **Appearance** item appears next to **Profile** in the account menu. Changes apply immediately and persist only the overridden keys in `localStorage` under `tinoleaf.appearance.<panel id>` (light/dark/system mode continues using `tinoleaf.theme`). Disabling `.UserChoice()` ignores any previously stored values.
- **Auth screens keep panel defaults:** sign-in, forgot-password, and reset-password pages always render with the panel's declared defaults and ignore personal browser choices.
- **Boot validation (`tinoleaf.New`):** combining `Appearance.Palette(..)` with `Panel.BrandColor(..)` or `Panel.ChromeColor(..)` halts startup with an explicit error asking you to remove one of them; `Appearance(nil)` and unsupported enum values are also rejected at startup.

:::cards
- panels | Panels | Review all `NewPanel` configuration methods.
- panels/boot-checks | Boot checks | See every startup check `tinoleaf.New` performs during `laravel.New`.
- panels/multiple-panels | Multiple panels | Each panel keeps its own appearance defaults and browser storage key by `panel.id`.
:::
