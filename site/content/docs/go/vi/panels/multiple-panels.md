---
title: Nhiều panel trong một ứng dụng
navTitle: Nhiều panel
description: Đăng ký nhiều panel Go trong một ứng dụng, phân quyền Access theo vai trò, bộ chuyển panel trên Topbar, kiểm tra khởi động, nhiều kiểu Authenticatable và cờ --panel.
order: 82
---

Một ứng dụng Laravel Go có thể đăng ký nhiều `*tinoleaf.Panel[U]` độc lập qua cùng một lời gọi `tinoleaf.New(...)`, kể cả khi các panel dùng chung một struct người dùng `models.User` (ví dụ `/admin` cho chủ cửa hàng và `/warehouse` cho nhân viên bếp & kho) hoặc dùng nhiều kiểu `auth.Authenticatable` khác nhau (ví dụ `models.AdminUser` và `models.PartnerUser`).

## Đăng ký nhiều panel {#dang-ky-nhieu-panel}

Truyền danh sách các panel vào `tinoleaf.New` trong `laravel.Options.Packages`:

```go check="New,AnyPanel"
laravel.Options{
	Packages: []laravel.Package{
		tinoleaf.New(
			admin.Panel(),
			warehouse.Panel(),
		),
	},
}
```

Mỗi panel giữ riêng mã `id`, tiền tố `Path`, thương hiệu (`Brand`, `BrandColor`, `Logo`), điều hướng, danh sách resource, widget và bộ đếm giới hạn tốc độ tách biệt theo `panel.id`.

## Phân quyền `Access` theo vai trò {#phan-quyen-access}

Mỗi panel khai báo hàm `.Access(..)` và tuỳ chọn `.LoginGuard(..)` riêng:

```go check="NewPanel,Path,Brand,BrandColor,Access,LoginGuard"
func AdminPanel() *tinoleaf.Panel[models.User] {
	return tinoleaf.NewPanel[models.User]("admin").
		Path("/admin").
		Brand("Tiệm bánh Lá").
		Access(func(_ context.Context, u *models.User) error {
			return auth.Allow(u.IsAdmin)
		}).
		LoginGuard(func(u *models.User) bool { return !u.IsLocked })
}

func WarehousePanel() *tinoleaf.Panel[models.User] {
	return tinoleaf.NewPanel[models.User]("warehouse").
		Path("/warehouse").
		Brand("Bếp & Kho").
		BrandColor("#1a40a0").
		Access(func(_ context.Context, u *models.User) error {
			return auth.Allow(u.IsAdmin || u.Role == "warehouse")
		}).
		LoginGuard(func(u *models.User) bool { return !u.IsLocked })
}
```

- Khi hai panel dùng chung kiểu `models.User` (cùng guard phiên), người dùng đã đăng nhập ở `/admin` sang `/warehouse` vẫn đi qua lớp kiểm `Access` và `LoginGuard` riêng của `/warehouse` trên mọi request.
- Nếu nhân viên kho gọi `/admin/_me` hoặc `/admin/_schema`, máy chủ trả `403` (hiện trang không có quyền) mà không làm mất phiên ở `/warehouse`.
- Bấm Đăng xuất ở bất kỳ panel nào sẽ xoá phiên chung của guard đó.

## Bộ chuyển panel trên `Topbar` {#bo-chuyen-panel}

Phản hồi `GET {path}/_schema` chỉ phát trường `panels` (`PanelLink[]`) khi ứng dụng có từ 2 panel trở lên **và** người dùng đang đăng nhập vượt qua cả `Access` lẫn `LoginGuard` của ít nhất **2 panel** (panel đang mở có `current: true`):

