---
title: Lộ trình
navTitle: Lộ trình
description: Phạm vi đầy đủ của bản Tinoleaf PHP 0.2.12 (schema 1.13) và các hạng mục kế hoạch cho các bản tiếp theo.
order: 132
---

Trang này tóm tắt phạm vi tính năng của bản Laravel PHP (`0.2.12`, khớp `schema/v1` `1.13` đồng bộ cùng Rust `v0.2.12` và Go `go/v0.2.12`) và các hạng mục dự kiến cho giai đoạn tiếp theo.

## Phạm vi đầy đủ ở bản PHP 0.2.12 {#pham-vi-0-2-12}

- **Khung lõi, Panel & giao diện `schema/v1` `1.13`:** `PanelProvider`, `Panel`, `Resource`, nhiều panel cạnh nhau, `brandColor` & `chromeColor`, `logo`, `loginScene`, `loginHero`, `compactTopbar`, `contextPicker`, `navigationGroup`, `cluster` / `clusterSection`, `staffArea`, `environmentLabel` và `userRoles`.
- **Bảng, Biểu mẫu, Infolist, Action, Quan hệ & Widget:** đầy đủ 7 loại cột, 2 bộ lọc, kéo thả `reorderable`, 15 trường biểu mẫu gồm `Repeater` 2 tầng và `optionsUsing` / `dependsOn`, `visibleWhen` / `disabledWhen`, `Tab` / `Section` / `Fieldset`, 8 mục Infolist, action dòng/đầu trang/hàng loạt + link action + `fillForm`, xuất/nhập CSV, `HasManyRelation` & `BelongsToManyRelation` (`hiddenOnEdit`, `allowOnView`, `emptyAction`), `StatsWidget`, `TableWidget` và `ChartWidget`.
- **Bảo mật & vận hành:** Laravel Policy mặc định từ chối, `Resource::query($user)` toàn diện, xoá mềm `SoftDeletes`, tìm kiếm tiếng Việt không dấu 3 hệ CSDL (`Tinoleaf\Search\Fold` + `SqliteFold`), tải tệp kiểm magic-byte, hộp thư `PanelNotification`, trang hồ sơ + 2FA TOTP + `TotpSecretCipher` + `Tinoleaf::verifyTotp()` + `RequestContext::current()`, và 6 lệnh Artisan (`tinoleaf:install`, `make:tinoleaf-resource`, `make:tinoleaf-user`, `tinoleaf:check`, `tinoleaf:reset-2fa`, `tinoleaf:prune-uploads`).

## Kế hoạch tiếp theo {#ke-hoach-tiep-theo}

- **Cơ sở dữ liệu và tìm kiếm:** sắp xếp và tìm kiếm trên cột quan hệ `belongs_to`, phân trang rút gọn (`simplePaginate`) và gấp dấu mở rộng ngoài chữ cái tiếng Việt.
- **Bảng dữ liệu, widget và trang:** cột tổng hợp qua quan hệ (`withCount`, `withSum`), cột tính toán, bộ nhớ đệm truy vấn widget phía máy chủ và trang cấu hình riêng (`settings page`).
- **Gia cố đồng thời và đăng nhập:** khoá dòng (`SELECT ... FOR UPDATE`) trong giao dịch cập nhật, chặn trần `2^53 - 1` trên ô nhập số nguyên, cookie thiết bị đã biết hoặc lệnh mở khoá cho trần `50 lần / giờ` theo tài khoản.
- **Phát hành đồng bộ ba bản:** giữ đồng bộ `schema/v1` và bộ hiển thị React giữa bản PHP (`tinovn/tinoleaf`), bản Go và bản Rust.
- **Đang cân nhắc, chưa hẹn ngày:** đa tổ chức (`{path}/{tenant}/...`), cộng tác thời gian thực (WebSocket / SSE), hệ plugin ngoài, sinh API công khai REST / GraphQL, trợ lý AI tích hợp. Đây là ý tưởng, chưa phải cam kết.

:::cards
- project | Tổng quan dự án | Xem ma trận tương thích hiện tại của bản PHP, Go và Rust.
- project/limitations | Giới hạn đã biết ở 0.2 | Xem các giới hạn phạm vi hiện hành ở `0.2.12`.
:::
