---
title: Khái niệm cốt lõi
navTitle: Tổng quan
sectionTitle: Khái niệm cốt lõi
description: Hiểu cách Tinoleaf bản Go tách bạch khai báo con trỏ trường có kiểm kiểu, hợp đồng JSON schema v1 và bộ hiển thị React nhúng sẵn.
order: 20
---

Tinoleaf bản Go vận hành trên cùng kiến trúc ba tầng và hợp đồng trung lập ngôn ngữ (`schema/v1/tinoleaf.schema.json`) như bản Rust. Máy chủ Go kiểm quyền, giới hạn phạm vi truy vấn và trả JSON; gói giao diện React nhúng sẵn (`go/dist`) đảm nhiệm toàn bộ việc hiển thị.

## Ba thành phần và một hợp đồng {#ba-thanh-phan}

| Tầng | Vị trí | Trách nhiệm |
| --- | --- | --- |
| Khai báo của ứng dụng | Ứng dụng của bạn (`admin/`, `policies/`, `models/`) | Khai báo `Panel[U]`, `Resource[M, U]`, struct input qua `CreateWith` / `UpdateWith`, các hàm `auth.Ability[U]` và phạm vi `Query` |
| Gói Go của Tinoleaf | `github.com/tinovn/tinoleaf/go` | Ánh xạ con trỏ trường qua `db.Fields`, đăng ký route panel tách khỏi Inertia, kiểm quyền trước khi kiểm dữ liệu và xuất JSON `schema/v1` |
| Bộ hiển thị React nhúng | `go/dist` (`//go:embed dist`) | Trùng khớp từng byte với `crates/tinoleaf-react/dist`; vẽ giao diện Tino Design System v2 sáng và tối |

## Vòng đời request và thứ tự kiểm tra bảo mật {#vong-doi-request}

Nhóm route của panel đăng ký dưới `{path}` với `.Without(inertia.Middleware{}).JSON()`, đồng thời gắn middleware header bảo mật ở đầu cả `m.Web` lẫn `m.Global`:

1. **Cổng vào panel:** khách chưa đăng nhập nhận `401`; người dùng đã đăng nhập nhưng không qua `Access` hoặc `LoginGuard` nhận `403` trên mọi request—khoá tài khoản sẽ chặn tức thì các phiên đang mở.
2. **Tra cứu resource và quyền mức resource:** Tinoleaf tìm resource theo `Slug` và chạy `CanViewAny` hoặc `CanCreate` trước khi đọc dữ liệu đầu vào.
3. **Nạp dữ liệu trong phạm vi (`Query(ctx, user)`):** danh sách, đọc một bản ghi, trang sửa, xoá hàng loạt, widget bảng và tra cứu quan hệ đều đi qua `Query(ctx, user)`. Bản ghi ngoài phạm vi trả `404`.
4. **Kiểm quyền bản ghi trước khi kiểm dữ liệu:** `CanView(record)`, `CanUpdate(record)` hoặc `CanDelete(record)` luôn chạy **trước** `Rules` của struct input. Người không có quyền nhận `403`, không bao giờ nhận `422`.
5. **Chiếu cột chặt chẽ:** `_rows` và `_records` chỉ trả đúng các cột hoặc trường đã khai báo kèm `_key` và `_can`.

## Kiểm tra kiểu bằng generics và kiểm tra lúc khởi động {#kiem-tra-bien-dich-va-khoi-dong}

- **Lúc chạy `go build`:** builder cột và trường dùng generics của Go 1.27 (`NewMoneyColumn[T IntegerValue](&p.Price)`, `NewToggleColumn[T BoolValue](&p.IsVisible)`, `NewDateColumn[T TemporalValue](&p.PlacedAt)`). Truyền `*string` vào `NewMoneyColumn` sẽ lỗi biên dịch, và `db.Fields` ánh xạ địa chỉ con trỏ trên bản ghi mẫu sang tên cột CSDL mà không cần `unsafe`.
- **Lúc khởi tạo `laravel.New` (`Package.Register`):** Tinoleaf đối chiếu `BUILD.txt` của bộ hiển thị nhúng với `tinoleaf.SchemaVersion`, từ chối `CACHE_STORE=discard` và kiểm tra mọi panel—dừng ngay kèm hướng dẫn sửa nếu thiếu `Access`, `Query` hoặc bất kỳ policy nào trong năm quyền, trùng slug hay model, hoặc quan hệ thiếu resource đích.

:::cards
- core-concepts/localization-and-money | Ngôn ngữ, tiền tệ và múi giờ | Ngôn ngữ mặc định tiếng Việt, tiền VND số nguyên và múi giờ `Asia/Ho_Chi_Minh`.
- tables/sqlitefold | Gói sqlitefold và fold | Cơ chế gộp dấu tiếng Việt trên SQLite bằng `go/sqlitefold` và `go/fold`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Tra cứu toàn bộ endpoint JSON, mã trạng thái và quy tắc header.
:::
