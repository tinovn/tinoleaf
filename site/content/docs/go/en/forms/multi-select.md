---
title: MultiSelect
navTitle: MultiSelect
groupTitle: Fields
description: Multi-value picker backed by static options or the records of another resource in Go, with removable chips and accent-insensitive filtering.
order: 40.81
---

`tinoleaf.NewMultiSelect` lets users select multiple string values stored in a JSON column (`db.JSON[[]string]` or `[]string`), chosen from static options or from the records of another resource. The renderer draws a floating multi-select listbox with removable chips and `Backspace` deletion.

:::showcase field-multi-select

## Usage {#usage}

```go check="NewMultiSelect,Relationship,Label,Option,Searchable,MinItems,MaxItems,Default"
allergens := tinoleaf.NewMultiSelect(&p.Allergens).
	Label("Allergens").
	Option("milk", "Milk").
	Option("egg", "Egg").
	Option("nut", "Tree nuts").
	Option("gluten", "Gluten").
	Searchable().
	MaxItems(5).
	Default("milk")

tags := tinoleaf.NewMultiSelect(&p.TagIDs).
	Relationship(func(t *models.Tag) *string { return &t.Name }).
	Label("Tags").
	Searchable().
	MinItems(1).
	MaxItems(10)
```

## Options {#options}

### `NewMultiSelect` {#new-multi-select}

Creates a multi-select field bound to a field pointer satisfying `StringListValue` (`[]string`, `*[]string`, `db.JSON[[]string]`, `*db.JSON[[]string]`).

```go check="NewMultiSelect"
tinoleaf.NewMultiSelect(&p.Allergens)
```

### `Relationship` {#relationship}

Takes the choices from the records of another resource, shown by its title field and loaded from `GET {path}/_options/{resource}/{name}`. The list column stores the keys of the chosen records. On save the server checks every key against the target resource's `Query(ctx, user)`; a key outside it is a `422` on the field and nothing is written. Reading the record returns each key's title in `multi_labels`, only for records the user may see.

```go check="NewMultiSelect,Relationship"
tinoleaf.NewMultiSelect(&p.TagIDs).Relationship(func(t *models.Tag) *string { return &t.Name })
```

A many-to-many relationship through a join table (`tinoleaf.NewMultiSelectRelation`) is not available in this release: the panel refuses it at startup. The join table will be read and saved together with relation managers.

### `Option` and `Options` {#options}

Adds static `(value, label)` pairs or passes a slice of `schema.Choice`. Boot validation requires every `MultiSelect` to declare either static choices or a relationship.

```go check="NewMultiSelect,Option,Options"
tinoleaf.NewMultiSelect(&p.Allergens).
	Option("milk", "Milk").
	Option("egg", "Egg")

tinoleaf.NewMultiSelect(&p.Allergens).
	Options(schema.Choice{Value: "milk", Label: "Milk"}, schema.Choice{Value: "egg", Label: "Egg"})
```

### `Searchable` {#searchable}

Enables accent- and case-insensitive local filtering for static lists or IME-safe 300 ms debounced `_options?q=` lookup for relationships.

```go check="NewMultiSelect,Option,Searchable"
tinoleaf.NewMultiSelect(&p.Allergens).
	Option("milk", "Milk").
	Option("egg", "Egg").
	Searchable()
```

### `MinItems`, `MaxItems`, and `Default` {#bounds}

Caps selection counts within `1..=100` and pre-selects values on `{path}/{slug}/create`.

```go check="NewMultiSelect,Option,MinItems,MaxItems,Default"
tinoleaf.NewMultiSelect(&p.Allergens).
	Option("milk", "Milk").
	Option("egg", "Egg").
	Option("nut", "Tree nuts").
	MinItems(1).
	MaxItems(3).
	Default("milk")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Supports every shared Tinoleaf Go form field modifier.

```go check="NewMultiSelect,Option,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewMultiSelect(&p.Allergens).
	Option("milk", "Milk").
	Option("egg", "Egg").
	Label("Allergens").
	Placeholder("Choose allergens").
	Hint("Shown as a dietary notice on the storefront.").
	Required().
	ColumnSpanFull()
```

## Testing {#testing}

Parse and validate string-list payloads with the shared Go helpers:

```go check="ParseStringList,ValidateStringList"
items, err := tinoleaf.ParseStringList(rawValue)
if err == nil {
	err = tinoleaf.ValidateStringList(items, 1, 5, 0)
}
```

:::cards
- forms/checkbox-list | CheckboxList | Multi-choice checklist with descriptions and bulk toggle.
- forms/tags-input | TagsInput | Free-text tags with IME protection and clickable suggestions.
:::
