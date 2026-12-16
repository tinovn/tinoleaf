---
title: Giới thiệu
navTitle: Giới thiệu
description: Khu quản trị có kiểm tra kiểu cho Laravel for Rust, vận hành trên lược đồ JSON v1 trung lập ngôn ngữ và giao diện React nhúng sẵn theo Tino Design System v2.
order: 1
---

Tinoleaf bổ sung khu quản trị cho ứng dụng [Laravel for Rust](https://laravel.com/rust). Bạn khai báo resource, bảng dữ liệu, biểu mẫu, chính sách phân quyền và widget thống kê bằng mã Rust có kiểm tra kiểu. Máy chủ kiểm tra quyền và phạm vi bản ghi trước khi trả JSON theo `schema/v1`, còn crate `tinoleaf-react` phục vụ giao diện React dựng sẵn ngay từ tệp thực thi của ứng dụng.

:::demo

## Vì sao chọn Tinoleaf {#vi-sao-chon-tinoleaf}

- **Ưu tiên tiếng Việt, có sẵn tiếng Anh:** panel mặc định dùng `Locale::Vi` và múi giờ `Asia/Ho_Chi_Minh`, tích hợp sẵn `Locale::En` để người dùng chuyển đổi trên trình duyệt.
- **Tiền VND dạng số nguyên:** `MoneyColumn` và `MoneyInput` mặc định dùng `VND`, trao đổi số nguyên theo đơn vị nhỏ nhất (`390.000 đ` ở tiếng Việt, `₫390,000` ở tiếng Anh).
- **Tìm kiếm tiếng Việt không dấu:** tìm kiếm trên SQLite, PostgreSQL và MySQL / MariaDB tự gộp dấu tiếng Việt, `đ`/`Đ`, dạng chuẩn Unicode (NFC/NFD) và chữ hoa/thường, đồng thời thoát ký tự đại diện của `LIKE`.
- **Kiểm tra kiểu lúc biên dịch và lúc khởi động:** cột và trường nhận trực tiếp cột có kiểu của model như `TextColumn::make(Product::name)` nên gõ sai tên trường sẽ dừng ngay ở `cargo build`; `Panel::check` kiểm tra đường dẫn, quan hệ và widget ngay khi ứng dụng khởi động.
- **Lệnh sinh mã mặc định từ chối:** `tinoleaf:install` và `make:tinoleaf-resource` không bao giờ ghi đè tệp đang có, tự loại bỏ các trường nhạy cảm và sinh policy trả `false` cho cả năm quyền cho đến khi bạn mở quyền.
- **Đóng gói một tệp chạy duy nhất:** `tinoleaf-react` nhúng gói giao diện bằng `laravel::embed!("dist")`, không cần cài Node.js trên máy chủ chạy thật.

## Ma trận hỗ trợ bản 0.2.0 {#ma-tran-ho-tro}

| Thành phần | Hỗ trợ ở 0.2.0 | Mức kiểm chứng |
| --- | --- | --- |
| `laravel-rust` | `>= 0.3.0, < 0.4` | Kiểm thử trên `0.3.0` |
| Rust | `>= 1.99` (edition 2024) | Ghim và kiểm thử trên `1.99.1` |
| SQLite | Hỗ trợ đầy đủ kèm tìm kiếm tiếng Việt không dấu | Chạy trên mọi lượt CI (`crates/tinoleaf` và `examples/shop`) |
| PostgreSQL | Hỗ trợ đầy đủ kèm tìm kiếm tiếng Việt không dấu (`translate`) | Kiểm thử trên PostgreSQL 18 qua `TINOLEAF_TEST_DATABASE_URL` (`crates/tinoleaf` và `examples/shop`) |
| MySQL | Hỗ trợ (MySQL / MariaDB) kèm tìm kiếm tiếng Việt không dấu | Kiểm thử trên MySQL 8.4 qua `TINOLEAF_TEST_DATABASE_URL` (`crates/tinoleaf` và `examples/shop`) |
| Ngôn ngữ giao diện | Tiếng Việt (`Locale::Vi`), Tiếng Anh (`Locale::En`) | Kiểm thử đầu-cuối cả hai ngôn ngữ |
| Trình duyệt | Trình duyệt hiện đại hỗ trợ ES2022 modules | Kiểm thử trên Chromium qua Playwright |

## Bốn bước dựng panel {#bon-buoc-dung-panel}

1. Thêm `tinoleaf` và `tinoleaf-react` từ kho GitHub công khai `https://github.com/tinovn/tinoleaf` ở thẻ `v0.2.0`.
2. Đăng ký `TinoleafServiceProvider::<React>` trong `src/app.rs` và tạo khung panel bằng `cargo run -- tinoleaf:install`.
3. Sinh resource từ model bằng `cargo run -- make:tinoleaf-resource Product --generate` rồi mở quyền trong `src/policies/`.
4. Tạo tài khoản quản trị bằng `cargo run -- make:tinoleaf-user` và đăng nhập tại `/admin`.

:::cards
- getting-started/installation | Cài đặt | Thêm crate Rust, đăng ký service provider và khởi tạo `/admin`.
- getting-started/quickstart | Bắt đầu nhanh | Dựng, cấp quyền và viết kiểm thử cho resource Sản phẩm.
- resources | Resource | Hiểu cách một trait `Resource` tạo ra trang danh sách, tạo mới và chỉnh sửa.
- core-concepts | Khái niệm cốt lõi | Kiến trúc ba phần và hợp đồng JSON `schema/v1` trung lập ngôn ngữ.
:::
