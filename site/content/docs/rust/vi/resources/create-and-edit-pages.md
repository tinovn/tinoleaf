---
title: Trang tạo và sửa
navTitle: Trang tạo và sửa
description: Xử lý struct CreateInput và UpdateInput sửa một phần với Sometimes<T>, tuỳ biến create/update/delete và bảo vệ phiên làm việc trên form.
order: 33
---

Trang tạo mới (`{path}/{slug}/create`) và trang chỉnh sửa (`{path}/{slug}/{key}/edit`) cùng vẽ biểu mẫu từ `Resource::form`, còn mọi thao tác ghi dữ liệu đi qua hai struct input có kiểm kiểu và các hàm lưu bất đồng bộ của `Resource`.

## Struct input khi tạo và khi sửa một phần {#struct-input}

Tinoleaf tách dữ liệu tạo mới và chỉnh sửa thành hai kiểu liên kết `CreateInput` và `UpdateInput` gắn `#[laravel::input(fills = Model)]` để chặn hoàn toàn việc gán trường ngoài khai báo:

{{snippet:product-input}}

Khi gửi `PATCH {path}/_records/{slug}/{key}`, renderer **chỉ gửi những trường người dùng vừa sửa**. Bọc trường trong `laravel::validation::Sometimes<T>` giúp giữ nguyên giá trị đang có trong CSDL cho các trường vắng mặt, đồng thời `unique(Product::sku, ignore = route("key"))` bỏ qua chính bản ghi đang sửa khi kiểm tra trùng mã:

{{snippet:product-update-input}}

## Tuỳ biến thao tác lưu và xoá (`create`, `update`, `delete`) {#thao-tac-ghi}

