---
title: Panel
navTitle: Tổng quan
sectionTitle: Panel
description: Cấu hình đường dẫn URL, tên thương hiệu, màu thương hiệu, logo cùng nguồn, ngôn ngữ, múi giờ, nhóm menu, resource và widget cho Panel Go.
order: 80
---

Một `*tinoleaf.Panel[U]` định nghĩa một khu quản trị hoàn chỉnh gắn tại một tiền tố đường dẫn (như `/admin`) cho struct người dùng `U`. Dựng panel bằng `tinoleaf.NewPanel[U]` và đăng ký qua `tinoleaf.New(panel)` trong `laravel.Options.Packages`.

{{go-snippet:panel}}

## Tất cả phương thức trên `Panel` {#tuy-chon-panel}

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `NewPanel[U](id)` | — | Khởi tạo panel với mã `id` tại `/{id}` (một ứng dụng có thể đăng ký nhiều panel cùng hoặc khác struct người dùng `U`) |
| `.Path("/admin")` | `"/" + id` | Tiền tố URL phục vụ trang khung HTML và toàn bộ endpoint JSON |
| `.AssetPrefix("/go")` | `""` | Tiền tố tuỳ chọn ghép vào URL `/vendor/tinoleaf/` trong khung HTML khi đứng sau reverse proxy |
| `.Brand("Shop")` | `id` | Tên thương hiệu ở đầu thanh bên, trang đăng nhập và thẻ `<title>` trình duyệt |
| `.Logo("/logo.svg")` | `""` (lá Tinoleaf) | Đường dẫn ảnh logo riêng (cùng nguồn); thay lá Tinoleaf ở thanh bên, đầu thẻ đăng nhập và khối minh hoạ trang đăng nhập (trừ khi bật `.LoginScene()` hoặc `.LoginHero(..)`) |
| `.LoginScene()` | Tắt | Giữ hình lá 3D (theo `ChromeColor` nếu có) cùng chữ mặc định ở khối minh hoạ trang đăng nhập kể cả khi đã đặt `.Logo(..)`; logo vẫn hiện ở đầu trang |
| `.LoginHero(NewLoginHero(..))` | `nil` | Thay hình lá 3D và logo ở khối minh hoạ trang đăng nhập bằng ảnh cùng nguồn kèm nhãn, tiêu đề và mô tả tuỳ chọn (loại trừ với `.LoginScene()`) |
| `.EmptyEntryText("Chưa có")` | `—` | Chữ hiện ở mục không có giá trị trên trang chi tiết, dài 1–40 ký tự (từ `0.4.2`). Chữ giữ chỗ của riêng `TextEntry` vẫn thắng. Ô trống trong bảng vẫn để trống |
| `.CompactTopbar()` | Tắt | Chế độ thanh trên gọn: đưa nút đổi sáng/tối, chọn ngôn ngữ và `EnvironmentLabel` (nếu có) từ thanh trên vào menu tài khoản ở mọi độ rộng |
| `.ContextPicker(NewContextPicker(..))` | `nil` | Gắn bộ chọn ngữ cảnh làm việc (`TopbarPicker`) ở bên trái thanh trên, nối với điểm cuối `GET`/`PUT` cùng nguồn của ứng dụng |
| `.BrandColor("#1a40a0")` | `""` (xanh Tino) | Màu thương hiệu dạng `#rrggbb` cho nút chính, mục menu đang chọn và chữ thương hiệu, tự tính đạt tương phản WCAG AA trên nền sáng và tối |
| `.ChromeColor("#0f2a6e")` | `""` (khung mặc định) | Màu nền khung dạng `#rrggbb` cho thanh bên, thanh trên và khối minh hoạ trang đăng nhập ở cả sáng và tối, độc lập với `BrandColor` |
| `.Locale(tinoleaf.Vi)` | `tinoleaf.Vi` | Ngôn ngữ mặc định cho giao diện và thông báo máy chủ (`tinoleaf.Vi` hoặc `tinoleaf.En`) |
| `.Timezone("...")` | `"Asia/Ho_Chi_Minh"` | Múi giờ IANA hiển thị ngày giờ và truyền vào `WidgetContext.Timezone` |
| `.Access(ability)` | Bắt buộc | Hàm `auth.Ability[U]` quyết định ai được phép vào panel |
| `.LoginGuard(fn)` | `nil` (`true`) | Hàm `func(user *U) bool` kiểm trạng thái tài khoản lúc đăng nhập và trên mọi request |
| `.NavigationGroup("...")` | Không nhóm | Mở một nhóm tiêu đề ở thanh bên (đóng nhóm menu nếu đang mở); các `.Resource(..)` phía sau thuộc nhóm này |
| `.Cluster(slug, label, icon)` | — | Đóng nhóm tiêu đề hoặc nhóm menu đang mở và tạo một nhóm menu đứng riêng trong một `NavGroup` không tiêu đề; các `.Resource(..)` phía sau thuộc nhóm này |
| `.ClusterSection("...")` | Không tiêu đề | Mở một phần có tiêu đề trong menu con của nhóm menu đang mở |
| `.Resource(r)` | — | Đăng ký một `*Resource[M, U]` theo thứ tự xuất hiện trên menu |
| `.CustomPage(p)` | — | Đăng ký một `*CustomPage[U]` (`kind = "custom"`) ở gốc panel, trong `NavigationGroup` hoặc trong `Cluster` |
| `.Widget(w)` | — | Thêm `*StatsWidget[U]`, `*ChartWidget[U]` hoặc `*TableWidget[M, U]` lên trang tổng quan |
| `.GlobalSearchPlaceholder("...")` | Mặc định theo ngôn ngữ | Chữ gợi ý hiển thị trong ô tìm kiếm toàn panel (`⌘K`) trên `Topbar` |

