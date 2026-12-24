---
title: Trang tuỳ biến
navTitle: Trang tuỳ biến
description: Dựng các màn nghiệp vụ độc lập (kind = "custom") trên Panel Rust bằng cách ghép dải widget, bảng dữ liệu gắn Resource và biểu mẫu kiểm kiểu, kèm kiểm quyền mặc định từ chối.
order: 83
---

Khi một màn quản trị không gắn cứng với vòng đời CRUD của một bản ghi đơn lẻ — chẳng hạn trang **Vận hành ca**, bảng đối soát nhanh hay trang cấu hình nghiệp vụ — bạn khai báo `CustomPage<U>` và gắn lên panel qua `.custom_page(..)`. Trang vẫn phát hợp đồng JSON `schema/v1` thuần (`page.kind = "custom"`), ghép từ các khối chuẩn (`widgets`, `table`, `form`) và component React của bạn (`app`) trên lưới Tino Design System mà không cần chèn bất kỳ HTML hay script tuỳ ý nào từ máy chủ.

:::showcase custom-page

## Khai báo và đăng ký `CustomPage` {#khai-bao-custom-page}

Trong ứng dụng mẫu Shop, trang **Vận hành ca** (`/admin/shift-ops`) nằm ngay dưới nhóm điều hướng `"Bán hàng"`, kết hợp dải KPI trong ca, bảng đơn chờ xác nhận, sổ bàn giao ca lưu cache và nút nhắc bếp ở đầu trang:

{{snippet:custom-page-shift-ops}}

Đăng ký trang ở mức gốc panel, bên trong `.navigation_group(..)` hoặc bên trong `.cluster(..)` / `.cluster_section(..)`:

```rust check="Panel,make,navigation_group,custom_page,cluster,cluster_section,access"
Panel::make("admin")
    .access(AdminPolicy::view_panel)
    .navigation_group("Bán hàng")
    .resource::<OrderResource>()
    .custom_page(shift_ops_page())
    .cluster("cai-dat", "Cài đặt", Icon::Gear)
    .cluster_section("Vận hành")
    .custom_page(store_preferences_page())
```

## Các loại khối nội dung (`blocks`) {#ba-loai-khoi}

Các khối hiển thị theo đúng thứ tự bạn nối chuỗi trên `CustomPage<U>`:

| Phương thức trên `CustomPage<U>` | Khối schema (`CustomPageBlock`) | Endpoint dữ liệu | Công dụng & phạm vi quyền |
| --- | --- | --- | --- |
| `.widgets(id, [..])` / `.widgets_titled(id, title, [..])` | `type: "widgets"` | `GET {path}/_widgets/{widget}` | Dựng lưới `StatsWidget<U>`, `ChartWidget<U>` và `TableWidget<R>`. Widget có `!widget.visible(user)` tự bị lọc khỏi schema (nhóm rỗng bị ẩn hoàn toàn). |
| `.table(PageTable::<R>::make(id, title) ..)` | `type: "table"` | `GET {path}/_pages/{page}/_tables/{block}` | Bảng chỉ đọc bắt buộc gắn với một `Resource` đã đăng ký trong cùng panel. Luôn đi qua `R::can_view_any(user)` và `R::query(user)` trước khi áp `.narrow(fn)`. Nhiều bảng trên cùng một trang phân trang, tìm kiếm và lọc độc lập mà không ghi đè URL của nhau. |
| `.form(PageForm::<In, U>::make(id, title) ..)` | `type: "form"` | `GET \| PUT {path}/_pages/{page}/_forms/{block}` | Biểu mẫu độc lập nạp giá trị ban đầu từ `.fill(fn)` và kiểm kiểu `In` + lưu qua `.save(fn)` (kèm `_options/{field}` cho ô chọn quan hệ). Khi `can_save(user)` trả `false` hoặc biểu mẫu không khai báo `.save(..)`, mọi ô tự khoá chỉ đọc và ẩn nút Lưu. |
| `.app(component, props)` / `.app_block(id, component, props)` | `type: "app"` | — | Vẽ một component React mà ứng dụng đã đăng ký dưới tên đó. Xem bên dưới. |

## Component React của bạn {#app-blocks}

Với màn mà widget, bảng và biểu mẫu không diễn tả được, hãy vẽ component React của riêng bạn (chỉ bản Rust, từ `0.4`):

```rust check="CustomPage,make,can_access,full,app"
CustomPage::make("inbox", "Hộp thư")
    .can_access(SupportPolicy::reply)
    .full()
    .app("support.inbox", |user: &User| json!({ "view": "waiting", "agent": user.id }))
```

