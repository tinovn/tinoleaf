---
title: FileUpload
navTitle: FileUpload
groupTitle: Fields
description: File and image upload builder in Rust storing files on a private disk outside webroot with magic-byte checks, hard SVG/HTML blocking, and strict CSP img-src 'self'.
order: 40.85
---

`FileUpload` lets operators drag-and-drop or choose one or more files or images on create and edit forms. The backing model column is `Option<String>` (single file) or `Json<Vec<String>>` (multiple files with `.multiple()`). Each selected file is staged first via `POST {path}/_uploads/{resource}/{field}` (with `?record={key}` on edit forms) and committed only when the form is saved.

:::showcase field-file-upload

## Usage {#usage}

```rust check="FileUpload,make,label,image,directory,max_kb,multiple,max_files,accepted_types,disk"
let cover = FileUpload::make(Product::image_path)
    .label("Product image")
    .image()
    .disk("local")
    .directory("products")
    .max_kb(2048);

let attachments = FileUpload::make(Order::attachments)
    .label("Attachments")
    .multiple()
    .max_files(5)
    .max_kb(5120)
    .accepted_types(["application/pdf", "image/jpeg", "image/png"]);
```

## Options {#options}

### `make` {#make}

Binds a file upload field to a string column (`String`, `Option<String>`) for a single file, or a JSON string list (`Json<Vec<String>>`, `Option<Json<Vec<String>>>`) when combined with `.multiple()`.

```rust check="FileUpload,make"
FileUpload::make(Product::image_path)
```

### `image` {#image}

Enables image mode: shows the **Choose image** button, renders square thumbnail previews in the form, and defaults to the four safe raster image types (`image/jpeg`, `image/png`, `image/webp`, `image/gif`) with a default `5120 KB` (`5 MB`) limit.

```rust check="FileUpload,make,label,image,max_kb"
FileUpload::make(Product::image_path)
    .label("Product image")
    .image()
    .max_kb(2048)
```

### `multiple` and `max_files` {#multiple}

Allows selecting or dropping multiple files, keyboard reordering with up/down buttons, and capping the total file count (`1..=20`; defaults to `1` without `.multiple()`).

```rust check="FileUpload,make,multiple,max_files,accepted_types"
FileUpload::make(Order::attachments)
    .multiple()
    .max_files(5)
    .accepted_types(["application/pdf", "image/jpeg", "image/png"])
```

### `disk`, `directory`, `max_kb`, and `accepted_types` {#storage-and-limits}

- `.disk("local")` — targets a private storage disk in the application configuration (defaults to `"local"`, outside the public webroot).
- `.directory("products")` — relative key prefix on the disk (restricted to `[a-z0-9_/-]`; rejects `..` and leading `/` at boot).
- `.max_kb(n)` — per-file size limit in kilobytes (defaults to `5120 KB`, hard ceiling `20480 KB`).
- `.accepted_types([...])` — MIME allowlist; required whenever `.image()` is not enabled.

```rust check="FileUpload,make,disk,directory,max_kb,accepted_types"
FileUpload::make(Order::attachments)
    .disk("local")
    .directory("orders/attachments")
    .max_kb(5120)
    .accepted_types(["application/pdf", "image/jpeg", "image/png"])
```

### `constraints_hint` {#constraints-hint}

By default, `FileUpload` renders an automatic summary of file count, accepted formats (`JPG`, `PNG`, `WebP`, `GIF`, `PDF`, `ZIP`, `DOCX`, `XLSX`, `PPTX`), and `max_kb` size limit beneath the dropzone. Call `.constraints_hint(false)` to hide the automatic summary when supplying your own `.hint(..)`. `FileUpload` never supports `keep_on_create_another` because staged upload tokens are consumed on the first save:

```rust check="FileUpload,make,image,max_kb,hint,constraints_hint"
FileUpload::make(Product::image_path)
    .image()
    .max_kb(2048)
    .hint("Square light-background photo for the storefront catalog.")
    .constraints_hint(false)
```

### `label`, `required`, `disabled`, `hint`, `column_span_full` {#common}

Supports all shared form field options (`FileUpload` spans the full row in a two-column form by default; when `.disabled()`, existing files are shown read-only with no pick, remove, or reorder buttons).

```rust check="FileUpload,make,label,image,hint,required,disabled,column_span_full"
FileUpload::make(Product::image_path)
    .label("Product image")
    .image()
    .hint("JPG, PNG, WebP, or GIF image up to 2 MB.")
    .required()
    .column_span_full()
```

## Security and HTTP contract {#security}

Tinoleaf enforces four layers of defense on every upload and download so the panel keeps its strict `img-src 'self' data:` Content Security Policy:

1. **Private storage outside webroot:** files are stored on a private disk (default `"local"`) under a random filename with an extension derived from verified magic bytes—never inside a public static folder and never trusting client-supplied filenames for disk paths.
2. **Same-origin authorized serving:** browsers load previews only through `GET {path}/_uploads/{id}` (staged files bound to `panel_id` and `user.id`) and `GET {path}/_files/{resource}/{key}/{field}` (saved files guarded by `PanelAccess`, `can_view_any`, `query(user)`, and `can_view`), never from external origins.
3. **Hard block on SVG, HTML, and scripts:** types such as `image/svg+xml`, `text/html`, `application/javascript`, and `application/xml` are rejected both at `Panel::check` boot time and during upload magic-byte inspection (`415` / `422`).
4. **Isolated file responses:** `_uploads` and `_files` responses always send `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and a sandboxed `Content-Security-Policy`; only the four raster image types (`jpeg/png/webp/gif`) are served `inline`, while all other files (including PDF) use `Content-Disposition: attachment` and are never embedded via `<object>`, `<embed>`, or `<iframe>`.

| Endpoint | Authorization | Success | Errors |
| --- | --- | --- | --- |
| `POST {path}/_uploads/{resource}/{field}` | Panel + `can_create` (create form) or `?record={key}` checking `can_update` (edit form) + CSRF | `200 FileItem` | `401`, `403`, `404`, `413`, `415`, `422`, `429` |
| `GET {path}/_uploads/{id}` | Panel + matching `panel_id` and `user.id` | `200` byte stream | `401`, `403`, `404` |
| `GET {path}/_files/{resource}/{key}/{field}` | Panel + `can_view_any` + `query(user)` + `can_view` (`?index=i` for `multiple`) | `200` byte stream | `401`, `403`, `404` |

## Pruning staged files {#prune}

A file uploaded without pressing Save stays in the disk's `tinoleaf-staging/` folder; after 2 hours no form can use it. `tinoleaf:prune-uploads` removes staged files older than `--hours` (default `6`, at least `2`) from one disk (default `local`). Schedule it daily, once for each disk your file fields use:

```sh
cargo run -- tinoleaf:prune-uploads --hours=6 --disk=local
```

:::cards
- tables/image-column | ImageColumn | Render same-origin thumbnails from `Row.media` in list tables.
- infolists/image-entry | ImageEntry | Display read-only single images or image grids with a lightbox Dialog.
- access/security-headers-and-csrf | Security headers and CSRF | Review the panel's `'self'` CSP and pre-write session guard.
:::