## Màu thương hiệu, màu khung và logo {#mau-thuong-hieu-va-logo}

Mỗi panel có thể mang màu thương hiệu, màu khung và ảnh logo riêng mà không cần chỉnh CSS hay dựng lại gói giao diện. Trong ứng dụng mẫu Shop Go, panel **Bếp & Kho** kết hợp cả `.BrandColor(..)` lẫn `.ChromeColor(..)`:

{{go-snippet:warehouse-chrome-color}}

Bạn cũng có thể đặt kèm ảnh logo cùng nguồn trên cùng builder:

```go check="NewPanel,Brand,BrandColor,ChromeColor,Logo,LoginScene,Access"
panel := tinoleaf.NewPanel[models.User]("warehouse").
	Brand("Bếp & Kho").
	BrandColor("#0f766e").
	ChromeColor("#134e4a").
	Logo("/images/warehouse-logo.svg").
	LoginScene().
	Access(policies.ViewWarehousePanel)
```

- **Màu thương hiệu (`.BrandColor("#rrggbb")`):** tô các nút chính, chữ thương hiệu và điểm nhấn hành động. `tinoleaf.New` kiểm tra định dạng `#` kèm 6 chữ số thập lục phân ngay khi `laravel.New` khởi động. Khi bỏ trống, panel giữ nguyên bảng màu xanh Tino mặc định. Khi đặt màu, bộ hiển thị áp biến CSS trực tiếp qua CSSOM trên phần tử gốc (tương thích CSP, không chèn thẻ `<style>`) và bảo đảm chuẩn tương phản **WCAG 2.1 AA (≥ 4,5:1)** ở cả giao diện sáng lẫn tối:
  - Nền nút chính và mục menu đang chọn (`--color-brand-fill`, `--color-nav-cur-bg`) luôn đi với chữ trắng (`--color-on-brand`); nếu màu gốc chưa đạt 4,5:1 với chữ trắng, bộ hiển thị tự làm tối tới khi đạt, còn màu đã đạt thì giữ nguyên; `--color-brand-fill-hover` luôn tối hơn nền nghỉ.
  - Chữ và biểu tượng màu thương hiệu (`--color-brand-ink`) tự chỉnh để đạt ≥ 4,5:1 trên nền sáng (`#ffffff`) và tự làm sáng để đạt ≥ 4,5:1 trên nền tối (`#111815`), tự tính lại khi người dùng chuyển sáng/tối.
  - `--color-brand` giữ đúng màu gốc cho các chi tiết không chứa chữ (chấm trạng thái, thanh tiến độ); `--color-brand-50/100/200` pha loãng từ màu gốc theo nền sáng/tối.
