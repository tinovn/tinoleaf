---
title: Vietnam Localization & PII Protection
navTitle: Vietnam localization
groupTitle: Guides
description: Render Vietnamese money in words, validate and normalize tax codes, 12-digit citizen IDs, and phone numbers on the server, mask sensitive PII across every read/export path, and show UTC+7 lunar dates in Rust.
order: 44
---

Tinoleaf provides opt-in Vietnam localization and personally identifiable information (PII) protection APIs: when omitted, JSON schemas and rendered UI stay unchanged. All normalization, validation, and data masking happen **on the server**; the browser only applies keyboard input hints and displays masked output.

## Money in words (`in_words`) {#money-in-words}

Attach `.in_words()` to `MoneyInput`, `MoneyColumn`, or `MoneyEntry` to render the amount spelled out in words directly beneath the formatted number (up to `999_999_999_999_999`, following Vietnamese phonetic rules for `lẻ`, `mốt`, `tư`, `lăm`, and `nghìn tỷ`; when a table uses `compact` density, the words move to the cell `title` tooltip):

```rust check="MoneyInput,MoneyColumn,MoneyEntry,make,label,in_words"
let input = MoneyInput::make(Order::total).label("Total").in_words();
let column = MoneyColumn::make(Order::total).label("Total").in_words();
let entry = MoneyEntry::make(Order::total).label("Grand total").in_words();
```

On `MoneyInput`, the caption updates live as the user types each digit so extra or missing zeros are caught immediately.

## Server-side validation and normalization {#server-validation}

The `.vn_*()` methods on `TextInput` normalize first and validate second inside a single server-side source of truth (resource create/edit forms, relation forms, action dialogs, `Repeater` sub-fields, inline cell edits, and CSV imports). The browser only sets keyboard hints (`type="tel"` or `inputmode="numeric"`) and **never re-validates on the client** so client and server rules cannot diverge. Validation `422` messages never echo raw submitted input.

```rust check="TextInput,make,label,mono,vn_tax_code,vn_enterprise_tax_code,vn_id_card,vn_phone,vn_phone_with_landline,vn_phone_e164"
let tax_code = TextInput::make(Customer::tax_code)
    .label("Tax code")
    .mono()
    .vn_tax_code();

let enterprise_tax = TextInput::make(Customer::tax_code)
    .label("Enterprise tax code")
    .vn_enterprise_tax_code();

let id_card = TextInput::make(Customer::id_card)
    .label("Citizen ID")
    .mono()
    .vn_id_card();

let phone = TextInput::make(Customer::phone)
    .label("Phone")
    .vn_phone();

let phone_e164 = TextInput::make(Customer::phone)
    .label("International phone")
    .vn_phone_with_landline()
    .vn_phone_e164();
```

### Tax codes (`vn_tax_code`, `vn_enterprise_tax_code`) {#tax-codes}

Following the Law on Tax Administration 38/2019/QH14 and Circular 86/2024/TT-BTC (effective 06/02/2025; from 01/07/2025, 12-digit personal identification numbers replace separate individual tax codes):

- **Normalization:** trims leading/trailing whitespace and removes spaces around the branch hyphen (`"0100109106 - 001"` becomes `"0100109106-001"`).
- **10-digit tax codes and 13-character branch codes (`NNNNNNNNNN-MMM`):** verifies the 10th check digit with weights `[31, 29, 23, 19, 17, 13, 7, 5, 3]` modulo `11`. When the remainder `r = sum % 11` equals `0` (`10 - r == 10`), the code is **rejected** in accordance with General Department of Taxation / HTKK issuance rules; when `r > 0`, the 10th digit must equal `10 - r`. Branch suffixes `MMM` must fall within `001..=999`.
- **12-digit individual tax codes:** `.vn_tax_code()` also accepts valid 12-digit personal identification numbers, whereas `.vn_enterprise_tax_code()` accepts only 10-digit or 13-character enterprise/organization codes.

### 12-digit citizen ID (`vn_id_card`) {#citizen-id}

Following the Law on Identification 26/2023/QH15 and Decree 70/2024/NĐ-CP:

- **Normalization:** trims whitespace and strips ASCII grouping spaces (`"079 201 001234"` is stored as `"079201001234"`).
- **Validation rule:** exactly 12 ASCII digits, first 3 digits different from `"000"`, and the 4th digit (century and gender code) in `'0'..='3'` (20th and 21st centuries).
- **No hardcoded 63-province list:** Tinoleaf intentionally avoids hardcoding province codes so overseas-born Vietnamese citizens and administrative boundary reorganizations are never falsely rejected. Legacy 9-digit ID cards are rejected with a clear 12-digit prompt.

### Vietnamese phone numbers (`vn_phone`, `vn_phone_with_landline`, `vn_phone_e164`) {#phone-numbers}

- **Normalization:** strips spaces, dots `.`, hyphens `-`, and parentheses `( )`, converting leading `+84` or `84` (for 11–12 digit inputs) to `0`. Combining `.vn_phone_e164()` stores validated numbers as `+84...` (`Panel::check` requires `.vn_phone_e164()` to be paired with `.vn_phone()` or `.vn_phone_with_landline()`).
- **Accepted prefixes:** 10-digit mobile numbers under `032..=039`, `052`, `055`, `056`, `058`, `059`, `070`, `076..=079`, `081..=089`, `090..=094`, `096..=099`. `.vn_phone_with_landline()` additionally accepts `02...` landlines (10 or 11 digits).

## Server-side PII masking & unmasked CSV export {#pii-masking}

To support data minimization under the Law on Personal Data Protection 91/2025/QH15 and Decree 356/2025/NĐ-CP, `TextColumn` masks values on the server before projection:

