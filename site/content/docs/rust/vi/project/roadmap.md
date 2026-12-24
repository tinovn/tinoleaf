---
title: Lộ trình
navTitle: Lộ trình
description: Các hạng mục đã phát hành từ Tinoleaf 0.2.0 đến 0.4.5 và kế hoạch cho các bản tiếp theo, tổng hợp trực tiếp và dẫn nguồn từ README.md, CHANGELOG.md và docs/quyet-dinh.md.
order: 132
---

Trang này tổng hợp các hạng mục đã hoàn thiện ở bản `0.2.0` đến `0.4.5` (`v0.4.5` và `go/v0.4.5`) và các kế hoạch cho phiên bản tiếp theo. Mỗi dòng đều ghi rõ nguồn đối chiếu trong kho mã.

## Đã phát hành ở 0.4.5 {#da-phat-hanh-0-4-5}

- **Bảng:** `.hide_below(Breakpoint::Xl)` ẩn cột phụ của bảng dưới `1280 px`; cột vẫn có ở thẻ trên điện thoại, trong tệp CSV và trong menu chọn cột. Schema `v1.25`. (`CHANGELOG.md`)

## Đã phát hành ở 0.4.4 {#da-phat-hanh-0-4-4}

- **Bảng:** `Table::try_search_using(..)` là cách tìm có thể báo lỗi: danh sách hiện câu trong `UserMessage` cùng nút thử lại, không hiện "Không có kết quả". (`CHANGELOG.md`)

## Đã phát hành ở 0.4.3 {#da-phat-hanh-0-4-3}

- **Trang dạng thẻ:** `Panel::flush_tabs()` vẽ cùng một thanh ở mọi trang của nhóm, đứng yên khi chuyển trang. (`CHANGELOG.md`)
- **Bảng:** `TextColumn::min_width(px)` giữ chỗ cho dòng thứ hai dưới tên. (`CHANGELOG.md`)
- **Thùng rác:** bản ghi trong thùng rác chỉ xem được cho tới khi khôi phục: biểu mẫu, quan hệ và các action phải chạy. Schema `v1.24`. (`CHANGELOG.md`)

## Đã phát hành ở 0.4.2 {#da-phat-hanh-0-4-2}

- **Trang bản ghi:** `Infolist::tile(..)`, `.badge(..)`, `.subtitle(..)` và `.facts([..])` đưa icon, trạng thái và các giá trị chính lên đầu trang; `Infolist::relation_tabs()` đổi quan hệ thành thẻ, và `RelationManager::app(..)` thêm component React của riêng bạn; `InfolistSection::related(..)` hiện một bản ghi khác. (`CHANGELOG.md`)
- **Bảng:** `.note(..)` cho mọi cột, `TextColumn::description_related(..)`, `.tile(..)`, `.month()`, `.lines(n)` và `.external_url()`; `FilterField::contains_using(..)` trả lời bộ lọc nâng cao bằng điều kiện của riêng bạn. Ô trống xếp cuối trên mọi cơ sở dữ liệu. (`CHANGELOG.md`)
- **Component React của ứng dụng:** `TabRowActions` đặt nút vào cuối hàng thẻ trang, và `useRouter().refresh()` tải lại dữ liệu của trang ngay tại chỗ. Schema `v1.23`. (`CHANGELOG.md`)

## Đã phát hành ở 0.4.1 {#da-phat-hanh-0-4-1}

- **Bảng:** `Table::search_using(..)` tìm bằng điều kiện có chỉ mục của riêng bạn và `Table::search_placeholder(..)` đặt chữ trong ô tìm; `TableTab::default_sort(..)` cho tab có thứ tự riêng; `ToggleColumn::editable()` lưu công tắc bấm ngay trên bảng; `BadgeColumn::plain()` hiện nhãn thành chữ thường; lọc ngày so với hôm nay. Tên trong bảng nhiều cột giữ bề rộng dễ đọc. (`CHANGELOG.md`)
- **Ứng dụng ghi qua dịch vụ khác:** `Resource::TRANSACTIONAL = false` và `CsvExport::on_exported(..)`. (`CHANGELOG.md`)
- **Trang đăng nhập và khung:** `Panel::login_footer(..)`, `Panel::hide_staff_badge()` và `Panel::single_locale()`. Schema `v1.22`. (`CHANGELOG.md`)

## Đã phát hành ở 0.4.0 {#da-phat-hanh-0-4-0}

