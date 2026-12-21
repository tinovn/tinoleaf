---
title: Điều hướng
navTitle: Tổng quan
sectionTitle: Điều hướng
description: Tổ chức thanh menu bên trái, số đếm trực tiếp và tìm kiếm toàn panel ⌘K trên thanh trên cho khu quản trị Laravel PHP.
order: 85
---

Mục điều hướng giúp người vận hành di chuyển nhanh giữa mọi tài nguyên trong khu quản trị PHP bằng thanh bên chia nhóm, số đếm trực tiếp và ô tìm kiếm toàn panel **`⌘K` / `Ctrl+K`** ngay trên `Topbar`.

- **Thanh bên và nhãn tài nguyên:** gom nhóm tiêu đề bằng `->navigationGroup('...')` trên `Panel`, đặt biểu tượng hai lớp qua `Resource::$icon` (`Tinoleaf\Schema\Icon`) và hiển thị số đếm trực tiếp bằng `Resource::navigationBadge($user)`.
- **Nhóm menu (`cluster`):** gộp nhiều resource phụ thành một mục thanh bên có menu con nhiều phần bằng `->cluster($slug, $label, $icon)` và `->clusterSection($label)`, tự cộng dồn `navigationBadge` và lọc theo `Policy::viewAny`.
- **Tìm kiếm toàn panel (`⌘K`):** mở nhanh từ bất kỳ trang nào để nhảy sang một mục trên menu (gõ không dấu) hoặc mở thẳng bản ghi khớp qua endpoint `GET {path}/_search`.

:::cards
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo `globallySearchableColumns()`, `globalSearchSubtitle()`, chữ gợi ý trên `Panel` và quy tắc kiểm quyền.
- resources/navigation-and-labels | Nhãn, đường dẫn và số đếm menu | Quy tắc `$slug`, biểu tượng 2 lớp, nhóm menu và `navigationBadge()`.
- panels | Panel | Sắp xếp nhóm điều hướng, cluster, thương hiệu, chữ gợi ý tìm kiếm và widget trên `PanelProvider`.
:::
