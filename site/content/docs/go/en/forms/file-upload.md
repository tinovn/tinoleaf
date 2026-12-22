---
title: FileUpload
navTitle: FileUpload
groupTitle: Fields
description: Go NewFileUpload builder storing files on a private disk outside webroot with magic-byte checks, hard SVG/HTML blocking, and strict CSP img-src 'self'.
order: 40.85
---

`tinoleaf.NewFileUpload` lets operators drag-and-drop or choose one or more files or images on create and edit forms. The model field is `string` / `*string` (single file) or `db.JSON[[]string]` / `[]string` (multiple files with `.Multiple()`). Each selected file is staged first via `POST {path}/_uploads/{resource}/{field}` (with `?record={key}` on edit forms) and committed only when the form is saved.

:::showcase field-file-upload

## Usage {#usage}

```go check="NewFileUpload,Label,Image,Disk,Directory,MaxKB,Multiple,MaxFiles,AcceptedTypes"
cover := tinoleaf.NewFileUpload(&p.ImagePath).
	Label("Product image").
	Image().
	Disk("local").
	Directory("products").
	MaxKB(2048)

attachments := tinoleaf.NewFileUpload(&o.Attachments).
	Label("Attachments").
	Multiple().
	MaxFiles(5).
	MaxKB(5120).
	AcceptedTypes("application/pdf", "image/jpeg", "image/png")
```

## Options {#options}

### `NewFileUpload` {#new-file-upload}

Binds a file upload field to a string pointer (`*string`, `**string`) for a single file, or a string slice / JSON list (`*[]string`, `*db.JSON[[]string]`) when combined with `.Multiple()`.

```go check="NewFileUpload"
tinoleaf.NewFileUpload(&p.ImagePath)
```

### `Image` {#image}

Enables image mode: shows the **Choose image** button, renders square thumbnail previews in the form, and defaults to the four safe raster image types (`image/jpeg`, `image/png`, `image/webp`, `image/gif`) with a default `5120 KB` (`5 MB`) limit.

```go check="NewFileUpload,Label,Image,MaxKB"
tinoleaf.NewFileUpload(&p.ImagePath).
	Label("Product image").
	Image().
	MaxKB(2048)
```

### `Multiple` and `MaxFiles` {#multiple}

Allows selecting or dropping multiple files, keyboard reordering with up/down buttons, and capping the total file count (`1..=20`; defaults to `1` without `.Multiple()`).

```go check="NewFileUpload,Multiple,MaxFiles,AcceptedTypes"
tinoleaf.NewFileUpload(&o.Attachments).
	Multiple().
	MaxFiles(5).
	AcceptedTypes("application/pdf", "image/jpeg", "image/png")
```

### `Disk`, `Directory`, `MaxKB`, and `AcceptedTypes` {#storage-and-limits}

- `.Disk("local")` — targets a private storage disk in the application configuration (defaults to `"local"`, outside the public webroot).
- `.Directory("products")` — relative key prefix on the disk (restricted to `[a-z0-9_/-]`; rejects `..` and leading `/` at boot).
- `.MaxKB(n)` — per-file size limit in kilobytes (defaults to `5120 KB`, hard ceiling `20480 KB`).
- `.AcceptedTypes(...)` — MIME allowlist; required whenever `.Image()` is not enabled.

```go check="NewFileUpload,Disk,Directory,MaxKB,AcceptedTypes"
tinoleaf.NewFileUpload(&o.Attachments).
	Disk("local").
	Directory("orders/attachments").
	MaxKB(5120).
	AcceptedTypes("application/pdf", "image/jpeg", "image/png")
```

### `ConstraintsHint` {#constraints-hint}

