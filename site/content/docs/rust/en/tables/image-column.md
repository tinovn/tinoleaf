---
title: ImageColumn
navTitle: ImageColumn
groupTitle: Columns
description: Same-origin thumbnail column in Rust loading URLs from Row.media, supporting rounded square or circular (.circular()) frames with a muted fallback icon.
order: 50.7
---

`ImageColumn` renders a square (`36 × 36 px`) or circular (`.circular()`) thumbnail inside `DataTable`. The server emits the same-origin thumbnail URL in `Row.media[column]` pointing to `{path}/_files/{resource}/{key}/{field}`, preserving strict `img-src 'self' data:` CSP and policy checks. Rows without an image render a muted fallback icon.

:::showcase column-image

## Usage {#usage}

```rust check="ImageColumn,Breakpoint,make,label,circular,hide_below"
ImageColumn::make(Product::image_path)
    .label("Image")

ImageColumn::make(Customer::avatar_path)
    .label("Avatar")
    .circular()
    .hide_below(Breakpoint::Md)
```

## Options {#options}

### `make` {#make}

Creates an image column bound to a storage-key string column (`String` or `Option<String>`).

```rust check="ImageColumn,make"
ImageColumn::make(Product::image_path)
```

### `label` {#label}

Sets the visible table column header.

```rust check="ImageColumn,make,label"
ImageColumn::make(Product::image_path).label("Image")
```

### `circular` {#circular}

Renders a circular frame (`rounded: "full"` in schema v1.5), suited for user or customer avatars. Defaults to a rounded square (`rounded: "md"`).

```rust check="ImageColumn,make,circular"
ImageColumn::make(Customer::avatar_path).circular()
```

### `hide_below` {#hide-below}

Hides the column below `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`), or `Breakpoint::Xl` (`1280 px`).

```rust check="ImageColumn,Breakpoint,make,hide_below"
ImageColumn::make(Product::image_path).hide_below(Breakpoint::Md)
```

:::cards
- forms/file-upload | FileUpload | Private-disk file and image upload field with magic-byte validation.
- infolists/image-entry | ImageEntry | Read-only image or image grid entry with a full-size Dialog viewer.
:::
