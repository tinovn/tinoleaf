---
title: Roadmap
navTitle: Roadmap
description: Planned capabilities outside Tinoleaf 0.1.0, compiled directly from README.md, CHANGELOG.md, and docs/quyet-dinh.md.
order: 132
---

The items below are explicitly recorded in the repository as future work outside `0.1.0`. None of them are active in `0.1.0` today; each bullet cites the source document where it is tracked.

## Databases and search {#databases-and-search}

- **PostgreSQL and MySQL support:** accent-insensitive Vietnamese search on PostgreSQL via `unaccent` with a full CI test matrix, followed by MySQL support with NFKC/accent-folded rate-limit keys (`README.md` §Roadmap, `CHANGELOG.md`, `docs/quyet-dinh.md` §2, §13).
- **Relationship & auxiliary search:** sorting and searching across `belongs_to` relationship columns, auxiliary pre-folded search columns for large tables, global search across resources, and `simple_paginate` (`README.md` §Roadmap, `docs/quyet-dinh.md` §2).

## Tables, forms, actions, and pages {#tables-forms-pages}

- **Columns and actions:** aggregate columns over relationships (counts, sums, latest values), computed columns, custom row/toolbar actions (with and without modal forms), and CSV export (`README.md` §Roadmap, `docs/quyet-dinh.md` §12).
- **Form inputs and pages:** multi-select inputs, file uploads, a read-only record view page, and custom/settings pages (`README.md` §Roadmap).
- **Dashboard widgets:** `ChartWidget` visualizations and server-side widget query caching (`README.md` §Roadmap, `docs/quyet-dinh.md` §10).

## Hardening, framework upgrades, and publishing {#hardening-and-release}

- **Concurrency & sign-in hardening:** reloading records with a row-level lock inside the update transaction, capping integer inputs at `2^53 - 1`, and adding a known-device cookie or console unlock command for the `50 / hour` account rate-limit ceiling (`CHANGELOG.md`, `docs/quyet-dinh.md` §13, §15).
- **Ecosystem & `crates.io` release:** upgrading to `laravel-rust` `0.4` when published, shipping the `0.2.0` feature set across both Rust and Go editions together, and publishing `tinoleaf` and `tinoleaf-react` to `crates.io` (the GitHub repository `tinovn/tinoleaf` is already open publicly under MIT) (`README.md` §Roadmap, `docs/quyet-dinh.md` §1).

:::cards
- project | Project overview | Check current `v0.1.0` and `go/v0.1.0` compatibility.
- project/limitations | Known limitations in 0.1 | Review current `0.1.0` boundaries and workarounds.
:::
