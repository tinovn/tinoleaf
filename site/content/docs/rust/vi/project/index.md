---
title: Dự án
navTitle: Tổng quan
sectionTitle: Dự án
description: Cấu trúc kho mã nguồn mở, trạng thái phát hành, giấy phép MIT và nguyên tắc kỹ thuật của Tinoleaf 0.2.13.
order: 130
---

Tinoleaf được phát triển mã nguồn mở tại `https://github.com/tinovn/tinoleaf` theo giấy phép MIT (`LICENSE`). Cả ba bản — Laravel for Rust (`v0.2.13`), Laravel Go (`go/v0.2.13`) và Laravel PHP (`tinovn/tinoleaf`, `v0.2.13`) — đều nằm chung trong một kho mã, dùng chung hợp đồng JSON Schema (`schema/v1`, bản mở rộng `1.13`) và bộ hiển thị React nhúng sẵn (`renderer/`).

## Trạng thái phát hành và tương thích {#trang-thai}

| Bản | Phiên bản / thẻ | Framework & công cụ | Cơ sở dữ liệu hỗ trợ |
| --- | --- | --- | --- |
| Laravel for Rust | `v0.2.13` (cài qua git; chưa phát hành lên `crates.io`) | `laravel-rust >= 0.3.0, < 0.4`, Rust `>= 1.99` (`1.99.1`) | SQLite (CI), PostgreSQL 18, MySQL 8.4 (tìm tiếng Việt không dấu trên cả ba) |
| Laravel Go | `go/v0.2.13` (`github.com/tinovn/tinoleaf/go`) | `go.laravel.com v0.3.0`, Go `1.27` (`1.27.1`) | SQLite (`go/sqlitefold`, CI), PostgreSQL 18, MySQL 8.4 |
| Laravel PHP | `v0.2.13` (`tinovn/tinoleaf`) | Laravel `^13.0`, PHP `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | SQLite (`SqliteFold`, CI), PostgreSQL 18, MySQL 8.4 |
| Schema & bộ hiển thị | `schema/v1` (`SchemaVersion = 1`, `1.13`) | React 19, Tailwind CSS v4, Tino Design System v2 | Hợp đồng HTTP & JSON độc lập ngôn ngữ |

## Cấu trúc thư mục kho mã {#cau-truc-kho-ma}

| Đường dẫn | Vai trò |
| --- | --- |
| `crates/tinoleaf` | Crate Rust cốt lõi: kiểu `schema/v1`, builder có kiểu, trait `Resource`, provider, HTTP handler, tìm kiếm tiếng Việt trên nhiều hệ cơ sở dữ liệu, tải tệp, thông báo, hồ sơ/2FA và lệnh sinh mã |
| `crates/tinoleaf-react` | Crate Rust nhúng gói tài nguyên React (`dist/`) qua `laravel::embed!("dist")` |
| `go` | Module Laravel Go (`github.com/tinovn/tinoleaf/go`), `go/schema`, `go/fold`, `go/sqlitefold`, lệnh sinh mã và `go/dist` |
| `php` (`composer.json` ở gốc) | Gói Laravel PHP (`tinovn/tinoleaf`), builder, HTTP controller, `SqliteFold`, lệnh Artisan, bộ test PHPUnit và gói `php/dist` |
| `schema/v1` | `tinoleaf.schema.json`, bộ mẫu đối chiếu JSON, kiểu TypeScript sinh tự động (`types.gen.ts`) và `http-contract.md` |
| `renderer` | Giao diện React 19 + Tailwind CSS v4 xây trên Tino Design System v2 |
| `examples/shop`, `go/examples/shop`, `php/examples/shop` | Ứng dụng mẫu tiệm bánh hai panel (`/admin` và `/warehouse`) bằng Rust, Go và PHP gồm các resource, policy, thao tác tuỳ chỉnh, infolist, quản lý quan hệ, CSV, tải ảnh, thông báo, hồ sơ/2FA, widget tổng quan, dữ liệu mẫu và kiểm thử đầu cuối |
| `site` | Trang tài liệu tĩnh Next.js (`@tinoleaf/site`) |
| `docs` | Hồ sơ quyết định kỹ thuật và phạm vi (`docs/quyet-dinh.md`) |

## Báo cáo lỗ hổng bảo mật {#bao-mat}

Vui lòng báo riêng lỗ hổng bảo mật cho nhóm phát triển thay vì mở issue công khai trên GitHub (`README.md` mục Security).

:::cards
- project/limitations | Giới hạn đã biết ở 0.2 | Các đánh đổi phạm vi và ràng buộc kỹ thuật ghi trong `CHANGELOG.md` và `docs/quyet-dinh.md`.
- project/roadmap | Lộ trình | Các tính năng đã ra mắt ở `0.2.13` và hạng mục dự kiến cho `0.3+` kèm nguồn trích dẫn trong kho mã.
:::
