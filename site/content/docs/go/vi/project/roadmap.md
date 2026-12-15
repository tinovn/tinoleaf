---
title: Lộ trình
navTitle: Lộ trình
description: Các hạng mục dự kiến phát triển sau Tinoleaf go/v0.1.0, tổng hợp trực tiếp và dẫn nguồn từ README.md, go/README.md, CHANGELOG.md và docs/quyet-dinh.md.
order: 132
---

Các hạng mục dưới đây được ghi nhận trong kho mã là kế hoạch ngoài phạm vi `go/v0.1.0`. Chưa hạng mục nào có mặt trong bản `0.1.0` hiện tại; mỗi dòng đều ghi rõ tệp nguồn để đối chiếu.

## Cơ sở dữ liệu và tìm kiếm {#csdl-va-tim-kiem}

- **Ma trận kiểm thử PostgreSQL và MySQL:** hỗ trợ đầy đủ PostgreSQL (tìm tiếng Việt không dấu qua `unaccent`) và MySQL (chuẩn hoá NFKC/bỏ dấu cho khoá bộ đếm đăng nhập) trên cả hai bản Go và Rust (`README.md` mục Roadmap, `go/README.md`, `CHANGELOG.md`, `docs/quyet-dinh.md` §13).
- **Tìm kiếm qua quan hệ & cột phụ:** sắp xếp và tìm kiếm trên cột quan hệ `belongs_to`, cột tìm kiếm phụ đã bỏ dấu sẵn, tìm kiếm toàn cục trên nhiều resource và phân trang rút gọn (`README.md` mục Roadmap).

## Bảng dữ liệu, biểu mẫu, thao tác và trang {#bang-bieu-mau-trang}

- **Cột tổng hợp và thao tác tuỳ chỉnh:** cột tổng hợp qua quan hệ (đếm, tính tổng, lấy giá trị mới nhất), cột tính toán, thao tác tuỳ chỉnh trên dòng hoặc thanh công cụ (có hoặc không kèm hộp thoại biểu mẫu) và xuất CSV (`README.md` mục Roadmap, `CHANGELOG.md`, `docs/quyet-dinh.md` §12).
- **Ô nhập và loại trang mới:** ô chọn nhiều giá trị (`multi-select`), tải tệp lên (`file upload`), trang xem chi tiết bản ghi chỉ đọc (`view page`) và trang cấu hình riêng (`settings page`) (`README.md` mục Roadmap).
- **Widget tổng quan:** widget biểu đồ (`ChartWidget`) và bộ nhớ đệm kết quả truy vấn widget phía máy chủ (`README.md` mục Roadmap, `CHANGELOG.md`, `docs/quyet-dinh.md` §10).

## Gia cố an toàn và phát hành đồng bộ `0.2.0` {#gia-co-va-phat-hanh}

- **Gia cố đồng thời & đăng nhập:** nạp lại bản ghi kèm khoá dòng bên trong giao dịch cập nhật, chặn trần `2^53 - 1` trên ô nhập số nguyên, và bổ sung cookie thiết bị đã biết hoặc lệnh mở khoá cho trần `50 lần / giờ` theo email (`CHANGELOG.md`, `docs/quyet-dinh.md` §13, §15).
- **Phát hành đồng bộ `0.2.0`:** ra mắt cùng lúc ma trận PostgreSQL/MySQL, widget biểu đồ và thao tác tuỳ chỉnh trên cả `go/v0.2.0` lẫn Rust `v0.2.0` thông qua các mở rộng tương thích ngược của `schema/v1` (`README.md` mục Roadmap, `CHANGELOG.md`).

:::cards
- project | Tổng quan dự án | Xem ma trận tương thích hiện tại của `go/v0.1.0` và `v0.1.0`.
- project/limitations | Giới hạn đã biết ở 0.1 | Xem các giới hạn phạm vi hiện hành ở `go/v0.1.0`.
:::
