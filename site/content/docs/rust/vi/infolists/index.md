---
title: Infolist
navTitle: Tổng quan
sectionTitle: Infolist
description: Khai báo bố cục xem chi tiết chỉ đọc bằng Infolist, InfolistSection, cột phụ aside và tám loại Entry có kiểm kiểu trong Rust.
order: 55
---

`Resource::infolist` dựng một `Infolist<Self::Model>` mô tả các thẻ thông tin và mục hiển thị chỉ đọc trên trang xem bản ghi `{path}/{slug}/{key}`. Tương tự `Table` và `Form`, mọi mục đều gắn trực tiếp với cột có kiểm kiểu của model nên sai tên cột hoặc sai kiểu dữ liệu bị chặn ngay khi chạy `cargo build`.

{{snippet:order-infolist}}

## Thư viện component Infolist {#thu-vien-component}

:::gallery infolists

## Các phương thức trên `Infolist` {#phuong-thuc-infolist}

| Phương thức | Công dụng |
| --- | --- |
| `Infolist::new()` | Khởi tạo infolist trống một cột |
| `.columns(u8)` | Số cột mục mặc định trong mỗi section chính (`1`, `2` hoặc `3`; mặc định `1`) |
| `.section(InfolistSection)` | Thêm một thẻ nhóm mục (`InfolistSection::make("...")` hoặc `InfolistSection::untitled()`) |
| `.entry(..)` | Thêm nhanh mục vào cuối section không tiêu đề gần nhất (hoặc tạo section không tiêu đề mới) |
| `.is_empty()` | Trả về `true` khi infolist chưa khai báo mục nào |

## Tổ chức thẻ với `InfolistSection` {#infolist-section}

`InfolistSection` gom các mục thành từng thẻ sạch theo mẫu trang chi tiết:

- **Cột chính và cột phụ `.aside()`:** khi có cả section chính và ít nhất một section `.aside()`, giao diện tự chia hai cột chính/phụ (trên màn hình hẹp tự xếp dọc gọn gàng).
- **Danh sách cặp nhãn/giá trị hoặc lưới 2–3 cột:** section `1` cột (và mặc định của `.aside()`) vẽ từng dòng nhãn–giá trị có đường kẻ phân cách; section `2` hoặc `3` cột vẽ lưới nhiều cột và tôn trọng `.column_span_full()` trên từng mục.

```rust check="Infolist,InfolistSection,TextEntry,MoneyEntry,make,columns,section,description,aside,entry,label,mono,copyable,column_span_full"
Infolist::new()
    .columns(2)
    .section(
        InfolistSection::make("Thông tin đơn hàng")
            .description("Dữ liệu chỉ đọc của đơn hàng.")
            .entry(TextEntry::make(Order::code).label("Mã đơn").mono().copyable())
            .entry(TextEntry::make(Order::code).label("Ghi chú").column_span_full()),
    )
    .section(
        InfolistSection::make("Giá trị đơn")
            .aside()
            .entry(MoneyEntry::make(Order::total).label("Tổng tiền")),
    )
```

| Phương thức trên `InfolistSection` | Công dụng |
| --- | --- |
| `InfolistSection::make(title)` | Tạo section có tiêu đề thẻ |
| `InfolistSection::untitled()` | Tạo section không có tiêu đề |
| `.description(text)` | Dòng mô tả phụ nằm dưới tiêu đề thẻ |
| `.aside()` | Đưa thẻ sang cột phụ hẹp bên phải |
| `.columns(u8)` | Ghi đè số cột (`1`, `2` hoặc `3`) riêng cho section này |
| `.entry(..)` | Thêm một trong tám loại `Entry` (`TextEntry`, `NumberEntry`, `MoneyEntry`, `BadgeEntry`, `BooleanEntry`, `DateEntry`, `ImageEntry`, `JsonEntry`) theo thứ tự khai báo |

## Đầu trang và dải dữ kiện {#dau-trang}

Thứ người dùng tìm trước tiên nằm phía trên các thẻ (chỉ bản Rust, từ `0.4.2`):

