---
title: Schema v1 và hợp đồng HTTP
navTitle: Hợp đồng HTTP
description: Đặc tả đầy đủ 12 nhóm endpoint, tham số truy vấn, quy ước JSON và mã trạng thái HTTP của Tinoleaf schema v1.
order: 122
---

Mọi máy chủ Tinoleaf đều phát JSON tuân thủ `schema/v1/tinoleaf.schema.json` (JSON Schema 2020-12) và `schema/v1/http-contract.md`. Bộ hiển thị React nhúng sẵn (`go/dist`) chỉ đọc hợp đồng này và chạy nguyên bản với cả máy chủ Go lẫn Rust.

## Toàn bộ endpoint dưới `{path}` {#danh-sach-endpoint}

| Method & URI | Quyền yêu cầu | Thân gửi / query | Thành công | Mã lỗi |
| --- | --- | --- | --- | --- |
| `GET {path}`, `GET {path}/{*rest}` | Công khai (đường dẫn không mở đầu bằng `_`) | — | `200` Khung HTML (`data-boot`) | `404` (đường dẫn `_` lạ) |
| `POST {path}/_login` | Công khai | `LoginRequest` (`email`, `password`, `remember`) | `204` | `422`, `429` (`Retry-After`) |
| `POST {path}/_logout` | Công khai | — | `204` | — |
| `GET {path}/_me` | Panel (`Access` + `LoginGuard`) | — | `200 Me` | `401`, `403` |
| `GET {path}/_schema?page=` | Panel + quyền của trang | `""`, `{slug}`, `{slug}/create`, `{slug}/{key}/edit` | `200 Page` | `401`, `403`, `404` |
| `GET {path}/_rows/{resource}` | Panel + `CanViewAny` | `page`, `per_page`, `sort`, `dir`, `q`, `filter[name]` | `200 Rows` | `401`, `403`, `404`, `422` |
| `GET {path}/_records/{resource}/{key}` | Panel + `CanViewAny` + `CanView` | — | `200 Record` | `401`, `403`, `404` |
| `POST {path}/_records/{resource}` | Panel + `CanCreate` | `RecordInput` | `201 Saved` | `401`, `403`, `404`, `422` |
| `PATCH {path}/_records/{resource}/{key}` | Panel + `CanUpdate` | `RecordInput` một phần | `200 Saved` | `401`, `403`, `404`, `422` |
| `DELETE {path}/_records/{resource}/{key}` | Panel + `CanDelete` | — | `204` | `401`, `403`, `404` |
| `POST {path}/_action/{resource}/bulk_delete` | Panel + `CanViewAny` + `CanDelete` từng dòng | `BulkActionRequest` (`ids`: 1–100 khoá) | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `GET {path}/_options/{resource}/{field}` | Panel + quyền form/lọc + `CanViewAny` đích | `?q=&record=` | `200 Options` (tối đa 50) | `401`, `403`, `404`, `422` |
| `GET {path}/_widgets/{id}` | Panel + `CanView` widget (+ `CanViewAny`) | — | `200 StatsData` / `TableWidgetData` | `401`, `403`, `404`, `500` |

## Tham số truy vấn của `_rows` và `_options` {#tham-so-truy-van}

- `page`: số nguyên `>= 1` (mặc định `1`).
- `per_page`: `10`, `25`, `50` hoặc `100` (giá trị khác tự quay về mặc định của bảng, `25`).
- `sort` & `dir`: `sort` phải khớp tên cột gắn `.Sortable()` (sai trả `422`); `dir` chỉ nhận `asc` hoặc `desc` (sai trả `422`).
- `q`: từ khoá đã cắt khoảng trắng hai đầu, tối đa `100` ký tự Unicode (dài hơn trả `422`).
- `filter[<name>]`: `<name>` phải là bộ lọc đã khai báo (sai trả `422`); rỗng thì bỏ qua; `ternary` chỉ nhận `"true"` hoặc `"false"`.

## Quy ước tuần tự hoá JSON {#quy-uoc-json}

- **Nút gắn thẻ `type` và lược bỏ mặc định:** `encoding/json/v2` phát khoá UTF-8 dạng `snake_case`; trường tuỳ chọn không có giá trị, cờ `false` và mảng tuỳ chọn rỗng đều bỏ khoá thay vì phát `null`.
- **Khoá dạng chuỗi và giá trị vô hướng:** mọi khoá bản ghi trong `_key`, `Record.key`, `Saved.key`, `ids[]` và `Choice.value` luôn là chuỗi; tiền là số nguyên theo đơn vị nhỏ nhất; ngày dạng `YYYY-MM-DD`; ngày giờ dạng RFC 3339 có múi giờ; ô quan hệ trả khoá phẳng có dấu chấm `"relation.title"`.

:::cards
- core-concepts | Khái niệm cốt lõi | Xem cách kiến trúc ba phần vận hành trên `schema/v1`.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Xem quy tắc CSP, chống nhúng khung và cookie `XSRF-TOKEN` mã hoá trên Laravel Go.
:::