By default, `NewFileUpload` renders an automatic summary of file count, accepted formats (`JPG`, `PNG`, `WebP`, `GIF`, `PDF`, `ZIP`, `DOCX`, `XLSX`, `PPTX`), and `MaxKB` size limit beneath the dropzone. Call `.ConstraintsHint(false)` to hide the automatic summary when supplying your own `.Hint(..)`. `FileUpload` never supports `KeepOnCreateAnother` because staged upload tokens are consumed on the first save:

```go check="NewFileUpload,Image,MaxKB,Hint,ConstraintsHint"
tinoleaf.NewFileUpload(&p.ImagePath).
	Image().
	MaxKB(2048).
	Hint("Square light-background photo for the storefront catalog.").
	ConstraintsHint(false)
```

### `Label`, `Required`, `Disabled`, `Hint`, `ColumnSpanFull` {#common}

Supports all shared Go form field modifiers (`NewFileUpload` spans the full row in a two-column form by default; when `.Disabled()`, existing files are shown read-only with no pick, remove, or reorder controls).

```go check="NewFileUpload,Label,Image,Hint,Required,Disabled,ColumnSpanFull"
tinoleaf.NewFileUpload(&p.ImagePath).
	Label("Product image").
	Image().
	Hint("JPG, PNG, WebP, or GIF image up to 2 MB.").
	Required().
	ColumnSpanFull()
```

## Security and HTTP contract {#security}

Tinoleaf enforces four layers of defense on every upload and download so the panel keeps its strict `img-src 'self' data:` Content Security Policy:

1. **Private storage outside webroot:** files are stored on a private disk (default `"local"`) under a random filename with an extension derived from verified magic bytes—never inside a public static folder and never trusting client-supplied filenames for disk paths.
2. **Same-origin authorized serving:** browsers load previews only through `GET {path}/_uploads/{id}` (staged files bound to `panel_id` and `user.id`) and `GET {path}/_files/{resource}/{key}/{field}` (saved files guarded by panel access, `CanViewAny`, `Query(ctx, user)`, and `CanView`), never from external origins.
3. **Hard block on SVG, HTML, and scripts:** types such as `image/svg+xml`, `text/html`, `application/javascript`, and `application/xml` are rejected both at `tinoleaf.New` boot time and during upload magic-byte inspection (`415` / `422`).
4. **Isolated file responses:** `_uploads` and `_files` responses always send `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and a sandboxed `Content-Security-Policy`; only the four raster image types (`jpeg/png/webp/gif`) are served `inline`, while all other files (including PDF) use `Content-Disposition: attachment` and are never embedded via `<object>`, `<embed>`, or `<iframe>`.

| Endpoint | Authorization | Success | Errors |
| --- | --- | --- | --- |
| `POST {path}/_uploads/{resource}/{field}` | Panel + `CanCreate` (create form) or `?record={key}` checking `CanUpdate` (edit form) + CSRF | `200 FileItem` | `401`, `403`, `404`, `413`, `415`, `422`, `429` |
| `GET {path}/_uploads/{id}` | Panel + matching `panel_id` and `user.id` | `200` byte stream | `401`, `403`, `404` |
| `GET {path}/_files/{resource}/{key}/{field}` | Panel + `CanViewAny` + `Query(ctx, user)` + `CanView` (`?index=i` for `multiple`) | `200` byte stream | `401`, `403`, `404` |

## Pruning staged files {#prune}

A file uploaded without pressing Save stays in the disk's `tinoleaf-staging/` folder; after 2 hours no form can use it. `tinoleaf:prune-uploads` removes staged files older than `--hours` (default `6`, at least `2`) from one disk (default `local`). Schedule it daily, once for each disk your file fields use:

```sh
go run . tinoleaf:prune-uploads --hours=6 --disk=local
```

:::cards
- tables/image-column | ImageColumn | Render same-origin thumbnails from `Row.Media` in list tables.
- infolists/image-entry | ImageEntry | Display read-only single images or image grids with a lightbox Dialog.
- access/security-headers-and-csrf | Security headers and CSRF | Review the panel's `'self'` CSP and pre-write session guard.
:::