- **Component React của ứng dụng:** `CustomPage::app(component, props)` và `AppEntry` vẽ component của riêng bạn trên trang tuỳ biến, trang xem chi tiết và ngăn xem nhanh; `CustomPage::full()` cho trang chiếm trọn phần dưới thanh trên cùng. Dựng chúng vào gói riêng bằng gói bộ hiển thị. (`CHANGELOG.md`)
- **Trang dạng thẻ và trang chủ theo người dùng:** `Panel::tabs(..)` gom nhiều trang vào một mục menu, `Panel::home(|user| ..)` chọn trang mỗi người bắt đầu, và `navigation_badge_color(..)` đặt màu cho số đếm ở menu. (`CHANGELOG.md`)
- **Đăng nhập qua dịch vụ khác:** `Panel::sign_in(provider)` với trait `SignInProvider` kiểm mật khẩu và mã ở nơi khác; giới hạn số lần thử và luật phiên giữ nguyên. `Panel::content_sources(..)` thêm nguồn vào Content Security Policy. (`CHANGELOG.md`)
- **`laravel-rust` `0.5`:** bắt buộc từ bản này. Schema `v1.21`. (`CHANGELOG.md`)

## Đã phát hành ở 0.3.3 {#da-phat-hanh-0-3-3}

- **Số liệu phía trên danh sách:** `Resource::list_kpis` hiện một đến sáu con số cố định tính trên toàn bộ dữ liệu người dùng được xem, chỉ tốn một câu SQL; bấm vào con số thì mở tab lọc tương ứng, và tối đa hai biểu đồ nằm trong phần chỉ nạp khi mở. (`CHANGELOG.md`)
- **Xem nhanh:** `Table::quick_view()` mở bản ghi trong ngăn bên phải ngay trên danh sách, bằng nút hoặc phím `Space`, có bản ghi trước / sau và đủ thao tác của bản ghi. Địa chỉ trang giữ bản ghi đang mở. (`CHANGELOG.md`)
- **Biểu mẫu:** cảnh báo khi rời trang còn dữ liệu chưa lưu (tắt bằng `Form::unsaved_warning(false)`), đăng nhập lại ở tab khác mà không mất dữ liệu đang nhập, thanh lưu đi theo biểu mẫu dài (`Form::floating_save_bar(false)`), **Lưu và tạo tiếp** (`Resource::CREATE_ANOTHER`, `.keep_on_create_another()`), nút chọn nhanh (`Radio::buttons()`), bộ đếm ký tự và giới hạn tệp hiện dưới ô tải lên. (`CHANGELOG.md`)

## Đã phát hành ở 0.3.2 {#da-phat-hanh-0-3-2}

- **Cảnh báo khi hai người cùng sửa một bản ghi:** `Resource::CONFLICT_CHECK` bật kiểm phiên bản cho form, hộp thoại quan hệ, ô sửa nhanh và thao tác trên một bản ghi. Người lưu sau thấy bảng đối chiếu hai bên thay vì ghi đè lặng lẽ; chọn giữ bản của mình thì chỉ gửi những trường mình đã sửa. Không cần thêm cột trong cơ sở dữ liệu. (`CHANGELOG.md`)
- **Dữ liệu kinh doanh Việt Nam:** tiền bằng chữ (`.in_words()`), kiểm mã số thuế, căn cước 12 số và số điện thoại trên máy chủ (`.vn_tax_code()`, `.vn_id_card()`, `.vn_phone()`), che dữ liệu cá nhân ở mọi đường danh sách, tìm kiếm và CSV (`.mask_vn_id()`, `.mask_vn_phone()`, `.mask(..)`) kèm quyền riêng để xuất dữ liệu gốc (`CsvExport::can_export_unmasked(..)`), và ngày âm lịch tính theo `UTC+7` (`.lunar()`). (`CHANGELOG.md`)
- **Biểu đồ:** biểu đồ tròn (`ChartWidget::donut()`), chuyển biểu đồ / bảng số (`.table_view(true)`), tải CSV (`.csv_download(true)`) và đường xu hướng nhỏ trên thẻ số liệu (`StatValue::sparkline(..)`). (`CHANGELOG.md`)

## Đã phát hành ở 0.3.1 {#da-phat-hanh-0-3-1}

- **Giao diện theo panel:** `Panel::appearance(Appearance::make().palette(..).font(..).corners(..).user_choice())` chọn một trong tám bộ màu, phông chữ tự lưu trữ đủ dấu tiếng Việt và kiểu góc cho từng panel; khi cho người dùng tự chọn, menu tài khoản có thêm ngăn **Giao diện** và lựa chọn được lưu trong trình duyệt. Nền tối ngả theo bộ màu. (`CHANGELOG.md`)

## Đã phát hành ở 0.3.0 {#da-phat-hanh-0-3-0}

