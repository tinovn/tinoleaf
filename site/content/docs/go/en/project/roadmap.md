---
title: Roadmap
navTitle: Roadmap
description: Planned capabilities outside Tinoleaf go/v0.1.0, compiled directly from README.md, go/README.md, CHANGELOG.md, and docs/quyet-dinh.md.
order: 132
---

The items below are explicitly recorded in the repository as future work outside `go/v0.1.0`. None of them are active in `0.1.0` today; each bullet cites the source document where it is tracked.

## Databases and search {#databases-and-search}

- **PostgreSQL and MySQL test matrix:** full PostgreSQL (with `unaccent` Vietnamese search) and MySQL support (with NFKC/accent-folded rate-limit keys) across both Go and Rust editions (`README.md` §Roadmap, `go/README.md`, `CHANGELOG.md`, `docs/quyet-dinh.md` §13).
- **Relationship & auxiliary search:** sorting and searching across `belongs_to` relationship columns, auxiliary pre-folded search columns, global search across resources, and simple pagination (`README.md` §Roadmap).

## Tables, forms, actions, and pages {#tables-forms-pages}

- **Columns and actions:** aggregate columns over relationships (counts, sums, latest values), computed columns, custom row/toolbar actions (with and without modal forms), and CSV export (`README.md` §Roadmap, `CHANGELOG.md`, `docs/quyet-dinh.md` §12).
- **Form inputs and pages:** multi-select inputs, file uploads, a read-only record view page, and custom/settings pages (`README.md` §Roadmap).
- **Dashboard widgets:** chart widgets (`ChartWidget`) and server-side widget query caching (`README.md` §Roadmap, `CHANGELOG.md`, `docs/quyet-dinh.md` §10).

## Hardening and joint `0.2.0` release {#hardening-and-release}

- **Concurrency & sign-in hardening:** reloading records with a row-level lock inside the update transaction, capping integer inputs at `2^53 - 1`, and adding a known-device cookie or console unlock command for the `50 / hour` account rate-limit ceiling (`CHANGELOG.md`, `docs/quyet-dinh.md` §13, §15).
- **Synchronized `0.2.0` editions:** shipping the PostgreSQL/MySQL matrix, chart widgets, and custom actions together in `go/v0.2.0` and Rust `v0.2.0` on top of additive `schema/v1` extensions (`README.md` §Roadmap, `CHANGELOG.md`).

:::cards
- project | Project overview | Check current `go/v0.1.0` and `v0.1.0` compatibility.
- project/limitations | Known limitations in 0.1 | Review current `go/v0.1.0` boundaries and workarounds.
:::
