---
title: Dự án
navTitle: Tổng quan
sectionTitle: Dự án
description: Cấu trúc kho mã nguồn mở, trạng thái phát hành, giấy phép MIT và nguyên tắc kỹ thuật của Tinoleaf bản Laravel PHP (0.2.12).
order: 130
---

Tinoleaf được phát triển mã nguồn mở tại `https://github.com/tinovn/tinoleaf` theo giấy phép MIT (`LICENSE`). Cả ba bản — Laravel PHP (`tinovn/tinoleaf`), Laravel Go (`github.com/tinovn/tinoleaf/go`) và Laravel for Rust (`crates/tinoleaf`) — cùng nằm trong một kho mã, dùng chung hợp đồng `schema/v1` (`1.13`) và gói giao diện React dựng sẵn trùng từng byte (`php/dist`, `go/dist`, `crates/tinoleaf-react/dist`).

## Trạng thái phát hành và tương thích {#trang-thai}

| Bản | Phiên bản / gói | Framework & công cụ | Cơ sở dữ liệu hỗ trợ |
| --- | --- | --- | --- |
| Laravel PHP | `0.2.12` (`tinovn/tinoleaf`) | Laravel `^13.0`, PHP `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`) | SQLite (`SqliteFold`), PostgreSQL 16/18, MySQL 8.4 |
| Laravel Go | `go/v0.2.12` (`github.com/tinovn/tinoleaf/go`) | `go.laravel.com v0.3.0`, Go `1.27` | SQLite, PostgreSQL 18, MySQL 8.4 |
| Laravel for Rust | `v0.2.12` (cài qua git) | `laravel-rust >= 0.3.0, < 0.4`, Rust `>= 1.99` | SQLite, PostgreSQL 18, MySQL 8.4 |
| Schema & bộ hiển thị | `schema/v1` (`SCHEMA_VERSION = 1`, `1.13`) | React 19, Tailwind CSS v4, Tino Design System v2 | Hợp đồng HTTP & JSON độc lập ngôn ngữ |

## Cấu trúc thư mục kho mã {#cau-truc-kho-ma}

| Đường dẫn | Vai trò |
| --- | --- |
| `php/src` | Gói Laravel PHP (`Tinoleaf\`): `Schema`, `Tables`, `Forms`, `Infolists`, `Actions`, `Relations`, `Widgets`, `Notifications`, `Search`, `Http`, `Console` và `TinoleafServiceProvider` |
| `php/dist` | Bộ hiển thị React dựng sẵn phục vụ qua `/vendor/tinoleaf/{file}` |
| `php/examples/shop` | Ứng dụng mẫu tiệm bánh hai panel (`/admin` và `/warehouse`) trên Laravel 13 |
| `php/tests` | Bộ kiểm thử PHPUnit 13 + đối chiếu JSON Schema `opis/json-schema` |
| `schema/v1` | `tinoleaf.schema.json`, bộ mẫu đối chiếu JSON, kiểu TypeScript và `http-contract.md` |
| `renderer` | Giao diện React 19 + Tailwind CSS v4 xây trên Tino Design System v2 |
| `site` | Trang tài liệu tĩnh Next.js (`@tinoleaf/site`) |

## Báo cáo lỗ hổng bảo mật {#bao-mat}

Vui lòng báo riêng lỗ hổng bảo mật cho nhóm phát triển thay vì mở issue công khai trên GitHub (`README.md` mục Security).

:::cards
- project/limitations | Giới hạn đã biết ở 0.2 | Các đánh đổi phạm vi và ràng buộc kỹ thuật ghi trong `CHANGELOG.md` và `docs/quyet-dinh.md`.
- project/roadmap | Lộ trình | Các tính năng của bản `0.2.12` và kế hoạch tiếp theo.
:::