Mọi lệnh ghi đều chạy qua `Resource::create`, `Resource::update` và `Resource::delete` bên trong transaction trên kết nối CSDL của model (tắt được bằng [`TRANSACTIONAL`](#khong-giao-dich)):

- Dùng `create!(Model { ..input })`, `update!(record { ..input })` và `record.delete()` giúp giữ đầy đủ hook, sự kiện và mốc thời gian `created_at` / `updated_at` của ORM.
- Bạn có thể kiểm tra ràng buộc nghiệp vụ trước khi ghi hoặc xoá. Ví dụ trong `examples/shop`, `CategoryResource::delete` chặn xoá bằng mã HTTP `409` kèm thông báo số lượng sản phẩm còn nằm trong danh mục:

{{snippet:category-delete}}

## Ghi qua dịch vụ khác (`TRANSACTIONAL`) {#khong-giao-dich}

Nếu các hàm ghi gửi dữ liệu sang một dịch vụ khác qua HTTP, giao dịch mặc định sẽ giữ một kết nối CSDL suốt thời gian chờ mạng. Đặt `TRANSACTIONAL` thành `false` để Tinoleaf không mở giao dịch quanh `create`, `update`, `delete`, sửa ô trên bảng, action tự định nghĩa và thao tác thùng rác, kể cả khi resource là bản ghi con trong quản lý quan hệ `has_many`:

```rust check="TRANSACTIONAL,Resource"
impl Resource for InvoiceResource {
    const TRANSACTIONAL: bool = false;
    // ...
}
```

Quyền, phạm vi `query(user)`, phiên bản bản ghi và dữ liệu nhập vẫn được kiểm theo đúng thứ tự như trước.

> [!WARNING]
> Khi không có giao dịch, **hàm ghi của bạn tự lo việc dở dang**: Tinoleaf không hoàn tác gì khi một lần ghi dừng giữa chừng.

- **Ghi lặp hoặc ghi dở:** dùng khoá chống lặp (idempotency key) hoặc bước đối soát ở dịch vụ nhận. Hàm nào còn ghi vào CSDL của ứng dụng thì tự mở giao dịch cho phần đó.
- **Bản ghi rời phạm vi:** bản ghi không còn nằm trong `query(user)` sau khi ghi vẫn trả `403`, nhưng thay đổi đã ghi thì giữ nguyên.
- **Thao tác nhiều dòng:** một dòng lỗi thì các dòng đã làm trước đó giữ nguyên kết quả.
- **`CONFLICT_CHECK`:** phiên bản vẫn được so, nhưng không khoá dòng. Hai người lưu cùng một lúc có thể cùng qua bước so, nên dịch vụ nhận phải kiểm lần cuối.
- **Phần Tinoleaf vẫn tự ghi vào CSDL:** `soft_delete_column`, cột thứ tự của `.reorderable(..)`, bảng nối của `belongs_to_many` và khoá ngoại của bản ghi con `has_many`.
- **Nhập CSV:** `import_csv(..)` cần giao dịch để giữ tất cả hoặc không giữ dòng nào, nên `Panel::check` từ chối dùng chung với `TRANSACTIONAL = false`.

## Lưu và tạo tiếp (`CREATE_ANOTHER`) {#luu-va-tao-tiep}

Bật `const CREATE_ANOTHER: bool = true;` trên `Resource` để trang tạo mới `{path}/{slug}/create` (khi người dùng có quyền `can_create`) hiển thị thêm nút phụ **Lưu và tạo tiếp**. Gắn `.keep_on_create_another()` lên các trường phân loại muốn giữ lại giá trị giữa hai lần nhập liên tiếp (áp dụng cho 14 loại trường không phải tệp; bị chặn ở kiểu dữ liệu và `Panel::check` đối với `FileUpload` và các trường nhạy cảm như mật khẩu, token, khoá bí mật):

```rust check="CREATE_ANOTHER,Select,make,relationship,keep_on_create_another"
const CREATE_ANOTHER: bool = true;

let category = Select::make(Product::category_id)
    .relationship(Category::name)
    .keep_on_create_another();
```

Sau khi bản ghi mới lưu thành công (`201`), trình duyệt giữ nguyên trang tạo, đặt lại các trường khác về mặc định, tính lại `visible_when` / `disabled_when` theo giá trị được giữ, cập nhật mốc sạch để rời trang ngay không bị hỏi nhầm, đưa tiêu điểm về ô đầu tiên và hiện thông báo có liên kết mở bản ghi vừa tạo.

## Tiêu đề trang sửa và an toàn phiên trên trình duyệt {#an-toan-phien}

- **Tiêu đề trang sửa:** khi mở `{path}/{slug}/{key}/edit` (cần cả `can_view_any` và `can_view`), Tinoleaf lấy giá trị cột đầu tiên của bảng làm tiêu đề nếu đó là `TextColumn` trực tiếp của model; nếu không sẽ hiển thị nhãn resource kèm khoá.
- **Kiểm tra đổi tài khoản trước khi ghi:** trước mỗi lệnh `POST`, `PATCH` hoặc `DELETE`, renderer gọi `GET {path}/_me`. Nếu ở một tab khác người dùng đã đăng xuất rồi đăng nhập tài khoản khác, trang sẽ chặn lưu và yêu cầu tải lại thay vì ghi nhầm dưới tên người mới.
- **Giữ dữ liệu nháp khi hết phiên (`401`):** nếu phiên hết hạn khi form đang có nội dung chưa lưu hoặc tệp đang tải lên, renderer giữ nguyên chữ trên màn hình, hiện cảnh báo kèm liên kết mở trang đăng nhập ở tab mới; khi quay lại tab form, renderer tự kiểm `GET {path}/_me` (cùng ngữ cảnh `ContextPicker` nếu có) và làm mới token CSRF để bấm lưu tiếp ngay nếu đúng cùng người dùng.
- **Bản ghi liên quan dưới trang sửa:** nếu resource khai báo `Resource::relations()`, khối quản lý bản ghi liên quan được vẽ ngay bên dưới `</form>` của trang sửa (không bao giờ hiện trên trang tạo mới) và mở hộp thoại riêng nên thao tác trên bản ghi con không làm mất dữ liệu đang gõ dở trên form cha.

:::cards
- resources/relation-managers | Quản lý bản ghi liên quan | Quản lý bản ghi `has_many` và `belongs_to_many` ngay dưới trang sửa.
- forms | Form | Tổ chức khối `Section`, cột phụ `.aside()` và tám loại trường nhập liệu.
- forms/validation | Kiểm tra dữ liệu | Khai báo luật kiểm tra trên struct input và kiểm tra khoá ngoại.
:::
