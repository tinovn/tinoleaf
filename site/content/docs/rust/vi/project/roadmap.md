---
title: Lộ trình
navTitle: Lộ trình
description: Các hạng mục dự kiến phát triển sau Tinoleaf 0.1.0, tổng hợp trực tiếp và dẫn nguồn từ README.md, CHANGELOG.md và docs/quyet-dinh.md.
order: 132
---

Các hạng mục dưới đây được ghi nhận trong kho mã là kế hoạch ngoài phạm vi `0.1.0`. Chưa hạng mục nào có mặt trong bản `0.1.0` hiện tại; mỗi dòng đều ghi rõ tệp nguồn để đối chiếu.

## Cơ sở dữ liệu và tìm kiếm {#csdl-va-tim-kiem}

- **Hỗ trợ PostgreSQL và MySQL:** tìm tiếng Việt không dấu trên PostgreSQL qua extension `unaccent` kèm ma trận kiểm thử CI, tiếp theo là hỗ trợ MySQL với khoá giới hạn đăng nhập chuẩn hoá NFKC/bỏ dấu (`README.md` mục Roadmap, `CHANGELOG.md`, `docs/quyet-dinh.md` §2, §13).
- **Tìm kiếm qua quan hệ & cột phụ:** sắp xếp và tìm kiếm trên cột quan hệ `belongs_to`, cột tìm kiếm phụ đã bỏ dấu sẵn cho bảng lớn, tìm kiếm toàn cục trên nhiều resource và phân trang `simple_paginate` (`README.md` mục Roadmap, `docs/quyet-dinh.md` §2).

## Bảng dữ liệu, biểu mẫu, thao tác và trang {#bang-bieu-mau-trang}

- **Cột tổng hợp và thao tác tuỳ chỉnh:** cột tổng hợp qua quan hệ (đếm, tính tổng, lấy giá trị mới nhất), cột tính toán, thao tác tuỳ chỉnh trên dòng hoặc thanh công cụ (có hoặc không kèm hộp thoại biểu mẫu) và xuất CSV (`README.md` mục Roadmap, `docs/quyet-dinh.md` §12).
- **Ô nhập và loại trang mới:** ô chọn nhiều giá trị (`multi-select`), tải tệp lên (`file upload`), trang xem chi tiết bản ghi chỉ đọc (`view page`) và trang cấu hình riêng (`settings page`) (`README.md` mục Roadmap).
- **Widget tổng quan:** widget biểu đồ (`ChartWidget`) và bộ nhớ đệm kết quả truy vấn widget phía máy chủ (`README.md` mục Roadmap, `docs/quyet-dinh.md` §10).

## Gia cố an toàn, nâng cấp framework và phát hành gói {#gia-co-va-phat-hanh}

- **Gia cố đồng thời & đăng nhập:** nạp lại bản ghi kèm khoá dòng (`SELECT ... FOR UPDATE`) bên trong giao dịch cập nhật, chặn trần `2^53 - 1` trên ô nhập số nguyên, và bổ sung cookie thiết bị đã biết hoặc lệnh mở khoá cho trần `50 lần / giờ` theo email (`CHANGELOG.md`, `docs/quyet-dinh.md` §13, §15).
- **Nâng cấp hệ sinh thái & phát hành `crates.io`:** nâng lên `laravel-rust` `0.4` khi ra mắt, phát hành đồng bộ nhóm tính năng `0.2.0` cho cả hai bản Rust và Go, và đưa hai crate `tinoleaf`, `tinoleaf-react` lên `crates.io` (kho GitHub `tinovn/tinoleaf` nay đã mở công khai theo giấy phép MIT) (`README.md` mục Roadmap, `docs/quyet-dinh.md` §1).

:::cards
- project | Tổng quan dự án | Xem ma trận tương thích hiện tại của `v0.1.0` và `go/v0.1.0`.
- project/limitations | Giới hạn đã biết ở 0.1 | Xem các giới hạn phạm vi hiện hành ở `0.1.0`.
:::
