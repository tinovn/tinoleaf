---
title: TextEntry
navTitle: TextEntry
groupTitle: Infolist entries
description: Read-only text entry in Go supporting monospace typography, copy button, muted empty placeholder, belongs_to relationship titles, and full-row span.
order: 55.1
---

`tinoleaf.NewTextEntry` displays any model struct field as escaped plain text, with optional `.Mono()` styling, a `.Copyable()` button, a muted `.Placeholder(..)` for empty or `null` values, and Go 1.27 generic `.Relationship(..)` title resolution through the target resource's scope.

:::showcase entry-text

## Usage {#usage}

```go check="NewInfolistSection,NewTextEntry,Entry,Label,Mono,Copyable,Placeholder,Relationship,ColumnSpanFull"
tinoleaf.NewInfolistSection("Order details").
	Entry(tinoleaf.NewTextEntry(&o.Code).Label("Order code").Mono().Copyable()).
	Entry(
		tinoleaf.NewTextEntry(&o.CustomerID).
			Label("Customer").
			Relationship(func(c *models.Customer) *string { return &c.Name }).
			Placeholder("Walk-in customer"),
	).
	Entry(
		tinoleaf.NewTextEntry(&o.Code).
			Label("Note").
			Placeholder("No note").
			ColumnSpanFull(),
	)
```

## Options {#options}

### `NewTextEntry` {#new-text-entry}

Create a text entry from a prototype model field pointer (panics when `field` is `nil`).

```go check="NewTextEntry"
tinoleaf.NewTextEntry(&o.Code)
```

### `Label` {#label}

Set the display label shown beside or above the value. Defaults to a humanized form of the column name (`customer_id` → `Customer`).

```go check="NewTextEntry,Label"
tinoleaf.NewTextEntry(&o.Code).Label("Order code")
```

### `Mono` {#mono}

Render the value in `JetBrains Mono`, suited for order codes, SKUs, and phone numbers.

```go check="NewTextEntry,Mono"
tinoleaf.NewTextEntry(&o.Code).Mono()
```

### `Copyable` {#copyable}

Render an accessible copy button next to the displayed text.

```go check="NewTextEntry,Copyable"
tinoleaf.NewTextEntry(&o.Code).Copyable()
```

### `Placeholder` {#placeholder}

Set muted fallback text when the value is `null` or an empty string (defaults to `—`).

```go check="NewTextEntry,Placeholder"
tinoleaf.NewTextEntry(&c.Phone).Placeholder("Not provided")
```

### `Relationship` {#relationship}

Resolve a foreign key to the target model's title field using a Go 1.27 generic method, queried through `Query` and `CanViewAny` of the target resource. The emitted key uses dot notation (such as `customer.name`); when access is denied or the relation is missing, the value becomes `null` and shows `Placeholder` or `—`.

```go check="NewTextEntry,Relationship"
tinoleaf.NewTextEntry(&o.CustomerID).Relationship(func(c *models.Customer) *string { return &c.Name })
```

### `ColumnSpanFull` {#column-span-full}

Stretch the entry across all columns inside a 2- or 3-column `InfolistSection`.

```go check="NewTextEntry,ColumnSpanFull"
tinoleaf.NewTextEntry(&c.Email).ColumnSpanFull()
```

:::cards
- infolists | Infolists | Organize `NewInfolistSection` cards and `.Aside()` layouts.
- tables/text-column | TextColumn | Matching text column for Go list tables.
:::
