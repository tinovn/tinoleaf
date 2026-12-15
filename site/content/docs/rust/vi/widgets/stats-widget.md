---
title: Widget số liệu
navTitle: Widget số liệu
description: Tạo hàng thẻ số liệu KPI bất đồng bộ trong Rust với StatsWidget, Stat::money/number/percent, múi giờ WidgetContext và chip xu hướng.
order: 71
---

`StatsWidget::make(id)` hiển thị một hàng thẻ số liệu KPI được tính bất đồng bộ mỗi khi trình duyệt gọi `GET {path}/_widgets/{id}`.

## Khai báo `Stat` và `StatValue` {#khai-bao-stat}

Tạo từng thẻ bằng `Stat::money`, `Stat::number` hoặc `Stat::percent`. Closure tính toán nhận `WidgetContext<U>` (`user: Arc<U>` và `timezone: String` là múi giờ IANA của panel) và trả về `laravel::Result<StatValue>`:

{{snippet:dashboard-widgets}}

| Builder / phương thức | Công dụng |
| --- | --- |
| `Stat::number(label, fn)` | Số đếm hoặc số lượng định dạng theo ngôn ngữ panel |
| `Stat::money(label, fn)` | Số tiền theo đơn vị nhỏ nhất (mặc định `"VND"`; đổi ngoại tệ bằng `.currency("USD").decimals(2)`) |
| `Stat::percent(label, fn)` | Tỷ lệ phần trăm (`2.5` hiển thị thành `2,5%` ở tiếng Việt, `2.5%` ở tiếng Anh) |
| `.icon(Icon)`, `.color(Color)` | Ô biểu tượng hai lớp `Icon` và màu nhấn ngữ nghĩa |
| `StatValue::new(val).trend(f64)` | Gắn chip phần trăm tăng giảm (`+12,1%` xanh khi tăng, đỏ khi giảm, xám ở `0,0%`; giá trị vô cực sẽ tự bỏ chip) |
| `.badge(label, Color)` | Chip nhãn tường minh (ví dụ `"Cần nhập"`), ưu tiên cao hơn `.trend(..)` |
| `.description("...")` | Dòng chú thích dưới con số (`StatValue::description` ghi đè `Stat::description`) |

## Giới hạn phạm vi số liệu và tránh chia cho 0 {#pham-vi-va-nan}

> [!WARNING]
> `StatsWidget` chạy closure truy vấn tự do của bạn nên **không** tự động đi qua `query(user)` của bất kỳ resource nào. Luôn chặn quyền xem bằng `.can_view(..)` và đếm dữ liệu qua `MyResource::query(&context.user)` để người dùng bị giới hạn phạm vi không nhìn thấy tổng số của bản ghi ngoài quyền.

Nếu `StatValue::new` nhận giá trị `NaN` hoặc vô cực (ví dụ phép chia `0.0 / 0.0` khi cửa hàng chưa có đơn), Tinoleaf từ chối số không hữu hạn và trả `500` riêng cho widget đó thay vì phát JSON lỗi. Hãy kiểm tra `if before > 0.0` trước khi tính phần trăm xu hướng.

:::cards
- widgets/table-widget | Widget bảng | Kết hợp hàng thẻ số liệu với bảng bản ghi mới nhất `TableWidget`.
- resources/scoping | Giới hạn phạm vi dòng | Xem lại quy tắc giới hạn phạm vi `R::query(user)`.
:::