- `.mask_vn_id()` — keeps the last 4 characters (`"079201001234"` becomes `"********1234"`).
- `.mask_vn_phone()` — keeps the first 3 digits (or 5 characters for `+8490`) and the last 4 digits with `"***"` in between (`"0901234567"` becomes `"090***4567"`).
- `.mask(keep_start, keep_end)` — keeps `keep_start` leading and `keep_end` trailing Unicode scalar values without splitting UTF-8 code points; strings with length `<= keep_start + keep_end` are masked entirely as `*`.

{{snippet:customer-table}}

### Every read and export path applies masking {#masked-paths}

Raw values never leave the server across list and lookup endpoints:

1. `GET /_rows/{resource}` (including when a `.mask*()` column is referenced as another column's `.description(..)`).
2. `GET /_search` (when a masked column is projected as global search subtitle).
3. Default `GET /_export/{resource}` and selected-row `GET /_export/{resource}?ids[]=...` (always masked by default, even for administrators).
4. `GET /_pages/{page}/_tables/{block}` (tables inside custom pages).
5. `GET /_widgets/{id}` (dashboard table widgets).
6. `GET /_relations/{resource}/{key}/{relation}/_rows` (`RelationManager` tables on View/Edit pages).

When a masked column declares `.url(..)` (such as `tel:...`, `sms:...`, `mailto:...`, or an internal path containing the raw value, its percent-encoded form, or its digits-only sequence of 6 or more characters), the server automatically omits that link from `_urls` so raw values cannot leak through link attributes.

**Unmasked surfaces (design notes):**

- Masking **applies only to tables, global search, and CSV exports**. Both the **View page** (`GET /_infolist/{resource}/{key}`, gated by `can_view`) and the **Edit page** (`GET /_records/{resource}/{key}`, gated by `can_view` and `can_update`) show the **real unmasked values** to authorized users.
- Relationship select options (`GET /_options/...`) and `belongs_to` labels read the target resource's title column directly—**never use a citizen ID or phone number column as a relationship title column**.

### Boot-time leak guards (`Panel::check`) {#panel-check}

`Panel::check` refuses to start if a masked column is combined with features that leak or corrupt PII:

- **On `.mask_vn_id()` columns:** blocks `.searchable()`, `.sortable()`, `.editable()`, `.copyable()`, `.default_sort(..)`, table `Filter`s, explicit advanced `FilterField`s on the same attribute (auto-derived advanced filters skip `.mask_vn_id()` automatically), and inclusion of `.mask_vn_id()` columns or `.vn_id_card()` fields in `globally_searchable_columns()`.
- **On `.mask_vn_phone()` and `.mask(..)` columns:** blocks `.editable()` and `.copyable()`.
- **Security warning for `.searchable()` on masked phone columns:** Tinoleaf permits `.searchable()` on `.mask_vn_phone()` and `.mask(..)` columns so support staff can look up customers by phone number. Note that users authorized to view the table can probe digit substrings through search queries to narrow down the full number—only enable `.searchable()` when phone lookup is strictly required.

### Authorized unmasked CSV export (`can_export_unmasked`) {#unmasked-csv}

When a table combines `.mask*()` columns with `CsvExport::can_export_unmasked(..)`, the **Export CSV** button opens a two-item menu for authorized users: **Export CSV (sensitive data masked)** and **Export CSV (unmasked original)** (`GET /_export/{resource}?unmasked=1`).

- Any caller lacking `can_export` or `can_export_unmasked` who requests `?unmasked=1` (or passes any `?unmasked=` value without authorization) receives **`403`** before `422` parameter validation and before `429` rate limiting.
- Unmasked CSV downloads still run CSV formula injection defusing (`=`, `+`, `-`, `@`, `\t`, `\r`) and emit a UTF-8 BOM.

## Vietnamese `UTC+7` lunar calendar (`lunar`) {#lunar-calendar}

Attach `.lunar()` to `DateColumn`, `DateEntry`, `DatePicker`, or `DateTimePicker` to display Vietnamese lunar dates for `1900–2100`:

```rust check="DateColumn,DateEntry,DatePicker,DateTimePicker,make,label,lunar"
let col = DateColumn::make(Order::placed_at).label("Placed at").lunar();
let entry = DateEntry::make(Order::placed_at).label("Placed at").lunar();
let picker = DateTimePicker::make(Order::placed_at).label("Placed at").lunar();
let date_only = DatePicker::make_untyped("delivery_date").label("Delivery date").lunar();
```

- **Astronomical `UTC+7` calculation:** the renderer computes Julian Day Numbers, New Moon instants, and Solar Longitude (Winter Solstice and leap months) directly at Vietnam's `UTC+7` (`105°E`) meridian rather than `Intl.DateTimeFormat` `chinese` (`UTC+8`), avoiding Lunar New Year and leap-month discrepancies when New Moon falls between `23:00` and `24:00 UTC+7`.
- **Timezone conversion for `datetime`:** RFC 3339 timestamps are converted to civil dates in `panel.timezone` before lunar conversion.
- **Presentation:** `DateColumn` and `DateEntry` show compact `01/10 Lunar` (`15/06L Lunar` for leap months, `ÂL` in Vietnamese); `DatePicker` and `DateTimePicker` render lunar day numbers inside calendar cells (highlighting days 1 and 15) alongside a sexagenary-year caption below the input.

:::cards
- forms/text-input | TextInput | Single-line text field and keyboard input modes.
- forms/money-input | MoneyInput | IME-safe integer currency input.
- actions/exports-and-imports | CSV Import & Export | Row caps, authorization callbacks, and CSV formula defusing.
:::
