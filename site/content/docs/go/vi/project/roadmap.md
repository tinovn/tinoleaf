---
title: Lộ trình
navTitle: Lộ trình
description: Các hạng mục đã phát hành từ Tinoleaf go/v0.2.0 đến go/v0.4.5 và kế hoạch cho các bản tiếp theo, tổng hợp trực tiếp và dẫn nguồn từ README.md, go/README.md, CHANGELOG.md và docs/quyet-dinh.md.
order: 132
---

Trang này tổng hợp các hạng mục đã hoàn thiện ở bản `go/v0.2.0` đến `go/v0.4.5` (đồng bộ với Rust `v0.4.5` và PHP `v0.4.5`) và các kế hoạch cho phiên bản tiếp theo. Mỗi dòng đều ghi rõ nguồn đối chiếu trong kho mã.

## Đã phát hành ở go/v0.4.5 {#da-phat-hanh-0-4-5}

- **Bảng:** `.HideBelow(schema.BreakpointXl)` ẩn cột phụ của bảng dưới `1280 px`; cột vẫn có ở thẻ trên điện thoại, trong tệp CSV và trong menu chọn cột. Schema `v1.25`. (`CHANGELOG.md`)

## Đã phát hành ở go/v0.4.4 {#da-phat-hanh-0-4-4}

- **Bảng:** danh sách tải lỗi không còn giữ tổng số và các dòng đã chọn của lần tải trước. (`CHANGELOG.md`)

## Đã phát hành ở go/v0.4.3 {#da-phat-hanh-0-4-3}

- **Bảng:** `TextColumn.MinWidth(px)` giữ chỗ cho dòng thứ hai dưới tên. (`CHANGELOG.md`)
- **Thùng rác:** bản ghi trong thùng rác chỉ xem được cho tới khi khôi phục: biểu mẫu, quan hệ và các action phải chạy. Schema `v1.24`. (`CHANGELOG.md`)

## Đã phát hành ở go/v0.4.2 {#da-phat-hanh-0-4-2}

- **Bảng và trang bản ghi:** `TextColumn.Lines(..)` cho cột cần đọc xuống 2 đến 4 dòng, `TextColumn.ExternalURL()` mở liên kết sang trang khác, và `Panel.EmptyEntryText(..)` đặt chữ cho mục trống. Ô trống xếp cuối trên mọi cơ sở dữ liệu, và bản ghi trong thùng rác không sửa được nữa. Schema `v1.23`; các phần còn lại của `0.4.2` ở bản Rust. (`CHANGELOG.md`)

## Đã phát hành ở go/v0.4.1 {#da-phat-hanh-0-4-1}

- **Bảng:** `ToggleColumn.Editable()` lưu công tắc bấm ngay trên bảng, `BadgeColumn.Plain()` hiện nhãn thành chữ thường, và lọc ngày so với hôm nay. Tên trong bảng nhiều cột giữ bề rộng dễ đọc. Schema `v1.22`; các phần còn lại của `0.4.1` ở bản Rust. (`CHANGELOG.md`)

## Đã phát hành ở go/v0.4.0 {#da-phat-hanh-0-4-0}

- **Schema `v1.21`:** có kiểu dữ liệu cho component của ứng dụng, trang dạng thẻ, màu số đếm và trang chủ, cùng bộ hiển thị như bản Rust; phần khai báo các tính năng đó chỉ có ở bản Rust. (`CHANGELOG.md`)

## Đã phát hành ở go/v0.3.3 {#da-phat-hanh-0-3-3}