- **Tên:** `component` gồm chữ thường và số, chia phần bằng `.` hoặc `-`. Đăng ký đúng tên đó trong `mount({ blocks })` của [gói giao diện do bạn tự dựng](/vi/docs/rust/0.x/core-concepts/renderer-crate#goi-giao-dien-rieng). Tên mà gói không biết thì hiện ô "chưa hỗ trợ", phần còn lại của trang vẫn chạy.
- **Props:** hàm nhận người dùng hiện tại ở mỗi lần gọi `_schema` và trả về một object JSON. Props đi tới trình duyệt, nên chỉ đưa thứ người này được xem.
- **Sau khi đổi dữ liệu:** `useRouter().refresh()` của renderer nạp lại bản ghi, danh sách, số đếm và props của trang đang mở, ngay tại chỗ (từ `0.4.2`). Component không bị dựng lại nên thẻ đang chọn, chỗ cuộn và chữ đang gõ còn nguyên; biểu mẫu không bị nạp lại. Hàm trả promise, xong khi dữ liệu mới đã có, và dùng được ở trang chi tiết, trang danh sách và trang tuỳ biến.
- **`.full()`:** vẽ trang không có tiêu đề và lề, chiếm hết chiều cao dưới thanh trên. Mô tả và nút đầu trang không được vẽ.
- **Nút trên hàng thẻ:** trong một [nhóm trang dạng thẻ](/vi/docs/rust/0.x/panels#tabs), đặt nút của khối vào `<TabRowActions>` thì chúng hiện ở cuối hàng thẻ (từ `0.4.2`). Trang không có hàng thẻ thì nút hiện ngay chỗ khai. Nút vẫn thuộc component của bạn: dùng chung state và mất khi đổi thẻ. Trên trang `.full()`, hàng thẻ là thanh công cụ cao 56 px chạy hết bề rộng, chữ đầu cách mép 16 px.

  ```tsx
  import { TabRowActions } from "@tinoleaf/renderer";

  <TabRowActions>
    <Button onClick={compose}>Soạn tin</Button>
  </TabRowActions>
  ```

- **ID của khối:** là tên component, thay `.` bằng `-`. Muốn hiện một component hai lần thì đặt ID riêng cho từng khối bằng `.app_block(id, component, props)`.
- **Kiểm lúc khởi động:** tên component viết sai, hai khối trùng ID hoặc thiếu `.can_access(..)` làm ứng dụng dừng.

Trên trang xem một bản ghi, dùng [AppEntry](/vi/docs/rust/0.x/infolists#app-entry). Muốn component tải dữ liệu từ trang khác, dùng [content_sources](/vi/docs/rust/0.x/access/security-headers-and-csrf#content-sources).

## Thao tác đầu trang và huy hiệu menu {#thao-tac-dau-trang-va-huy-hieu}

- **Huy hiệu số đếm (`.navigation_badge(fn)`):** nhận `&U` và trả future `laravel::Result<Option<u64>>`. Khi trả `Some(n)` với `n > 0`, số đếm hiện cạnh mục menu trên thanh bên (và cộng vào tổng huy hiệu của `cluster` nếu trang nằm trong nhóm menu). `.navigation_badge_color(|user| Some(Color::Danger))` đặt màu cho số đó (từ `0.4`).
- **Ẩn khỏi menu (`.hidden_in_navigation()`):** giấu trang khỏi thanh bên và menu con của `cluster`, nhưng vẫn giữ nguyên URL `{path}/{slug}` và toàn bộ cổng kiểm quyền `can_access`.
- **Nút hành động đầu trang (`.header_action(HeaderAction::make(..) / HeaderAction::with_input::<In>(..))`):** hiển thị trên `PageHeader`, hỗ trợ hộp xác nhận, lý do bắt buộc, biểu mẫu hộp thoại hoặc hành động liên kết (`.url(..)`). Khi bấm, bộ hiển thị gọi `POST {path}/_pages/{page}/_actions/{action}`, hiển thị `toast` và làm mới dữ liệu bảng/widget trên trang mà không xoá nội dung người dùng đang gõ dở trên `PageForm`.

## Mặc định từ chối và kiểm tra lúc khởi động (`Panel::check`) {#bao-mat-va-panel-check}

Mọi đường dẫn của trang tuỳ biến tuân thủ nguyên tắc **mặc định từ chối** và **`403` thắng `422`** (kiểm quyền trước khi đọc hay kiểm dữ liệu thân JSON, kể cả khi gửi thân rỗng `{}`):

- **Bắt buộc `.can_access(fn)`:** thiếu `.can_access(..)` trên `CustomPage` sẽ bị `Panel::check()` chặn ngay lúc khởi động.
- **Bắt buộc `.can_save(fn)` khi có `.save(..)`:** mọi `PageForm` có handler lưu nhưng thiếu `.can_save(..)` đều dừng khởi động; mọi `HeaderAction` trên trang cũng bắt buộc có `.can_run(..)`.
- **Không rò rỉ dòng ngoài phạm vi Resource:** `PageTable<R>` bắt buộc trỏ tới `Resource` đã đăng ký trên cùng panel, tự ẩn khỏi `_schema` khi `!R::can_view_any(user)` và trả `403` trên `_tables/{block}` nếu gọi thẳng; truy vấn luôn bắt đầu từ `R::query(user)` (chỉ bản ghi sống) rồi mới bọc thêm `.narrow(..)`.
- **Chặn trường nhạy cảm và ghi đè trường khoá:** `Panel::check()` từ chối mọi cột hoặc trường nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …) trên `PageTable` và `PageForm`, cấm `FileUpload` và `MultiSelect::belongs_to_many` trên `PageForm`; lúc chạy thật, `GET _forms/{block}` chỉ chiếu đúng các trường đã khai báo trên form và `PUT _forms/{block}` từ chối ghi đè các trường đang bị ẩn/khoá bởi `visible_when` / `disabled_when` so với trạng thái `fill` hiện tại.
- **Chống trùng slug:** slug của `CustomPage` phải đúng chuẩn `Slug` và không được trùng với bất kỳ `Resource`, `Cluster` hay tên dành riêng (`dashboard`, `profile`, `login`, `logout`, tiền tố `_`).

:::cards
- panels | Tổng quan Panel | Xem lại toàn bộ phương thức cấu hình `Panel<U>`, nhóm điều hướng và `cluster`.
- panels/boot-checks | Kiểm tra lúc khởi động | Danh sách đầy đủ các quy tắc `Panel::check` rà soát trước khi mở cổng HTTP.
- widgets | Widget bảng điều khiển | Dựng `StatsWidget`, `ChartWidget` và `TableWidget` dùng lại được trên `CustomPage`.
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `HeaderAction` có hộp xác nhận, biểu mẫu nhập liệu và `ActionOutcome`.
:::
