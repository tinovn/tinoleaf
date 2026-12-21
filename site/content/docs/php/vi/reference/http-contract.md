---
title: Schema v1 và hợp đồng HTTP
navTitle: Hợp đồng HTTP
description: Đặc tả đầy đủ các nhóm endpoint, tham số truy vấn, quy ước tuần tự hoá JSON và mã trạng thái HTTP của Tinoleaf schema v1 trên bản PHP.
order: 122
---

Mọi máy chủ Tinoleaf (PHP, Go và Rust) đều phát JSON tuân thủ `schema/v1/tinoleaf.schema.json` (JSON Schema 2020-12) và `schema/v1/http-contract.md`. Bộ hiển thị React dựng sẵn (`php/dist/`) chỉ đọc hợp đồng này.

## Toàn bộ endpoint dưới `{path}` {#danh-sach-endpoint}

| Method & URI | Quyền yêu cầu | Thân gửi / query | Thành công | Mã lỗi |
| --- | --- | --- | --- | --- |
| `GET {path}`, `GET {path}/{*rest}` | Công khai (không bắt đầu bằng `_`) | — | `200` Khung HTML (`data-boot`) | `404` (đường `_` lạ) |
| `POST {path}/_login`, `POST {path}/_login/2fa` | Công khai | `LoginRequest` / mã TOTP | `204` hoặc `200` (`two_factor_required`) | `422`, `429` (`Retry-After`) |
| `POST {path}/_logout` | Công khai | — | `204` | — |
| `GET {path}/_me` | Panel (`access` + `loginGuard`) | — | `200 Me` | `401`, `403` |
| `GET {path}/_schema?page=` | Panel + quyền trang | `""`, `{slug}`, `{slug}/create`, `{slug}/{key}`, `{slug}/{key}/edit`, `profile` | `200 Page` | `401`, `403`, `404` |
| `GET {path}/_rows/{resource}` | Panel + `Policy::viewAny` | `page`, `per_page`, `sort`, `dir`, `q`, `trashed`, `filter[name]` | `200 Rows` | `401`, `403`, `404`, `422` |
| `GET {path}/_infolist/{resource}/{key}` | Panel + `viewAny` + `view` | — | `200 InfolistRecord` | `401`, `403`, `404` |
| `GET {path}/_records/{resource}/{key}` | Panel + `viewAny` + `view` | — | `200 Record` | `401`, `403`, `404` |
| `POST {path}/_records/{resource}` | Panel + `Policy::create` | `RecordInput` | `201 Saved` | `401`, `403`, `404`, `422` |
| `PATCH {path}/_records/{resource}/{key}` | Panel + `Policy::update` | `RecordInput` một phần | `200 Saved` | `401`, `403`, `404`, `422` |
| `DELETE {path}/_records/{resource}/{key}` | Panel + `Policy::delete` | — | `204` | `401`, `403`, `404`, `409` |
| `POST {path}/_action/{resource}/{action}` | Panel + `canRun` / Policy tương ứng | `ActionRequest` / `BulkActionRequest` (1–100 khoá) | `200 ActionResult` | `401`, `403`, `404`, `409`, `422` |
| `GET {path}/_options/{resource}/{field}` | Panel + quyền form/lọc + `viewAny` đích | `?q=&record=` | `200 Options` (tối đa 50) | `401`, `403`, `404`, `422` |
| `GET {path}/_search?q=` | Panel (`60` req / phút) | `q` (`≤ 100` ký tự) | `200 GlobalSearchResponse` | `401`, `403`, `422`, `429` |
| `GET {path}/_widgets/{id}` | Panel + `Widget::canView` (+ `viewAny`) | `?range=` | `200` Stats / Table / Chart | `401`, `403`, `404`, `500` |
| `GET/POST {path}/_notifications...` | Panel + chủ sở hữu `(panel_id, user_id)` | `unread_only` | `200` | `401`, `403`, `404`, `422` |
| `GET/POST {path}/_export\|/_import/{resource}` | Panel + `canExport` / `canImport` (`10` req / phút) | CSV / multipart | `200` CSV / `CsvImportResult` | `401`, `403`, `413`, `422`, `429` |

## Tham số truy vấn của `_rows` và `_options` {#tham-so-truy-van}

- `page`: số nguyên `>= 1` (mặc định `1`).
- `per_page`: `10`, `25`, `50` hoặc `100` (giá trị khác quay về mặc định của bảng, `25`).
- `sort` & `dir`: `sort` phải khớp cột gắn `->sortable()` (sai trả `422`); `dir` chỉ nhận `asc` hoặc `desc` (sai trả `422`).
- `q`: cắt khoảng trắng hai đầu, tối đa `100` ký tự Unicode (dài hơn trả `422`).
- `filter[<name>]`: `<name>` phải là bộ lọc đã khai báo (sai trả `422`); rỗng thì bỏ qua; `ternary` chỉ nhận `"true"` hoặc `"false"`.

## Quy ước tuần tự hoá JSON (`Tinoleaf\Schema\Json`) {#quy-uoc-json}

- **Bỏ khoá mặc định và map rỗng phát `{}`:** `Tinoleaf\Schema\Json` đọc các DTO `final readonly class` dưới `Tinoleaf\Schema\*`, bỏ qua thuộc tính bằng giá trị mặc định (`null`, `false`, `[]`) và luôn phát `{}` (không phải `[]`) cho các trường map rỗng (`#[MapOf(...)]`).
- **Khoá dạng chuỗi và giá trị vô hướng:** mọi khoá bản ghi trong `_key`, `Record.key`, `Saved.key`, `ids[]` và `Choice.value` luôn là `string`; tiền tệ luôn là `int` đơn vị nhỏ nhất; ngày dạng `YYYY-MM-DD`; ngày giờ dạng RFC 3339 có múi giờ; ô quan hệ dùng khoá phẳng có dấu chấm `"relation.title"`.

:::cards
- core-concepts | Khái niệm cốt lõi | Xem cách kiến trúc ba tầng vận hành trên `schema/v1`.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Xem quy tắc CSP, chống nhúng khung và cookie `XSRF-TOKEN` trên Laravel 13.
:::
