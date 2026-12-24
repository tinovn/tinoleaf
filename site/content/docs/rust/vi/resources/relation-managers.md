---
title: Quản lý bản ghi liên quan
navTitle: Bản ghi liên quan
description: Khai báo RelationManager::has_many và belongs_to_many trên Resource Rust, đặt bảng bản ghi con ngoài form sửa và xem, cô lập hoàn toàn khỏi dữ liệu cha chưa lưu.
order: 33.8
---

Quản lý bản ghi liên quan (`RelationManager`) hiển thị danh sách bản ghi con ngay bên dưới trang **Chỉnh sửa** (`{path}/{slug}/{key}/edit`) và trang **Xem chi tiết** (`{path}/{slug}/{key}`), giúp quản trị viên xem, tìm kiếm, tạo mới, chỉnh sửa, xoá hoặc gắn/gỡ bản ghi liên kết mà không phải rời khỏi bản ghi cha.

:::showcase relation-manager

## Khai báo `has_many` và `belongs_to_many` trên `Resource` {#khai-bao}

Ghi đè hàm `Resource::relations()` trên tài nguyên cha. Mỗi manager trả về `RelationManager<Self::Model, Self::User>` (chuyển đổi bằng `.into()` tương tự `ResourceAction`):

- **`RelationManager::has_many::<ChildResource>(name, fk_column)`:** quản lý các bản ghi con trỏ khoá ngoại về bản ghi cha (ví dụ đơn hàng của một khách hàng, sản phẩm trong danh mục). Cho phép cấu hình `.table(..)` và `.form(..)` cho hộp thoại tạo/sửa nhanh.
- **`RelationManager::belongs_to_many::<ChildResource, _>(name, relation_fn, title_column)`:** quản lý bản ghi nối qua bảng trung gian (ví dụ nhãn gắn với sản phẩm). Dùng hộp thoại **Thêm** (`_attach-options` + `_attach`) và thao tác **Gỡ** từng dòng hoặc hàng loạt (`_detach`) mà không xoá bản ghi gốc.

```rust check="RelationManager,has_many,belongs_to_many,title,icon,table,form,allow_on_view,Table,Form,Section,TextColumn,MoneyColumn,BadgeColumn,DateColumn,TextInput,MoneyInput,ViewAction,EditAction,DeleteAction,Icon,Color,SortDirection,make,label,mono,searchable,sortable,option,action,default_sort,columns,section,field,required"
fn relations() -> Vec<RelationManager<Self::Model, Self::User>> {
    vec![
        RelationManager::has_many::<OrderResource>("orders", Order::customer_id)
            .title("Đơn hàng của khách")
            .icon(Icon::Clipboard)
            .table(|t| {
                t.column(TextColumn::make(Order::code).label("Mã đơn").mono().searchable().sortable())
                    .column(MoneyColumn::make(Order::total).label("Tổng").sortable())
                    .column(
                        BadgeColumn::make(Order::status)
                            .label("Trạng thái")
                            .option("new", "Chờ xử lý", Color::Warning)
                            .option("paid", "Đã thanh toán", Color::Success)
                            .option("cancel", "Đã huỷ", Color::Danger),
                    )
                    .column(DateColumn::make(Order::placed_at).label("Đặt lúc").sortable())
                    .action(ViewAction)
                    .action(EditAction)
                    .action(DeleteAction)
                    .default_sort(Order::placed_at, SortDirection::Desc)
            })
            .form(|f| {
                // Không đưa cột khoá ngoại Order::customer_id vào form: máy chủ tự gắn vào cha.
                f.columns(2).section(
                    Section::make("Thông tin đơn hàng")
                        .field(TextInput::make(Order::code).label("Mã đơn").required().mono())
                        .field(MoneyInput::make(Order::total).label("Tổng").required()),
                )
            })
            .into(),
    ]
}
```

Với quan hệ nhiều-nhiều (`belongs_to_many`), truyền phương thức quan hệ trên model cha cùng cột tiêu đề để hộp thoại gắn tìm kiếm:

```rust check="RelationManager,belongs_to_many,title,allow_on_view"
fn relations() -> Vec<RelationManager<Self::Model, Self::User>> {
    vec![
        RelationManager::belongs_to_many::<TagResource, _>("tags", Product::tags, Tag::name)
            .title("Nhãn sản phẩm")
            .allow_on_view()
            .into(),
    ]
}
```

