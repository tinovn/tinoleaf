---
title: Reference
navTitle: Overview
sectionTitle: Reference
description: Complete technical reference for Tinoleaf Rust CLI commands, the schema v1 HTTP and JSON contract, and visual constants.
order: 120
---

Use these reference pages to look up exact CLI generator flags, sensitive-field exclusion rules, JSON schema v1 endpoints and status codes, and all 48 two-layer `Icon` identifiers exported in `tinoleaf::prelude::*`.

## Prelude exports {#prelude}

Importing `use tinoleaf::prelude::*;` brings the everyday builders and enums into scope:

```rust check="Panel,Resource,Table,Form,Section,TextColumn,MoneyColumn,NumberColumn,BadgeColumn,ToggleColumn,DateColumn,TextInput,Textarea,MoneyInput,NumberInput,Select,Toggle,DatePicker,DateTimePicker,SelectFilter,TernaryFilter,EditAction,DeleteAction,BulkDeleteAction,StatsWidget,TableWidget,Stat,StatValue,WidgetContext,Icon,Color,Locale,Breakpoint,SortDirection,WidgetSpan"
use tinoleaf::prelude::*;
```

:::cards
- reference/commands | Console commands | Flags, generated files, field mappings, and sensitive-field rules for `tinoleaf:install`, `make:tinoleaf-resource`, and `make:tinoleaf-user`.
- reference/http-contract | Schema v1 and HTTP contract | All 12 panel endpoints, query parameters, JSON conventions, and status codes.
- reference/icons-and-colors | Icons, colors and layout tokens | All 48 `Icon` variants, 5 `Color` tokens, `Breakpoint`, and `WidgetSpan` values.
:::
