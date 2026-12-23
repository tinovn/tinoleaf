---
title: Điều hướng
navTitle: Tổng quan
sectionTitle: Điều hướng
description: Tổ chức thanh menu bên trái, số đếm trực tiếp và tìm kiếm toàn panel ⌘K trên thanh trên cho khu quản trị Rust.
order: 85
---

Mục điều hướng giúp người vận hành di chuyển nhanh giữa mọi tài nguyên trong khu quản trị bằng thanh bên chia nhóm, số đếm trực tiếp và ô tìm kiếm toàn panel **`⌘K` / `Ctrl+K`** ngay trên `Topbar`.

- **Thanh bên và nhãn tài nguyên:** gom nhóm tiêu đề bằng `.navigation_group("...")` trên `Panel`, đặt biểu tượng hai lớp qua `Resource::ICON` và hiển thị số đếm trực tiếp bằng `Resource::navigation_badge(user)`.
- **Nhóm menu (`cluster`):** gom nhiều resource phụ dưới một mục duy nhất trên thanh bên bằng `.cluster(slug, label, icon)` và `.cluster_section("...")` trên `Panel`; xem chi tiết tại trang cấu hình `Panel`.
- **Các trang dạng thẻ (`tabs`):** giữ một mục trong nhóm menu và hiện các trang của nó thành [hàng thẻ](/vi/docs/rust/0.x/panels#tabs) bằng `.tabs(slug, label, icon)` và `.end_tabs()`.
- **Trang chủ theo người dùng (`home`):** thay trang tổng quan bằng [trang chọn cho từng người](/vi/docs/rust/0.x/panels#home).
- **Tìm kiếm toàn panel (`⌘K`):** mở nhanh từ bất kỳ trang nào để nhảy sang một mục trên menu (gõ không dấu) hoặc mở thẳng bản ghi khớp qua endpoint `GET {path}/_search`.

:::cards
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo cột tìm toàn cục trên Resource, dòng phụ, chữ gợi ý trên Panel và quy tắc kiểm quyền.
- resources/navigation-and-labels | Nhãn, đường dẫn và số đếm menu | Quy tắc `SLUG`, biểu tượng 2 lớp, nhóm menu và `navigation_badge`.
- panels | Panel | Sắp xếp nhóm điều hướng, thương hiệu, chữ gợi ý tìm kiếm và widget trên `Panel`.
:::