| Tuỳ chọn | Mặc định | Công dụng |
| --- | --- | --- |
| `.title(..)` | `ChildResource::plural_label()` | Tiêu đề hiển thị trên thẻ `Card` hoặc nhãn tab |
| `.icon(..)` | `ChildResource::ICON` | Biểu tượng hai lớp ở khối khi chưa có dòng nào |
| `.table(\|t\| ..)` | `ChildResource::table(..)` | Tuỳ biến cột, bộ lọc, thao tác dòng, `.reorderable(..)` / `.before_reorder(..)` và sắp xếp mặc định |
| `.form(\|f\| ..)` | Không có (`None`) | Biểu mẫu hộp thoại tạo/sửa nhanh cho `has_many` (hỗ trợ `Repeater`, `visible_when` và `disabled_when`) |
| `.allow_on_view()` | `false` (chỉ đọc) | Cho phép giữ các nút ghi (`create`, `attach`, `detach`) trên trang Xem chi tiết |
| `.hidden_on_edit()` | `false` | Ẩn quan hệ này khỏi `Page.relations` trên trang Chỉnh sửa để chỉ hiện ở trang Xem chi tiết (đòi hỏi có `Resource::infolist`) |
| `.empty_action(label, fn)` | Không có (`None`) | Gắn nút liên kết `<a href>` theo bản ghi cha ở trạng thái trống của bảng quan hệ (đè lên `Table::empty_action` tĩnh; đòi `.empty_state(..)`) |

## Quan hệ chỉ hiện ở trang xem (`hidden_on_edit`) {#hidden-on-edit}

Gọi `.hidden_on_edit()` trên builder `has_many` hoặc `belongs_to_many` khi danh sách bản ghi liên quan chỉ nên xuất hiện ở trang **Xem chi tiết** thay vì làm dài biểu mẫu **Chỉnh sửa**. Kết hợp cùng `.allow_on_view()` nếu vẫn muốn cho tạo, gắn hoặc gỡ bản ghi con ngay trên trang xem, như quan hệ đơn hàng của khách trong ứng dụng mẫu Shop:

{{snippet:customer-orders-view-only}}

- Trên trang sửa (`GET {path}/_schema?page={resource}/{key}/edit`), các quan hệ có `.hidden_on_edit()` bị loại khỏi `Page.relations` (và bỏ luôn khoá `relations` khi không còn quan hệ nào).
- Trên trang xem (`GET {path}/_schema?page={resource}/{key}`), quan hệ hiển thị bình thường; mọi endpoint `_relations/**` giữ nguyên.
- `Panel::check` dừng ứng dụng lúc khởi động nếu resource cha không khai báo `infolist` (vì khi đó quan hệ sẽ không xuất hiện ở đâu).

## Danh sách gọn, thẻ và bản ghi cùng nhóm {#o-trang-xem}

Ở trang xem, bảng con có thể nằm cùng các thẻ của bản ghi (chỉ bản Rust, từ `0.4.2`):

```rust check="RelationManager,siblings,has_many,title,compact_aside,compact"
fn relations() -> Vec<RelationManager<Self::Model, Self::User>> {
    vec![
        RelationManager::siblings::<OrderResource>("same-customer", Order::customer_id, Order::customer_id)
            .title("Đơn khác của khách")
            .compact_aside()
            .into(),
        RelationManager::has_many::<PaymentResource>("payments", Payment::order_id).compact().into(),
        RelationManager::has_many::<ItemResource>("items", Item::order_id).into(),
        RelationManager::has_many::<EventResource>("events", Event::order_id).into(),
    ]
}
```

