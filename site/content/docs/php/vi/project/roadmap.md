---
title: Lộ trình
navTitle: Lộ trình
description: Phạm vi đầy đủ của bản Tinoleaf PHP 0.2.13 (schema 1.13) và các hạng mục kế hoạch cho các bản tiếp theo.
order: 132
---

Trang này tóm tắt các hạng mục đã phát hành ở bản Laravel PHP `0.2.13` (`v0.2.13`, `schema/v1` `1.13`, đồng bộ cùng Rust `v0.2.13` và Go `go/v0.2.13`) và kế hoạch cho giai đoạn tiếp theo.

## Đã phát hành ở 0.2.13 {#da-phat-hanh-0-2-13}

- **Bản Laravel PHP (`tinovn/tinoleaf`):** `PanelProvider`, `Panel`, `Resource`, nhiều panel cạnh nhau, `brandColor` & `chromeColor`, `logo`, `loginScene`, `loginHero`, `compactTopbar`, `contextPicker`, `navigationGroup`, `cluster` / `clusterSection`, `staffArea`, `environmentLabel`, `userRoles`, 7 loại cột, 2 bộ lọc, kéo thả `reorderable`, 15 trường biểu mẫu gồm `Repeater` 2 tầng và `optionsUsing` / `dependsOn`, `visibleWhen` / `disabledWhen`, `Tab` / `Section` / `Fieldset`, 8 mục Infolist, action dòng/đầu trang/hàng loạt + link action + `fillForm`, xuất/nhập CSV, `HasManyRelation` & `BelongsToManyRelation` (`hiddenOnEdit`, `allowOnView`, `emptyAction`), `StatsWidget`, `TableWidget`, `ChartWidget`, Laravel Policy mặc định từ chối, `Resource::query($user)` toàn diện, xoá mềm `SoftDeletes`, tìm tiếng Việt không dấu trên 3 hệ CSDL (`SqliteFold`, `translate`, `replace`), tải tệp kiểm magic-byte, hộp thư `PanelNotification`, hồ sơ + 2FA TOTP + `TotpSecretCipher` + `Tinoleaf::verifyTotp()` + `RequestContext::current()`, 6 lệnh Artisan, gói `php/dist` phục vụ tại `/vendor/tinoleaf/`, `php/examples/shop` và CI trên SQLite / PostgreSQL 18 / MySQL 8.4 (`CHANGELOG.md`).
- **Các bản sửa gia cố cho PHP:** trả `403` khi tạo/sửa resource không có form; đọc đúng store của `RateLimiter` (`null` dừng khởi động, `array` chỉ cảnh báo, xác minh TOTP từ chối cache CSDL trong transaction); bảo phủ middleware cho `context_picker`; kiểm quyền trước khi đọc body ở custom action; từ chối mảng JSON ở chỗ yêu cầu object và kiểm giới hạn số nguyên `±(2^53−1)`; `DateTimePicker` giữ nguyên mốc thời gian qua mọi offset và `app.timezone`; gộp ràng buộc field builder với `Resource::rules()`; truy vấn con bảng nối cho `BelongsToMany`; `Cache-Control: no-store` chính xác (`CHANGELOG.md`).

## Đã phát hành ở 0.2.12 (Rust & Go, đã có trong PHP 0.2.13) {#da-phat-hanh-0-2-12}

- **Thanh trên gọn, ảnh hero trang đăng nhập và bộ chọn ngữ cảnh làm việc:** `compactTopbar()`, `loginHero()` và `contextPicker()` kèm kiểm tra lúc khởi động, cùng renderer tino-ui 2.20.0. Schema `v1.13` (`CHANGELOG.md`).

## Kế hoạch tiếp theo {#ke-hoach-tiep-theo}

- **`0.3` "bảng mạnh":** trang tuỳ biến, bộ chọn kỳ Tổng quan, sắp xếp/tìm theo cột quan hệ, lọc khoảng ngày, tuỳ chỉnh bảng, sửa trong ô, lối tắt và góc nhìn đã lưu, dòng tổng, quên mật khẩu.
- **Hạng mục tiếp theo và đồng bộ ba bản:** phân trang rút gọn (`simplePaginate`), gấp dấu mở rộng ngoài chữ cái tiếng Việt, cột tổng hợp qua quan hệ (`withCount`, `withSum`) và cột tính toán, bộ nhớ đệm truy vấn widget phía máy chủ, khoá dòng (`SELECT ... FOR UPDATE`) khi cập nhật, cookie thiết bị đã biết hoặc lệnh mở khoá cho trần `50 lần / giờ` theo tài khoản, và giữ đồng bộ `schema/v1` cùng bộ hiển thị React giữa bản PHP (`tinovn/tinoleaf`), bản Go và bản Rust (`README.md` mục Roadmap, `CHANGELOG.md`).
- **Đang cân nhắc, chưa hẹn ngày:** đa tổ chức (`{path}/{tenant}/...`), cộng tác thời gian thực (WebSocket / SSE), hệ plugin ngoài, sinh API công khai REST / GraphQL, trợ lý AI tích hợp. Đây là ý tưởng, chưa phải cam kết (`README.md` mục Roadmap).

:::cards
- project | Tổng quan dự án | Xem ma trận tương thích hiện tại của bản PHP, Go và Rust.
- project/limitations | Giới hạn đã biết ở 0.2 | Xem các giới hạn phạm vi hiện hành ở `0.2.13`.
:::
