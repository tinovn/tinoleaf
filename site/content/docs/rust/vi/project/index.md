---
title: Dự án
navTitle: Tổng quan
sectionTitle: Dự án
description: Cấu trúc kho mã nguồn mở, trạng thái phát hành, giấy phép MIT và nguyên tắc kỹ thuật của Tinoleaf 0.1.0.
order: 130
---

Tinoleaf được phát triển mã nguồn mở tại `https://github.com/tinovn/tinoleaf` theo giấy phép MIT (`LICENSE`). Cả bản Laravel for Rust (`v0.1.0`) và bản Laravel Go (`go/v0.1.0`) đều nằm chung trong một kho mã, dùng chung hợp đồng JSON Schema (`schema/v1`) và bộ hiển thị React nhúng sẵn (`renderer/`).

## Trạng thái phát hành và tương thích {#trang-thai}

| Bản | Phiên bản / thẻ | Framework & công cụ | Cơ sở dữ liệu chính |
| --- | --- | --- | --- |
| Laravel for Rust | `v0.1.0` (cài qua git; chưa phát hành lên `crates.io`) | `laravel-rust >= 0.3.0, < 0.4`, Rust `>= 1.99` (`1.99.1`) | SQLite (tìm tiếng Việt không dấu) |
| Laravel Go | `go/v0.1.0` (`github.com/tinovn/tinoleaf/go`) | `go.laravel.com v0.3.0`, Go `1.27` (`1.27.1`) | SQLite (`go/sqlitefold` tìm không dấu) |
| Schema & bộ hiển thị | `schema/v1` (`SchemaVersion = 1`) | React 19, Tailwind CSS v4, Tino Design System v2 | Hợp đồng HTTP & JSON độc lập ngôn ngữ |

## Cấu trúc thư mục kho mã {#cau-truc-kho-ma}

| Đường dẫn | Vai trò |
| --- | --- |
| `crates/tinoleaf` | Crate Rust cốt lõi: kiểu `schema/v1`, builder có kiểu, trait `Resource`, provider, HTTP handler, tìm kiếm SQLite và lệnh sinh mã |
| `crates/tinoleaf-react` | Crate Rust nhúng gói tài nguyên React (`dist/`) qua `laravel::embed!("dist")` |
| `go` | Module Laravel Go (`github.com/tinovn/tinoleaf/go`), `go/schema`, `go/fold`, `go/sqlitefold`, lệnh sinh mã và `go/dist` |
| `schema/v1` | `tinoleaf.schema.json`, bộ mẫu đối chiếu JSON, kiểu TypeScript sinh tự động (`types.gen.ts`) và `http-contract.md` |
| `renderer` | Giao diện React 19 + Tailwind CSS v4 xây trên Tino Design System v2 |
| `examples/shop`, `go/examples/shop` | Ứng dụng mẫu tiệm bánh bằng Rust và Go gồm 4 resource, policy, widget tổng quan, dữ liệu mẫu và kiểm thử đầu cuối |
| `site` | Trang tài liệu tĩnh Next.js (`@tinoleaf/site`) |
| `docs` | Hồ sơ quyết định kỹ thuật và phạm vi (`docs/quyet-dinh.md`) |

## Báo cáo lỗ hổng bảo mật {#bao-mat}

Vui lòng báo riêng lỗ hổng bảo mật cho nhóm phát triển thay vì mở issue công khai trên GitHub (`README.md` mục Security).

:::cards
- project/limitations | Giới hạn đã biết ở 0.1 | Các đánh đổi phạm vi và ràng buộc kỹ thuật ghi trong `CHANGELOG.md` và `docs/quyet-dinh.md`.
- project/roadmap | Lộ trình | Các hạng mục dự kiến ngoài `0.1.0` kèm đúng nguồn trích dẫn trong kho mã.
:::
