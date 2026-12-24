---
title: Cơ sở dữ liệu và tìm kiếm
navTitle: Cơ sở dữ liệu và tìm kiếm
description: Chạy Tinoleaf PHP trên SQLite, PostgreSQL hoặc MySQL với tìm kiếm tiếng Việt không dấu tự động qua Tinoleaf\Search\Fold, SqliteFold và cách đánh chỉ mục cho bảng lớn.
order: 96
---

`Tinoleaf\Search\Search` tự động nhận diện driver cơ sở dữ liệu từ kết nối Eloquent đang mở (`sqlite`, `pgsql`, `mysql` hoặc `mariadb`). Mọi bề mặt tìm kiếm — bảng danh sách (`_rows`), danh sách chọn quan hệ (`_options`), bảng quan hệ con (`_relations`), xuất CSV có lọc (`_export`) và tìm toàn panel (`_search`) — đều khớp tiếng Việt không phân biệt dấu, chữ `đ`/`Đ`, hoa thường lẫn dạng NFC và NFD mà không cần đổi khai báo resource.

## Cấu hình kết nối trong `.env` và tự đăng ký `SqliteFold` {#drivers}

`TinoleafServiceProvider::boot()` tự gọi `SqliteFold::listen($events, $db)` để gắn hàm SQLite tất định `tinoleaf_fold()` lên mọi kết nối SQLite đang mở và mới mở. Bạn không cần thêm code khởi tạo nào khác; chỉ cần cấu hình `DB_CONNECTION` trong `.env`:

```dotenv file=".env (PostgreSQL)"
DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=shop
DB_USERNAME=postgres
```

```dotenv file=".env (MySQL / MariaDB)"
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=shop
DB_USERNAME=root
```

## API `Tinoleaf\Search\` {#api-search}

Bạn cũng có thể dùng lại bộ gấp dấu và tìm kiếm này ở các truy vấn khác trong ứng dụng Laravel:

```php check="Fold,Search,SqliteFold"
use Tinoleaf\Search\Fold;
use Tinoleaf\Search\Search;

$folded = Fold::fold('Bánh mì Đắk Lắk'); // 'banh mi dak lak'
$pattern = Fold::contains('100% SKU_01'); // '%100\% sku\_01%'

Search::apply(Product::query(), 'products', ['name', 'sku'], 'banh mi');
```

## Biểu thức tìm kiếm không dấu theo từng hệ CSDL {#sql-per-dialect}

Trên cả ba hệ CSDL, `Fold::fold()` bỏ dấu tổ hợp (`U+0300..U+036F`), gấp toàn bộ 134 chữ cái tiếng Việt (gồm `đ`/`Đ`) sang chữ ASCII thường, và `Fold::contains()` thoát `\`, `%`, `_` bằng `\` rồi bọc `%...%` trước khi bind tham số.

| Hệ CSDL | Điều kiện SQL `Tinoleaf\Search\Search` sinh ra | Trích dẫn định danh và thoát `LIKE` |
| --- | --- | --- |
| **SQLite** | `tinoleaf_fold("table"."column") like ? escape '\'` (tự lùi về `replace()` lồng nếu `SqliteFold` chưa đăng ký) | Ngoặc kép `"table"."column"`; `escape '\'` |
| **PostgreSQL** | `translate(lower(cast("table"."column" as text)), '<from>', '<to>') like ? escape '\'` | Ngoặc kép `"table"."column"`; `escape '\'`; không cần extension ngoài |
| **MySQL / MariaDB** | Chuỗi `replace()` lồng bọc ``lower(cast(`table`.`column` as char))`` + `like ? escape '\\'` | Dấu huyền `` `table`.`column` ``; `'\\'` biểu diễn một dấu `\` |

## Đánh chỉ mục cho bảng lớn {#indexing}

Tinoleaf luôn chạy các điều kiện có chỉ mục trước — `Resource::query($user)`, bộ lọc đang bật và `deleted_at IS NULL` — rồi mới chạy điều kiện tìm không dấu. Khi bật `->searchable()` hoặc `->sortable()` trên cột quan hệ `->belongsTo(..)`, Tinoleaf thực thi subquery có phạm vi trên bảng đích (`fk IN (SELECT ...)` khi tìm kiếm và scalar subquery `NULLS LAST` khi sắp xếp): hãy đánh chỉ mục B-tree trên cột khoá ngoại của bảng chính (như `orders.customer_id`, `products.category_id`) và đánh chỉ mục trên cột tiêu đề bảng đích khớp đúng biểu thức SQL tương ứng.

### Thứ tự của bảng lớn: ô trống đứng cuối {#order-index}

Khi xếp từ lớn đến nhỏ, ô trống đứng cuối trên mọi cơ sở dữ liệu. MySQL và SQLite cho kết quả đó với `DESC` thường. PostgreSQL đưa NULL lên đầu, nên với cột mà bảng cho phép NULL Tinoleaf gửi `DESC NULLS LAST` kèm khoá chính để phân thứ tự các giá trị bằng nhau. Chỉ mục chỉ dùng được cho thứ tự này khi khai cùng kiểu:

```sql
CREATE INDEX orders_due_on_idx ON orders (due_on DESC NULLS LAST, id DESC);
```

Cột không bao giờ NULL giữ `DESC` thường, chỉ mục bình thường trên `(created_at, id)` dùng được. Xếp từ nhỏ đến lớn thì không đổi: PostgreSQL để ô trống ở cuối, MySQL và SQLite để ở đầu.

### PostgreSQL: chỉ mục biểu thức `GIN` với `pg_trgm` {#postgres-index}

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX products_name_folded_trgm_idx
ON "products"
USING gin (
  translate(
    lower(cast("name" as text)),
    U&'àáạảãâầấậẩẫăằắặẳẵÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴèéẹẻẽêềếệểễÈÉẸẺẼÊỀẾỆỂỄìíịỉĩÌÍỊỈĨòóọỏõôồốộổỗơờớợởỡÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠùúụủũưừứựửữÙÚỤỦŨƯỪỨỰỬỮỳýỵỷỹỲÝỴỶỸđĐ\0300\0301\0302\0303\0306\0309\031B\0323',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiioooooooooooooooooooooooooooooooooouuuuuuuuuuuuuuuuuuuuuuyyyyyyyyyydd'
  ) gin_trgm_ops
);
```

### MySQL / MariaDB: cột sinh (generated column) và chỉ mục {#mysql-index}

```sql
ALTER TABLE `products`
  ADD COLUMN `name_folded` VARCHAR(255)
  GENERATED ALWAYS AS (
    replace(replace(lower(cast(`name` as char)), 'đ', 'd'), 'Đ', 'd')
  ) STORED,
  ADD INDEX `products_name_folded_idx` (`name_folded`),
  ADD FULLTEXT INDEX `products_name_folded_ft_idx` (`name_folded`);
```

> [!NOTE]
> Chỉ gắn `->searchable()` lên những cột văn bản thật sự cần tìm (như `name`, `sku`, `code`), kết hợp `SelectFilter` và `Resource::query($user)` có chỉ mục để thu hẹp tập dòng trước khi gấp dấu chuỗi.

:::cards
- tables/search-and-filters | Tìm kiếm và bộ lọc | Cấu hình cột `searchable()`, bộ lọc quan hệ và sắp xếp trên bảng PHP.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đọc chi tiết đặc tả tìm kiếm không dấu và thoát ký tự `LIKE`.
:::
