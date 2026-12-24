---
title: Lộ trình
navTitle: Lộ trình
description: Phạm vi đầy đủ của bản Tinoleaf PHP 0.4.5 (schema 1.25) và các hạng mục kế hoạch cho các bản tiếp theo.
order: 132
---

Trang này tóm tắt các hạng mục đã phát hành ở bản Laravel PHP `0.4.5` (`v0.4.5`, `schema/v1` `1.25`, đồng bộ cùng Rust `v0.4.5` và Go `go/v0.4.5`) và kế hoạch cho giai đoạn tiếp theo.

## Đã phát hành ở 0.4.5 {#da-phat-hanh-0-4-5}

- **Bảng:** `->hideBelow(Breakpoint::Xl)` ẩn cột phụ của bảng dưới `1280 px`; cột vẫn có ở thẻ trên điện thoại, trong tệp CSV và trong menu chọn cột. Schema `v1.25`. (`CHANGELOG.md`)

## Đã phát hành ở 0.4.4 {#da-phat-hanh-0-4-4}

- **Bảng:** danh sách tải lỗi không còn giữ tổng số và các dòng đã chọn của lần tải trước. (`CHANGELOG.md`)

## Đã phát hành ở 0.4.3 {#da-phat-hanh-0-4-3}

- **Bảng:** `TextColumn::minWidth(px)` giữ chỗ cho dòng thứ hai dưới tên. (`CHANGELOG.md`)
- **Thùng rác:** bản ghi trong thùng rác chỉ xem được cho tới khi khôi phục: biểu mẫu, quan hệ và các action phải chạy. Schema `v1.24`. (`CHANGELOG.md`)

## Đã phát hành ở 0.4.2 {#da-phat-hanh-0-4-2}

- **Bảng và trang bản ghi:** `TextColumn::lines(..)` cho cột cần đọc xuống 2 đến 4 dòng, `TextColumn::externalUrl()` mở liên kết sang trang khác, và `Panel::emptyEntryText(..)` đặt chữ cho mục trống. Ô trống xếp cuối trên mọi cơ sở dữ liệu, và bản ghi trong thùng rác không sửa được nữa. Schema `v1.23`; các phần còn lại của `0.4.2` ở bản Rust. (`CHANGELOG.md`)

## Đã phát hành ở 0.4.1 {#da-phat-hanh-0-4-1}

- **Bảng:** `ToggleColumn::editable()` lưu công tắc bấm ngay trên bảng, `BadgeColumn::plain()` hiện nhãn thành chữ thường, và lọc ngày so với hôm nay. Tên trong bảng nhiều cột giữ bề rộng dễ đọc. Schema `v1.22`; các phần còn lại của `0.4.1` ở bản Rust. (`CHANGELOG.md`)

## Đã phát hành ở 0.4.0 {#da-phat-hanh-0-4-0}

- **Schema `v1.21`:** có kiểu dữ liệu cho component của ứng dụng, trang dạng thẻ, màu số đếm và trang chủ, cùng bộ hiển thị như bản Rust; phần khai báo các tính năng đó chỉ có ở bản Rust. (`CHANGELOG.md`)

## Đã phát hành ở 0.3.3 {#da-phat-hanh-0-3-3}

- **Số liệu phía trên danh sách:** `Resource::listKpis` hiện một đến sáu con số cố định tính trên toàn bộ dữ liệu người dùng được xem, chỉ tốn một câu SQL; bấm vào con số thì mở tab lọc tương ứng, và tối đa hai biểu đồ nằm trong phần chỉ nạp khi mở. (`CHANGELOG.md`)
- **Xem nhanh:** `Table::quickView()` mở bản ghi trong ngăn bên phải ngay trên danh sách, bằng nút hoặc phím `Space`, có bản ghi trước / sau và đủ thao tác của bản ghi. Địa chỉ trang giữ bản ghi đang mở. (`CHANGELOG.md`)
- **Biểu mẫu:** cảnh báo khi rời trang còn dữ liệu chưa lưu (tắt bằng `Form::unsavedWarning(false)`), đăng nhập lại ở tab khác mà không mất dữ liệu đang nhập, thanh lưu đi theo biểu mẫu dài (`Form::floatingSaveBar(false)`), **Lưu và tạo tiếp** (`Resource::$createAnother`, `->keepOnCreateAnother()`), nút chọn nhanh (`Radio::buttons()`), bộ đếm ký tự và giới hạn tệp hiện dưới ô tải lên. (`CHANGELOG.md`)

## Đã phát hành ở 0.3.2 {#da-phat-hanh-0-3-2}

