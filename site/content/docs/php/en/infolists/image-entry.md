---
title: ImageEntry
navTitle: ImageEntry
groupTitle: Infolist entries
description: Read-only image and image grid entry in PHP via ImageEntry for Infolist pages, loading same-origin _files URLs and opening a full-size Dialog viewer on click.
order: 55.7
---

`ImageEntry::make($column)` renders a read-only rounded image (or an image grid with `->multiple()`) on a record view page (`Infolist`). Infolist data carries the stored key(s); the renderer constructs same-origin `{path}/_files/{resource}/{key}/{field}` URLs (appending `?index=i` for multiple images) to preserve strict `img-src 'self' data:` CSP. Clicking an image opens a `Dialog` lightbox; missing values render `—` like every other entry.

:::showcase entry-image

## Usage {#usage}

```php check="InfolistSection,ImageEntry,entry,label,multiple,columnSpanFull"
InfolistSection::make('Media')
    ->entry(ImageEntry::make('image_path')->label('Image'))
    ->entry(
        ImageEntry::make('gallery')
            ->label('Gallery')
            ->multiple()
            ->columnSpanFull()
    );
```

## Options {#options}

### `ImageEntry::make` {#make}

Creates an image entry bound to a storage-key column name (a string column for a single image, or a JSON array column when paired with `->multiple()`).

```php check="ImageEntry"
ImageEntry::make('image_path');
```

### `label` {#label}

Sets the display label for the image entry.

```php check="ImageEntry,label"
ImageEntry::make('image_path')->label('Image');
```

### `multiple` {#multiple}

Displays a rounded thumbnail grid using `?index=0`, `?index=1`, … and adds previous/next navigation inside the lightbox `Dialog`.

```php check="ImageEntry,multiple"
ImageEntry::make('gallery')->multiple();
```

### `columnSpanFull` {#column-span-full}

Spans the full width of a multi-column infolist section.

```php check="ImageEntry,columnSpanFull"
ImageEntry::make('gallery')->columnSpanFull();
```

:::cards
- forms/file-upload | FileUpload | File and image upload field for create and edit forms.
- tables/image-column | ImageColumn | Same-origin thumbnail column on list tables.
:::
