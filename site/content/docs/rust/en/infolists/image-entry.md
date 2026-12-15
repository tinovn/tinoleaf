---
title: ImageEntry
navTitle: ImageEntry
groupTitle: Infolist entries
description: Read-only image and image grid entry in Rust for Infolist pages, loading same-origin _files URLs and opening a full-size Dialog viewer on click.
order: 55.7
---

`ImageEntry` renders a read-only rounded image (or an image grid with `.multiple()`) on a record view page (`Infolist`). Infolist data carries the stored key(s); the renderer constructs same-origin `{path}/_files/{resource}/{key}/{field}` URLs (appending `?index=i` for multiple images) to preserve strict `img-src 'self' data:` CSP. Clicking an image opens a `Dialog` lightbox; missing values render `—` like every other entry.

:::showcase entry-image

## Usage {#usage}

```rust check="InfolistSection,ImageEntry,make,entry,label,multiple,column_span_full"
InfolistSection::make("Media")
    .entry(ImageEntry::make(Product::image_path).label("Image"))
    .entry(
        ImageEntry::make(Product::gallery)
            .label("Gallery")
            .multiple()
            .column_span_full(),
    )
```

## Options {#options}

### `make` {#make}

Creates an image entry bound to a storage-key column (`Option<String>` for a single image, or `Json<Vec<String>>` when paired with `.multiple()`).

```rust check="ImageEntry,make"
ImageEntry::make(Product::image_path)
```

### `label` {#label}

Sets the display label for the image entry.

```rust check="ImageEntry,make,label"
ImageEntry::make(Product::image_path).label("Image")
```

### `multiple` {#multiple}

Displays a rounded thumbnail grid using `?index=0`, `?index=1`, … and adds previous/next navigation inside the lightbox `Dialog`.

```rust check="ImageEntry,make,multiple"
ImageEntry::make(Product::gallery).multiple()
```

### `column_span_full` {#column-span-full}

Spans the full width of a multi-column infolist section.

```rust check="ImageEntry,make,column_span_full"
ImageEntry::make(Product::gallery).column_span_full()
```

:::cards
- forms/file-upload | FileUpload | File and image upload field for create and edit forms.
- tables/image-column | ImageColumn | Same-origin thumbnail column on list tables.
:::
