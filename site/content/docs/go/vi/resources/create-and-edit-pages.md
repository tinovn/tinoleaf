---
title: Trang tạo và sửa
navTitle: Trang tạo và sửa
description: Xử lý CreateWith và UpdateWith sửa một phần với validation.Sometimes, tuỳ biến hàm Delete trả 409 và bảo vệ phiên trên form Go.
order: 33
---

Trang tạo mới (`{path}/{slug}/create`) và trang chỉnh sửa (`{path}/{slug}/{key}/edit`) vẽ biểu mẫu từ `Resource.Form`, còn các lệnh ghi đi qua `tinoleaf.CreateWith`, `tinoleaf.UpdateWith` và `Resource.Delete`. Nếu để `Create` hoặc `Update` bằng `nil`, trang tạo hoặc trang sửa tương ứng sẽ tự động tắt.

## Struct input khi tạo và khi sửa một phần {#struct-input}

`tinoleaf.CreateWith` giải mã và kiểm tra JSON đầu vào theo phương thức `Rules` của struct (qua `validation.For` của Laravel Go) trước khi gọi hàm tạo bên trong transaction:

{{go-snippet:product-input}}

Ở lệnh `PATCH {path}/_records/{slug}/{key}`, renderer **chỉ gửi các trường đã thay đổi**. Bọc trường bằng `validation.Sometimes[T]` rồi truyền vào `model.Update(ctx, p, db.Values{...})` giúp giữ nguyên các cột vắng mặt trong CSDL, kết hợp `model.Unique[models.Product]().Ignore(routeKey(r))` để bỏ qua chính bản ghi đang sửa:

{{go-snippet:product-update-input}}

## Xoá mặc định và hàm `Delete` tuỳ biến {#thao-tac-ghi}

- **Xoá mặc định:** khi `Resource.Delete` để `nil`, Tinoleaf gọi `model.Delete(ctx, record)` để giữ nguyên hook và sự kiện của ORM.
- **Ràng buộc trước khi xoá:** gán hàm `Delete` khi cần chặn xoá theo nghiệp vụ. Trong `go/examples/shop`, `Categories()` trả `web.Errorf(http.StatusConflict, ...)` (`409`) kèm số lượng sản phẩm còn thuộc danh mục:

{{go-snippet:category-delete}}

## Lưu và tạo tiếp (`CreateAnother`) {#luu-va-tao-tiep}

Đặt `CreateAnother: true` trên `tinoleaf.Resource[M, U]` để trang tạo mới `{path}/{slug}/create` (khi người dùng qua `CanCreate`) hiển thị thêm nút phụ **Lưu và tạo tiếp**. Gọi `.KeepOnCreateAnother()` trên các trường phân loại muốn giữ lại giá trị giữa hai lần tạo liên tiếp (hỗ trợ trên 14 loại trường không phải tệp; bị chặn lúc biên dịch và kiểm khởi động đối với `FileUpload` cùng các trường nhạy cảm như mật khẩu, token, khoá bí mật):

```go check="Resource,CreateAnother,NewSelect,Relationship,KeepOnCreateAnother"
res := &tinoleaf.Resource[models.Product, models.User]{
	Slug:          "products",
	CreateAnother: true,
	Form: func(p *models.Product) *tinoleaf.Form {
		return tinoleaf.NewForm().Field(
			tinoleaf.NewSelect(&p.CategoryID).
				Relationship(func(c *models.Category) *string { return &c.Name }).
				KeepOnCreateAnother(),
		)
	},
}
```

Sau khi bản ghi mới lưu thành công (`201`), trình duyệt giữ nguyên trang tạo, đặt lại các trường khác về mặc định, tính lại `VisibleWhen` / `DisabledWhen`, cập nhật mốc sạch để rời trang ngay không bị hỏi nhầm, đưa tiêu điểm về ô đầu tiên và hiện thông báo kèm liên kết mở bản ghi vừa tạo.

## Tiêu đề trang sửa và an toàn phiên trên trình duyệt {#an-toan-phien}

- **Tiêu đề trang sửa:** mở `{path}/{slug}/{key}/edit` đòi hỏi cả `CanViewAny` và `CanView(record)`, lấy giá trị cột đầu tiên của bảng làm tiêu đề nếu đó là `TextColumn` trực tiếp của model (nếu không thì dùng `{Label} #{key}`).
- **Kiểm tra đổi tài khoản trước khi ghi:** trước mọi `POST`, `PATCH` hoặc `DELETE`, renderer gọi `GET {path}/_me` và chặn lưu kèm yêu cầu tải lại trang nếu tab khác đã đổi người đăng nhập.
- **Giữ bản nháp khi hết phiên (`401`):** khi phiên hết hạn lúc form còn dữ liệu chưa lưu hoặc tệp đang tải lên, renderer giữ nguyên nội dung trên màn hình, hiện cảnh báo kèm liên kết mở trang đăng nhập ở tab mới, và khi quay lại tab form sẽ tự kiểm `GET {path}/_me` (cùng ngữ cảnh `ContextPicker` nếu có) đồng thời làm mới CSRF để người dùng lưu tiếp ngay.
- **Bản ghi liên quan dưới trang sửa:** khi resource khai báo `Resource.Relations`, khối quản lý bản ghi liên quan được vẽ bên ngoài `</form>` của trang sửa (không bao giờ hiện trên trang tạo mới) nên thao tác trên bản ghi con không làm mất dữ liệu đang nhập ở form cha.

:::cards
- resources/relation-managers | Quản lý bản ghi liên quan | Khai báo `NewHasMany` và `NewBelongsToMany` bên dưới trang sửa.
- forms | Form | Tổ chức khối `NewSection`, cột phụ `.Aside()` và tám builder trường nhập liệu.
- forms/validation | Kiểm tra dữ liệu | Viết phương thức `Rules()` với `validation.For`, `rule.*` và `model.Unique`.
:::
