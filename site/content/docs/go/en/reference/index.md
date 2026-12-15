---
title: Reference
navTitle: Overview
sectionTitle: Reference
description: Complete technical reference for Tinoleaf Go CLI commands, the schema v1 HTTP and JSON contract, and visual constants.
order: 120
---

Use these reference pages to look up exact CLI generator flags, sensitive-field exclusion rules, JSON schema v1 endpoints and status codes, and all 48 two-layer `schema.Icon` constants exported by the Go module.

## Core packages and constructors {#packages}

Importing `github.com/tinovn/tinoleaf/go`, `github.com/tinovn/tinoleaf/go/schema`, and `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` provides all builders, visual tokens, and SQLite Vietnamese search folding:

```go check="New,NewPanel,Resource,NewTable,NewForm,NewSection,NewTextColumn,NewMoneyColumn,NewNumberColumn,NewBadgeColumn,NewToggleColumn,NewDateColumn,NewTextInput,NewTextarea,NewMoneyInput,NewNumberInput,NewSelect,NewToggle,NewDatePicker,NewDateTimePicker,NewSelectFilter,NewTernaryFilter,CreateWith,UpdateWith,NewStatsWidget,NewTableWidget,StatNumber,StatMoney,StatPercent,Value,WidgetContext,Vi,En,Asc,Desc"
import (
	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"
)
```

:::cards
- reference/commands | Console commands | Flags, generated files, field mappings, and sensitive-field rules for `tinoleaf:install`, `make:tinoleaf-resource`, and `make:tinoleaf-user`.
- reference/http-contract | Schema v1 and HTTP contract | All 12 panel endpoints, query parameters, JSON conventions, and status codes.
- reference/icons-and-colors | Icons, colors and layout tokens | All 48 `schema.Icon` constants, 5 `schema.Color` tokens, `Breakpoint`, and `WidgetSpan` values.
:::
