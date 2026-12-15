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

## Tiêu đề trang sửa và an toàn phiên trên trình duyệt {#an-toan-phien}

- **Tiêu đề trang sửa:** mở `{path}/{slug}/{key}/edit` đòi hỏi cả `CanViewAny` và `CanView(record)`, lấy giá trị cột đầu tiên của bảng làm tiêu đề nếu đó là `TextColumn` trực tiếp của model (nếu không thì dùng `{Label} #{key}`).
- **Kiểm tra đổi tài khoản trước khi ghi:** trước mọi `POST`, `PATCH` hoặc `DELETE`, renderer gọi `GET {path}/_me` và tải lại trang nếu tab khác đã đổi người đăng nhập.
- **Giữ bản nháp khi hết phiên (`401`):** khi phiên hết hạn lúc form còn dữ liệu chưa lưu, renderer giữ nguyên nội dung trên màn hình và mở tab đăng nhập mới để người dùng đăng nhập lại rồi lưu tiếp.
- **Bản ghi liên quan dưới trang sửa:** khi resource khai báo `Resource.Relations`, khối quản lý bản ghi liên quan được vẽ bên ngoài `</form>` của trang sửa (không bao giờ hiện trên trang tạo mới) nên thao tác trên bản ghi con không làm mất dữ liệu đang nhập ở form cha.

:::cards
- resources/relation-managers | Quản lý bản ghi liên quan | Khai báo `NewHasMany` và `NewBelongsToMany` bên dưới trang sửa.
- forms | Form | Tổ chức khối `NewSection`, cột phụ `.Aside()` và tám builder trường nhập liệu.
- forms/validation | Kiểm tra dữ liệu | Viết phương thức `Rules()` với `validation.For`, `rule.*` và `model.Unique`.
:::