- **Trang tuỳ biến, bộ chọn kỳ Tổng quan và sắp xếp/tìm theo cột quan hệ `belongs_to`:** `Panel::custom_page(CustomPage::make(..))` ghép trang độc lập từ khối widget, bảng tài nguyên thu hẹp (`PageTable`) và biểu mẫu tuỳ biến (`PageForm`); `Panel::dashboard_period(DashboardPeriod::standard() | new())` bổ sung mốc kỳ và khoảng tuỳ chọn kèm so sánh kỳ trước (`StatValue::previous_value`, `compare_previous`); `TextColumn::relationship` / `belongs_to` hỗ trợ `.sortable()` và tìm không dấu `.searchable()` theo đúng `query(user)` đích trên SQLite, PostgreSQL và MySQL. Schema `v1.14` (`CHANGELOG.md`).
- **Lọc khoảng ngày, câu điều kiện nâng cao, tùy chỉnh bảng và sửa trực tiếp trong ô:** `DateRangeFilter` có mốc nhanh theo múi giờ panel, `Table::advanced_filters()` / `FilterField` ghép điều kiện `all`/`any` (`?rules=`), `Table::customizable()` đổi thứ tự/ẩn hiện cột và mật độ dòng (`Panel::table_preferences()` + `tinoleaf::table_preferences::create_table`), cùng `.editable()` sửa nhanh qua popover trên `TextColumn`, `NumberColumn`, `MoneyColumn`, `BadgeColumn` (`PATCH _records/{resource}/{key}/_cell`). Schema `v1.15` (`CHANGELOG.md`).
- **Dải lối tắt (tab có số đếm & góc nhìn đã lưu), quên mật khẩu và thanh tổng cột:** `Table::tab(TableTab::all|make)` kèm `_tab-counts` bất đồng bộ và `Panel::saved_views(SavedViews::make())` cá nhân/nhóm (`tinoleaf::saved_views::create_table`); `Panel::password_reset(PasswordReset::make())` với liên kết ký HMAC chống dò tài khoản; và `.sum()` / `.avg()` / `.min()` / `.max()` trên `MoneyColumn` / `NumberColumn` kèm thanh tổng tức thì theo dòng đang chọn (có nút chuyển qua lại tổng toàn bảng mà không bỏ tick). Renderer lên tino-ui `2.21.0`. Schema `v1.16`–`v1.17` (`CHANGELOG.md`).

## Đã phát hành ở 0.2.13 {#da-phat-hanh-0-2-13}

- **Bản Laravel PHP (`tinovn/tinoleaf`):** phát hành đầy đủ bản Laravel `^13.0` / PHP `^8.4` chung kho mã với cùng phạm vi tính năng của bản Rust và Go `0.2.12`/`0.2.13`, gói giao diện React nhúng trùng từng byte (`php/dist` phục vụ tại `/vendor/tinoleaf/` không cần `vendor:publish`), sáu lệnh Artisan, ứng dụng mẫu `php/examples/shop`, CI trên SQLite / PostgreSQL 18 / MySQL 8.4, tài liệu song ngữ Anh–Việt và các bản sửa gia cố cho PHP (`403` cho resource chỉ đọc, kiểm tra cache store của `RateLimiter`, bảo phủ middleware cho `context_picker`, kiểm JSON object và số nguyên trong phạm vi an toàn, giữ nguyên mốc thời gian trên `DateTimePicker`, gộp luật kiểm dữ liệu từ field builder và truy vấn con bảng nối cho `BelongsToMany`). Không sửa mã hai crate Rust; schema `v1.13` giữ nguyên (`CHANGELOG.md`).

## Đã phát hành ở 0.2.12 {#da-phat-hanh-0-2-12}

- **Thanh trên gọn, ảnh hero trang đăng nhập và bộ chọn ngữ cảnh làm việc:** `Panel::compact_topbar()` chuyển nút ngôn ngữ, sáng/tối và `environment_label` vào `AccountMenu`; `Panel::login_hero(LoginHero::new(..))` hiển thị ảnh toàn khung cùng nguồn kèm chữ tuỳ chọn; `Panel::context_picker(ContextPicker::new(..))` nối bộ chọn ở thanh trên với endpoint `GET`/`PUT` của ứng dụng; renderer lên tino-ui 2.20.0. Schema `v1.13` (`CHANGELOG.md`).

## Đã phát hành ở 0.2.11 {#da-phat-hanh-0-2-11}

- **Sửa lỗi:** tiêu đề trang dài nằm trong 2 dòng cạnh nhóm nút, không thì nhóm nút xuống hàng dưới (tino-ui 2.19.2). Schema `v1.12` giữ nguyên.