- **Màu khung (`.ChromeColor("#rrggbb")`):** độc lập hoàn toàn với `BrandColor`. Khi đặt, nền thanh bên, thanh trên và khối minh hoạ (cùng hình lá) ở trang đăng nhập lấy sắc từ màu khung ở cả khu khách lẫn khu nhân viên, cả sáng lẫn tối (ở chế độ tối, nền khung tự làm tối thêm cho hợp nền tối). Mọi cặp chữ/nền trong khung (chữ chính/phụ/mờ, mục đang chọn kèm viền nhận diện, ô đếm, ô tìm kiếm, nhãn môi trường, tên panel) đều đạt **≥ 4,5:1** và được áp qua CSSOM giữ nguyên CSP. Khi bỏ trống, khung giữ nguyên mặc định của khu mà không đè bất kỳ token nào; màu sai dạng `#rrggbb` dừng ứng dụng lúc khởi động giống `BrandColor`.
- **Logo cùng nguồn (`.Logo(..)`):** ảnh phải nằm cùng nguồn với ứng dụng (chính sách CSP `img-src 'self' data:`; đường dẫn ngoài nguồn hoặc khác giao thức HTTP/HTTPS sẽ bị bỏ qua). Khi hợp lệ, logo xuất hiện ở thanh bên, đầu trang đăng nhập và mặc định **thay cho hình lá 3D** ở khối minh hoạ (`AuthHero`) bên cạnh biểu mẫu đăng nhập (logo đặt giữa vùng minh hoạ với cỡ vừa phải, giữ nguyên tiêu đề và mô tả). Không đặt `Logo` thì trang đăng nhập giữ nguyên hình lá mặc định.
- **Giữ hình lá 3D khi có logo (`.LoginScene()`):** phát `panel.brand.login_scene: true` trong cả `Boot` và `Page` (vắng khi không gọi). Khối minh hoạ bên phải trang đăng nhập giữ nguyên hình lá 3D (theo `ChromeColor` nếu có) cùng nhãn, tiêu đề và đoạn chữ mặc định kể cả khi panel đặt `.Logo(..)` cùng nguồn, trong khi logo vẫn hiện ở đầu trang đăng nhập và thanh bên. Bật `.LoginScene()` mà không đặt `Logo` cho kết quả như mặc định.
- **Cảnh đăng nhập riêng (`.LoginHero(tinoleaf.NewLoginHero("/anh/dang-nhap.svg").Label(..).Title(..).Text(..))`):** phát `panel.brand.login_hero` trong cả `Boot` và `Page` (không được gọi cùng `.LoginScene()`). Khối minh hoạ bên phải trang đăng nhập vẽ `<img src={image_url} alt="" aria-hidden="true">` phủ kín khung hình (giữ tỉ lệ, không méo, không tràn), thay cho cả hình lá 3D lẫn logo ở khối minh hoạ trong khi `Logo` vẫn hiện ở đầu trang đăng nhập và thanh bên. Nhãn (`1..40`), tiêu đề (`1..120`) và đoạn mô tả (`1..240`) là tuỳ chọn — thiếu trường nào sẽ dùng câu mặc định của trường đó; nếu ảnh lỗi tải thì vùng hình để trống theo màu khung mà không vỡ bố cục.

## Thanh trên gọn và chọn ngữ cảnh làm việc {#thanh-tren-va-ngu-canh}

```go check="NewPanel,CompactTopbar,LoginHero,NewLoginHero,ContextPicker,NewContextPicker,Access"
panel := tinoleaf.NewPanel[models.User]("admin").
	CompactTopbar().
	LoginHero(
		tinoleaf.NewLoginHero("/anh/dang-nhap.svg").
			Label("Không gian điều hành").
			Title("Quản lý hoạt động theo từng đơn vị.").
			Text("Số liệu và bản ghi lọc theo đơn vị đang chọn trên thanh trên."),
	).
	ContextPicker(tinoleaf.NewContextPicker("Đơn vị làm việc", "/quan-ly/_don-vi-lam-viec")).
	Access(policies.ViewAdminPanel)
```

