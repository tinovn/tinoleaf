---
title: FileUpload
navTitle: FileUpload
groupTitle: Fields
description: PHP FileUpload builder storing files on a private Laravel Storage disk outside webroot with magic-byte checks, hard SVG/HTML blocking, and strict CSP img-src 'self'.
order: 40.85
---

`FileUpload::make($name)` lets operators drag-and-drop or choose one or more files or images on create and edit forms. The model column stores a storage key string (single file) or a JSON string array (multiple files with `->multiple()`). Each selected file is staged first via `POST {path}/_uploads/{resource}/{field}` (with `?record={key}` on edit forms) and committed only when the form is saved.

:::showcase field-file-upload

## Usage {#usage}

```php check="FileUpload,label,image,disk,directory,maxKb,multiple,maxFiles,acceptedTypes"
$cover = FileUpload::make('image_path')
    ->label('Product image')
    ->image()
    ->disk('local')
    ->directory('products')
    ->maxKb(2048);

$attachments = FileUpload::make('attachments')
    ->label('Attachments')
    ->multiple()
    ->maxFiles(5)
    ->maxKb(5120)
    ->acceptedTypes('application/pdf', 'image/jpeg', 'image/png');
```

## Options {#options}

### `FileUpload::make` {#make}

Binds a file upload field to a storage-key string column for a single file, or a JSON string-array column when combined with `->multiple()`.

```php check="FileUpload"
FileUpload::make('image_path');
```

### `image` {#image}

Enables image mode: shows the **Choose image** button, renders square thumbnail previews in the form, and defaults to the four safe raster image types (`image/jpeg`, `image/png`, `image/webp`, `image/gif`, max `8192 × 8192`) with a default `5120 KB` (`5 MB`) limit.

```php check="FileUpload,label,image,maxKb"
FileUpload::make('image_path')
    ->label('Product image')
    ->image()
    ->maxKb(2048);
```

### `multiple` and `maxFiles` {#multiple}

Allows selecting or dropping multiple files, keyboard reordering with up/down buttons, and capping the total file count (`1..20`; defaults to `1` without `->multiple()`).

```php check="FileUpload,multiple,maxFiles,acceptedTypes"
FileUpload::make('attachments')
    ->multiple()
    ->maxFiles(5)
    ->acceptedTypes('application/pdf', 'image/jpeg', 'image/png');
```

### `disk`, `directory`, `maxKb`, and `acceptedTypes` {#storage-and-limits}

- `->disk('local')` — targets a private disk from Laravel's `config/filesystems.php` (defaults to `'local'`, outside the public webroot).
- `->directory('products')` — relative key prefix on the disk (restricted to `[a-z0-9_/-]`; rejects `..` and leading `/` at boot; defaults to `"tinoleaf/{resource}/{$name}"`).
- `->maxKb($n)` — per-file size limit in kilobytes (defaults to `5120 KB`, hard ceiling `20480 KB`).
- `->acceptedTypes(...)` — MIME allowlist (within the 9 magic-byte-verified types); required whenever `->image()` is not enabled.

```php check="FileUpload,disk,directory,maxKb,acceptedTypes"
FileUpload::make('attachments')
    ->disk('local')
    ->directory('orders/attachments')
    ->maxKb(5120)
    ->acceptedTypes('application/pdf', 'image/jpeg', 'image/png');
```

### `constraintsHint` {#constraints-hint}

By default, `FileUpload` renders an automatic summary of file count, accepted formats (`JPG`, `PNG`, `WebP`, `GIF`, `PDF`, `ZIP`, `DOCX`, `XLSX`, `PPTX`), and `maxKb` size limit beneath the dropzone. Call `->constraintsHint(false)` to hide the automatic summary when supplying your own `->hint(..)`. Calling `->keepOnCreateAnother()` on `FileUpload` throws `InvalidArgumentException` because staged upload tokens are consumed on the first save:

```php check="FileUpload,image,maxKb,hint,constraintsHint"
FileUpload::make('image_path')
    ->image()
    ->maxKb(2048)
    ->hint('Square light-background photo for the storefront catalog.')
    ->constraintsHint(false);
```

### `label`, `required`, `disabled`, `hint`, `columnSpanFull` {#common}

Supports shared PHP form field modifiers (`FileUpload` spans the full row in a multi-column form by default; when `->disabled()`, existing files are shown read-only with no pick, remove, or reorder controls; `disabledWhen` is not supported on `FileUpload`).

```php check="FileUpload,label,image,hint,required,disabled,columnSpanFull"
FileUpload::make('image_path')
    ->label('Product image')
    ->image()
    ->hint('JPG, PNG, WebP, or GIF image up to 2 MB.')
    ->required()
    ->columnSpanFull();
```

## Security and HTTP contract {#security}

Tinoleaf enforces four layers of defense on every upload and download so the panel keeps its strict `img-src 'self' data:` Content Security Policy:

1. **Private storage outside webroot:** files are stored via private Laravel `Storage::disk(...)` (default `'local'`) under a random filename with an extension derived from verified magic bytes — never inside `public/` and never trusting client-supplied filenames for disk paths.
2. **Same-origin authorized serving:** browsers load previews only through `GET {path}/_uploads/{id}` (staged files bound to `panel_id` and `user.id`) and `GET {path}/_files/{resource}/{key}/{field}` (saved files guarded by panel access, `Policy::viewAny`, `Resource::query($user)`, and `Policy::view`), never from external origins.
3. **Hard block on SVG, HTML, and scripts:** types such as `image/svg+xml`, `text/html`, `application/javascript`, and `application/xml` are rejected both at `Panel::check()` boot time and during upload magic-byte inspection (`415` / `422`).
4. **Isolated file responses:** `_uploads` and `_files` responses always send `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and a sandboxed `Content-Security-Policy`; only the four raster image types (`jpeg/png/webp/gif`) are served `inline`, while all other files (including PDF) use `Content-Disposition: attachment` and are never embedded via `<object>`, `<embed>`, or `<iframe>`.

| Endpoint | Authorization | Success | Errors |
| --- | --- | --- | --- |
| `POST {path}/_uploads/{resource}/{field}` | Panel + `Policy::create` (create form) or `?record={key}` checking `Policy::update` (edit form) + CSRF | `200 FileItem` | `401`, `403`, `404`, `413`, `415`, `422`, `429` |
| `GET {path}/_uploads/{id}` | Panel + matching `panel_id` and `user.id` | `200` byte stream | `401`, `403`, `404` |
| `GET {path}/_files/{resource}/{key}/{field}` | Panel + `Policy::viewAny` + `Resource::query($user)` + `Policy::view` (`?index=i` for `multiple`) | `200` byte stream | `401`, `403`, `404` |

## Pruning staged files {#prune}

A file uploaded without pressing Save stays in the disk's `tinoleaf-staging/` folder; after 2 hours no form can use it. The `tinoleaf:prune-uploads` Artisan command removes staged files older than `--hours` (default `6`, at least `2`) from one disk (default `local`). Schedule it daily, once for each disk your file fields use:

```sh
php artisan tinoleaf:prune-uploads --hours=6 --disk=local
```

:::cards
- tables/image-column | ImageColumn | Render same-origin thumbnails from `Row.media` in list tables.
- infolists/image-entry | ImageEntry | Display read-only single images or image grids with a lightbox Dialog.
- access/security-headers-and-csrf | Security headers and CSRF | Review the panel's `'self'` CSP and pre-write session guard.
:::
