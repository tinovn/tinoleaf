---
title: Forms
navTitle: Overview
sectionTitle: Forms
description: Declare sectioned create and edit forms in typed Go while keeping validation authoritative on your CreateWith and UpdateWith input structs.
order: 40
---

In Tinoleaf for Go, `Resource.Form` describes how the create and edit screens arrange fields, hints, defaults, and relationship pickers, while `tinoleaf.CreateWith` and `tinoleaf.UpdateWith` enforce server-side `Rules` validation on every write.

{{go-snippet:product-form}}

:::preview form

## Form component library {#component-library}

:::gallery forms

## How declarative forms work {#how-forms-work}

- **Shared layout for create and edit:** one `Form: func(p *models.Product) *tinoleaf.Form` powers both `{path}/{slug}/create` and `{path}/{slug}/{key}/edit`.
- **Compile-time field pointers:** every field builder takes a typed pointer into the prototype struct (`tinoleaf.NewTextInput(&p.Name)`, `tinoleaf.NewMoneyInput(&p.Price)`), catching invalid types at `go build` time and resolving column names via `db.Fields`.
- **Minimal network writes:** creates omit empty fields; edits (`PATCH`) send only modified fields, paired with `validation.Sometimes[T]` and `db.Values` on `UpdateWith`.
- **Field-level validation errors:** `422` validation errors map directly back to their matching controls in the panel's language.
- **Built-in leave protection and floating save bar:** forms automatically confirm before discarding unsaved edits or in-flight uploads across SPA links, browser Back/Forward, and tab close, and reveal a floating `SaveBar` whenever a dirty resource form's footer scrolls out of view. Either behavior can be disabled per form:

```go check="NewForm,UnsavedWarning,FloatingSaveBar"
form := tinoleaf.NewForm().
	UnsavedWarning(false).
	FloatingSaveBar(false)
```

:::cards
- forms/sections-and-layout | Sections and layout | Configure one- or two-column grids, titled sections, `.Aside()` panels, and full-width spans.
- forms/fields | Fields | Reference all eight Go field builders, shared options, and relationship selects.
- forms/validation | Validation | Write `validation.For` input rules, partial `PATCH` updates, and unique checks.
- forms/optimistic-locking | Optimistic locking | Prevent concurrent lost updates with `Resource.ConflictCheck` and `409` comparison dialogs.
:::
