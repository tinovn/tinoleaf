---
title: Lớp SqliteFold và Fold
navTitle: Lớp SqliteFold và Fold
groupTitle: Hướng dẫn
description: Tăng tốc tìm kiếm tiếng Việt không dấu trên SQLite bằng Tinoleaf\Search\SqliteFold, Tinoleaf\Search\Fold và Tinoleaf\Search\Search trong PHP 8.4.
order: 53
---

Gói PHP của Tinoleaf đặt phần gộp dấu tiếng Việt trong namespace `Tinoleaf\Search` với ba lớp độc lập:

- `Tinoleaf\Search\Fold` — chuẩn hoá chữ tiếng Việt thuần PHP và thoát ký tự mẫu `LIKE`.
- `Tinoleaf\Search\SqliteFold` — đăng ký hàm SQLite tất định `tinoleaf_fold` trên `Pdo\Sqlite` (PHP 8.4) và theo dõi từng kết nối qua `WeakMap`.
- `Tinoleaf\Search\Search` — áp điều kiện tìm không dấu trên một nhóm `where(...)` cho cả SQLite, PostgreSQL và MySQL / MariaDB.

## Đăng ký `SqliteFold` {#dang-ky-sqlitefold}

`TinoleafServiceProvider` tự gọi `SqliteFold::listen($events, $db)` lúc khởi động để lắng nghe sự kiện `ConnectionEstablished` và đăng ký ngay hàm `tinoleaf_fold` trên mọi kết nối SQLite đang mở hoặc mới kết nối lại. Bạn cũng có thể đăng ký thủ công trên một kết nối cụ thể (ví dụ trong bài kiểm thử dùng kết nối SQLite trong bộ nhớ):

```php check="SqliteFold,register,isRegistered"
use Illuminate\Support\Facades\DB;
use Tinoleaf\Search\SqliteFold;

$connection = DB::connection('sqlite');
SqliteFold::register($connection);
SqliteFold::isRegistered($connection); // true
```

Trên PostgreSQL hoặc MySQL, `SqliteFold::register()` tự bỏ qua không làm gì. Trên SQLite khi một kết nối chưa đăng ký `tinoleaf_fold`, `Search::apply()` tự động lùi về chuỗi hàm `replace()` lồng quanh `lower()`, trả về kết quả giống hệt nhưng tốn nhiều phép thay chuỗi hơn.

## Dùng trực tiếp `Fold` và `Search` trong ứng dụng {#dung-go-fold}

Các lớp trong `Tinoleaf\Search` là công khai để truy vấn riêng hoặc bài test trong ứng dụng dùng chung đúng một quy tắc gộp dấu với panel:

```php check="Fold,Search,fold,contains,apply"
use App\Models\Product;
use Tinoleaf\Search\Fold;
use Tinoleaf\Search\Search;

$plain = Fold::fold('Bánh KEM Đặc'); // 'banh kem dac'
$pattern = Fold::contains($plain);   // '%banh kem dac%' đã thoát \, % và _

$query = Search::apply(Product::query(), 'products', ['name', 'sku'], 'banh mi');
```

| Thành phần công khai | Công dụng |
| --- | --- |
| `Fold::fold(string $text): string` | Bỏ dấu tổ hợp trong dải `U+0300..U+036F` (chuỗi NFD), ánh xạ 132 nguyên âm tiếng Việt có dấu cùng `đ`/`Đ` về chữ cái không dấu và hạ thường Unicode |
| `Fold::contains(string $text): string` | Bọc chuỗi trong `%...%` cho mệnh đề `LIKE ? ESCAPE '\'`, thoát `\`, `%` và `_` bằng `\` |
| `Fold::TABLE` | Bảng tra 7 chữ cái gốc (`a`, `e`, `i`, `o`, `u`, `y`, `d`) tương ứng 134 ký tự tiếng Việt có dấu |
| `SqliteFold::register($conn)` / `listen($events, $db)` / `isRegistered($conn)` | Đăng ký và kiểm tra hàm SQLite tất định `tinoleaf_fold` qua `Pdo\Sqlite::createFunction` |
| `Search::apply($query, $table, $columns, $text)` | Nối `OR` các cột tìm kiếm trong một nhóm `where(...)` theo đúng dialect SQLite / PostgreSQL / MySQL |

:::cards
- tables/search-and-filters | Tìm kiếm và bộ lọc | Kết hợp cột `->searchable()` với bộ lọc và sắp xếp trên bảng.
- getting-started/installation | Cài đặt | Xem cấu hình gói Tinoleaf PHP trên Laravel 13.
:::
