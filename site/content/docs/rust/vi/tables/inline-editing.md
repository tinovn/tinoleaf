---
title: Sửa trực tiếp trong ô
navTitle: Sửa trực tiếp trong ô
groupTitle: Hướng dẫn
description: Bật .editable() trên TextColumn, NumberColumn, MoneyColumn và BadgeColumn trong Rust để sửa nhanh một trường bằng Popover có kiểm quyền can_update, disabled_when, UpdateInput và in_scope.
order: 51.5
---

Bốn loại cột phổ biến nhất trên bảng danh sách — `TextColumn`, `NumberColumn`, `MoneyColumn` và `BadgeColumn` — hỗ trợ phương thức `.editable()` để người dùng sửa nhanh từng ô ngay trên dòng bảng mà không cần mở trang Sửa toàn bộ biểu mẫu. Bình thường ô vẫn hiển thị chữ, số tiền hoặc `StatusBadge` tĩnh gọn gàng; chỉ khi rê chuột hoặc focus bàn phím vào ô nằm trong `row._can.editable_columns` mới hiện khung nét đứt mảnh và bấm mở `Popover` có hai nút `Huỷ` / `Lưu` tường minh (`Enter` để lưu, `Esc` để huỷ).

`ToggleColumn` cũng sửa được, không qua hộp thoại: xem [ToggleColumn](tables/toggle-column).

:::showcase table-inline-edit

## Khai báo cột `.editable()` {#khai-bao}

Gọi `.editable()` trên cột của `Resource::table`. Máy chủ tự động ghép cột với trường cùng tên trong `Resource::form()` để kế thừa trọn vẹn siêu dữ liệu nhập liệu (`required`, `min`, `max`, `step`, `max_length`, `options`), điều kiện `disabled_when` / `visible_when` và bộ luật `Resource::UpdateInput`:

{{snippet:product-inline-edit}}

Với `BadgeColumn`, danh sách lựa chọn trong `Popover` mặc định lấy từ các lựa chọn tĩnh của trường `Select` hoặc `Radio` tương ứng trong `form()`. Nếu chỉ muốn cho phép chuyển nhanh giữa một tập con trạng thái trên bảng, dùng `.editable_options(..)`:

```rust check="BadgeColumn,Color,make,label,option,editable_options,Warning,Info,Success,Neutral"
BadgeColumn::make(Order::status)
    .label("Trạng thái")
    .option("new", "Chờ xử lý", Color::Warning)
    .option("ship", "Đang giao", Color::Info)
    .option("paid", "Đã thanh toán", Color::Success)
    .option("cancel", "Đã huỷ", Color::Neutral)
    .editable_options([
        ("new", "Chờ xử lý"),
        ("ship", "Đang giao"),
        ("paid", "Đã thanh toán"),
    ])
```

## Kiểm tra lúc khởi động (`Panel::check`) {#panel-check}

`Panel::check` từ chối khởi động ngay nếu cấu hình cột `.editable()` rơi vào một trong các trường hợp không an toàn:

- Cột là khoá chính của model, có `.belongs_to(..)` / `.relationship(..)`, hoặc có `.url(..)` / `.download()`.
- Tên cột nằm trong `Resource::sensitive_fields()` hoặc không khớp với một trường không khoá tĩnh (`.disabled()`) cùng kiểu dữ liệu trong `Resource::form()`.
- Cột `BadgeColumn` ghép với trường `Select` nạp từ xa (`relationship` / `options_using`), hoặc `.editable_options(..)` rỗng / chứa giá trị nằm ngoài tập lựa chọn tĩnh của trường biểu mẫu.
- Cột `.editable()` đặt trên `TableWidget`, bảng tuỳ chỉnh của `RelationManager`, hoặc `PageTable` trên `CustomPage` (các bảng quan hệ kế thừa mặc định từ `TargetResource::table` sẽ tự động bỏ cờ `editable`).

## Phân quyền theo dòng và hợp đồng `PATCH /_cell` {#bao-mat}

Ở mỗi dòng của `_rows`, máy chủ tính sẵn `row._can.editable_columns` và loại bỏ các cột không được sửa trên dòng đó (bản ghi đang trong thùng rác, `!Resource::can_update(user, &record)`, hoặc trường đang bị `disabled_when` khoá hay `visible_when` ẩn theo dữ liệu hiện tại của bản ghi).

Khi người dùng bấm **Lưu**, bộ hiển thị gửi `PATCH {path}/_records/{resource}/{key}/_cell` với thân `{ "column": "<tên_cột>", "value": <giá_trị> }`. Máy chủ thực thi thứ tự bảo mật cứng:

1. Kiểm phiên đăng nhập (`401`), quyền truy cập panel và `can_view_any` (`403`).
2. Nạp bản ghi sống (`deleted_at IS NULL`) qua `Resource::query(user)` — ngoài phạm vi hoặc nằm trong thùng rác trả `404`.
3. Kiểm `Resource::can_update(user, &record)` **trước** khi giải mã và kiểm thân JSON (`403` luôn thắng `400` / `422`).
4. Chỉ chấp nhận cột khai báo `.editable()` trên `Resource::table`, kiểm lại `disabled_when` và `visible_when` trên trạng thái hiện tại của bản ghi (`422` nếu trường đang bị khoá/ẩn).
5. Hợp nhất duy nhất trường được sửa vào trạng thái hiện tại của bản ghi và kiểm qua `Resource::UpdateInput` (`422 ValidationError` hiện ngay trong `Popover`, đồng thời bảo toàn nguyên vẹn bảng trung gian nhiều-nhiều và `Repeater`).
6. Ghi qua `Resource::update` bên trong giao dịch CSDL và kiểm lại `Resource::query(user)`: nếu giá trị mới đẩy bản ghi ra khỏi phạm vi của người dùng, giao dịch lập tức **rollback** và trả `403`.

## Kiểm thử {#kiem-thu}

```rust check="patch,acting_as,json,assert_ok,assert_status"
app.patch(format!("/admin/_records/products/{}/_cell", cake.id))
    .acting_as(&admin)
    .json(serde_json::json!({ "column": "price", "value": -5_000 }))
    .await
    .assert_status(422);

app.patch(format!("/admin/_records/products/{}/_cell", cake.id))
    .acting_as(&admin)
    .json(serde_json::json!({ "column": "price", "value": 415_000 }))
    .await
    .assert_ok();
```

:::cards
- tables/columns | Các loại cột | Tra cứu đủ bảy builder cột dữ liệu của bảng Rust.
- forms/fields | Trường biểu mẫu | Khoá hoặc ẩn ô sửa nhanh theo trạng thái từng dòng với `disabled_when` và `visible_when`.
:::