## Đã phát hành ở 0.2.10 {#da-phat-hanh-0-2-10}

- **Sửa lỗi:** đầu trang có nhiều nút giữ tiêu đề đủ rộng để đọc, nhóm nút xuống hàng riêng bên dưới (tino-ui 2.19.1). Schema `v1.12` giữ nguyên.

## Đã phát hành ở 0.2.9 {#da-phat-hanh-0-2-9}

- **Bảo trì:** renderer lên tino-ui 2.19.0 (lịch vẫn nằm trong bundle chính) và vite 8.3.7 để vá lỗ hổng của máy chủ dev. Schema `v1.12` giữ nguyên.

## Đã phát hành ở 0.2.8 {#da-phat-hanh-0-2-8}

- **Chỗ cắm cho ứng dụng:** mã hoá khoá TOTP bằng dịch vụ khoá của ứng dụng, hỏi lại mã của người đang đăng nhập trước thao tác nhạy cảm (dùng chung luật một lần và giới hạn đoán với bước đăng nhập), đọc ngữ cảnh yêu cầu (người dùng, vai trò, IP và cổng của máy khách, mã yêu cầu) trong action và hàm ghi. Schema `v1.12` giữ nguyên.

## Đã phát hành ở 0.2.7 {#da-phat-hanh-0-2-7}

- **Nhóm menu, bộ lọc gọn, hero lấp khối:** `cluster` / `cluster_section` gom các resource ít dùng vào một mục menu có menu con; danh sách có từ hai bộ lọc chọn trở lên gom vào nút "Bộ lọc"; biểu đồ `area_hero` bị kéo giãn lấp khối; logo thanh bên thẳng cột biểu tượng menu. Schema `v1.12` (`CHANGELOG.md`).

## Đã phát hành ở 0.2.6 {#da-phat-hanh-0-2-6}

- **Hình lá ở trang đăng nhập có logo, khối hero theo màu panel:** `login_scene()` giữ hình lá 3D ở khối hình trang đăng nhập khi panel có logo; logo vẫn ở đầu trang. Biểu đồ `area_hero` theo màu khung hoặc màu thương hiệu của panel. Schema `v1.11` (`CHANGELOG.md`).

## Đã phát hành ở 0.2.5 {#da-phat-hanh-0-2-5}

- **Hàng widget cao bằng nhau:** widget `main` và `side` cùng hàng kéo bằng chiều cao của hàng; trạng thái trống và lỗi nằm giữa phần dư. Chỉ sửa renderer, schema `v1.10` giữ nguyên.

## Đã phát hành ở 0.2.4 {#da-phat-hanh-0-2-4}

- **Màu khung, action liên kết và trạng thái trống:** màu khung cho thanh bên và thanh trên, tự suy ra token đạt AA ở sáng và tối, trang đăng nhập theo cùng sắc (`chrome_color`); action bản ghi là liên kết thường cùng trang web ở dòng và ở đầu trang xem/sửa, có thể mở thẻ mới (`url`, `new_tab`); quan hệ chỉ hiện ở trang xem (`hidden_on_edit`); nút liên kết ở trạng thái trống của bảng, cố định hoặc theo bản ghi cha (`empty_action`). Schema `v1.10` (`CHANGELOG.md`).

## Đã phát hành ở 0.2.3 {#da-phat-hanh-0-2-3}

- **Lựa chọn phụ thuộc và liên kết:** danh sách lựa chọn do máy chủ tính theo các ô khác của form (`options_using`, `depends_on`), kiểm lại khi lưu, dùng được trong form, phần tử Repeater và hộp thoại action; liên kết cùng trang web và tải tệp trên cột chữ và mục xem (`url`, `download`); ô chọn nhiều theo quan hệ trong hộp thoại action không còn trả `404`. Schema `v1.9` (`CHANGELOG.md`).

## Đã phát hành ở 0.2.2 {#da-phat-hanh-0-2-2}

- **Các phần cho trình dựng biểu mẫu:** trường `Repeater` soạn danh sách phần tử ngay trên một màn hình (hai tầng, khoá phần tử do máy chủ giữ), kéo thả hoặc dùng bàn phím đổi thứ tự dòng trên bảng và bảng quan hệ (`reorderable`, `before_reorder`, `_reorder`), ẩn hiện trường theo giá trị trường khác (`visible_when`, dùng được cả trong form quan hệ và hộp thoại action), và action điền sẵn form sửa có hoàn tác một bước (`fill_form`). Schema `v1.8` (`CHANGELOG.md`).

