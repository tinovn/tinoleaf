---
title: Tạo resource
navTitle: Tạo resource
description: Sinh Resource Go có kiểm kiểu và policy mặc định từ chối từ struct model, rà soát trường nhạy cảm bị loại và đăng ký vào Panel.
order: 31
---

Bạn có thể tự viết hàm khởi tạo `tinoleaf.Resource[M, U]` hoặc sinh tự động từ struct model trong thư mục `models/` bằng lệnh `make:tinoleaf-resource`.

## Sinh mã tự động từ struct model {#sinh-tu-model}

Truyền cờ `--generate` để lệnh phân tích struct trong `models/` bằng `go/ast` và điền sẵn bảng, form cùng hai struct kiểm tra dữ liệu:

```sh
go run . make:tinoleaf-resource Product --generate
```

Lệnh định dạng mã bằng `go/format` và mở tệp bằng `O_CREATE|O_EXCL` nên không bao giờ ghi đè tệp đang có:

- `admin/resources/product.go` — hàm `Products()`, `ProductCreateInput` và `ProductUpdateInput`
- `policies/product.go` — năm hàm `ProductViewAny`, `ProductView`, `ProductCreate`, `ProductUpdate` và `ProductDelete` đều trả `auth.Allow(false)`

Nếu bỏ `--generate`, lệnh sinh khung bảng và form rỗng để bạn tự khai báo từng trường.

## Tự động loại bỏ trường nhạy cảm {#loai-truong-nhay-cam}

`--generate` tách từ trên cả tên trường Go (`camelCase`) lẫn thẻ cột CSDL (`snake_case`) để loại bỏ:

- **Khoá, mốc thời gian và trường ẩn JSON:** `ID`, khoá chính, `CreatedAt`, `UpdatedAt`, `DeletedAt` và mọi trường gắn thẻ `json:"-"`.
- **Thông tin xác thực và bí mật:** `Password`, `Token`, `Secret`, `APIKey`, `OTP`, `PIN`, `TwoFactorSecret`, `Hash`, `Salt`.
- **Cờ cấp quyền và khoá tài khoản:** `IsAdmin`, `Role`, `Permission`, `Scope`, `Verified`, `Locked`, `Banned`, `Suspended`, `Owner`.
- **Số dư và định danh cá nhân:** `Balance`, `Wallet`, `Credit`, `Salary`, `Passport`, `NationalID`, `CCCD`, `CMND`, `Card`, `CVV`, `IBAN`.

Danh sách các trường bị bỏ qua kèm lý do đều được ghi ở khối chú thích đầu tệp `admin/resources/<model>.go`.

## Đăng ký vào panel {#dang-ky-panel}

Truyền resource vào `.Resource(..)` trên `tinoleaf.NewPanel`:

```go file="admin/panel.go" check="NewPanel,NavigationGroup,Resource"
tinoleaf.NewPanel[models.User]("admin").
	NavigationGroup("Hàng hoá").
	Resource(resources.Products()).
	Resource(resources.Categories())
```

> [!WARNING]
> Trong phạm vi một panel, mỗi struct model chỉ được gắn **tối đa một resource** vì tiêu đề quan hệ và `_options` tìm resource đích theo `reflect.Type` (các panel khác nhau trong cùng ứng dụng vẫn có thể đăng ký resource riêng cho cùng model). Mọi model đích của `.Relationship(..)` đều phải đăng ký resource trong cùng panel, nếu thiếu `tinoleaf.New` sẽ trả lỗi ngay lúc khởi động.

:::cards
- resources/authorization | Phân quyền resource | Mở các hàm `auth.Allow(false)` trong thư mục `policies/`.
- reference/commands | Lệnh dòng lệnh | Bảng ánh xạ kiểu dữ liệu Go và danh sách tên model đặt riêng.
:::