- **Thanh trên gọn (`.CompactTopbar()`):** phát `panel.compact_topbar: true` trong `Boot` và `Page`. Thanh trên không vẽ ô chuyển ngôn ngữ, nút tròn sáng/tối và chip môi trường ở mọi độ rộng mà gom cả ba vào menu tài khoản (`AccountMenu`), nhường chỗ cho bộ chọn ngữ cảnh và ô tìm kiếm; ngăn kéo thanh bên dưới `768 px` vẫn giữ `EnvironmentLabel` như cũ.
- **Chọn ngữ cảnh làm việc (`.ContextPicker(tinoleaf.NewContextPicker(label, endpoint))`):** phát `panel.context_picker` (`label` dài `1..40` ký tự, `endpoint` là đường dẫn tương đối gốc an toàn) để gắn `TopbarPicker` ở bên trái thanh trên (sau huy hiệu nhân viên và bộ đổi panel). Ứng dụng tự viết hai handler JSON tại `endpoint` (dùng kiểu `schema.ContextChoices` và `schema.ContextOption` của `github.com/tinovn/tinoleaf/go/schema`, nhớ tắt middleware Inertia trên nhóm `web` bằng `.Without(inertia.Middleware{}).JSON()`):
  - `GET {endpoint}` trả `200 schema.ContextChoices` gồm `Value *string`, `AllLabel string` (`1..60` ký tự, bắt buộc khi `Value` là `nil`) và `Options []schema.ContextOption` (tối đa `500` mục, mỗi mục `Value` `1..64`, `Label` `1..120`, `Note` tuỳ chọn `1..120`). Bộ chọn gọi `GET` một lần khi khung panel mở và chỉ hiển thị khi có từ `2` lựa chọn trở lên (kể cả `AllLabel`); nếu lỗi hoặc dữ liệu sai chuẩn, bộ chọn tự ẩn và ghi `console.warn` một lần.
  - `PUT {endpoint}` nhận `{ "value": string | null }` (có kiểm `_me` và `X-XSRF-TOKEN`), lưu lựa chọn vào phiên/cookie và trả `204` (hoặc `422 { message }` khi giá trị không hợp lệ). Khi nhận `204`, bộ hiển thị làm mới mọi truy vấn đang mở và quay về trang chủ panel nếu trang hiện tại trả `403` hoặc `404`; khi nhận `422` hoặc lỗi khác thì báo `toast` lỗi và giữ lựa chọn cũ.

## Nhóm menu {#nhom-menu}

Khi khu quản trị có nhiều resource phụ (như danh mục, cấu hình, nhân viên), dùng `.Cluster(slug, label, icon)` và `.ClusterSection(label)` để gom chúng thành một mục duy nhất trên thanh bên cùng menu con riêng ở từng trang bên trong:

{{go-snippet:admin-cluster}}

