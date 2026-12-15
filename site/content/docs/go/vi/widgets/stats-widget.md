---
title: Widget số liệu
navTitle: Widget số liệu
description: Tạo hàng thẻ số liệu KPI trong Go với NewStatsWidget, StatMoney/StatNumber/StatPercent, múi giờ WidgetContext và chip xu hướng.
order: 71
---

`tinoleaf.NewStatsWidget[U](id)` hiển thị một hàng thẻ số liệu KPI được tính mỗi khi trình duyệt gọi `GET {path}/_widgets/{id}`.

## Khai báo `Stat` và `StatValue` {#khai-bao-stat}

Tạo từng thẻ bằng `tinoleaf.StatMoney`, `tinoleaf.StatNumber` hoặc `tinoleaf.StatPercent`. Closure tính toán nhận `tinoleaf.WidgetContext[U]` (nhúng `context.Context` kèm `User *U` và `Timezone *time.Location`) và trả về `(tinoleaf.StatValue, error)`:

{{go-snippet:dashboard-widgets}}

| Hàm tạo / phương thức | Công dụng |
| --- | --- |
| `tinoleaf.StatNumber(label, fn)` | Số đếm hoặc số lượng định dạng theo ngôn ngữ panel |
| `tinoleaf.StatMoney(label, fn)` | Số tiền theo đơn vị nhỏ nhất (mặc định `"VND"`; đổi ngoại tệ bằng `.Currency("USD").Decimals(2)`) |
| `tinoleaf.StatPercent(label, fn)` | Tỷ lệ phần trăm (`2.5` hiển thị thành `2,5%` ở tiếng Việt, `2.5%` ở tiếng Anh) |
| `.Icon(schema.Icon)`, `.Color(schema.Color)` | Ô biểu tượng hai lớp và màu nhấn ngữ nghĩa |
| `tinoleaf.Value(val).Trend(float64)` | Gắn chip phần trăm tăng giảm (`+12,1%` xanh khi tăng, đỏ khi giảm, xám ở `0,0%`; giá trị vô cực sẽ tự bỏ chip) |
| `.Badge(label, schema.Color)` | Chip nhãn tường minh (ví dụ `"Cần nhập"`), ưu tiên cao hơn `.Trend(..)` |
| `.Description("...")` | Dòng chú thích dưới con số (`StatValue.Description` ghi đè `Stat.Description`) |

## Giới hạn phạm vi số liệu và tránh chia cho 0 {#pham-vi-va-nan}

> [!WARNING]
> `NewStatsWidget` chạy closure Go tự do của bạn nên **không** tự động đi qua `Query(ctx, user)` của bất kỳ resource nào. Luôn chặn quyền xem bằng `.CanView(..)` và đếm dữ liệu qua `resource.Query(ctx, ctx.User)` để người dùng bị giới hạn phạm vi không thấy số liệu ngoài quyền.

Nếu `tinoleaf.Value` nhận `math.NaN()` hoặc `math.Inf`, Tinoleaf từ chối số không hữu hạn và trả `500` riêng cho widget đó. Hãy kiểm tra `if before > 0` trước khi chia để tính xu hướng.

:::cards
- widgets/table-widget | Widget bảng | Kết hợp hàng thẻ số liệu với bảng bản ghi mới nhất `NewTableWidget`.
- resources/scoping | Giới hạn phạm vi dòng | Xem lại quy tắc giới hạn phạm vi `Resource.Query(ctx, user)`.
:::
