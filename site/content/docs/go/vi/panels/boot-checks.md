---
title: Kiểm tra lúc khởi động
navTitle: Kiểm tra lúc khởi động
description: Danh sách đầy đủ các quy tắc kiểm tra cấu hình mà tinoleaf.New và Package.Register thực thi khi ứng dụng Go khởi tạo laravel.New.
order: 81
---

Khi `laravel.New` chạy `tinoleaf.New(panels...)`, Tinoleaf biên dịch trước toàn bộ panel, resource, bảng, form và widget. Mọi lỗi khai báo đều trả `error` rõ ràng ngay từ `laravel.New` trước khi máy chủ mở cổng nhận kết nối.

## Các quy tắc kiểm tra trong `Package.Register` {#quy-tac-register}

```go check="New,NewPanel,Access"
// Mọi sai sót về resource, policy hay quan hệ sẽ báo lỗi ngay khi khởi tạo client test:
client := tests.New(t)
```

| Hạng mục kiểm tra | Điều kiện bắt buộc ở `go/v0.1.0` |
| --- | --- |
| Phiên bản schema bộ hiển thị | Tệp nhúng `go/dist/BUILD.txt` phải khớp `tinoleaf.SchemaVersion` (`1`) |
| `Access` và `Timezone` của panel | `.Access(..)` bắt buộc khác `nil`; `.Timezone(..)` phải là múi giờ IANA hợp lệ nạp được qua `time.LoadLocation` |
| `Path` và `AssetPrefix` | `Path` có dạng `/admin` (chữ thường ASCII, số, `-`, `_`) và không trùng giữa các panel; `AssetPrefix` (nếu đặt) bắt đầu bằng `/`, không kết thúc bằng `/` và không chứa `//`, `\`, `?`, `#`, `"` hoặc khoảng trắng |
| `Query` và 5 policy của resource | `Query`, `CanViewAny`, `CanView`, `CanCreate`, `CanUpdate` và `CanDelete` đều bắt buộc khác `nil` |
| Duy nhất slug và model | Mỗi `Resource.Slug` dài 1–64 ký tự (`a-z`, `0-9`, `-`) và không trùng; mỗi struct model `M` chỉ gắn với tối đa một resource trong panel |
| Resource đích của quan hệ | Mọi `.Relationship(..)` trên cột bảng, bộ lọc, ô `NewSelect` hoặc cột `TableWidget` phải trỏ tới model đã có resource trong cùng panel, và trường JSON trên struct input phải khớp tên cột khoá ngoại |
| Sắp xếp / tìm trên quan hệ | Cột quan hệ không được gắn `.Sortable()` hoặc `.Searchable()` ở `go/v0.1.0` |
| Giới hạn bảng, form và widget | `Table.PerPage` chỉ nhận `10`, `25`, `50`, `100`; `Form.Columns` chỉ nhận `1` hoặc `2`; id widget đúng dạng slug và duy nhất; `TableWidget` giới hạn `1..100` dòng và có ít nhất 1 cột |
| Tìm kiếm toàn panel (`⌘K`) | Mọi cột trong `GlobalSearchColumns` phải là con trỏ trường chuỗi (`string`/`*string`) của model, tên cột SQL thuần, không trùng lặp và không thuộc nhóm trường nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `GlobalSearchPlaceholder` (nếu đặt) không được rỗng |
| Kiểm tra cache và CSDL | `CACHE_STORE=discard` dừng khởi động; `memory` ghi cảnh báo đa tiến trình; CSDL khác SQLite ghi cảnh báo tìm kiếm giữ dấu |

:::cards
- panels | Panel | Xem lại toàn bộ phương thức cấu hình `NewPanel`.
- production | Triển khai production | Cấu hình cache dùng chung và reverse proxy cho binary Go chạy thật.
:::
