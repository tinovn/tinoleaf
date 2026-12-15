---
title: Panel
navTitle: Tổng quan
sectionTitle: Panel
description: Cấu hình đường dẫn URL, tên thương hiệu, logo cùng nguồn, ngôn ngữ, múi giờ, nhóm menu, resource và widget cho Panel Rust.
order: 80
---

Một `Panel<U>` định nghĩa một khu quản trị hoàn chỉnh gắn tại một tiền tố đường dẫn (như `/admin`) cho kiểu người dùng `U` của ứng dụng. Đăng ký panel qua `TinoleafServiceProvider::<React>::new().panel(crate::admin::panel)`.

{{snippet:panel}}

## Tất cả tuỳ chọn trên `Panel` {#tuy-chon-panel}

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `Panel::make(id)` | — | Khởi tạo panel với mã `id` tại `/{id}` (bản `0.1.0` hỗ trợ tối đa một panel cho mỗi kiểu người dùng `U`) |
| `.path("/admin")` | `"/{id}"` | Tiền tố URL phục vụ trang khung HTML và toàn bộ endpoint JSON |
| `.asset_prefix("/rust")` | `""` | Tiền tố tuỳ chọn ghép vào URL `/vendor/tinoleaf/` trong khung HTML khi đứng sau reverse proxy |
| `.brand("Shop")` | `id` | Tên thương hiệu ở đầu thanh bên, trang đăng nhập và thẻ `<title>` trình duyệt |
| `.logo_url("/logo.svg")` | Không (lá Tinoleaf) | Đường dẫn ảnh logo riêng; **bắt buộc cùng nguồn** với ứng dụng vì CSP của panel chỉ mở `img-src 'self' data:` |
| `.locale(Locale::Vi)` | `Locale::Vi` | Ngôn ngữ mặc định cho giao diện và thông báo máy chủ (`Locale::Vi` hoặc `Locale::En`) |
| `.timezone("...")` | `"Asia/Ho_Chi_Minh"` | Múi giờ IANA hiển thị ngày giờ và truyền vào `WidgetContext.timezone` |
| `.access(fn)` | Bắt buộc | Hàm `fn(&U) -> bool` quyết định ai được phép vào panel (`view_panel`) |
| `.login_guard(fn)` | Không (`true`) | Hàm `fn(&U) -> bool` kiểm trạng thái tài khoản (xác minh email, không bị khoá) lúc đăng nhập và trên mọi request |
| `.navigation_group("...")` | Không nhóm | Mở một nhóm menu có tiêu đề; các `.resource::<R>()` phía sau nằm trong nhóm này |
| `.resource::<R>()` | — | Đăng ký một `Resource<User = U>` theo thứ tự xuất hiện trên menu |
| `.widget(..)` | — | Thêm `StatsWidget<U>`, `ChartWidget<U>` hoặc `TableWidget<R>` lên trang tổng quan |
| `.global_search_placeholder("...")` | Mặc định theo ngôn ngữ | Chữ gợi ý hiển thị trong ô tìm kiếm toàn panel (`⌘K`) trên `Topbar` |

## Thông báo kiểm dữ liệu {#thong-bao-kiem-du-lieu}

Khi panel đặt `.locale(Locale::Vi)` (mặc định), Tinoleaf tự dịch các câu lỗi kiểm dữ liệu mặc định tiếng Anh của `laravel-rust` sang tiếng Việt trên mọi phản hồi `422` của các đường dữ liệu panel (`_records`, `_action` và các endpoint dữ liệu khác), đồng thời thay tên trường bằng nhãn đã khai báo trên form hoặc hộp thoại thao tác (khoá lồng nhau như `items.0.name` dùng nhãn của trường gốc `items`).

- Đặt `.locale(Locale::En)` thì câu mặc định tiếng Anh của framework được giữ nguyên.
- Câu thông báo riêng gắn bằng `.message("...")` trên quy tắc và các thông báo do Tinoleaf tự viết luôn giữ nguyên.
- Các đường đăng nhập và đăng xuất (`_login`, `_logout`) dùng bộ thông báo riêng, không đi qua lớp dịch này.

:::cards
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo cột tìm toàn cục trên Resource và tuỳ chỉnh chữ gợi ý trên `Topbar`.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem toàn bộ quy tắc mà `Panel::check` rà soát trước khi mở cổng nhận request.
- production | Triển khai production | Chạy panel dưới đường dẫn con với `asset_prefix`, `SESSION_PATH` và nginx.
:::