```rust check="Infolist,BadgeEntry,Fact,MoneyEntry,NumberEntry,DateEntry,CellNote,Icon,Hue,Color,make,tile,badge,option,subtitle,facts,note,new,color,hide_empty,label,Success,Danger,Clipboard,Blue"
infolist
    .tile(|_: &Order, _| Some((Icon::Clipboard, Hue::Blue)))
    .badge(BadgeEntry::make(Order::status).option("done", "Hoàn tất", Color::Success))
    .subtitle(|order: &Order| Some(format!("Đơn {}", order.code)))
    .facts([
        Fact::make(MoneyEntry::make(Order::total).label("Giá trị")),
        Fact::make(NumberEntry::make(Order::items_count).label("Số món")),
        Fact::make(DateEntry::make(Order::due_on).label("Hẹn giao")).note(|order: &Order, today| {
            (order.due_on < today).then(|| CellNote::new("quá hạn").color(Color::Danger))
        }),
    ])
    .hide_empty()
```

| Phương thức | Công dụng |
| --- | --- |
| `.tile(fn)` | Ô icon trước tiêu đề. Mặc định: icon của resource |
| `.badge(BadgeEntry)` | Trạng thái ngay cạnh tiêu đề |
| `.subtitle(fn)` | Dòng phụ dưới tiêu đề; trả `None` thì không hiện |
| `.facts([..])` | Ba tới năm giá trị thành một dải dưới tiêu đề, mỗi giá trị có thể kèm `.note(..)` có màu. `today` là ngày hôm nay theo múi giờ của panel |
| `.hide_empty()` | Ẩn mục không có giá trị, và ẩn cả thẻ khi không còn mục nào. `false` và `0` vẫn là giá trị. Mặc định: hiện dấu gạch |
| `.relation_tabs()` | [Bảng con thành thẻ](/vi/docs/rust/0.x/resources/relation-managers#o-trang-xem) của trang |

Dữ kiện nhận mọi loại mục trừ ảnh, JSON và component React. Dữ kiện và trạng thái theo cùng luật với các mục khác về tên bản ghi liên quan và giá trị bị ẩn. Ngăn xem nhanh chỉ vẽ các thẻ.

## Khối nói về bản ghi khác {#ban-ghi-lien-quan}

Một khối hoặc một dữ kiện có thể đọc từ bản ghi khác, ví dụ khách của đơn hàng (chỉ bản Rust, từ `0.4.2`):

```rust check="Infolist,InfolistSection,TextEntry,MoneyEntry,DateEntry,NumberEntry,Fact,CellNote,Color,make,section,related,title,aside,lead,link,entry,label,display,color,facts,note,new,Danger"
infolist
    .section(
        InfolistSection::related(Order::customer_id, Customer::name)
            .title("Khách hàng")
            .aside()
            .lead(|customer: &Customer| Some(customer.email.clone()))
            .link("Mở hồ sơ", |customer: &Customer| Some(format!("/admin/customers/{}", customer.id)))
            .entry(
                TextEntry::make(Customer::phone)
                    .label("Điện thoại")
                    .display(|customer: &Customer| Some(mask_vn_phone(&customer.phone))),
            )
            .entry(
                MoneyEntry::make(Customer::debt)
                    .label("Còn nợ")
                    .color(|customer: &Customer, _| (customer.debt > 0).then_some(Color::Danger)),
            )
            .entry(DateEntry::make(Customer::since).label("Khách từ")),
    )
    .facts([
        Fact::make(MoneyEntry::make(Order::total).label("Giá trị")),
        Fact::make(NumberEntry::make(Order::items_count).label("Số món")),
        Fact::related(Order::customer_id, MoneyEntry::make(Customer::paid).label("Đã thanh toán"))
            .note(|customer: &Customer, _| Some(CellNote::new(format!("{} lần", customer.payments)))),
    ])
```

| Phương thức | Công dụng |
| --- | --- |
| `InfolistSection::related(khoá, tên)` | Khối nói về bản ghi có khoá nằm ở cột `khoá`. `tên` là cột hiện làm tên. Các mục trong khối nhận cột của model đó |
| `.title(chữ)` | Tiêu đề của khối |
| `.lead(fn)` | Mở đầu khối bằng chính bản ghi: chữ cái đầu, tên và dòng phụ này. Trả `None` thì không có dòng phụ |
| `.lead_related(khoá, cột)` | Như trên, nhưng dòng phụ lấy từ bản ghi mà bản ghi liên quan nối tới: `.lead_related(Person::company_id, Company::name)`. Không có dòng phụ khi bản ghi đó không có, người dùng không được xem, hoặc bảng của nó che cột này |
| `.link(chữ, fn)` | Liên kết ở cuối hàng tiêu đề, dùng được ở mọi khối. Là đường dẫn trong trang, theo [luật URL](/vi/docs/rust/0.x/infolists/text-entry#url); trả `None` thì không hiện |
| `Fact::related(khoá, mục)` | Dữ kiện về bản ghi đó. `.note(..)` cũng nhận bản ghi đó. Không có chữ phụ thì kết thúc bằng `.into()` |

- Model cần có resource trong panel. Bản ghi được đọc qua resource đó: `can_view_any`, `query(user)` ngoài thùng rác, rồi `can_view`.
- Khi không có bản ghi, hoặc người dùng không được xem, cả khối và dữ kiện đều không hiện. Hai trường hợp trả như nhau, nên không lộ là có bản ghi.
- Nhiều khối và dữ kiện nói về cùng một bản ghi thì chỉ nạp một lần.
- Dùng được mọi loại mục trừ ảnh. Liên kết trong khối, ví dụ `.relationship(Company::name)`, tính từ bản ghi liên quan.
- Dữ kiện là tổng có thể đọc từ khung nhìn của cơ sở dữ liệu: khai một model có khoá là khoá của bản ghi đang mở, và một resource chỉ xem.

## Component React của bạn (`AppEntry`) {#app-entry}

`AppEntry` vẽ một component React của ứng dụng trên trang xem chi tiết và trong ngăn xem nhanh (chỉ bản Rust, từ `0.4`). Mục này luôn chiếm cả hàng.

```rust check="Infolist,AppEntry,TextEntry,make,entry,new,label"
infolist
    .entry(TextEntry::make(Order::code).label("Mã đơn"))
    .entry(
        AppEntry::new("support.documents", |order: &Order, user: &User| {
            json!({ "order": order.id, "can_upload": OrderPolicy::update(user, order) })
        })
        .label("Chứng từ"),
    )
```

- Hàm nhận bản ghi và người dùng hiện tại, chỉ chạy với bản ghi người này được xem. Props đi tới trình duyệt, nên chỉ đưa thứ người này được xem.
- Tên component theo cùng luật với [trang tuỳ biến](/vi/docs/rust/0.x/panels/custom-pages#app-blocks). `.label(..)` không bắt buộc. Dùng `.name(..)` khi một component xuất hiện hai lần.
- Component đổi bản ghi xong thì gọi [`useRouter().refresh()`](/vi/docs/rust/0.x/panels/custom-pages#app-blocks) để các mục bên cạnh hiện giá trị mới.
- Ứng dụng dừng lúc khởi động khi tên viết sai, hai mục trùng tên, hoặc hàm nhận kiểu người dùng khác với kiểu của panel.

## Kiểm tra lúc khởi động (`Panel::check`) {#kiem-tra-khoi-dong}

Khi khởi chạy panel, `Panel::check` kiểm tra tự động các quy tắc sau cho infolist:

1. Mọi `TextEntry::relationship(..)`, `InfolistSection::related(..)` và `Fact::related(..)` phải trỏ tới một model đã đăng ký `Resource` trong cùng panel (nếu thiếu sẽ dừng boot với thông báo rõ tên resource và cột).
2. Resource có `ViewAction` trong `Table` bắt buộc khai báo ít nhất một mục trong `Resource::infolist`; ngược lại ứng dụng dừng boot kèm hướng dẫn bổ sung `fn infolist`.
3. `Infolist::facts` có ba tới năm mục, không gồm ảnh, JSON hay component React.
4. `.lead(..)` và `.lead_related(..)` chỉ có ở khối nói về bản ghi khác, và khối đó không chứa ảnh.
5. Cột đã dùng `.display(..)` thì chỉ một mục đó được hiện, và không đi cùng `.relationship(..)`.

:::cards
- resources/view-page | Trang xem chi tiết | Đường dẫn `{path}/{slug}/{key}`, `ViewAction`, endpoint `_infolist` và kiểm quyền `can_view`.
- infolists/text-entry | TextEntry | Mục văn bản hỗ trợ chữ đơn cách, nút sao chép, giữ chỗ và quan hệ `belongs_to`.
- infolists/badge-entry | BadgeEntry | Mục nhãn trạng thái ánh xạ giá trị sang năm màu ngữ nghĩa.
- infolists/image-entry | ImageEntry | Mục xem ảnh hoặc lưới ảnh cùng nguồn kèm hộp thoại phóng to.
- forms/json-input | JsonInput & JsonEntry | Nhập và xem dữ liệu JSON định dạng 2 dấu cách trên form và infolist.
- resources/authorization | Phân quyền resource | Phối hợp `can_view_any`, `can_view`, `can_update` và `can_delete`.
:::