- **Không lộ panel ngoài quyền:** nhân viên kho chỉ vào được `/warehouse` sẽ không nhận trường `panels` và không bao giờ biết sự tồn tại của `/admin`.
- **Hiển thị bằng `TopbarPicker`:** khi `panels` có từ 2 mục trở lên, bộ hiển thị gắn `TopbarPicker` vào `Topbar.left` (tự ẩn hoàn toàn khi chỉ có 1 panel khả dụng).
- **Tải trang đầy đủ khi chuyển:** chọn panel khác gọi `window.location.assign(path)` thay vì điều hướng SPA để trình duyệt nạp lại `data-boot`, màu thương hiệu, logo và làm sạch bộ đệm React Query của panel đích.

## Lỗi kiểm tra lúc khởi động {#loi-khoi-dong}

Khi `laravel.New` chạy `Package.Register`, Tinoleaf kiểm tra toàn bộ tập panel trước khi mở cổng nhận request:

| Lỗi cấu hình | Hành vi khi khởi động |
| --- | --- |
| Trùng `panel.id` | Trả lỗi ngay: mỗi panel phải có mã `id` riêng (ví dụ `"admin"` và `"warehouse"`). |
| Trùng `panel.path` | Trả lỗi ngay: không được gắn hai panel lên cùng một đường dẫn. |
| Đường dẫn lồng nhau | Trả lỗi ngay khi một đường dẫn là tiền tố phân đoạn của đường dẫn khác (ví dụ `/admin` và `/admin/warehouse`). Đặt ngang hàng như `/admin` và `/warehouse` (`/admin` và `/administration` vẫn hợp lệ vì khác phân đoạn). |
| Đường dẫn dưới `/vendor` | Trả lỗi ngay nếu `Path` là `/vendor` hoặc bắt đầu bằng `/vendor/`, tránh đụng đường dẫn tài nguyên tĩnh `/vendor/tinoleaf/`. |
| Sai mã màu `BrandColor` | Trả lỗi ngay nếu không đúng dạng `#rrggbb` (6 chữ số thập lục phân). |

## Nhiều kiểu `Authenticatable` {#nhieu-kieu-authenticatable}

Hàm `tinoleaf.New(panels ...AnyPanel)` nhận panel của nhiều kiểu `auth.Authenticatable` khác nhau trong cùng một ứng dụng:

```go check="New,AnyPanel"
tinoleaf.New(
	admin.Panel(),   // *tinoleaf.Panel[models.AdminUser]
	partner.Panel(), // *tinoleaf.Panel[models.PartnerUser]
)
```

Mỗi kiểu `auth.Authenticatable` dùng guard và phiên xác thực riêng của framework. Bộ chuyển panel trên `_schema` chỉ liệt kê các panel cùng kiểu người dùng `U` với phiên đang đăng nhập; panel thuộc kiểu người dùng khác không xuất hiện trong bộ chọn.

## Sinh resource theo panel với `--panel` {#co-panel-cli}

Lệnh `make:tinoleaf-resource` nhận cờ tuỳ chọn `--panel=<slug>` (mặc định là `admin`):

```sh
go run . make:tinoleaf-resource StockMovement --generate --panel=warehouse
```

- Lệnh ghi tệp resource vào `warehouse/resources/stock_movement.go` và in đúng dòng đăng ký cho `warehouse/panel.go` cùng đường dẫn import `<module>/warehouse/resources`.
- Tệp policy vẫn nằm chung ở `policies/stock_movement.go`; nếu tệp policy đã tồn tại từ panel khác, lệnh giữ nguyên không ghi đè.
- Giá trị `--panel` bắt buộc là slug hợp lệ (`[a-z0-9-]`, tối đa 64 ký tự, không bắt đầu bằng `-`); truyền sai dạng sẽ trả lỗi ngay và không tạo tệp nào.

:::cards
- panels | Panel | Xem toàn bộ phương thức cấu hình `NewPanel`, màu thương hiệu và logo.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem danh sách đầy đủ các quy tắc `tinoleaf.New` rà soát khi khởi tạo `laravel.New`.
- access | Phân quyền và truy cập | Hiểu cách `Access`, `LoginGuard` và policy từng resource phối hợp với nhau.
:::