- **Thứ tự gọi:** `.Cluster(slug, label, icon)` đóng nhóm tiêu đề (`NavigationGroup`) hoặc nhóm menu đang mở và đặt mục nhóm trong một `NavGroup` không tiêu đề riêng đúng tại vị trí khai báo. Mọi `.Resource(..)` phía sau thuộc nhóm cho tới khi gặp `.NavigationGroup(..)` hoặc `.Cluster(..)` kế tiếp. `.ClusterSection(label)` mở phần có tiêu đề trong menu con; resource đặt trước `.ClusterSection(..)` đầu tiên nằm trong một phần không tiêu đề.
- **Cách hiển thị và số đếm:** trên thanh bên (`navigation`), nhóm menu là một `NavItem` bình thường (`page` = `slug` của nhóm, `icon` tuỳ chọn, `badge` là tổng `NavigationBadge` của các resource nhìn thấy trong nhóm — vắng khi không resource nào có badge, lỗi badge được ghi log và coi như không có). Các resource thuộc nhóm không xuất hiện riêng ở thanh bên, còn đường dẫn của từng resource (`{path}/{slug}`) giữ nguyên. Trên mọi trang `list`, `create`, `edit`, `view` của resource thuộc nhóm, `_schema` trả kèm `Page.cluster` (`slug`, `label`, `icon`, `sections`) để bộ hiển thị vẽ menu con (cột trái ở màn rộng, thanh gọn ở màn hẹp) và đường dẫn vụn.
- **Quyền xem và `HiddenInNavigation`:** mục nhóm chỉ hiện trên thanh bên khi có ít nhất một resource không đặt `HiddenInNavigation` và người dùng qua `CanViewAny`. Danh sách mục con trong `Page.cluster` cũng lọc theo cùng điều kiện, tự bỏ phần không còn mục nào. Resource đặt `HiddenInNavigation: true` bên trong nhóm không xuất hiện trong mục con và không gọi `NavigationBadge`, nhưng các trang của chính nó vẫn nhận `Page.cluster` nếu nhóm còn ít nhất một mục nhìn thấy.
- **Trang gốc của nhóm:** `GET {path}/_schema?page=<slug nhóm>` đi qua cổng truy cập panel như các trang khác, trả `page.kind = "cluster"`, `page.title` bằng nhãn nhóm, `page.can` toàn `false`, kèm `navigation` và `cluster` để bộ hiển thị chuyển ngay tới mục đầu tiên; trả `404` khi người dùng không xem được mục con nào. Đường dẫn vỏ HTML `GET {path}/<slug nhóm>` trả `200` vỏ SPA bình thường.
- **Các luật khởi động:** `tinoleaf.New` dừng `laravel.New` khi `slug` nhóm sai dạng `Slug` (`a-z`, `0-9`, `-`, 1–64 ký tự, không bắt đầu bằng `-`), trùng slug resource khác hoặc nhóm khác, trùng trang dành riêng (`profile`, `login`, `logout`, hoặc bắt đầu bằng `_`), nhóm không có resource nào, gọi `.ClusterSection(..)` khi không ở trong nhóm, hoặc nhãn nhóm / nhãn phần rỗng.

## Thông báo kiểm dữ liệu {#thong-bao-kiem-du-lieu}

Khi panel đặt `.Locale(tinoleaf.Vi)` (mặc định), Tinoleaf tự dịch các câu lỗi kiểm dữ liệu mặc định tiếng Anh của `go.laravel.com/validation` sang tiếng Việt trên mọi phản hồi `422` của các đường dữ liệu panel (`_records`, `_action` và các endpoint dữ liệu khác), đồng thời thay tên trường bằng nhãn đã khai báo trên form hoặc hộp thoại thao tác (khoá lồng nhau như `items.0.name` dùng nhãn của trường gốc `items`).

- Đặt `.Locale(tinoleaf.En)` thì câu mặc định tiếng Anh của framework được giữ nguyên.
- Câu thông báo riêng gắn bằng `.Message("...")` trên quy tắc và các thông báo do Tinoleaf tự viết luôn giữ nguyên.
- Các đường đăng nhập và đăng xuất (`_login`, `_logout`) dùng bộ thông báo riêng, không đi qua lớp dịch này.

:::cards
- panels/appearance | Giao diện panel | Đặt bộ màu, phông chữ, kiểu bo góc mặc định và bật ngăn Giao diện cho người dùng tự chỉnh.
- panels/custom-pages | Trang tuỳ biến | Ghép dải widget, bảng gắn Resource và biểu mẫu độc lập trên một trang `NewCustomPage[U]`.
- panels/multiple-panels | Nhiều panel trong một ứng dụng | Đăng ký nhiều panel, phân quyền `Access` theo vai trò, bộ chuyển panel và cờ `--panel`.
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo cột tìm toàn cục trên Resource và tuỳ chỉnh chữ gợi ý trên `Topbar`.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem toàn bộ quy tắc mà `tinoleaf.New` rà soát khi khởi tạo `laravel.New`.
- production | Triển khai production | Chạy panel Go dưới đường dẫn con với `AssetPrefix`, `SESSION_PATH` và nginx.
:::