- **Số liệu phía trên danh sách:** `Resource.ListKPIs` hiện một đến sáu con số cố định tính trên toàn bộ dữ liệu người dùng được xem, chỉ tốn một câu SQL; bấm vào con số thì mở tab lọc tương ứng, và tối đa hai biểu đồ nằm trong phần chỉ nạp khi mở. (`CHANGELOG.md`)
- **Xem nhanh:** `Table.QuickView()` mở bản ghi trong ngăn bên phải ngay trên danh sách, bằng nút hoặc phím `Space`, có bản ghi trước / sau và đủ thao tác của bản ghi. Địa chỉ trang giữ bản ghi đang mở. (`CHANGELOG.md`)
- **Biểu mẫu:** cảnh báo khi rời trang còn dữ liệu chưa lưu (tắt bằng `Form.UnsavedWarning(false)`), đăng nhập lại ở tab khác mà không mất dữ liệu đang nhập, thanh lưu đi theo biểu mẫu dài (`Form.FloatingSaveBar(false)`), **Lưu và tạo tiếp** (`Resource.CreateAnother`, `.KeepOnCreateAnother()`), nút chọn nhanh (`Radio.Buttons()`), bộ đếm ký tự và giới hạn tệp hiện dưới ô tải lên. (`CHANGELOG.md`)

## Đã phát hành ở go/v0.3.2 {#da-phat-hanh-0-3-2}

- **Cảnh báo khi hai người cùng sửa một bản ghi:** `Resource.ConflictCheck` bật kiểm phiên bản cho form, hộp thoại quan hệ, ô sửa nhanh và thao tác trên một bản ghi. Người lưu sau thấy bảng đối chiếu hai bên thay vì ghi đè lặng lẽ; chọn giữ bản của mình thì chỉ gửi những trường mình đã sửa. Không cần thêm cột trong cơ sở dữ liệu. (`CHANGELOG.md`)
- **Dữ liệu kinh doanh Việt Nam:** tiền bằng chữ (`.InWords()`), kiểm mã số thuế, căn cước 12 số và số điện thoại trên máy chủ (`.VNTaxCode()`, `.VNIDCard()`, `.VNPhone()`), che dữ liệu cá nhân ở mọi đường danh sách, tìm kiếm và CSV (`.MaskVNID()`, `.MaskVNPhone()`, `.Mask(..)`) kèm quyền riêng để xuất dữ liệu gốc (`CanExportUnmasked(..)`), và ngày âm lịch tính theo `UTC+7` (`.Lunar()`). (`CHANGELOG.md`)
- **Biểu đồ:** biểu đồ tròn (`ChartWidget.Donut()`), chuyển biểu đồ / bảng số (`.TableView(true)`), tải CSV (`.CSVDownload(true)`) và đường xu hướng nhỏ trên thẻ số liệu (`StatValue.Sparkline(..)`). (`CHANGELOG.md`)

## Đã phát hành ở go/v0.3.1 {#da-phat-hanh-0-3-1}

- **Giao diện theo panel:** `Panel.Appearance(NewAppearance().Palette(..).Font(..).Corners(..).UserChoice())` chọn một trong tám bộ màu, phông chữ tự lưu trữ đủ dấu tiếng Việt và kiểu góc cho từng panel; khi cho người dùng tự chọn, menu tài khoản có thêm ngăn **Giao diện** và lựa chọn được lưu trong trình duyệt. Nền tối ngả theo bộ màu. (`CHANGELOG.md`)

## Đã phát hành ở go/v0.3.0 {#da-phat-hanh-0-3-0}

