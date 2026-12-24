---
title: TextEntry
navTitle: TextEntry
groupTitle: Mục xem chi tiết
description: Mục văn bản chỉ đọc trong Rust hỗ trợ chữ đơn cách mono, nút sao chép copyable, chữ giữ chỗ placeholder, liên kết url/download, quan hệ belongs_to và trải rộng cả hàng.
order: 55.1
---

`TextEntry` hiển thị giá trị của bất kỳ cột model nào dưới dạng văn bản thuần chỉ đọc (không bao giờ chèn HTML thô), hỗ trợ phông đơn cách `.mono()`, nút sao chép `.copyable()`, chuỗi giữ chỗ `.placeholder(..)` khi giá trị rỗng hoặc `null`, và nạp tiêu đề quan hệ `.relationship(..)` qua phạm vi của resource đích.

:::showcase entry-text

## Cách dùng {#cach-dung}

```rust check="InfolistSection,TextEntry,make,entry,label,mono,copyable,placeholder,relationship,column_span_full"
InfolistSection::make("Thông tin đơn hàng")
    .entry(TextEntry::make(Order::code).label("Mã đơn").mono().copyable())
    .entry(
        TextEntry::make(Order::customer_id)
            .label("Khách hàng")
            .relationship(Customer::name)
            .placeholder("Khách lẻ"),
    )
    .entry(
        TextEntry::make(Order::code)
            .label("Ghi chú")
            .placeholder("Không có ghi chú")
            .column_span_full(),
    )
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo mục văn bản gắn với một cột có kiểm kiểu của model `M`.

```rust check="TextEntry,make"
TextEntry::make(Order::code)
```

### `label` {#label}

Đặt nhãn hiển thị cạnh hoặc phía trên giá trị. Nếu bỏ qua, Tinoleaf tự suy từ tên cột (`customer_id` → `Customer`).

```rust check="TextEntry,make,label"
TextEntry::make(Order::code).label("Mã đơn")
```

### `mono` {#mono}

Hiển thị giá trị bằng phông chữ đơn cách `JetBrains Mono`, phù hợp cho mã đơn, SKU hoặc số điện thoại.

```rust check="TextEntry,make,mono"
TextEntry::make(Order::code).mono()
```

### `copyable` {#copyable}

Thêm nút sao chép nhanh bên cạnh giá trị kèm nhãn trợ năng rõ nghĩa.

```rust check="TextEntry,make,copyable"
TextEntry::make(Order::code).copyable()
```

### `placeholder` {#placeholder}

Đặt chuỗi văn bản màu mờ hiển thị khi giá trị là `null` hoặc chuỗi rỗng (mặc định: chữ của `.empty_entry_text("Chưa có")` ở [panel](/vi/docs/rust/0.x/panels), hoặc `—`).

```rust check="TextEntry,make,placeholder"
TextEntry::make(Customer::phone).placeholder("Chưa cập nhật")
```

### `relationship` {#relationship}

Đổi khoá ngoại sang cột tiêu đề của model đích, truy vấn qua `TargetResource::query(user)` và `can_view_any`. Khoá JSON phát ra có dạng `<tên_quan_hệ>.<cột_tiêu_đề>` (ví dụ `customer.name`); nếu người dùng không có quyền xem resource đích, giá trị trả về `null` và hiển thị `placeholder` hoặc `—`.

```rust check="TextEntry,make,relationship"
TextEntry::make(Order::customer_id).relationship(Customer::name)
```

### `display` {#display}

Gửi đi chữ dựng ở máy chủ thay cho giá trị, ví dụ số điện thoại đã che (`tinoleaf::vn_rules::mask_vn_phone`) hoặc ghép nhiều cột thành một dòng (chỉ bản Rust, từ `0.4.2`). Giá trị của cột không rời máy chủ, và nút sao chép chép đúng chữ đang hiện. Trả `None` thì hiện `placeholder`.

```rust check="TextEntry,make,label,display"
TextEntry::make(Customer::phone)
    .label("Điện thoại")
    .display(|customer: &Customer| Some(mask_vn_phone(&customer.phone)))
```

Ứng dụng dừng lúc khởi động khi có mục hoặc dữ kiện khác hiện cùng cột đó, hoặc khi dùng cùng `.relationship(..)`.

### `color` {#color}

Tô màu giá trị theo bản ghi. Có ở `TextEntry`, `NumberEntry`, `MoneyEntry` và `DateEntry` (chỉ bản Rust, từ `0.4.2`). Hàm nhận bản ghi và ngày hôm nay theo múi giờ của panel, như `.note(..)` ở bảng; trả `None` thì giữ màu thường. Màu chỉ để gây chú ý, nên nhãn hoặc giá trị vẫn phải tự nói lên điều đó.

```rust check="MoneyEntry,make,label,color,Color,Danger"
MoneyEntry::make(Customer::debt)
    .label("Còn nợ")
    .color(|customer: &Customer, _today| (customer.debt > 0).then_some(Color::Danger))
```

### `column_span_full` {#column-span-full}

Cho mục chiếm trọn một hàng ngang bên trong `InfolistSection` nhiều cột (`2` hoặc `3` cột).

```rust check="TextEntry,make,column_span_full"
TextEntry::make(Customer::email).column_span_full()
```

### `url` và `download` {#url}

Gắn liên kết tương đối cho mục chữ trên trang xem (`_infolist` gửi trong `_urls`, schema phát `link: "page"` hoặc `"download"`). Thêm `.download()` để vẽ `<a href download>` đi thẳng tới trình duyệt không qua router SPA (`Panel::check` chặn gọi `.download()` mà không có `.url(..)`).

{{snippet:product-download-entry}}

**Luật URL an toàn** (áp dụng giống `TextColumn`):

- phải bắt đầu bằng `/` và ký tự thứ hai không phải `/` (chặn `//host`, `http://`, `javascript:`);
- không chứa `\`, khoảng trắng hay ký tự điều khiển;
- dài tối đa `2048` ký tự.

URL sai luật hoặc closure trả `None` bị bỏ khỏi `_urls` (mục vẽ văn bản bình thường) và máy chủ ghi `warn` tối đa một lần cho mỗi mục trong một request.

### `external_url` {#external-url}

Đi cùng `.url(..)` để mở trang của nơi khác: giá trị thành liên kết mở thẻ mới (`rel="noopener noreferrer"`), có biểu tượng nhỏ và chữ cho người dùng trình đọc màn hình báo là mở ra ngoài.

```rust check="TextEntry,make,label,url,external_url"
TextEntry::make(Post::link)
    .label("Bài viết")
    .url(|post: &Post| Some(post.link.clone()))
    .external_url()
```

- Chỉ nhận địa chỉ `https://` đầy đủ. `.external_url_with_http()` nhận thêm `http://`.
- `javascript:`, `data:`, đường dẫn trong ứng dụng, địa chỉ hỏng hoặc có tên người dùng, mật khẩu thì hiện chữ thường. Máy chủ ghi nhật ký tên trường và luật, mỗi lượt gọi một lần, không ghi địa chỉ vì có thể chứa mật khẩu. Trình duyệt kiểm lại lần nữa.
- `.external_url()` thay cho `.download()`, và ứng dụng không khởi động nếu thiếu `.url(..)`.

:::cards
- infolists | Infolist | Tổ chức thẻ `InfolistSection` và cột phụ `.aside()`.
- tables/text-column | TextColumn | Cột văn bản tương ứng trên bảng danh sách.
:::
