---
title: ImageEntry
navTitle: ImageEntry
groupTitle: Infolist entries
description: Read-only image and image grid entry in Go via NewImageEntry for Infolist pages, loading same-origin _files URLs and opening a full-size Dialog viewer on click.
order: 55.7
---

`tinoleaf.NewImageEntry` renders a read-only rounded image (or an image grid with `.Multiple()`) on a record view page (`Infolist`). Infolist data carries the stored key(s); the renderer constructs same-origin `{path}/_files/{resource}/{key}/{field}` URLs (appending `?index=i` for multiple images) to preserve strict `img-src 'self' data:` CSP. Clicking an image opens a `Dialog` lightbox; missing values render `—` like every other entry.

:::showcase entry-image

## Usage {#usage}

```go check="NewInfolistSection,NewImageEntry,Entry,Label,Multiple,ColumnSpanFull"
tinoleaf.NewInfolistSection("Media").
	Entry(tinoleaf.NewImageEntry(&p.ImagePath).Label("Image")).
	Entry(
		tinoleaf.NewImageEntry(&p.Gallery).
			Label("Gallery").
			Multiple().
			ColumnSpanFull(),
	)
```

## Options {#options}

### `NewImageEntry` {#new-image-entry}

Creates an image entry bound to a storage-key pointer (`*string` for a single image, or `*db.JSON[[]string]` / `*[]string` when paired with `.Multiple()`).

```go check="NewImageEntry"
tinoleaf.NewImageEntry(&p.ImagePath)
```

### `Label` {#label}

Sets the display label for the image entry.

```go check="NewImageEntry,Label"
tinoleaf.NewImageEntry(&p.ImagePath).Label("Image")
```

### `Multiple` {#multiple}

Displays a rounded thumbnail grid using `?index=0`, `?index=1`, … and adds previous/next navigation inside the lightbox `Dialog`.

```go check="NewImageEntry,Multiple"
tinoleaf.NewImageEntry(&p.Gallery).Multiple()
```

### `ColumnSpanFull` {#column-span-full}

Spans the full width of a multi-column infolist section.

```go check="NewImageEntry,ColumnSpanFull"
tinoleaf.NewImageEntry(&p.Gallery).ColumnSpanFull()
```

:::cards
- forms/file-upload | FileUpload | File and image upload field for create and edit forms.
- tables/image-column | ImageColumn | Same-origin thumbnail column on list tables.
:::
