---
title: Tìm kiếm toàn panel (⌘K)
navTitle: Tìm kiếm toàn panel
description: Bật ô tìm kiếm toàn cục ⌘K / Ctrl+K trên Topbar bằng GlobalSearchColumns, GlobalSearchSubtitle và Panel.GlobalSearchPlaceholder trong Go.
order: 86
---

Tìm kiếm toàn panel đặt ô tìm **`⌘K` / `Ctrl+K`** trực tiếp trên thanh trên (`Topbar` của Tino Design System v2). Từ bất kỳ màn hình nào, người vận hành có thể gõ tiếng Việt không dấu để nhảy nhanh tới một trang trên menu hoặc mở thẳng bản ghi khớp trên nhiều resource cùng lúc.

## Khai báo cột tìm toàn cục trên `Resource` {#khai-bao-resource}

Mặc định `GlobalSearchColumns` là `nil` và resource **không** tham gia tìm kiếm toàn panel. Để bật cho một resource, khai báo `GlobalSearchColumns` trả danh sách con trỏ tới các trường chuỗi (`string` hoặc `*string`) của bản ghi mẫu `p` và tuỳ chọn `GlobalSearchSubtitle` cho dòng phụ dưới tiêu đề:

```go check="Resource,GlobalSearchColumns,GlobalSearchSubtitle"
&tinoleaf.Resource[models.Product, models.User]{
	Slug:        "products",
	Label:       "sản phẩm",
	PluralLabel: "Sản phẩm",
	GlobalSearchColumns: func(p *models.Product) []any {
		return []any{&p.Name, &p.SKU}
	},
	GlobalSearchSubtitle: func(p *models.Product) string {
		return "SKU: " + p.SKU
	},
	// ...
}
```

- Mỗi phần tử trong `GlobalSearchColumns` phải là con trỏ tới một trường cột kiểu chuỗi (`string` hoặc `*string`) của chính bản ghi mẫu `p`. Truyền giá trị `nil`, con trỏ ngoài struct hoặc cột số/ngày giờ sẽ dừng khởi động ngay tại `laravel.New`.
- `GlobalSearchSubtitle(record)` chỉ chạy trên các bản ghi đã đi qua `Query(ctx, user)`; trả chuỗi rỗng `""` (hoặc để `nil`) sẽ bỏ dòng phụ. Bộ hiển thị ghép nhãn resource phía trước dòng phụ, ví dụ `"Sản phẩm · SKU: BM-001"`.

## Tuỳ chỉnh chữ gợi ý trên `Panel` {#tuy-chon-panel}

Gọi `.GlobalSearchPlaceholder(..)` trên `Panel` để đổi dòng gợi ý xuất hiện trong ô `⌘K` và bên trong khung thả xuống:

```go check="NewPanel,Path,GlobalSearchPlaceholder"
panel := tinoleaf.NewPanel[models.User]("admin").
	Path("/admin").
	GlobalSearchPlaceholder("Tìm đơn hàng, sản phẩm, khách hàng…")
```

Nếu không gọi `.GlobalSearchPlaceholder(..)`, bộ hiển thị dùng dòng gợi ý mặc định theo ngôn ngữ đang chọn (`"Tìm bản ghi, trang…"` / `"Search records, pages…"`). Truyền chuỗi rỗng hoặc chỉ khoảng trắng sẽ bị `tinoleaf.New` từ chối lúc khởi động.

## Kiểm tra lúc khởi động (`tinoleaf.New`) {#kiem-tra-khoi-dong}

Khi `laravel.New` biên dịch panel, Tinoleaf kiểm tra mọi cột trong `GlobalSearchColumns`:

- **Đúng cột chuỗi của model:** con trỏ phải trỏ vào một cột CSDL có kiểu `string` hoặc `*string` của struct `M`.
- **Định danh SQL thuần và không trùng:** tên cột chỉ gồm chữ cái ASCII, chữ số và `_`, không lặp lại cùng một cột.
- **Chặn trường nhạy cảm:** từ chối lúc khởi động mọi cột thuộc nhóm thông tin đăng nhập, bí mật hoặc định danh cá nhân nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, `api_token`, `client_secret`, `ssn`, `cccd`, …) kèm hướng dẫn gỡ khỏi `GlobalSearchColumns`.

## Hành vi bàn phím và giao diện trên `Topbar` {#hanh-vi-giao-dien}

Bộ hiển thị dùng chung của Tinoleaf nối thẳng vào `Topbar.search` của `tino-ui` (không dựng hộp thoại giữa màn hình):

- **Tự ẩn theo quyền:** ô tìm chỉ xuất hiện khi `_schema` có trường `global_search` (người dùng có `CanViewAny` trên ít nhất một resource tìm toàn cục).
- **Phím tắt và điều hướng:** `⌘K` hoặc `Ctrl+K` mở khung tìm, `ArrowUp` / `ArrowDown` đổi mục đang chọn, `Enter` mở mục đang chọn và `Escape` đóng khung rồi trả focus về nút mở.
- **Gợi ý điều hướng nhanh + kết quả máy chủ:** trang khớp trong `navigation` (bỏ dấu tiếng Việt) hiện ngay ở đầu danh sách, tiếp đến là bản ghi từ `GET {path}/_search?q=` (chờ gõ `180 ms`, huỷ yêu cầu cũ bằng `AbortController` và lưu đệm `[panel, "global-search", q]` trong `15 giây`).
- **Nhấn `Enter` khi chưa chọn mục:** đang ở trang danh sách có cột `Searchable` thì áp ngay `?q=` cho bảng đó; ngược lại đi tới resource đầu tiên có tìm kiếm kèm `?q=`.
- **Thích ứng màn hình:** dưới `1241 px` thu gọn thành nút kính lúp; từ `767 px` trở xuống khung thả xuống mở rộng toàn màn dưới thanh trên.

## Quy tắc bảo mật trên máy chủ {#bao-mat-may-chu}

Endpoint `GET {path}/_search?q=` tuân thủ đúng hợp đồng `schema/v1/http-contract.md`:

| Quy tắc | Hành vi máy chủ |
| --- | --- |
| Xác thực và quyền panel | Bắt buộc qua phiên quản trị (`401`) cùng `Access` và `LoginGuard` (`403`) |
| Giới hạn tốc độ | Tối đa `60` yêu cầu / phút / người dùng (`429` kèm `Retry-After`) |
| Kiểm độ dài `q` | Cắt khoảng trắng hai đầu; chuỗi rỗng trả `{"hits": []}`; dài hơn `100` ký tự Unicode trả `422` |
| Phân quyền và phạm vi | Chỉ truy vấn resource thoả `CanViewAny`, đi qua `Query(ctx, user)` và tự lọc `deleted_at IS NULL` khi bật `SoftDelete` |
| Giới hạn số kết quả | Tối đa `5` bản ghi mỗi resource và tối đa `20` kết quả toàn panel |
| Đích mở `href` | Ưu tiên trang Xem (có `Infolist` và `CanView`), tiếp đến trang Sửa (`CanUpdate`), cuối cùng là trang Danh sách lọc sẵn `?q=` |

:::cards
- panels | Panel | Xem toàn bộ phương thức cấu hình `NewPanel`, gồm `.GlobalSearchPlaceholder(..)`.
- panels/boot-checks | Kiểm tra lúc khởi động | Danh sách đầy đủ các quy tắc mà `tinoleaf.New` rà soát.
- resources/scoping | Giới hạn phạm vi dòng | Cách `Query(ctx, user)` canh giữ mọi truy vấn đọc, gồm cả `_search`.
:::
