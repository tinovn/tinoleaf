---
title: Header bảo mật và CSRF
navTitle: Header bảo mật và CSRF
description: Bộ Content Security Policy, header chống nhúng khung, cơ chế CSRF và chốt kiểm tra đổi tài khoản trên mọi phản hồi của panel Rust.
order: 92
---

Tinoleaf đặt middleware `SecurityHeaders` ở đầu nhóm `web` và thêm một lớp ở tầng toàn cục (lọc theo `{path}`), đảm bảo mọi trang khung HTML, dữ liệu JSON và cả phản hồi lỗi từ framework (`401`, `403` CSRF, `404`, `405`, `422`, `429`) dưới `{path}` đều mang đầy đủ header bảo mật.

## Bộ header trên mọi phản hồi của panel {#bo-header}

```txt
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Cache-Control: no-store
```

- **Không script nội tuyến, không tải nguồn ngoài:** trang khung HTML hoàn toàn không chứa `<script>` hay `<style>` nội tuyến; ảnh logo đặt qua `.logo_url(..)` bắt buộc phục vụ từ cùng origin (`'self'`).
- **Không ảnh hưởng route ngoài `{path}`:** các trang cửa hàng hoặc API bên ngoài đường dẫn panel giữ nguyên cấu hình header của ứng dụng.

## Cho phép thêm nguồn {#content-sources}

[Component React](/vi/docs/rust/0.x/panels/custom-pages#app-blocks) của bạn có thể cần WebSocket, xem PDF trong khung hoặc ảnh từ trang khác. Thêm các nguồn đó bằng `Panel::content_sources` (chỉ bản Rust, từ `0.4`):

```rust check="Panel,ContentSources,content_sources,connect,media,img,worker,frame,new"
Panel::make("admin").content_sources(
    ContentSources::new()
        .connect("wss://chat.example.com")
        .media("blob:")
        .img("https:")
        .worker("blob:")
        .frame("blob: https://pay.example.com"),
)
```

- **Chỉ năm chỉ thị này thêm được:** `connect-src`, `media-src`, `img-src`, `worker-src` và `frame-src`. Không có cách nới `script-src`, `style-src` hay `frame-ancestors`.
- **Nguồn của chính panel luôn được giữ**, nên bạn chỉ khai phần thêm. Mỗi phương thức nhận nhiều nguồn, cách nhau bằng dấu cách.
- **Giá trị hợp lệ:** `'self'`, một giao thức như `blob:`, hoặc một máy chủ kèm giao thức, cổng, đường dẫn tuỳ chọn. Giá trị khác làm ứng dụng dừng lúc khởi động, kể cả `;`, `'unsafe-inline'` và `self` thiếu dấu nháy.
- **Tệp tải lên giữ chính sách `sandbox` riêng**, chặt hơn.

## Bảo vệ CSRF và cơ chế làm mới token {#csrf}

Các route của panel dùng nguyên middleware `PreventRequestForgery` của `laravel-rust`:

1. Với mọi lệnh `POST`, `PATCH` và `DELETE`, renderer đọc cookie `XSRF-TOKEN` và gắn vào header `X-XSRF-TOKEN` kèm `credentials: "same-origin"`.
2. Khi gặp lỗi lệch token (`403` có header `X-CSRF-Error: token-mismatch`), renderer gọi `GET {path}/_me` để lấy lại cookie mới; riêng các lệnh ghi dữ liệu không bao giờ tự động gửi lặp lại nếu không có thao tác xác nhận của người dùng.

## Kiểm tra người dùng trước mỗi lệnh ghi {#kiem-tra-nguoi-dung-truoc-ghi}

Trình duyệt hiện đại gắn `Sec-Fetch-Site: same-origin` cho các lệnh `fetch` cùng nguồn, nên token CSRF cũ không tự chặn được trường hợp một tab khác đã đăng xuất rồi đăng nhập sang tài khoản mới. Để ngăn ghi nhầm danh tính giữa các tab, trước mọi lệnh `POST`, `PATCH` hoặc `DELETE` (trừ `_login` và `_logout`), renderer luôn gọi `GET {path}/_me`; nếu `Me.id` khác với người dùng lúc mở trang, renderer dừng lệnh ghi và tải lại trang ngay.

:::cards
- access/sign-in-and-sessions | Đăng nhập và giới hạn thử | Xem cơ chế xoay mã phiên và ba bộ đếm bảo vệ `_login`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đặc tả HTTP đầy đủ cho toàn bộ endpoint và mã trạng thái.
:::
