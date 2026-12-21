---
title: Dự án
navTitle: Tổng quan
sectionTitle: Dự án
description: Cấu trúc kho mã nguồn mở, trạng thái phát hành, giấy phép MIT và nguyên tắc kỹ thuật của Tinoleaf bản Laravel Go (go/v0.2.13).
order: 130
---

Tinoleaf được phát triển mã nguồn mở tại `https://github.com/tinovn/tinoleaf` theo giấy phép MIT (`LICENSE`). Cả ba bản — Laravel Go (`go/v0.2.13`, module `github.com/tinovn/tinoleaf/go`), Laravel for Rust (`v0.2.13`) và Laravel PHP (`tinovn/tinoleaf`, `v0.2.13`) — đều nằm chung trong một kho mã, dùng chung hợp đồng `schema/v1` (`1.13`) và gói giao diện React nhúng khớp từng byte (`go/dist`, `crates/tinoleaf-react/dist` và `php/dist`).

## Trạng thái phát hành và tương thích {#trang-thai}

| Bản | Phiên bản / thẻ | Framework & công cụ | Cơ sở dữ liệu hỗ trợ |
| --- | --- | --- | --- |
| Laravel Go | `go/v0.2.13` (`github.com/tinovn/tinoleaf/go`) | `go.laravel.com v0.3.0`, Go `1.27` (`1.27.1`) | SQLite (`go/sqlitefold`, CI), PostgreSQL 18, MySQL 8.4 |
| Laravel for Rust | `v0.2.13` (cài qua git; chưa phát hành lên `crates.io`) | `laravel-rust >= 0.3.0, < 0.4`, Rust `>= 1.99` (`1.99.1`) | SQLite (CI), PostgreSQL 18, MySQL 8.4 (tìm tiếng Việt không dấu trên cả ba) |
| Laravel PHP | `v0.2.13` (`tinovn/tinoleaf`) | Laravel `^13.0`, PHP `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | SQLite (`SqliteFold`, CI), PostgreSQL 18, MySQL 8.4 |
| Schema & bộ hiển thị | `schema/v1` (`SchemaVersion = 1`, `1.13`) | React 19, Tailwind CSS v4, Tino Design System v2 | Hợp đồng HTTP & JSON độc lập ngôn ngữ |

## Cấu trúc thư mục kho mã {#cau-truc-kho-ma}

| Đường dẫn | Vai trò |
| --- | --- |
| `go` | Module Laravel Go (`github.com/tinovn/tinoleaf/go`): builder, HTTP handler, tìm kiếm tiếng Việt trên nhiều hệ cơ sở dữ liệu, `go/schema`, `go/fold`, `go/sqlitefold`, tải tệp, thông báo, hồ sơ/2FA, lệnh sinh mã và `go/dist` |
| `go/examples/shop` | Ứng dụng mẫu tiệm bánh hai panel (`/admin` và `/warehouse`) trên Laravel Go (`go.laravel.com v0.3.0`) gồm các resource, policy, thao tác tuỳ chỉnh, infolist, quản lý quan hệ, CSV, tải ảnh, thông báo, hồ sơ/2FA, widget tổng quan, dữ liệu mẫu và kiểm thử |
| `crates/tinoleaf`, `crates/tinoleaf-react` | Crate Rust cốt lõi và crate nhúng bộ hiển thị |
| `php`, `php/examples/shop` | Gói Laravel PHP (`tinovn/tinoleaf`), gói `php/dist` dựng sẵn và ứng dụng mẫu Shop hai panel trên Laravel 13 |
| `schema/v1` | `tinoleaf.schema.json`, bộ mẫu đối chiếu JSON, kiểu TypeScript sinh tự động (`types.gen.ts`) và `http-contract.md` |
| `renderer` | Giao diện React 19 + Tailwind CSS v4 xây trên Tino Design System v2 |
| `site` | Trang tài liệu tĩnh Next.js (`@tinoleaf/site`) |
| `docs` | Hồ sơ quyết định kỹ thuật và phạm vi (`docs/quyet-dinh.md`) |

## Báo cáo lỗ hổng bảo mật {#bao-mat}

Vui lòng báo riêng lỗ hổng bảo mật cho nhóm phát triển thay vì mở issue công khai trên GitHub (`README.md` mục Security).

:::cards
- project/limitations | Giới hạn đã biết ở 0.2 | Các đánh đổi phạm vi và ràng buộc kỹ thuật ghi trong `CHANGELOG.md` và `docs/quyet-dinh.md`.
- project/roadmap | Lộ trình | Các tính năng đã ra mắt ở `go/v0.2.13` và hạng mục dự kiến cho `0.3+` kèm nguồn trích dẫn trong kho mã.
:::