- **Cảnh báo khi hai người cùng sửa một bản ghi:** `Resource::$conflictCheck` bật kiểm phiên bản cho form, hộp thoại quan hệ, ô sửa nhanh và thao tác trên một bản ghi. Người lưu sau thấy bảng đối chiếu hai bên thay vì ghi đè lặng lẽ; chọn giữ bản của mình thì chỉ gửi những trường mình đã sửa. Không cần thêm cột trong cơ sở dữ liệu. (`CHANGELOG.md`)
- **Dữ liệu kinh doanh Việt Nam:** tiền bằng chữ (`->inWords()`), kiểm mã số thuế, căn cước 12 số và số điện thoại trên máy chủ (`->vnTaxCode()`, `->vnIdCard()`, `->vnPhone()`), che dữ liệu cá nhân ở mọi đường danh sách, tìm kiếm và CSV (`->maskVnId()`, `->maskVnPhone()`, `->mask(..)`) kèm quyền riêng để xuất dữ liệu gốc (`CsvExport::canExportUnmasked(..)`), và ngày âm lịch tính theo `UTC+7` (`->lunar()`). (`CHANGELOG.md`)
- **Biểu đồ:** biểu đồ tròn (`ChartWidget::donut()`), chuyển biểu đồ / bảng số (`->tableView()`), tải CSV (`->csvDownload()`) và đường xu hướng nhỏ trên thẻ số liệu (`StatValue::sparkline(..)`). (`CHANGELOG.md`)

## Đã phát hành ở 0.3.1 {#da-phat-hanh-0-3-1}

- **Giao diện theo panel:** `Panel::appearance(Appearance::make()->palette(..)->font(..)->corners(..)->userChoice())` chọn một trong tám bộ màu, phông chữ tự lưu trữ đủ dấu tiếng Việt và kiểu góc cho từng panel; khi cho người dùng tự chọn, menu tài khoản có thêm ngăn **Giao diện** và lựa chọn được lưu trong trình duyệt. Nền tối ngả theo bộ màu. (`CHANGELOG.md`)

## Đã phát hành ở 0.3.0 {#da-phat-hanh-0-3-0}

- **Trang tuỳ biến, bộ chọn kỳ Tổng quan và sắp xếp/tìm theo cột quan hệ `belongs_to`:** `Panel::customPage(CustomPage::make(..))` ghép trang độc lập từ khối widget, bảng tài nguyên thu hẹp (`PageTable`) và biểu mẫu tuỳ biến (`PageForm`); `Panel::dashboardPeriod(DashboardPeriod::standard() | make())` bổ sung mốc kỳ và khoảng tuỳ chọn kèm so sánh kỳ trước (`ResolvedPeriod`, `StatValue::previousValue`, `comparePrevious`); `TextColumn::relationship` / `belongsTo` hỗ trợ `->sortable()` và tìm không dấu `->searchable()` theo đúng `Resource::query($user)` đích trên SQLite, PostgreSQL và MySQL. Schema `v1.14` (`CHANGELOG.md`).
- **Lọc khoảng ngày, câu điều kiện nâng cao, tùy chỉnh bảng và sửa trực tiếp trong ô:** `DateRangeFilter` có mốc nhanh theo múi giờ panel, `Table::advancedFilters()` / `AdvancedFilterField` ghép điều kiện `all`/`any` (`?rules=`), `Table::customizable()` đổi thứ tự/ẩn hiện cột và mật độ dòng (`Panel::tablePreferences()` + migration `tinoleaf_table_preferences` tự đăng ký), cùng `->editable()` sửa nhanh qua popover trên `TextColumn`, `NumberColumn`, `MoneyColumn`, `BadgeColumn` (`PATCH _records/{resource}/{key}/_cell`). Schema `v1.15` (`CHANGELOG.md`).
- **Dải lối tắt (tab có số đếm & góc nhìn đã lưu), quên mật khẩu và thanh tổng cột:** `Table::tab(TableTab::all|make)` kèm `_tab-counts` bất đồng bộ và `Panel::savedViews(SavedViews::make())` cá nhân/nhóm (migration `tinoleaf_saved_views`); `Panel::passwordReset(PasswordReset::make())` với liên kết ký HMAC chống dò tài khoản (`PasswordResetMail`); và `->sum()` / `->avg()` / `->min()` / `->max()` trên `MoneyColumn` / `NumberColumn` kèm thanh tổng tức thì theo dòng đang chọn (có nút chuyển qua lại tổng toàn bảng mà không bỏ tick). Renderer lên tino-ui `2.21.0`. Schema `v1.16`–`v1.17` (`CHANGELOG.md`).