## Đã phát hành ở 0.2.1 {#da-phat-hanh-0-2-1}

- **Các chỗ thiếu gặp khi dựng một panel thật:** cột chữ cắt theo độ dài đặt trước, rê chuột hoặc focus bàn phím thấy đủ chữ (`limit`), trường bị khoá theo giá trị trường khác (`disabled_when`, máy chủ bỏ qua giá trị khi đang khoá), trường và mục hiển thị JSON, giá trị mặc định cho bộ lọc, truy vấn thu hẹp cho widget bảng, ẩn resource khỏi menu; máy chủ cũng không bao giờ ghi trường bị khoá. Schema `v1.7` (`CHANGELOG.md`).

## Đã phát hành ở 0.2.0 {#da-phat-hanh-0-2-0}

- **PostgreSQL và MySQL kèm tìm kiếm tiếng Việt không dấu:** chạy đồng nhất trên SQLite, PostgreSQL (`translate`, không cần extension `unaccent`) và MySQL / MariaDB (`replace()`), chuẩn hoá NFKD cho khoá giới hạn đăng nhập, kèm bộ test trên nhiều hệ cơ sở dữ liệu qua `TINOLEAF_TEST_DATABASE_URL` (`CHANGELOG.md`, `README.md`, `docs/quyet-dinh.md` §2, §13).
- **Thao tác tuỳ chỉnh, trang Xem, trường mảng và bố cục form:** action trên dòng/đầu trang/hàng loạt có hộp thoại xác nhận và biểu mẫu nhập, trang Xem chi tiết với Infolist, `MultiSelect` (mảng JSON và bảng nối `belongs_to_many`), `CheckboxList`, `Radio`, `TagsInput`, cùng lưới 1–4 cột, `Tabs` và `Fieldset` (`schema/v1` `1.2`–`1.4`, `CHANGELOG.md`).
- **Xoá mềm, quản lý quan hệ, CSV, tìm toàn panel và biểu đồ:** thùng rác kèm khôi phục và xoá vĩnh viễn, `ChartWidget`, quản lý bản ghi liên quan `has_many` và `belongs_to_many`, xuất/nhập CSV, tìm toàn panel (`⌘K`) và dịch tiếng Việt toàn bộ 138 mẫu thông báo kiểm dữ liệu mặc định (`schema/v1` `1.3`–`1.4`, `CHANGELOG.md`).
- **Tải tệp, nhiều panel, thông báo, hồ sơ và 2FA:** tải tệp/ảnh theo bước trung gian có kiểm tra magic bytes, đặt nhiều panel cạnh nhau cùng kiểu người dùng kèm màu thương hiệu, hộp thư thông báo lưu trong cơ sở dữ liệu, trang hồ sơ đổi mật khẩu, xác thực hai bước TOTP (`tinoleaf:reset-2fa`), danh sách phiên đăng nhập và khu nhân viên (`schema/v1` `1.5`–`1.6`, `CHANGELOG.md`).
- **Phát hành đồng bộ Rust và Go:** `v0.2.0` và `go/v0.2.0` ra mắt cùng bộ tính năng, cùng hợp đồng `schema/v1` `1.6` và gói giao diện nhúng trùng từng byte (`README.md`, `go/README.md`, `CHANGELOG.md`).

## Kế hoạch sau 0.4 {#ke-hoach-sau-0-4-0}

- **Hạng mục tiếp theo và framework:** phân trang `simple_paginate`, gộp dấu mở rộng ngoài chữ cái tiếng Việt, cột tổng hợp trên từng dòng theo quan hệ (`withCount`, `withSum`) và cột tính toán, bộ nhớ đệm truy vấn widget phía máy chủ, chặn trần `2^53 - 1` ở Rust và Go, cookie thiết bị đã biết hoặc lệnh mở khoá tài khoản, và phát hành `tinoleaf`, `tinoleaf-react` lên `crates.io` (`README.md` mục Roadmap, `CHANGELOG.md`, `docs/quyet-dinh.md`).
- **Đang cân nhắc, chưa hẹn ngày:** đa tổ chức (`{path}/{tenant}/...`), cộng tác thời gian thực (WebSocket / SSE), hệ plugin đóng gói ngoài, sinh API công khai REST / GraphQL, trợ lý AI tích hợp. Đây là ý tưởng, chưa phải cam kết (`README.md` mục Roadmap).

:::cards
- project | Tổng quan dự án | Xem ma trận tương thích hiện tại của `v0.4.0` và `go/v0.4.0`.
- project/limitations | Giới hạn đã biết ở 0.4 | Xem các giới hạn phạm vi hiện hành ở `0.4.0`.
:::
