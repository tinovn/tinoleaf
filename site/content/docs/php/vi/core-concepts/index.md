---
title: Khái niệm cốt lõi
navTitle: Tổng quan
sectionTitle: Khái niệm cốt lõi
description: Hiểu cách Tinoleaf bản PHP tách bạch lớp khai báo Eloquent và Policy, hợp đồng JSON schema v1 và bộ hiển thị React dựng sẵn.
order: 20
---

Tinoleaf bản PHP vận hành trên cùng kiến trúc ba tầng và hợp đồng trung lập ngôn ngữ (`schema/v1/tinoleaf.schema.json`) như bản Rust và bản Go. Máy chủ Laravel 13 kiểm quyền, giới hạn phạm vi truy vấn Eloquent và trả JSON; gói giao diện React dựng sẵn (`php/dist/`) đảm nhiệm toàn bộ việc hiển thị.

## Ba thành phần và một hợp đồng {#ba-thanh-phan}

| Tầng | Vị trí | Trách nhiệm |
| --- | --- | --- |
| Khai báo của ứng dụng | Ứng dụng Laravel (`app/Providers/`, `app/Tinoleaf/`, `app/Policies/`, `app/Models/`) | Khai báo `PanelProvider`, `Tinoleaf\Resource`, `rules()`, lớp Policy Laravel và phạm vi `Resource::query($user)` |
| Gói PHP của Tinoleaf | `tinovn/tinoleaf` (`php/src/`) | Đăng ký route panel tách biệt, áp middleware bảo mật, chạy `Panel::check()`, kiểm quyền trước `Validator` và xuất JSON `schema/v1` |
| Bộ hiển thị React dựng sẵn | `php/dist/` phục vụ qua `/vendor/tinoleaf/{file}` | Trùng khớp từng byte với bản Rust và Go; vẽ giao diện Tino Design System v2 sáng và tối |

## Vòng đời request và thứ tự kiểm tra bảo mật {#vong-doi-request}

Mọi route của panel đăng ký dưới `{path}` với middleware `PanelAccess`, bảo vệ CSRF chuẩn Laravel và middleware header bảo mật:

1. **Cổng vào panel:** khách chưa đăng nhập nhận `401`; người dùng đã đăng nhập nhưng không qua `access(...)` hoặc `loginGuard(...)` nhận `403` trên mọi request — khoá tài khoản chặn tức thì mọi phiên và cookie remember đang mở.
2. **Tra cứu resource và quyền mức resource:** Tinoleaf tìm resource theo `$slug` và gọi `Policy::viewAny($user)` hoặc `Policy::create($user)` trước khi đọc query, bộ lọc hay dữ liệu gửi lên.
3. **Nạp dữ liệu trong phạm vi (`Resource::query($user)`):** danh sách, đọc một bản ghi, trang sửa, xoá hàng loạt, action tuỳ chỉnh, quan hệ, tìm toàn cục, widget bảng và `_options` đều chỉ đọc qua `Resource::query($user)`. Bản ghi ngoài phạm vi trả `404`.
4. **Kiểm quyền bản ghi trước khi kiểm dữ liệu:** `Policy::view($user, $record)`, `Policy::update($user, $record)` hoặc `Policy::delete($user, $record)` luôn chạy **trước** `Validator` của `rules()`. Người không có quyền nhận `403`, không bao giờ nhận `422`.
5. **Chiếu cột chặt chẽ và bảo vệ gán hàng loạt:** `_rows` và `_records` chỉ trả đúng các cột/trường đã khai báo kèm `_key` và `_can`; khi ghi, Tinoleaf chỉ lấy các trường đã khai báo trên form và qua `rules()`, kiểm tra bản ghi đích vẫn nằm trong `Resource::query($user)` trong cùng transaction.

## Kiểm tra cấu hình hai tầng {#kiem-tra-cau-hinh-hai-tang}

- **Lúc `boot()` (`Panel::check()`):** chạy không chạm CSDL. Đối chiếu `php/dist/BUILD.txt` với `Tinoleaf::SCHEMA_VERSION`, chặn `CACHE_STORE=null`, bắt buộc mỗi `Panel` có `access(...)`, mỗi `Resource` có Policy đủ 5 phương thức cơ bản, kiểm slug, quan hệ, giới hạn phân trang/cột và cấu hình tải tệp.
- **Lúc chạy `php artisan tinoleaf:check`:** kết nối CSDL thật để đối chiếu từng tên cột trong `table()`, `form()`, `infolist()`, `globallySearchableColumns()` và `relations()` với bảng thật của model Eloquent.

:::cards
- core-concepts/localization-and-money | Ngôn ngữ, tiền tệ và múi giờ | Ngôn ngữ mặc định tiếng Việt, tiền VND số nguyên và múi giờ `Asia/Ho_Chi_Minh`.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cơ chế gấp dấu tiếng Việt `Tinoleaf\Search\Fold` và `SqliteFold` trên ba hệ CSDL.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Tra cứu toàn bộ endpoint JSON, mã trạng thái và quy tắc header.
:::
