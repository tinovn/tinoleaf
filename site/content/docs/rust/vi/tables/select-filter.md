---
title: SelectFilter
navTitle: SelectFilter
groupTitle: Bộ lọc
description: Bộ lọc danh sách thả xuống, dải nút chip hoặc quan hệ từ xa cho bảng Rust, luôn ràng buộc tham số truy vấn an toàn.
order: 50.7
---

`SelectFilter` lọc dòng bảng theo tham số `?filter[<tên_cột>]=<giá_trị>`. Bạn có thể khai báo danh sách `.options(..)` tĩnh (hiển thị dạng hộp chọn thả xuống hoặc dải nút bấm nhanh `.chips()`) hoặc nạp từ xa theo `.relationship(Target::title)` qua `_options`.

:::showcase filter-select

## Cách dùng {#cach-dung}

```rust check="Table,SelectFilter,make,label,options,chips,relationship,searchable,filter"
Table::new()
    .filter(
        SelectFilter::make(Order::status)
            .label("Trạng thái")
            .options([
                ("new", "Chờ xử lý"),
                ("ship", "Đang giao"),
                ("paid", "Đã thanh toán"),
            ])
            .chips(),
    )
    .filter(
        SelectFilter::make(Product::category_id)
            .label("Danh mục")
            .relationship(Category::name)
            .searchable(),
    )
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo bộ lọc gắn với cột trạng thái hoặc khoá ngoại của model. Các tên bộ lọc chưa khai báo trên `Table` đều bị máy chủ từ chối với mã `422`.

```rust check="SelectFilter,make"
SelectFilter::make(Product::category_id)
```

### `label` {#label}

Đặt nhãn hiển thị trên hộp lọc và viên trạng thái đang lọc.

```rust check="SelectFilter,make,label"
SelectFilter::make(Product::category_id).label("Danh mục")
```

### `options` {#options}

Cung cấp danh sách cặp `(giá_trị, nhãn)` tĩnh ngay trong `_schema`.

```rust check="SelectFilter,make,options"
SelectFilter::make(Order::status).options([("new", "Chờ xử lý"), ("paid", "Đã thanh toán")])
```

### `chips` {#chips}

Hiển thị bộ lọc tĩnh đầu tiên thành dải nút chip bấm một chạm ngay trên thanh `FilterBar` thay vì hộp thả xuống.

```rust check="SelectFilter,make,options,chips"
SelectFilter::make(Order::status)
    .options([("new", "Chờ xử lý"), ("paid", "Đã thanh toán")])
    .chips()
```

### `relationship` và `searchable` {#relationship}

Nạp tối đa 50 lựa chọn từ `GET {path}/_options/{resource}/{field}` qua `TargetResource::query(user)` và `can_view_any`, hỗ trợ lọc từ khoá khi bật `.searchable()`.

```rust check="SelectFilter,make,relationship,searchable"
SelectFilter::make(Product::category_id)
    .relationship(Category::name)
    .searchable()
```

### `default` {#default}

Đặt giá trị mặc định cho bộ lọc khi người dùng mở trang danh sách lần đầu chưa có tham số `filter[<tên>]` trên URL. Nếu bộ lọc có `.options(..)` tĩnh, `Panel::check` dừng khởi động khi giá trị `default` không nằm trong danh sách lựa chọn.

```rust check="SelectFilter,make,options,default"
SelectFilter::make(Order::status)
    .options([("new", "Chờ xử lý"), ("paid", "Đã thanh toán")])
    .default("new")
```

Máy chủ **không** tự áp giá trị mặc định khi yêu cầu `_rows` hoặc `_export` không gửi tham số; renderer tự áp `default` vào URL. Khi người dùng xoá bộ lọc, tham số rỗng `?filter[<tên>]=` được máy chủ bỏ qua (không lọc theo cột đó, trả `200` trên cả `_rows` lẫn `_export`).

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok,assert_status"
app.get("/admin/_rows/products?filter[category_id]=1")
    .acting_as(&admin)
    .await
    .assert_ok();

app.get("/admin/_rows/products?filter[category_id]=")
    .acting_as(&admin)
    .await
    .assert_ok();

app.get("/admin/_rows/products?filter[undeclared]=1")
    .acting_as(&admin)
    .await
    .assert_status(422);
```

:::cards
- tables/ternary-filter | TernaryFilter | Bộ lọc ba trạng thái Tất cả / Đúng / Sai cho cột boolean.
- forms/select | Select | Ô chọn tĩnh và `Combobox` quan hệ trên biểu mẫu.
:::
