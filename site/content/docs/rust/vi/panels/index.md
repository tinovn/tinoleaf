---
title: Panel
navTitle: Tổng quan
sectionTitle: Panel
description: Cấu hình đường dẫn URL, tên thương hiệu, màu thương hiệu, logo cùng nguồn, ngôn ngữ, múi giờ, nhóm menu, resource và widget cho Panel Rust.
order: 80
---

Một `Panel<U>` định nghĩa một khu quản trị hoàn chỉnh gắn tại một tiền tố đường dẫn (như `/admin`) cho kiểu người dùng `U` của ứng dụng. Đăng ký panel qua `TinoleafServiceProvider::<React>::new().panel(crate::admin::panel)`.

{{snippet:panel}}

## Tất cả tuỳ chọn trên `Panel` {#tuy-chon-panel}

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `Panel::make(id)` | — | Khởi tạo panel với mã `id` tại `/{id}` (một ứng dụng có thể đăng ký nhiều panel cùng hoặc khác kiểu người dùng `U`) |
| `.path("/admin")` | `"/{id}"` | Tiền tố URL phục vụ trang khung HTML và toàn bộ endpoint JSON |
| `.asset_prefix("/rust")` | `""` | Tiền tố tuỳ chọn ghép vào URL `/vendor/tinoleaf/` trong khung HTML khi đứng sau reverse proxy |
| `.brand("Shop")` | `id` | Tên thương hiệu ở đầu thanh bên, trang đăng nhập và thẻ `<title>` trình duyệt |
| `.logo_url("/logo.svg")` | Không (lá Tinoleaf) | Đường dẫn ảnh logo riêng (cùng nguồn); thay lá Tinoleaf ở thanh bên, đầu thẻ đăng nhập và khối minh hoạ trang đăng nhập (trừ khi bật `.login_scene()` hoặc `.login_hero(..)`) |
| `.login_scene()` | Tắt | Giữ hình lá 3D (theo `chrome_color` nếu có) cùng chữ mặc định ở khối minh hoạ trang đăng nhập kể cả khi đã đặt `.logo_url(..)`; logo vẫn hiện ở đầu trang |
| `.login_hero(LoginHero::new(..))` | Không | Thay hình lá 3D và logo ở khối minh hoạ trang đăng nhập bằng ảnh cùng nguồn kèm nhãn, tiêu đề và mô tả tuỳ chọn (loại trừ với `.login_scene()`) |
| `.login_footer(None)` | Câu của Tinoleaf | Dòng chữ ở chân các trang đăng nhập, tối đa 200 ký tự; `None` thì không có dòng nào |
| `.empty_entry_text("Chưa có")` | `—` | Chữ hiện ở mục không có giá trị trên trang chi tiết, dài 1–40 ký tự (từ `0.4.2`). Chữ giữ chỗ của riêng `TextEntry` vẫn thắng. Ô trống trong bảng vẫn để trống |
| `.compact_topbar()` | Tắt | Chế độ thanh trên gọn: đưa nút đổi sáng/tối, chọn ngôn ngữ và `environment_label` (nếu có) từ thanh trên vào menu tài khoản ở mọi độ rộng |
| `.flush_tabs()` | Tắt | Mọi nhóm [trang dạng thẻ](#tabs) dùng cùng một thanh sát mép, ở trang danh sách cũng như trang tuỳ biến (từ `0.4.3`) |
| `.context_picker(ContextPicker::new(..))` | Không | Gắn bộ chọn ngữ cảnh làm việc (`TopbarPicker`) ở bên trái thanh trên, nối với điểm cuối `GET`/`PUT` cùng nguồn của ứng dụng |
| `.brand_color("#1a40a0")` | Không (xanh Tino) | Màu thương hiệu dạng `#rrggbb` cho nút chính, mục menu đang chọn và chữ thương hiệu, tự tính đạt tương phản WCAG AA trên nền sáng và tối |
| `.chrome_color("#0f2a6e")` | Không (mặc định của khu) | Màu nền khung dạng `#rrggbb` cho thanh bên, thanh trên và khối minh hoạ trang đăng nhập; độc lập với `brand_color`, toàn bộ token khung tự suy ra đạt tương phản ≥ 4,5:1 ở sáng và tối |
| `.locale(Locale::Vi)` | `Locale::Vi` | Ngôn ngữ mặc định cho giao diện và thông báo máy chủ (`Locale::Vi` hoặc `Locale::En`) |
| `.single_locale()` | Tắt | Panel chỉ dùng ngôn ngữ của `.locale(..)`: không có nút đổi ngôn ngữ ở trang đăng nhập và trên thanh trên |
| `.timezone("...")` | `"Asia/Ho_Chi_Minh"` | Múi giờ IANA hiển thị ngày giờ và truyền vào `WidgetContext.timezone` |
| `.access(fn)` | Bắt buộc | Hàm `fn(&U) -> bool` quyết định ai được phép vào panel (`view_panel`) |
| `.login_guard(fn)` | Không (`true`) | Hàm `fn(&U) -> bool` kiểm trạng thái tài khoản (xác minh email, không bị khoá) lúc đăng nhập và trên mọi request |
| `.home(fn)` | Trang tổng quan | Trang [mỗi người bắt đầu](#home) (chỉ bản Rust, từ `0.4`) |
| `.sign_in(provider)` | Mật khẩu trong cơ sở dữ liệu | Kiểm đăng nhập bằng [dịch vụ khác](/vi/docs/rust/0.x/access/sign-in-and-sessions#sign-in-provider) (chỉ bản Rust, từ `0.4`) |
| `.login_ip_limit(n)` | `20` | Số lần thử đăng nhập theo địa chỉ trong 15 phút, cho cả bước mật khẩu và bước nhập mã |
| `.content_sources(ContentSources::new()..)` | Chỉ cùng nguồn | [Thêm nguồn](/vi/docs/rust/0.x/access/security-headers-and-csrf#content-sources) vào Content Security Policy của panel |
| `.navigation_group("...")` | Không nhóm | Mở một nhóm tiêu đề trên thanh bên; các `.resource::<R>()` phía sau nằm trong nhóm này (và đóng nhóm menu `cluster` nếu đang mở) |
| `.cluster(slug, label, icon)` | — | Mở một nhóm menu (`cluster`) đứng riêng trong một `NavGroup` không tiêu đề; gom các `.resource::<R>()` phía sau vào menu con cho tới `.navigation_group(..)` hoặc `.cluster(..)` kế tiếp |
| `.cluster_section("...")` | Phần không tiêu đề | Mở một phần có tiêu đề bên trong nhóm menu đang mở; resource khai báo trước phần đầu tiên nằm trong một phần không tiêu đề |
| `.tabs(slug, label, icon)` / `.end_tabs()` | — | Một mục nằm trong nhóm menu đang mở, các trang của nó là thẻ ngang phía trên nội dung (chỉ bản Rust, từ `0.4`) |
| `.resource::<R>()` | — | Đăng ký một `Resource<User = U>` theo thứ tự xuất hiện trên menu |
| `.custom_page(..)` | — | Đăng ký một `CustomPage<U>` (`kind = "custom"`) ở gốc panel, trong `navigation_group` hoặc trong `cluster` |
| `.widget(..)` | — | Thêm `StatsWidget<U>`, `ChartWidget<U>` hoặc `TableWidget<R>` lên trang tổng quan |
| `.global_search_placeholder("...")` | Mặc định theo ngôn ngữ | Chữ gợi ý hiển thị trong ô tìm kiếm toàn panel (`⌘K`) trên `Topbar` |

## Màu thương hiệu, màu khung và logo {#mau-thuong-hieu-va-logo}

Mỗi panel có thể mang màu thương hiệu, màu khung và ảnh logo riêng mà không cần chỉnh CSS hay dựng lại gói giao diện. Panel Bếp & Kho của ứng dụng mẫu Shop kết hợp cả `.brand_color(..)` lẫn `.chrome_color(..)`:

{{snippet:warehouse-chrome-color}}

```rust check="Panel,make,brand,brand_color,chrome_color,logo_url,login_scene,access"
Panel::make("warehouse")
    .brand("Bếp & Kho")
    .brand_color("#0f766e")
    .chrome_color("#134e4a")
    .logo_url("/images/warehouse-logo.svg")
    .login_scene()
    .access(WarehousePolicy::view_panel)
```

- **Màu thương hiệu (`.brand_color("#rrggbb")`):** `Panel::check` kiểm tra định dạng `#` kèm 6 chữ số thập lục phân ngay lúc khởi động. Khi không đặt, panel giữ nguyên bảng màu xanh Tino mặc định. Khi đặt màu, bộ hiển thị áp biến CSS trực tiếp qua CSSOM trên phần tử gốc (tương thích CSP, không chèn thẻ `<style>`) và bảo đảm chuẩn tương phản **WCAG 2.1 AA (≥ 4,5:1)** ở cả giao diện sáng lẫn tối:
  - Nền nút chính và mục menu đang chọn (`--color-brand-fill`, `--color-nav-cur-bg`) luôn đi với chữ trắng (`--color-on-brand`); nếu màu gốc chưa đạt 4,5:1 với chữ trắng, bộ hiển thị tự làm tối tới khi đạt, còn màu đã đạt thì giữ nguyên; `--color-brand-fill-hover` luôn tối hơn nền nghỉ.
  - Chữ và biểu tượng màu thương hiệu (`--color-brand-ink`) tự chỉnh để đạt ≥ 4,5:1 trên nền sáng (`#ffffff`) và tự làm sáng để đạt ≥ 4,5:1 trên nền tối (`#111815`), tự tính lại khi người dùng chuyển sáng/tối.
  - `--color-brand` giữ đúng màu gốc cho các chi tiết không chứa chữ (chấm trạng thái, thanh tiến độ); `--color-brand-50/100/200` pha loãng từ màu gốc theo nền sáng/tối.
- **Màu khung (`.chrome_color("#rrggbb")`):** độc lập hoàn toàn với `brand_color` — `brand_color` vẫn tô nút chính và chữ thương hiệu bên trong nội dung, còn `chrome_color` tô nền **thanh bên, thanh trên và khối minh hoạ trang đăng nhập** (gồm cả sắc hình lá khi chưa đặt `logo_url` hoặc khi bật `login_scene`) cho cả khu khách lẫn khu nhân viên. Không đặt thì khung giữ nguyên token mặc định của khu. Khi đặt, `Panel::check` kiểm tra định dạng `#` kèm 6 chữ số hex, máy chủ phát `panel.brand.chrome_color` trong cả `Boot` (khung HTML) lẫn `Page`, và renderer suy ra toàn bộ token khung (chữ chính/phụ/mờ, nền rê chuột, nền và viền mục đang chọn, ô đếm, đường kẻ, ô tìm kiếm, ảnh đại diện, viên tên panel, nhãn môi trường) qua CSSOM an toàn CSP đạt **≥ 4,5:1** ở cả sáng và tối (làm tối thêm ở chế độ tối).
- **Logo cùng nguồn (`.logo_url(..)`):** ảnh phải nằm cùng nguồn với ứng dụng (chính sách CSP `img-src 'self' data:`; đường dẫn ngoài nguồn hoặc khác giao thức HTTP/HTTPS sẽ bị bỏ qua). Khi hợp lệ, logo xuất hiện ở thanh bên, đầu trang đăng nhập và mặc định **thay cho hình lá 3D** ở khối minh hoạ (`AuthHero`) bên cạnh biểu mẫu đăng nhập (logo đặt giữa vùng minh hoạ với cỡ vừa phải, giữ nguyên tiêu đề và mô tả). Không đặt `logo_url` thì trang đăng nhập giữ nguyên hình lá mặc định.
- **Giữ hình lá 3D khi có logo (`.login_scene()`):** phát `panel.brand.login_scene: true` trong cả `Boot` và `Page` (vắng khi không gọi). Khối minh hoạ bên phải trang đăng nhập giữ nguyên hình lá 3D (theo `chrome_color` nếu có) cùng nhãn, tiêu đề và đoạn chữ mặc định kể cả khi panel đặt `.logo_url(..)` cùng nguồn, trong khi logo vẫn hiện ở đầu trang đăng nhập và thanh bên. Bật `.login_scene()` mà không đặt `logo_url` cho kết quả như mặc định.
- **Cảnh đăng nhập riêng (`.login_hero(LoginHero::new("/anh/dang-nhap.svg").label(..).title(..).text(..))`):** phát `panel.brand.login_hero` trong cả `Boot` và `Page` (không được gọi cùng `.login_scene()`). Khối minh hoạ bên phải trang đăng nhập vẽ `<img src={image_url} alt="" aria-hidden="true">` phủ kín khung hình (giữ tỉ lệ, không méo, không tràn), thay cho cả hình lá 3D lẫn logo ở khối minh hoạ trong khi `logo_url` vẫn hiện ở đầu trang đăng nhập và thanh bên. Nhãn (`1..=40`), tiêu đề (`1..=120`) và đoạn mô tả (`1..=240`) là tuỳ chọn — thiếu trường nào sẽ dùng câu mặc định của trường đó; nếu ảnh lỗi tải thì vùng hình để trống theo màu khung mà không vỡ bố cục. Truyền `""` cho tiêu đề hoặc đoạn mô tả thì không hiện câu nào.

## Thanh trên gọn và chọn ngữ cảnh làm việc {#thanh-tren-va-ngu-canh}

```rust check="Panel,make,compact_topbar,login_hero,LoginHero,context_picker,ContextPicker,access"
Panel::make("admin")
    .compact_topbar()
    .login_hero(
        LoginHero::new("/anh/dang-nhap.svg")
            .label("Không gian điều hành")
            .title("Quản lý hoạt động theo từng đơn vị.")
            .text("Số liệu và bản ghi lọc theo đơn vị đang chọn trên thanh trên."),
    )
    .context_picker(ContextPicker::new("Đơn vị làm việc", "/quan-ly/_don-vi-lam-viec"))
    .access(AdminPolicy::view_panel)
```

- **Thanh trên gọn (`.compact_topbar()`):** phát `panel.compact_topbar: true` trong `Boot` và `Page`. Thanh trên không vẽ ô chuyển ngôn ngữ, nút tròn sáng/tối và chip môi trường ở mọi độ rộng mà gom cả ba vào menu tài khoản (`AccountMenu`), nhường chỗ cho bộ chọn ngữ cảnh và ô tìm kiếm; ngăn kéo thanh bên dưới `768 px` vẫn giữ `environment_label` như cũ.
- **Chọn ngữ cảnh làm việc (`.context_picker(ContextPicker::new(label, endpoint))`):** phát `panel.context_picker` (`label` dài `1..=40` ký tự, `endpoint` là đường dẫn tương đối gốc an toàn) để gắn `TopbarPicker` ở bên trái thanh trên (sau huy hiệu nhân viên và bộ đổi panel). Ứng dụng tự viết hai route tại `endpoint` (dùng sẵn kiểu `tinoleaf::ContextChoices` và `tinoleaf::ContextOption`):
  - `GET {endpoint}` trả `200 Json<ContextChoices>` gồm `value: Option<String>`, `all_label: Option<String>` (`1..=60` ký tự, bắt buộc khi `value` là `None`) và `options: Vec<ContextOption>` (tối đa `500` mục, mỗi mục `value` `1..=64`, `label` `1..=120`, `note` tuỳ chọn `1..=120`). Bộ chọn gọi `GET` một lần khi khung panel mở và chỉ hiển thị khi có từ `2` lựa chọn trở lên (kể cả `all_label`); nếu lỗi hoặc dữ liệu sai chuẩn, bộ chọn tự ẩn và ghi `console.warn` một lần.
  - `PUT {endpoint}` nhận `{ "value": string | null }` (có kiểm `_me` và `X-XSRF-TOKEN`), lưu lựa chọn vào phiên/cookie và trả `204` (hoặc `422 { message }` khi giá trị không hợp lệ). Khi nhận `204`, bộ hiển thị làm mới mọi truy vấn đang mở và quay về trang chủ panel nếu trang hiện tại trả `403` hoặc `404`; khi nhận `422` hoặc lỗi khác thì báo `toast` lỗi và giữ lựa chọn cũ.

## Nhóm menu (`cluster`) {#nhom-menu}

Khi khu quản trị có nhiều resource phụ (như cấu hình, phân loại, nhân sự), dùng `.cluster(slug, label, icon)` để gom chúng dưới **một mục duy nhất** trên thanh bên chính và hiển thị menu con khi mở các trang bên trong nhóm. Panel quản trị của Shop gom `Danh mục` và `Nhân viên` vào nhóm `Cài đặt`:

{{snippet:admin-cluster}}

- **Thứ tự gọi:** `.cluster(slug, label, icon)` đóng nhóm tiêu đề (`navigation_group`) đang mở và đặt mục nhóm trong một `NavGroup` không tiêu đề riêng đúng theo thứ tự khai báo. Mọi `.resource::<R>()` phía sau thuộc về nhóm này cho tới `.navigation_group(..)` hoặc `.cluster(..)` kế tiếp. Gọi `.cluster_section("...")` để chia menu con thành các phần có tiêu đề; resource đứng trước `.cluster_section(..)` đầu tiên nằm trong một phần không tiêu đề.
- **Hiển thị và số đếm:** thanh bên chính chỉ hiện một mục `NavItem` với `page` bằng `slug` của nhóm, biểu tượng `icon` và `badge` là tổng số đếm của các resource nhìn thấy trong nhóm (vắng khi không resource nào có số đếm; lỗi ở `navigation_badge` được ghi nhận qua `laravel::report` và bỏ qua như bình thường). Các resource thuộc nhóm không hiện riêng trên thanh bên chính, còn URL trực tiếp của từng resource (`{path}/{resource-slug}`) giữ nguyên không đổi. Trên mọi trang `list`, `create`, `edit` và `view` của resource thuộc nhóm, máy chủ gắn trường `Page.cluster` để bộ hiển thị vẽ menu con (cột trái ở `≥ 1025 px`, thanh chọn/tab gọn ở `≤ 1024 px`) và đường dẫn vụn bắt đầu từ trang gốc của nhóm.
- **Quyền xem và `HIDDEN_IN_NAVIGATION`:** mục nhóm chỉ xuất hiện trong `navigation` khi có ít nhất một resource trong nhóm không đặt `HIDDEN_IN_NAVIGATION = true` và người dùng thoả `can_view_any(user)`. Các mục con trong `Page.cluster` lọc theo cùng điều kiện và phần không còn mục nào sẽ bị bỏ. Nếu một resource trong nhóm đặt `HIDDEN_IN_NAVIGATION = true`, trang của nó vẫn có `Page.cluster` (khi nhóm còn ít nhất một mục nhìn thấy khác), nhưng bản thân nó không hiện trong menu con và không gọi `navigation_badge`.
- **Trang gốc của nhóm:** yêu cầu `GET {path}/_schema?page=<slug nhóm>` đi qua cùng cổng truy cập panel (`401`/`403`) và trả `Page` có `page.kind = "cluster"`, `page.title` bằng nhãn nhóm, `page.can` toàn `false` cùng `navigation` và `cluster` để bộ hiển thị chuyển ngay tới mục đầu tiên; khi người dùng không xem được mục nào trong nhóm, máy chủ trả `404`. Đường dẫn vỏ HTML `GET {path}/<slug nhóm>` trả `200` vỏ SPA như mọi trang khác của panel.
- **Kiểm tra lúc khởi động (`Panel::check`):** ứng dụng dừng khởi động kèm hướng dẫn sửa nếu `slug` nhóm sai chuẩn `Slug` (`a-z`, `0-9`, `-`, 1–64 ký tự, không mở đầu bằng `-`), trùng `profile`/`login`/`logout` hoặc bắt đầu bằng `_`, trùng slug của resource hay nhóm khác, nhóm không có resource nào, gọi `.cluster_section(..)` ngoài phạm vi nhóm, hoặc nhãn nhóm / nhãn phần rỗng.

## Các trang dạng thẻ (`tabs`) {#tabs}

`.tabs(slug, label, icon)` cho nhiều trang chung một mục menu và hiện chúng thành hàng thẻ phía trên nội dung (chỉ bản Rust, từ `0.4`):

```rust check="Panel,navigation_group,resource,tabs,end_tabs"
Panel::make("admin")
    .navigation_group("Bán hàng")
    .resource::<OrderResource>()
    .tabs("customers", "Khách hàng", Icon::Users)
    .resource::<CustomerResource>()
    .resource::<CompanyResource>()
    .end_tabs()
    .resource::<QuoteResource>()
```

- **Vị trí trên menu:** khác với `cluster`, mục nằm trong `navigation_group` đang mở, đúng thứ tự khai báo. Đứng sau `.cluster(..)` thì mục nằm trong một nhóm riêng không tiêu đề.
- **Trang nào thành thẻ:** mọi resource và trang tuỳ biến thêm vào cho tới `.end_tabs()`, hoặc tới `.tabs(..)`, `.navigation_group(..)`, `.cluster(..)` kế tiếp.
- **Quyền:** mục mở thẻ đầu tiên người dùng được xem, và ẩn khi không còn thẻ nào.
- **Số đếm:** mỗi thẻ hiện số của nó, mục menu hiện tổng.
- **Trang chiếm hết màn (`.full()`):** hàng thẻ thành thanh công cụ liền khối của trang, và component của bạn đặt được nút vào cuối hàng bằng [`TabRowActions`](/vi/docs/rust/0.x/panels/custom-pages#app-blocks).
- **Một kiểu cho cả nhóm (`Panel::flush_tabs()`, từ `0.4.3`):** mặc định hàng thẻ chỉ là thanh công cụ ở trang chiếm hết màn, còn ở trang khác là thẻ trắng nổi. Bật `.flush_tabs()` thì mọi trang đó dùng cùng một thanh, kể cả danh sách: thanh đứng yên khi trang cuộn và khi trang kế đang tải. Trang xem và sửa một bản ghi không có hàng thẻ này trong cả hai trường hợp.
- **Địa chỉ:** mỗi trang giữ URL riêng. `slug` của mục theo cùng các kiểm tra lúc khởi động như `cluster`.

## Trang chủ theo người dùng (`home`) {#home}

Mặc định ai cũng bắt đầu ở trang tổng quan. `.home(fn)` chọn trang riêng cho từng người, bằng slug của một resource hoặc trang tuỳ biến (chỉ bản Rust, từ `0.4`):

```rust check="Panel,home"
Panel::make("admin")
    .access(AdminPolicy::view_panel)
    .home(|user: &User| if user.role == "support" { "inbox" } else { "orders" })
```

- Menu không còn mục "Tổng quan", mở địa chỉ của panel là tới trang đã chọn.
- Ai không vào được trang đó thì bắt đầu ở mục đầu tiên trên menu của họ. Slug không tồn tại cũng tính như vậy.
- `.home(..)` thay cho trang tổng quan, nên ứng dụng dừng lúc khởi động nếu panel còn khai `.widget(..)`.

## Thông báo kiểm dữ liệu {#thong-bao-kiem-du-lieu}

Khi panel đặt `.locale(Locale::Vi)` (mặc định), Tinoleaf tự dịch các câu lỗi kiểm dữ liệu mặc định tiếng Anh của `laravel-rust` sang tiếng Việt trên mọi phản hồi `422` của các đường dữ liệu panel (`_records`, `_action` và các endpoint dữ liệu khác), đồng thời thay tên trường bằng nhãn đã khai báo trên form hoặc hộp thoại thao tác (khoá lồng nhau như `items.0.name` dùng nhãn của trường gốc `items`).

- Đặt `.locale(Locale::En)` thì câu mặc định tiếng Anh của framework được giữ nguyên.
- Câu thông báo riêng gắn bằng `.message("...")` trên quy tắc và các thông báo do Tinoleaf tự viết luôn giữ nguyên.
- Các đường đăng nhập và đăng xuất (`_login`, `_logout`) dùng bộ thông báo riêng, không đi qua lớp dịch này.

:::cards
- panels/appearance | Giao diện panel | Đặt bộ màu, phông chữ, kiểu bo góc mặc định và bật ngăn Giao diện cho người dùng tự chỉnh.
- panels/custom-pages | Trang tuỳ biến | Ghép dải widget, bảng gắn Resource và biểu mẫu độc lập trên một trang `CustomPage<U>`.
- panels/multiple-panels | Nhiều panel trong một ứng dụng | Đăng ký nhiều panel, phân quyền `access` theo vai trò, bộ chuyển panel và cờ `--panel`.
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo cột tìm toàn cục trên Resource và tuỳ chỉnh chữ gợi ý trên `Topbar`.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem toàn bộ quy tắc mà `Panel::check` rà soát trước khi mở cổng nhận request.
- production | Triển khai production | Chạy panel dưới đường dẫn con với `asset_prefix`, `SESSION_PATH` và nginx.
:::