- **`.compact()`** vẽ danh sách gọn dưới cột chính, **`.compact_aside()`** vẽ ở cột phụ hẹp: ô icon, tên, dòng hai gồm các cột còn lại, cột nhãn ở cuối, và số đếm cạnh tiêu đề. Hiện 10 bản ghi đầu, bấm để xem thêm. Danh sách chỉ xem nên không dùng chung với `.allow_on_view()`; trang sửa vẫn vẽ bảng.
- **`Infolist::relation_tabs()`** biến từ hai bảng con trở lên thành thẻ của trang. Thẻ đầu, "Tổng quan", giữ dải dữ kiện, các khối của bản ghi và các danh sách gọn. Chỉ một bảng có `.preview(..)` hoặc một [component của ứng dụng](#component-rieng) cũng đủ để có hàng thẻ. Không khai thì các bảng nằm dưới bản ghi như cũ.
- **Số trên thẻ** có ngay sau khi trang hiện: một lượt gọi đếm mọi bảng con, theo `query(user)` của từng resource và bộ lọc mặc định của bảng. Bảng con mà người dùng không được xem thì không có thẻ lẫn số.
- **`.preview(3)`** giữ bảng con là thẻ, đồng thời đưa 3 dòng đầu (1 tới 10) vào cột chính của thẻ "Tổng quan", kèm tổng số và nút "Xem tất cả" mở thẻ. Hai nơi dùng chung một lượt tải. Cần `relation_tabs()` và không đi cùng `.compact()`; `Panel::check` báo khi khai sai.
- **`RelationManager::siblings::<ChildResource>(name, parent_column, child_column)`** liệt kê các bản ghi có `child_column` bằng giá trị `parent_column` của bản ghi đang mở; đó là cột bất kỳ của bản ghi cha, không chỉ khoá chính. Bản ghi đang mở bị bỏ ra, cột trống thì không có bản ghi cùng nhóm, và danh sách chỉ xem: thao tác sửa, xoá bị bỏ, gọi ghi thì nhận `404`. `ChildResource::can_view_any` và `query(user)` vẫn áp như thường.

### Thẻ vẽ bằng component React của ứng dụng {#component-rieng}

`RelationManager::app` đặt một component React của ứng dụng vào giữa các bảng con, theo đúng thứ tự trong `relations()`:

```rust check="RelationManager,app,title,icon,visible"
fn relations() -> Vec<RelationManager<Self::Model, Self::User>> {
    vec![
        RelationManager::has_many::<ItemResource>("items", Item::order_id).into(),
        RelationManager::app("history", "orders.history", |order: &Order, _user: &User| json!({ "order": order.id }))
            .title("Lịch sử")
            .icon(Icon::Clock)
            .visible(|_order, user| user.can_see_history())
            .into(),
    ]
}
```

- Có `Infolist::relation_tabs()` thì nó là một thẻ; không có thì nó là một khối có tiêu đề nằm dưới bản ghi. Trang sửa không vẽ.
- Tên component và props theo luật của [`AppEntry`](/vi/docs/rust/0.x/infolists#app-entry). Hàm chỉ chạy với bản ghi người dùng được xem.
- **`.visible(|record, user| ..)`** quyết định ai thấy. Người khác không có thẻ và không nhận props.
- Mã của component chỉ tải khi mở thẻ lần đầu. Sau đó component vẫn còn khi chuyển sang thẻ khác, nên chữ đang gõ không mất.
- Trong thẻ, component chiếm cả bề rộng và tự vẽ khối của mình. Muốn có số trên thẻ thì gọi `setCount` nhận từ props, ví dụ `setCount?.(items.length)`.

## Kéo thả sắp xếp bản ghi con `has_many` {#sap-xep}

Bật kéo thả sắp xếp ngay trong bảng quan hệ `has_many` bằng `.reorderable(Child::position)` (và tuỳ chọn `.before_reorder(..)`) bên trong `.table(|t| ...)`. Ứng dụng mẫu Shop cho phép đổi thứ tự sản phẩm theo từng danh mục và chặn kéo sản phẩm đang ẩn lên trước sản phẩm đang hiện:

{{snippet:category-products-reorder}}

Kéo thả chỉ áp dụng cho quan hệ `has_many` (quan hệ `belongs_to_many` không phát `reorderable` trong `_schema` và trả `404` ở `_reorder`). `POST _relations/{res}/{key}/{rel}/_reorder` kiểm `can_update` của cha và `can_update` trên toàn bộ bản ghi con đang sống thuộc cha (`1..=200` khoá) trước khi chạy `before_reorder` và ghi vị trí `1..=n` trong một transaction.

## Kiểm tra lúc khởi động (`Panel::check`) {#kiem-tra-khoi-dong}

`Panel::check` xác minh mọi khai báo quan hệ trước khi ứng dụng nhận yêu cầu:

1. **Tài nguyên con phải đăng ký trong cùng `Panel`:** thiếu `.resource::<ChildResource>()` sẽ dừng ứng dụng kèm hướng dẫn đăng ký để `query(user)` và policy của con luôn canh giữ dữ liệu.
2. **Tên quan hệ là slug duy nhất trên tài nguyên cha:** chỉ gồm chữ thường, chữ số và `-`; trùng tên trên cùng tài nguyên cha bị từ chối lúc boot.
3. **Form `has_many` không được chứa cột khoá ngoại của cha:** đưa `Order::customer_id` vào `.form(..)` sẽ bị `Panel::check` chặn ngay vì máy chủ tự ràng buộc khoá ngoại theo bản ghi cha, tránh bị ghi đè sang bản ghi cha khác.
4. **`.hidden_on_edit()` bắt buộc có trang Xem:** khai `.hidden_on_edit()` trên tài nguyên cha không có `infolist` sẽ dừng lúc boot kèm hướng dẫn khai `fn infolist` hoặc bỏ `.hidden_on_edit()`.
5. **Điều kiện của nút trạng thái trống:** `.empty_action(label, ..)` (trên builder quan hệ hoặc trong `.table(|t| t.empty_action(..))`) đòi hỏi bảng quan hệ có `.empty_state(..)` và nhãn dài 1–60 ký tự (kèm luật URL tương đối an toàn nếu dùng bản cố định).

## Hợp đồng HTTP và phân quyền cha trước, con sau {#hop-dong-http}

Mọi endpoint dưới `{path}/_relations/{resource}/{key}/{relation}/...` đều kiểm **cha trước, con sau**: kiểm `ParentResource::can_view_any`, nạp bản ghi cha qua `ParentResource::query(user)` (`404` nếu ngoài phạm vi), kiểm `ParentResource::can_view(parent)`, sau đó kiểm `ChildResource::can_view_any` và luôn giao tập dữ liệu với `ChildResource::query(user)`:

| Endpoint | Quyền bổ sung | Phản hồi |
| --- | --- | --- |
| `GET _relations/{res}/{key}/{rel}/_rows` | Cha `can_view` + con `can_view_any` | `200 Rows` (tìm kiếm, sắp xếp, phân trang `10/25/50`) |
| `POST _relations/{res}/{key}/{rel}/_records` | Cha `can_update` + con `can_create` (`has_many`) | `201 Saved` |
| `PATCH _relations/{res}/{key}/{rel}/_records/{child_key}` | Cha `can_update` + con thuộc cha + con `can_update` | `200 Saved` |
| `DELETE _relations/{res}/{key}/{rel}/_records/{child_key}` | Cha `can_update` + con thuộc cha + con `can_delete` | `204` |
| `POST _relations/{res}/{key}/{rel}/_reorder` | Cha `can_update` + con `can_update` trên mọi con đang sống (`has_many`, 1–200 khoá) | `204` |
| `GET _relations/{res}/{key}/{rel}/_attach-options?q=` | Cha `can_update` + con `can_view_any` (`belongs_to_many`) | `200 Options` (loại sẵn dòng đã gắn) |
| `POST _relations/{res}/{key}/{rel}/_attach` | Cha `can_update` + con nằm trong `Child::query(user)` | `200 ActionResult` |
| `POST _relations/{res}/{key}/{rel}/_detach` | Cha `can_update` (`belongs_to_many`, 1–100 khoá) | `200 ActionResult` |

> [!NOTE]
> Trên trang **Xem chi tiết** (`view`), máy chủ ép chỉ đọc (`can.create = can.attach = can.detach = false`) trừ khi khai báo `.allow_on_view()`. Trên trang **Tạo mới** (`create`), khối quản lý bản ghi liên quan không bao giờ được hiển thị vì bản ghi cha chưa có khoá chính.

## Cô lập giao diện với biểu mẫu cha {#co-lap-giao-dien}

- **Một quan hệ** vẽ trực tiếp một thẻ `Card` có tiêu đề và nút góc phải (**Tạo `<con>`** cho `has_many`, **Thêm `<con>`** cho `belongs_to_many`). **Từ hai quan hệ trở lên** nhóm bằng thanh `PageTabs` kèm viên đếm tổng số dòng sau khi tải.
- Khối `<RelationManagersSection>` luôn đặt **ngoài** thẻ `</form>` của trang cha; hộp thoại tạo/sửa/thêm dùng `Dialog` (`closeOnBackdrop={false}`) và chặn lan sự kiện `submit`. Khi bạn đang gõ dở ở form cha rồi tạo hoặc sửa một dòng con bên dưới, toàn bộ dữ liệu chưa lưu ở form cha vẫn được giữ nguyên.

:::cards
- resources/create-and-edit-pages | Trang tạo và sửa | Quản lý biểu mẫu sửa cha và giữ dữ liệu nháp an toàn.
- resources/view-page | Trang xem chi tiết | Xem hồ sơ chỉ đọc kết hợp danh sách bản ghi liên quan bên dưới.
- resources/scoping | Giới hạn phạm vi dòng | Cách `query(user)` của cha và con giao nhau ở mọi truy vấn.
:::
