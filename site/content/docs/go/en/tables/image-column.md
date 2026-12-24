---
title: ImageColumn
navTitle: ImageColumn
groupTitle: Columns
description: Same-origin thumbnail column in Go via NewImageColumn loading URLs from Row.Media, supporting rounded square or circular (.Circular()) frames with a muted fallback icon.
order: 50.7
---

`tinoleaf.NewImageColumn` renders a square (`36 × 36 px`) or circular (`.Circular()`) thumbnail inside `DataTable`. The server emits the same-origin thumbnail URL in `Row.Media[column]` pointing to `{path}/_files/{resource}/{key}/{field}`, preserving strict `img-src 'self' data:` CSP and policy checks. Rows without an image render a muted fallback icon.

:::showcase column-image

## Usage {#usage}

```go check="NewImageColumn,Label,Circular,HideBelow,BreakpointMd"
tinoleaf.NewImageColumn(&p.ImagePath).
	Label("Image")

tinoleaf.NewImageColumn(&c.AvatarPath).
	Label("Avatar").
	Circular().
	HideBelow(schema.BreakpointMd)
```

## Options {#options}

### `NewImageColumn` {#new-image-column}

Creates an image column bound to a storage-key string pointer (`*string` or `**string`).

```go check="NewImageColumn"
tinoleaf.NewImageColumn(&p.ImagePath)
```

### `Label` {#label}

Sets the visible table column header.

```go check="NewImageColumn,Label"
tinoleaf.NewImageColumn(&p.ImagePath).Label("Image")
```

### `Circular` {#circular}

Renders a circular frame (`rounded: "full"` in schema v1.5), suited for user or customer avatars. Defaults to a rounded square (`rounded: "md"`).

```go check="NewImageColumn,Circular"
tinoleaf.NewImageColumn(&c.AvatarPath).Circular()
```

### `HideBelow` {#hide-below}

Hides the column below `schema.BreakpointMd` (`768 px`), `schema.BreakpointLg` (`1024 px`), or `schema.BreakpointXl` (`1280 px`).

```go check="NewImageColumn,HideBelow,BreakpointMd"
tinoleaf.NewImageColumn(&p.ImagePath).HideBelow(schema.BreakpointMd)
```

:::cards
- forms/file-upload | FileUpload | Private-disk file and image upload field with magic-byte validation.
- infolists/image-entry | ImageEntry | Read-only image or image grid entry with a full-size Dialog viewer.
:::
