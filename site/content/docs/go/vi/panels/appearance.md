---
title: Giao diện panel
navTitle: Giao diện
description: Đặt bộ màu giao diện, phông chữ, kiểu bo góc mặc định cho từng Panel Go và mở ngăn Giao diện cho người dùng tự chọn.
order: 84
---

Mỗi `*tinoleaf.Panel[U]` có thể đặt bộ màu giao diện, phông chữ tiếng Việt và kiểu bo góc mặc định qua `.Appearance(tinoleaf.NewAppearance()..)`, hoặc bật `.UserChoice()` để người dùng tự chỉnh ngay từ menu ảnh đại diện mà không cần tải lại trang. Không gọi `.Appearance(..)` thì JSON `Boot` và giao diện panel giữ nguyên như mặc định.

## Khai báo mặc định và bật cho người dùng tự chọn {#khai-bao}

```go check="NewPanel,Brand,Appearance,NewAppearance,Palette,PaletteOcean,Font,FontNunito,Corners,CornersSoft,UserChoice,Access"
tinoleaf.NewPanel[models.User]("admin").
	Brand("Shop").
	Appearance(
		tinoleaf.NewAppearance().
			Palette(tinoleaf.PaletteOcean).
			Font(tinoleaf.FontNunito).
			Corners(tinoleaf.CornersSoft).
			UserChoice(),
	).
	Access(policies.ViewPanel)
```

Mọi tuỳ chọn trên `Appearance` đều không bắt buộc. Bạn có thể chỉ bật `.UserChoice()` để giữ nguyên màu hiện tại của panel (kể cả khi panel đang đặt `.BrandColor(..)` hoặc `.ChromeColor(..)`):

```go check="NewPanel,Brand,Appearance,NewAppearance,UserChoice,Access"
tinoleaf.NewPanel[models.User]("admin").
	Brand("Shop").
	Appearance(tinoleaf.NewAppearance().UserChoice()).
	Access(policies.ViewPanel)
```

## Bộ màu (`Palette`) {#bo-mau}

Máy chủ chỉ gửi khoá bộ màu; toàn bộ bảng màu nằm ở bộ hiển thị và đi qua đúng các hàm tính token sẵn có ở độ tương phản WCAG 2.1 AA (≥ 4,5:1) trên cả giao diện sáng lẫn tối. Ở giao diện tối, 7 bộ màu khác `leaf` còn ngả nhẹ nền nội dung (`canvas`, `panel`, viền) theo sắc độ của bộ màu trong khi vẫn giữ nguyên nền sáng, bộ `leaf` và các panel chỉ đặt `BrandColor`/`ChromeColor`. Màu trạng thái (`ok`, `warn`, `bad`, `info`) không đổi theo bộ màu và không có bộ màu đỏ để tránh nhầm nút chính với nút xoá.

| Khoá JSON | Hằng Go | Nhãn giao diện |
| --- | --- | --- |
| `leaf` | `tinoleaf.PaletteLeaf` | Xanh lá (giống xanh Tino gốc) |
| `ocean` | `tinoleaf.PaletteOcean` | Xanh biển |
| `indigo` | `tinoleaf.PaletteIndigo` | Chàm |
| `violet` | `tinoleaf.PaletteViolet` | Tím |
| `lotus` | `tinoleaf.PaletteLotus` | Hồng sen |
| `amber` | `tinoleaf.PaletteAmber` | Cam |
| `teal` | `tinoleaf.PaletteTeal` | Xanh ngọc |
| `slate` | `tinoleaf.PaletteSlate` | Xám mực |

## Phông chữ (`PanelFont`) và kiểu góc (`Corners`) {#phong-chu-va-goc}

Các phông tuỳ chọn đều tự host (`.woff2` nhúng trong `go/dist`, tuân thủ CSP `font-src 'self'`), đủ dấu tiếng Việt và có chữ số rộng bằng nhau để cột tiền luôn thẳng hàng. Phông chỉ được trình duyệt tải khi thực sự dùng; panel mặc định không tải thêm tệp phông nào.

| Khoá JSON | Hằng Go | Mô tả |
| --- | --- | --- |
| `inter` | `tinoleaf.FontInter` | Inter (mặc định) |
| `nunito` | `tinoleaf.FontNunito` | Nunito (nét tròn) |
| `plex` | `tinoleaf.FontPlex` | IBM Plex Sans (kỹ thuật) |
| `source` | `tinoleaf.FontSource` | Source Sans 3 (gọn) |
| `system` | `tinoleaf.FontSystem` | Phông của máy |

Kiểu góc gồm `tinoleaf.CornersRound` (`"round"`, mặc định, bo tròn viên) và `tinoleaf.CornersSoft` (`"soft"`, bo gọn `data-corner="soft"`).

## Quy tắc lưu lựa chọn và kiểm tra khởi động {#luu-va-kiem-tra}

- **Lưu theo từng panel trên trình duyệt:** khi bật `.UserChoice()`, mục **Giao diện** hiện cạnh **Hồ sơ** trong menu ảnh đại diện. Thay đổi áp dụng tức thì và chỉ lưu phần người dùng đã đổi vào `localStorage` dưới khoá `tinoleaf.appearance.<panel id>` (chế độ sáng/tối/theo máy dùng tiếp khoá `tinoleaf.theme`). Tắt `.UserChoice()` thì lựa chọn cũ bị bỏ qua.
- **Trang đăng nhập giữ mặc định của panel:** các trang đăng nhập, quên mật khẩu và đặt lại mật khẩu luôn dùng cấu hình mặc định của panel, không áp lựa chọn cá nhân trong `localStorage`.
- **Kiểm tra khởi động (`tinoleaf.New`):** kết hợp `Appearance.Palette(..)` với `Panel.BrandColor(..)` hoặc `Panel.ChromeColor(..)` sẽ dừng khởi động với thông báo rõ phải bỏ một trong hai; truyền `Appearance(nil)` hoặc khoá không hợp lệ cũng bị từ chối lúc khởi động.

:::cards
- panels | Panel | Xem lại toàn bộ phương thức cấu hình `NewPanel`.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem đầy đủ các quy tắc `tinoleaf.New` rà soát khi khởi tạo `laravel.New`.
- panels/multiple-panels | Nhiều panel | Mỗi panel lưu và giữ độc lập cấu hình giao diện theo `panel.id`.
:::
