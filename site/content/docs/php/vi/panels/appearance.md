---
title: Giao diện panel
navTitle: Giao diện
description: Đặt bộ màu giao diện, phông chữ, kiểu bo góc mặc định cho từng Panel PHP và mở ngăn Giao diện cho người dùng tự chọn.
order: 84
---

Mỗi `Panel` trong `PanelProvider` có thể đặt bộ màu giao diện, phông chữ tiếng Việt và kiểu bo góc mặc định qua `->appearance(Appearance::make()...)`, hoặc bật `->userChoice()` để người dùng tự chỉnh ngay từ menu ảnh đại diện mà không cần tải lại trang. Không gọi `->appearance(...)` thì JSON `Boot` và giao diện panel giữ nguyên như mặc định.

## Khai báo mặc định và bật cho người dùng tự chọn {#khai-bao}

```php check="Panel,appearance,Appearance,make,palette,Palette,Ocean,font,PanelFont,Nunito,corners,Corners,Soft,userChoice,access"
$panel
    ->id('admin')
    ->brand('Shop')
    ->appearance(
        Appearance::make()
            ->palette(Palette::Ocean)
            ->font(PanelFont::Nunito)
            ->corners(Corners::Soft)
            ->userChoice(),
    )
    ->access([AdminPanelPolicy::class, 'viewPanel']);
```

Mọi tuỳ chọn trên `Appearance` đều không bắt buộc. Bạn có thể chỉ bật `->userChoice()` để giữ nguyên màu hiện tại của panel (kể cả khi panel đang đặt `->brandColor(...)` hoặc `->chromeColor(...)`):

```php check="Panel,appearance,Appearance,make,userChoice,access"
$panel
    ->id('admin')
    ->brand('Shop')
    ->appearance(Appearance::make()->userChoice())
    ->access([AdminPanelPolicy::class, 'viewPanel']);
```

## Bộ màu (`Palette`) {#bo-mau}

Máy chủ chỉ gửi khoá bộ màu; toàn bộ bảng màu nằm ở bộ hiển thị và đi qua đúng các hàm tính token sẵn có ở độ tương phản WCAG 2.1 AA (≥ 4,5:1) trên cả giao diện sáng lẫn tối. Ở giao diện tối, 7 bộ màu khác `leaf` còn ngả nhẹ nền nội dung (`canvas`, `panel`, viền) theo sắc độ của bộ màu trong khi vẫn giữ nguyên nền sáng, bộ `leaf` và các panel chỉ đặt `brandColor`/`chromeColor`. Màu trạng thái (`ok`, `warn`, `bad`, `info`) không đổi theo bộ màu và không có bộ màu đỏ để tránh nhầm nút chính với nút xoá.

| Khoá JSON | Enum `Tinoleaf\Schema\Palette` | Nhãn giao diện |
| --- | --- | --- |
| `leaf` | `Palette::Leaf` | Xanh lá (giống xanh Tino gốc) |
| `ocean` | `Palette::Ocean` | Xanh biển |
| `indigo` | `Palette::Indigo` | Chàm |
| `violet` | `Palette::Violet` | Tím |
| `lotus` | `Palette::Lotus` | Hồng sen |
| `amber` | `Palette::Amber` | Cam |
| `teal` | `Palette::Teal` | Xanh ngọc |
| `slate` | `Palette::Slate` | Xám mực |

## Phông chữ (`PanelFont`) và kiểu góc (`Corners`) {#phong-chu-va-goc}

Các phông tuỳ chọn đều tự host (`.woff2` nằm trong `php/dist` và phục vụ trực tiếp qua `/vendor/tinoleaf/` với `Content-Type: font/woff2`, tuân thủ CSP `font-src 'self'`), đủ dấu tiếng Việt và có chữ số rộng bằng nhau để cột tiền luôn thẳng hàng. Phông chỉ được trình duyệt tải khi thực sự dùng; panel mặc định không tải thêm tệp phông nào.

| Khoá JSON | Enum `Tinoleaf\Schema\PanelFont` | Mô tả |
| --- | --- | --- |
| `inter` | `PanelFont::Inter` | Inter (mặc định) |
| `nunito` | `PanelFont::Nunito` | Nunito (nét tròn) |
| `plex` | `PanelFont::Plex` | IBM Plex Sans (kỹ thuật) |
| `source` | `PanelFont::Source` | Source Sans 3 (gọn) |
| `system` | `PanelFont::System` | Phông của máy |

Kiểu góc gồm `Corners::Round` (`"round"`, mặc định, bo tròn viên) và `Corners::Soft` (`"soft"`, bo gọn `data-corner="soft"`).

## Quy tắc lưu lựa chọn và kiểm tra khởi động {#luu-va-kiem-tra}

- **Lưu theo từng panel trên trình duyệt:** khi bật `->userChoice()`, mục **Giao diện** hiện cạnh **Hồ sơ** trong menu ảnh đại diện. Thay đổi áp dụng tức thì và chỉ lưu phần người dùng đã đổi vào `localStorage` dưới khoá `tinoleaf.appearance.<panel id>` (chế độ sáng/tối/theo máy dùng tiếp khoá `tinoleaf.theme`). Tắt `->userChoice()` thì lựa chọn cũ bị bỏ qua.
- **Trang đăng nhập giữ mặc định của panel:** các trang đăng nhập, quên mật khẩu và đặt lại mật khẩu luôn dùng cấu hình mặc định của panel, không áp lựa chọn cá nhân trong `localStorage`.
- **Kiểm tra khởi động (`Panel::check()`):** kết hợp `Appearance::palette(...)` với `Panel::brandColor(...)` hoặc `Panel::chromeColor(...)` sẽ dừng khởi động kèm thông báo rõ phải bỏ một trong hai.

:::cards
- panels | Panel | Xem lại toàn bộ phương thức cấu hình `Panel`.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem đầy đủ quy tắc `Panel::check()` và `php artisan tinoleaf:check`.
- panels/multiple-panels | Nhiều panel | Mỗi `PanelProvider` lưu và giữ độc lập cấu hình giao diện theo `panel.id`.
:::
