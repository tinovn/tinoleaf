---
title: Panel
navTitle: Tổng quan
sectionTitle: Panel
description: Cấu hình đường dẫn URL, tên thương hiệu, logo cùng nguồn, ngôn ngữ, múi giờ, nhóm menu, resource và widget cho Panel Go.
order: 80
---

Một `*tinoleaf.Panel[U]` định nghĩa một khu quản trị hoàn chỉnh gắn tại một tiền tố đường dẫn (như `/admin`) cho struct người dùng `U`. Dựng panel bằng `tinoleaf.NewPanel[U]` và đăng ký qua `tinoleaf.New(panel)` trong `laravel.Options.Packages`.

{{go-snippet:panel}}

## Tất cả phương thức trên `Panel` {#tuy-chon-panel}

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `NewPanel[U](id)` | — | Khởi tạo panel với mã `id` tại `/{id}` |
| `.Path("/admin")` | `"/" + id` | Tiền tố URL phục vụ trang khung HTML và toàn bộ endpoint JSON |
| `.AssetPrefix("/go")` | `""` | Tiền tố tuỳ chọn ghép vào URL `/vendor/tinoleaf/` trong khung HTML khi đứng sau reverse proxy |
| `.Brand("Shop")` | `id` | Tên thương hiệu ở đầu thanh bên, trang đăng nhập và thẻ `<title>` trình duyệt |
| `.Logo("/logo.svg")` | `""` (lá Tinoleaf) | Đường dẫn ảnh logo riêng; **bắt buộc cùng nguồn** (`img-src 'self' data:`) |
| `.Locale(tinoleaf.Vi)` | `tinoleaf.Vi` | Ngôn ngữ mặc định cho giao diện và thông báo máy chủ (`tinoleaf.Vi` hoặc `tinoleaf.En`) |
| `.Timezone("...")` | `"Asia/Ho_Chi_Minh"` | Múi giờ IANA hiển thị ngày giờ và truyền vào `WidgetContext.Timezone` |
| `.Access(ability)` | Bắt buộc | Hàm `auth.Ability[U]` quyết định ai được phép vào panel |
| `.LoginGuard(fn)` | `nil` (`true`) | Hàm `func(user *U) bool` kiểm trạng thái tài khoản lúc đăng nhập và trên mọi request |
| `.NavigationGroup("...")` | Không nhóm | Mở một nhóm menu có tiêu đề; các `.Resource(..)` phía sau thuộc nhóm này |
| `.Resource(r)` | — | Đăng ký một `*Resource[M, U]` theo thứ tự xuất hiện trên menu |
| `.Widget(w)` | — | Thêm `*StatsWidget[U]`, `*ChartWidget[U]` hoặc `*TableWidget[M, U]` lên trang tổng quan |
| `.GlobalSearchPlaceholder("...")` | Mặc định theo ngôn ngữ | Chữ gợi ý hiển thị trong ô tìm kiếm toàn panel (`⌘K`) trên `Topbar` |

## Thông báo kiểm dữ liệu {#thong-bao-kiem-du-lieu}

Khi panel đặt `.Locale(tinoleaf.Vi)` (mặc định), Tinoleaf tự dịch các câu lỗi kiểm dữ liệu mặc định tiếng Anh của `go.laravel.com/validation` sang tiếng Việt trên mọi phản hồi `422` của các đường dữ liệu panel (`_records`, `_action` và các endpoint dữ liệu khác), đồng thời thay tên trường bằng nhãn đã khai báo trên form hoặc hộp thoại thao tác (khoá lồng nhau như `items.0.name` dùng nhãn của trường gốc `items`).

- Đặt `.Locale(tinoleaf.En)` thì câu mặc định tiếng Anh của framework được giữ nguyên.
- Câu thông báo riêng gắn bằng `.Message("...")` trên quy tắc và các thông báo do Tinoleaf tự viết luôn giữ nguyên.
- Các đường đăng nhập và đăng xuất (`_login`, `_logout`) dùng bộ thông báo riêng, không đi qua lớp dịch này.

:::cards
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo cột tìm toàn cục trên Resource và tuỳ chỉnh chữ gợi ý trên `Topbar`.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem toàn bộ quy tắc mà `tinoleaf.New` rà soát khi khởi tạo `laravel.New`.
- production | Triển khai production | Chạy panel Go dưới đường dẫn con với `AssetPrefix`, `SESSION_PATH` và nginx.
:::