- **Trang tuỳ biến, bộ chọn kỳ Tổng quan và sắp xếp/tìm theo cột quan hệ `belongs_to`:** `Panel.CustomPage(NewCustomPage[U](..))` ghép trang độc lập từ khối widget, bảng tài nguyên thu hẹp (`NewPageTable`) và biểu mẫu tuỳ biến (`NewPageForm`); `Panel.DashboardPeriod(StandardDashboardPeriod() | NewDashboardPeriod())` bổ sung mốc kỳ và khoảng tuỳ chọn kèm so sánh kỳ trước (`PeriodFromContext`, `StatValue.PreviousValue`, `ComparePrevious`); `TextColumn.Relationship` / `BelongsTo` hỗ trợ `.Sortable()` và tìm không dấu `.Searchable()` theo đúng `Query` đích trên SQLite, PostgreSQL và MySQL. Schema `v1.14` (`CHANGELOG.md`).
- **Lọc khoảng ngày, câu điều kiện nâng cao, tùy chỉnh bảng và sửa trực tiếp trong ô:** `NewDateRangeFilter` có mốc nhanh theo múi giờ panel, `Table.AdvancedFilters()` / `New*FilterField` ghép điều kiện `all`/`any` (`?rules=`), `Table.Customizable()` đổi thứ tự/ẩn hiện cột và mật độ dòng (`Panel.TablePreferences()` + `CreateTablePreferencesTable`), cùng `.Editable()` sửa nhanh qua popover trên `TextColumn`, `NumberColumn`, `MoneyColumn`, `BadgeColumn` (`PATCH _records/{resource}/{key}/_cell`). Schema `v1.15` (`CHANGELOG.md`).
- **Dải lối tắt (tab có số đếm & góc nhìn đã lưu), quên mật khẩu và thanh tổng cột:** `Table.Tab(NewAllTableTab|NewTableTab)` kèm `_tab-counts` bất đồng bộ và `Panel.SavedViews(NewSavedViews())` cá nhân/nhóm (`CreateSavedViewsTable`); `Panel.PasswordReset(NewPasswordReset())` với liên kết ký HMAC chống dò tài khoản; và `.Sum()` / `.Avg()` / `.Min()` / `.Max()` trên `MoneyColumn` / `NumberColumn` kèm thanh tổng tức thì theo dòng đang chọn (có nút chuyển qua lại tổng toàn bảng mà không bỏ tick). Renderer lên tino-ui `2.21.0`. Schema `v1.16`–`v1.17` (`CHANGELOG.md`).

## Đã phát hành ở go/v0.2.13 {#da-phat-hanh-0-2-13}

- **Phát hành đồng bộ cùng bản Laravel PHP (`v0.2.13`):** gắn thẻ cùng đợt ra mắt bản Laravel PHP (`tinovn/tinoleaf`); cùng phạm vi với `go/v0.2.12` (không đổi mã Go), schema `v1.13` giữ nguyên (`CHANGELOG.md`).

## Đã phát hành ở go/v0.2.12 {#da-phat-hanh-0-2-12}

- **Thanh trên gọn, ảnh hero trang đăng nhập và bộ chọn ngữ cảnh làm việc:** `Panel.CompactTopbar()`, `Panel.LoginHero(NewLoginHero(..))` và `Panel.ContextPicker(NewContextPicker(..))` kèm các kiểm tra lúc khởi động và cấu hình mẫu trên `/admin` của `go/examples/shop`; renderer lên tino-ui 2.20.0. Schema `v1.13` (`CHANGELOG.md`).

## Đã phát hành ở go/v0.2.11 {#da-phat-hanh-0-2-11}

- **Sửa lỗi:** tiêu đề trang dài nằm trong 2 dòng cạnh nhóm nút, không thì nhóm nút xuống hàng dưới (tino-ui 2.19.2). Schema `v1.12` giữ nguyên.

## Đã phát hành ở go/v0.2.10 {#da-phat-hanh-0-2-10}

- **Sửa lỗi:** đầu trang có nhiều nút giữ tiêu đề đủ rộng để đọc, nhóm nút xuống hàng riêng bên dưới (tino-ui 2.19.1). Schema `v1.12` giữ nguyên.

## Đã phát hành ở go/v0.2.9 {#da-phat-hanh-0-2-9}

- **Bảo trì:** renderer lên tino-ui 2.19.0 (lịch vẫn nằm trong bundle chính) và vite 8.3.7 để vá lỗ hổng của máy chủ dev. Schema `v1.12` giữ nguyên.

## Đã phát hành ở go/v0.2.8 {#da-phat-hanh-0-2-8}

- **Chỗ cắm cho ứng dụng:** mã hoá khoá TOTP bằng dịch vụ khoá của ứng dụng, hỏi lại mã của người đang đăng nhập trước thao tác nhạy cảm (dùng chung luật một lần và giới hạn đoán với bước đăng nhập), đọc ngữ cảnh yêu cầu (người dùng, vai trò, IP và cổng của máy khách, mã yêu cầu) trong action và hàm ghi. Schema `v1.12` giữ nguyên.

## Đã phát hành ở go/v0.2.7 {#da-phat-hanh-0-2-7}