## Đã phát hành ở 0.2.13 {#da-phat-hanh-0-2-13}

- **Bản Laravel PHP (`tinovn/tinoleaf`):** `PanelProvider`, `Panel`, `Resource`, nhiều panel cạnh nhau, `brandColor` & `chromeColor`, `logo`, `loginScene`, `loginHero`, `compactTopbar`, `contextPicker`, `navigationGroup`, `cluster` / `clusterSection`, `staffArea`, `environmentLabel`, `userRoles`, 7 loại cột, 2 bộ lọc, kéo thả `reorderable`, 15 trường biểu mẫu gồm `Repeater` 2 tầng và `optionsUsing` / `dependsOn`, `visibleWhen` / `disabledWhen`, `Tab` / `Section` / `Fieldset`, 8 mục Infolist, action dòng/đầu trang/hàng loạt + link action + `fillForm`, xuất/nhập CSV, `HasManyRelation` & `BelongsToManyRelation` (`hiddenOnEdit`, `allowOnView`, `emptyAction`), `StatsWidget`, `TableWidget`, `ChartWidget`, Laravel Policy mặc định từ chối, `Resource::query($user)` toàn diện, xoá mềm `SoftDeletes`, tìm tiếng Việt không dấu trên 3 hệ CSDL (`SqliteFold`, `translate`, `replace`), tải tệp kiểm magic-byte, hộp thư `PanelNotification`, hồ sơ + 2FA TOTP + `TotpSecretCipher` + `Tinoleaf::verifyTotp()` + `RequestContext::current()`, 6 lệnh Artisan, gói `php/dist` phục vụ tại `/vendor/tinoleaf/`, `php/examples/shop` và CI trên SQLite / PostgreSQL 18 / MySQL 8.4 (`CHANGELOG.md`).
- **Các bản sửa gia cố cho PHP:** trả `403` khi tạo/sửa resource không có form; đọc đúng store của `RateLimiter` (`null` dừng khởi động, `array` chỉ cảnh báo, xác minh TOTP từ chối cache CSDL trong transaction); bảo phủ middleware cho `context_picker`; kiểm quyền trước khi đọc body ở custom action; từ chối mảng JSON ở chỗ yêu cầu object và kiểm giới hạn số nguyên `±(2^53−1)`; `DateTimePicker` giữ nguyên mốc thời gian qua mọi offset và `app.timezone`; gộp ràng buộc field builder với `Resource::rules()`; truy vấn con bảng nối cho `BelongsToMany`; `Cache-Control: no-store` chính xác (`CHANGELOG.md`).

## Đã phát hành ở 0.2.12 (Rust & Go, đã có trong PHP 0.2.13) {#da-phat-hanh-0-2-12}

- **Thanh trên gọn, ảnh hero trang đăng nhập và bộ chọn ngữ cảnh làm việc:** `compactTopbar()`, `loginHero()` và `contextPicker()` kèm kiểm tra lúc khởi động, cùng renderer tino-ui 2.20.0. Schema `v1.13` (`CHANGELOG.md`).

## Kế hoạch sau 0.3 {#ke-hoach-tiep-theo}

- **Hạng mục tiếp theo và đồng bộ ba bản:** phân trang rút gọn (`simplePaginate`), gấp dấu mở rộng ngoài chữ cái tiếng Việt, cột tổng hợp trên từng dòng theo quan hệ (`withCount`, `withSum`) và cột tính toán, bộ nhớ đệm truy vấn widget phía máy chủ, cookie thiết bị đã biết hoặc lệnh mở khoá cho trần `50 lần / giờ` theo tài khoản, và giữ đồng bộ `schema/v1` cùng bộ hiển thị React giữa bản PHP (`tinovn/tinoleaf`), bản Go và bản Rust (`README.md` mục Roadmap, `CHANGELOG.md`).
- **Đang cân nhắc, chưa hẹn ngày:** đa tổ chức (`{path}/{tenant}/...`), cộng tác thời gian thực (WebSocket / SSE), hệ plugin ngoài, sinh API công khai REST / GraphQL, trợ lý AI tích hợp. Đây là ý tưởng, chưa phải cam kết (`README.md` mục Roadmap).

:::cards
- project | Tổng quan dự án | Xem ma trận tương thích hiện tại của bản PHP, Go và Rust.
- project/limitations | Giới hạn đã biết ở 0.4 | Xem các giới hạn phạm vi hiện hành ở `0.4.0`.
:::
