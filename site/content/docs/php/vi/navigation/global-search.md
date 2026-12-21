---
title: Tìm kiếm toàn panel (⌘K)
navTitle: Tìm kiếm toàn panel
description: Bật ô tìm kiếm toàn cục ⌘K / Ctrl+K trên Topbar bằng globallySearchableColumns(), globalSearchSubtitle() và Panel::globalSearchPlaceholder() trong PHP.
order: 86
---

Tìm kiếm toàn panel đặt ô tìm **`⌘K` / `Ctrl+K`** trực tiếp trên thanh trên (`Topbar` của Tino Design System v2). Từ bất kỳ màn hình nào, người vận hành có thể gõ tiếng Việt không dấu để nhảy nhanh tới một trang trên menu hoặc mở thẳng bản ghi khớp trên nhiều resource cùng lúc.

## Khai báo cột tìm toàn cục trên `Resource` {#khai-bao-resource}

Mặc định `globallySearchableColumns()` trả `[]` và resource **không** tham gia tìm kiếm toàn panel. Để bật, ghi đè `globallySearchableColumns()` và tuỳ chọn `globalSearchSubtitle(Model $record)`:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Resource,Model"
public static function globallySearchableColumns(): array
{
    return ['name', 'sku'];
}

public static function globalSearchSubtitle(Model $record): ?string
{
    /** @var \App\Models\Product $record */
    return 'Mã ' . $record->sku;
}
```

- Mỗi tên cột phải là định danh SQL thuần và khớp với cột trên bảng thật (được kiểm tĩnh ở `Panel::check()` và kiểm đối chiếu CSDL bằng `php artisan tinoleaf:check`).
- `globalSearchSubtitle($record)` chỉ chạy trên các bản ghi đã đi qua `Resource::query($user)`; trả `null` hoặc `''` sẽ bỏ dòng phụ.

## Tuỳ chỉnh chữ gợi ý trên `Panel` {#tuy-chon-panel}

Gọi `->globalSearchPlaceholder(...)` trên `Panel` trong `PanelProvider`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->id('admin')
    ->path('/admin')
    ->globalSearchPlaceholder('Tìm đơn hàng, sản phẩm, khách hàng…');
```

Nếu không đặt, bộ hiển thị dùng dòng gợi ý mặc định theo ngôn ngữ (`"Tìm bản ghi, trang…"` / `"Search records, pages…"`). Chuỗi rỗng hoặc chỉ khoảng trắng bị `Panel::check()` từ chối lúc `boot()`.

## Kiểm tra lúc khởi động (`Panel::check()`) {#kiem-tra-khoi-dong}

- **Định danh SQL thuần và không trùng:** tên cột chỉ gồm chữ cái ASCII, chữ số và `_`, không lặp lại.
- **Chặn cột nhạy cảm:** từ chối lúc `boot()` mọi cột nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, `api_token`, `client_secret`, `ssn`, `cccd`, …).

## Hành vi bàn phím và giao diện trên `Topbar` {#hanh-vi-giao-dien}

- **Tự ẩn theo quyền:** ô tìm chỉ hiện khi `_schema` có `global_search` (người dùng qua `Policy::viewAny` trên ít nhất một resource bật tìm toàn cục).
- **Phím tắt và điều hướng:** `⌘K` / `Ctrl+K` mở khung tìm, `ArrowUp` / `ArrowDown` chọn mục, `Enter` mở mục đang chọn, `Escape` đóng và trả focus.
- **Gợi ý điều hướng nhanh + kết quả máy chủ:** trang khớp trong `navigation` (bỏ dấu tiếng Việt) hiện ở đầu danh sách, tiếp đến là bản ghi từ `GET {path}/_search?q=` (debounce `180 ms`, huỷ yêu cầu cũ bằng `AbortController`, cache `15 giây`).

## Quy tắc bảo mật trên máy chủ {#bao-mat-may-chu}

Endpoint `GET {path}/_search?q=` tuân thủ `schema/v1/http-contract.md`:

| Quy tắc | Hành vi máy chủ |
| --- | --- |
| Xác thực và quyền panel | Bắt buộc qua phiên (`401`) cùng `access` và `loginGuard` (`403`) |
| Giới hạn tốc độ | Tối đa `60` yêu cầu / phút / người dùng (`429` kèm `Retry-After`) |
| Kiểm độ dài `q` | Cắt khoảng trắng hai đầu; chuỗi rỗng trả `{"hits": []}`; dài hơn `100` ký tự Unicode trả `422` |
| Phân quyền và phạm vi | Chỉ truy vấn resource thoả `Policy::viewAny`, đi qua `Resource::query($user)` và lọc `deleted_at IS NULL` khi dùng `SoftDeletes` |
| Giới hạn số kết quả | Tối đa `5` bản ghi mỗi resource và tối đa `20` kết quả toàn panel |
| Đích mở `href` | Ưu tiên trang Xem (có `infolist()` và `Policy::view`), tiếp đến trang Sửa (`Policy::update`), cuối cùng là trang Danh sách lọc sẵn `?q=` |

:::cards
- panels | Panel | Xem toàn bộ phương thức cấu hình `Panel`, gồm `globalSearchPlaceholder()`.
- panels/boot-checks | Kiểm tra lúc khởi động | Danh sách quy tắc mà `Panel::check()` và `php artisan tinoleaf:check` rà soát.
- resources/scoping | Giới hạn phạm vi dòng | Cách `Resource::query($user)` canh giữ mọi truy vấn đọc, gồm cả `_search`.
:::