- **Nhóm menu, bộ lọc gọn, hero lấp khối:** `Cluster` / `ClusterSection` gom các resource ít dùng vào một mục menu có menu con; danh sách có từ hai bộ lọc chọn trở lên gom vào nút "Bộ lọc"; biểu đồ `area_hero` bị kéo giãn lấp khối; logo thanh bên thẳng cột biểu tượng menu. Schema `v1.12` (`CHANGELOG.md`).

## Đã phát hành ở go/v0.2.6 {#da-phat-hanh-0-2-6}

- **Hình lá ở trang đăng nhập có logo, khối hero theo màu panel:** `LoginScene()` giữ hình lá 3D ở khối hình trang đăng nhập khi panel có logo; logo vẫn ở đầu trang. Biểu đồ `area_hero` theo màu khung hoặc màu thương hiệu của panel. Schema `v1.11` (`CHANGELOG.md`).

## Đã phát hành ở go/v0.2.5 {#da-phat-hanh-0-2-5}

- **Hàng widget cao bằng nhau:** widget `main` và `side` cùng hàng kéo bằng chiều cao của hàng; trạng thái trống và lỗi nằm giữa phần dư. Chỉ sửa renderer, schema `v1.10` giữ nguyên.

## Đã phát hành ở go/v0.2.4 {#da-phat-hanh-0-2-4}

- **Màu khung, action liên kết và trạng thái trống:** màu khung cho thanh bên và thanh trên, tự suy ra token đạt AA ở sáng và tối, trang đăng nhập theo cùng sắc (`ChromeColor`); action bản ghi là liên kết thường cùng trang web ở dòng và ở đầu trang xem/sửa, có thể mở thẻ mới (`URL`, `NewTab`); quan hệ chỉ hiện ở trang xem (`HiddenOnEdit`); nút liên kết ở trạng thái trống của bảng, cố định hoặc theo bản ghi cha (`EmptyAction`). Schema `v1.10` (`CHANGELOG.md`).

## Đã phát hành ở go/v0.2.3 {#da-phat-hanh-0-2-3}

- **Lựa chọn phụ thuộc và liên kết:** danh sách lựa chọn do máy chủ tính theo các ô khác của form (`OptionsUsing`, `DependsOn`), kiểm lại khi lưu, dùng được trong form, phần tử Repeater và hộp thoại action; liên kết cùng trang web và tải tệp trên cột chữ và mục xem (`URL`, `Download`); ô chọn nhiều theo quan hệ trong hộp thoại action không còn trả `404`. Schema `v1.9` (`CHANGELOG.md`).

## Đã phát hành ở go/v0.2.2 {#da-phat-hanh-0-2-2}

- **Các phần cho trình dựng biểu mẫu:** trường `NewRepeater` soạn danh sách phần tử ngay trên một màn hình (hai tầng, khoá phần tử do máy chủ giữ), kéo thả hoặc dùng bàn phím đổi thứ tự dòng trên bảng và bảng quan hệ (`Reorderable`, `BeforeReorder`, `_reorder`), ẩn hiện trường theo giá trị trường khác (`VisibleWhen`, dùng được cả trong form quan hệ và hộp thoại action), và action điền sẵn form sửa có hoàn tác một bước (`FillForm`). Schema `v1.8` (`CHANGELOG.md`).

## Đã phát hành ở go/v0.2.1 {#da-phat-hanh-0-2-1}

- **Các chỗ thiếu gặp khi dựng một panel thật:** cột chữ cắt theo độ dài đặt trước, rê chuột hoặc focus bàn phím thấy đủ chữ (`Limit`), trường bị khoá theo giá trị trường khác (`DisabledWhen`, máy chủ bỏ qua giá trị khi đang khoá), trường và mục hiển thị JSON, giá trị mặc định cho bộ lọc, truy vấn thu hẹp cho widget bảng, ẩn resource khỏi menu; máy chủ cũng không bao giờ ghi trường bị khoá. Schema `v1.7` (`CHANGELOG.md`).

## Đã phát hành ở go/v0.2.0 {#da-phat-hanh-0-2-0}

