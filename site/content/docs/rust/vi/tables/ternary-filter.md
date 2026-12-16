---
title: TernaryFilter
navTitle: TernaryFilter
groupTitle: Bộ lọc
description: Bộ lọc ba trạng thái (Tất cả, Đúng, Sai) cho cột BoolValue trong Rust với nhãn hiển thị tuỳ biến.
order: 50.8
---

`TernaryFilter` gắn với cột `BoolValue` (`bool` hoặc `Option<bool>`), cho phép người dùng chuyển giữa ba trạng thái: không lọc (rỗng), `"true"` hoặc `"false"` (mọi chuỗi khác `"true"` / `"false"` bị từ chối với mã `422`).

:::showcase filter-ternary

## Cách dùng {#cach-dung}

```rust check="TernaryFilter,make,label,true_label,false_label"
TernaryFilter::make(Product::is_visible)
    .label("Trên cửa hàng")
    .true_label("Đang hiện")
    .false_label("Đang ẩn")
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo bộ lọc ba trạng thái từ cột `bool` hoặc `Option<bool>`.

```rust check="TernaryFilter,make"
TernaryFilter::make(Product::is_visible)
```

### `label` {#label}

Đặt tiêu đề của bộ lọc trên thanh `FilterBar`.

```rust check="TernaryFilter,make,label"
TernaryFilter::make(Product::is_visible).label("Trên cửa hàng")
```

### `true_label` và `false_label` {#custom-labels}

Đổi nhãn mặc định `"Có"` / `"Không"` sang cụm từ sát nghĩa nghiệp vụ (ví dụ `"Đang hiện"` / `"Đang ẩn"`).

```rust check="TernaryFilter,make,true_label,false_label"
TernaryFilter::make(Product::is_visible)
    .true_label("Đang hiện")
    .false_label("Đang ẩn")
```

### `default` {#default}

Đặt trạng thái mặc định (`true` hoặc `false`) mà renderer áp qua URL khi người dùng mở bảng lần đầu chưa có `filter[<tên>]`. Máy chủ **không** tự áp mặc định; tham số rỗng `?filter[<tên>]=` được bỏ qua (không lọc, trả `200` trên cả `_rows` lẫn `_export`).

{{snippet:stock-filter-default}}

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok,assert_status"
app.get("/admin/_rows/products?filter[is_visible]=false")
    .acting_as(&admin)
    .await
    .assert_ok();

app.get("/admin/_rows/products?filter[is_visible]=")
    .acting_as(&admin)
    .await
    .assert_ok();

app.get("/admin/_rows/products?filter[is_visible]=invalid")
    .acting_as(&admin)
    .await
    .assert_status(422);
```

:::cards
- tables/select-filter | SelectFilter | Bộ lọc theo danh sách lựa chọn hoặc quan hệ `belongs_to`.
- tables/toggle-column | ToggleColumn | Cột công tắc chỉ đọc hiển thị giá trị boolean trên bảng.
:::