- **PostgreSQL và MySQL kèm tìm kiếm tiếng Việt không dấu:** chạy đồng nhất trên SQLite (`go/sqlitefold`), PostgreSQL (`translate`, không cần extension `unaccent`) và MySQL / MariaDB (`replace()`), chuẩn hoá NFKD cho khoá giới hạn đăng nhập, kèm bộ test trên nhiều hệ cơ sở dữ liệu qua `TINOLEAF_TEST_DATABASE_URL` (`CHANGELOG.md`, `go/README.md`, `docs/quyet-dinh.md` §2, §13).
- **Thao tác tuỳ chỉnh, trang Xem, trường mảng và bố cục form:** action trên dòng/đầu trang/hàng loạt có hộp thoại xác nhận và biểu mẫu nhập, trang Xem chi tiết với Infolist, `NewMultiSelect` / `NewMultiSelectRelation`, `NewCheckboxList`, `NewRadio`, `NewTagsInput`, cùng lưới 1–4 cột, `NewTab` và `NewFieldset` (`schema/v1` `1.2`–`1.4`, `CHANGELOG.md`).
- **Xoá mềm, quản lý quan hệ, CSV, tìm toàn panel và biểu đồ:** thùng rác kèm khôi phục và xoá vĩnh viễn, `NewChartWidget`, quản lý bản ghi liên quan `NewHasMany` và `NewBelongsToMany`, xuất/nhập CSV, tìm toàn panel (`⌘K`) và dịch tiếng Việt toàn bộ 138 mẫu thông báo kiểm dữ liệu mặc định (`schema/v1` `1.3`–`1.4`, `CHANGELOG.md`).
- **Tải tệp, nhiều panel, thông báo, hồ sơ và 2FA:** tải tệp/ảnh theo bước trung gian có kiểm tra magic bytes, đặt nhiều panel cạnh nhau cùng kiểu người dùng trong `tinoleaf.New(panels...)` kèm màu thương hiệu, hộp thư thông báo lưu trong cơ sở dữ liệu, trang hồ sơ đổi mật khẩu, xác thực hai bước TOTP (`tinoleaf:reset-2fa`), danh sách phiên đăng nhập và khu nhân viên (`schema/v1` `1.5`–`1.6`, `CHANGELOG.md`).
- **Phát hành đồng bộ Rust và Go:** `go/v0.2.0` và `v0.2.0` ra mắt cùng bộ tính năng, cùng hợp đồng `schema/v1` `1.6` và gói giao diện nhúng trùng từng byte (`go/README.md`, `README.md`, `CHANGELOG.md`).

## Kế hoạch sau go/v0.4 {#ke-hoach-sau-0-4-0}

- **Hạng mục tiếp theo và đồng bộ bản Go:** phân trang rút gọn, gộp dấu mở rộng ngoài chữ cái tiếng Việt, cột tổng hợp trên từng dòng theo quan hệ (`withCount`, `withSum`) và cột tính toán, bộ nhớ đệm truy vấn widget phía máy chủ, chặn trần `2^53 - 1` ở Go và Rust, cookie thiết bị đã biết hoặc lệnh mở khoá tài khoản, và giữ đồng bộ bản Go với các phiên bản `go.laravel.com`, Rust và PHP kế tiếp (`README.md` mục Roadmap, `go/README.md`, `CHANGELOG.md`, `docs/quyet-dinh.md`).
- **Đang cân nhắc, chưa hẹn ngày:** đa tổ chức (`{path}/{tenant}/...`), cộng tác thời gian thực (WebSocket / SSE), hệ plugin đóng gói ngoài, sinh API công khai REST / GraphQL, trợ lý AI tích hợp. Đây là ý tưởng, chưa phải cam kết (`README.md` mục Roadmap).

:::cards
- project | Tổng quan dự án | Xem ma trận tương thích hiện tại của `go/v0.4.0` và `v0.4.0`.
- project/limitations | Giới hạn đã biết ở 0.4 | Xem các giới hạn phạm vi hiện hành ở `go/v0.4.0`.
:::
