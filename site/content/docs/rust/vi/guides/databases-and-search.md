---
title: Cơ sở dữ liệu và tìm kiếm
navTitle: Cơ sở dữ liệu và tìm kiếm
description: Chạy Tinoleaf Rust trên SQLite, PostgreSQL hoặc MySQL với tìm kiếm tiếng Việt không dấu tự động và cách đánh chỉ mục cho bảng lớn.
order: 96
---

Tinoleaf tự động nhận diện hệ quản trị cơ sở dữ liệu từ kết nối đang dùng của `laravel-rust` (`SQLite`, `PostgreSQL` hoặc `MySQL` / `MariaDB`). Mọi bề mặt tìm kiếm — bảng danh sách (`_rows`), danh sách chọn quan hệ (`_options`), bảng quan hệ con và tuỳ chọn đính kèm (`_relations`), xuất CSV có lọc (`_export`) và tìm toàn panel (`_search`) — đều khớp tiếng Việt không phân biệt dấu, chữ `đ`/`Đ`, hoa thường lẫn dạng dựng sẵn NFC và tổ hợp NFD mà không cần đổi một dòng code resource nào.

## Chọn driver cơ sở dữ liệu {#drivers}

Crate `tinoleaf` chỉ bật tính năng cơ sở `database` của `laravel-rust`; ứng dụng của bạn tự bật tính năng driver tương ứng trong `Cargo.toml`:

```toml file="Cargo.toml"
[dependencies]
# Chọn một hoặc nhiều driver: database-sqlite, database-postgres, database-mysql
laravel-rust = { version = ">=0.5.0, <0.6", default-features = false, features = ["database-postgres", "inertia", "minijinja"] }
```

Khai báo `DB_CONNECTION` và `DATABASE_URL` trong `.env` (xem mẫu đầy đủ tại `examples/shop/.env.postgres.example` và `examples/shop/.env.mysql.example`):

```dotenv file=".env (PostgreSQL)"
DB_CONNECTION=pgsql
DATABASE_URL=postgres://postgres@127.0.0.1:5432/shop
```

```dotenv file=".env (MySQL / MariaDB)"
DB_CONNECTION=mysql
DATABASE_URL=mysql://root@127.0.0.1:3306/shop
```

## Biểu thức tìm kiếm không dấu theo từng hệ CSDL {#sql-per-dialect}

Trên cả ba hệ CSDL, Tinoleaf luôn chuẩn hoá chuỗi người dùng nhập trong Rust (`crates/tinoleaf/src/search/normalize.rs`, hàm `fold()`): bỏ toàn bộ dấu tổ hợp Unicode (`U+0300..U+036F`), gấp 134 nguyên âm có dấu cùng `đ`/`Đ` về chữ ASCII thường và thoát các ký tự đại diện `LIKE` (`%`, `_`, `\`) trước khi bind tham số. Nhờ đó các chuỗi như `100%`, `SKU_01` hay `a\b` luôn khớp đúng chính nó, không khớp tràn sang `1000` hay `SKU901`.

Ở phía cột CSDL, `crates/tinoleaf/src/search/sql.rs` (`folded_column_sql()`) sinh biểu thức theo dialect từ đúng hai bảng `FOLD` và `MARKS` trong `crates/tinoleaf/src/search/normalize.rs`:

| Hệ CSDL | Biểu thức cột Tinoleaf sinh ra | Trích dẫn định danh và thoát `LIKE` |
| --- | --- | --- |
| **SQLite** | Chuỗi `replace()` lồng theo `MARKS` và `FOLD` bọc `lower("table"."column")` | Ngoặc kép `"table"."column"`; `LIKE ? ESCAPE '\'` |
| **PostgreSQL** | Một lời gọi duy nhất `translate(lower(cast("table"."column" as text)), '<from>', '<to>')` sinh từ `translate_tables()` | Ngoặc kép `"table"."column"`; không cần cài extension hay quyền superuser |
| **MySQL / MariaDB** | Chuỗi `replace()` lồng theo `MARKS` và `FOLD` bọc ``lower(cast(`table`.`column` as char))`` | Dấu huyền `` `table`.`column` ``; ràng buộc tham số `LIKE` thoát bằng dấu `\` |

Do hàm chuẩn `translate(str, from, to)` của PostgreSQL tự xoá mọi ký tự nằm ở cuối `from` vượt quá độ dài của `to`, việc nối 8 dấu tổ hợp tiếng Việt (`U+0300`, `U+0301`, `U+0302`, `U+0303`, `U+0306`, `U+0309`, `U+031B`, `U+0323`) vào cuối `from` giúp gấp sạch cả chuỗi NFC (`Bánh mì Đắk Lắk`) lẫn NFD (`Ba\u0301nh mi\u0300`) chỉ trong một lời gọi hàm.

## Đánh chỉ mục cho bảng lớn {#indexing}

Tinoleaf luôn chạy các điều kiện có chỉ mục trước — `Resource::query(user)`, bộ lọc đang bật và `deleted_at IS NULL` — rồi mới áp mệnh đề `.searchable()`. Khi bật `.searchable()` hoặc `.sortable()` trên cột quan hệ `.belongs_to(..)`, Tinoleaf thực thi subquery có phạm vi trên bảng đích (`fk IN (SELECT ...)` khi tìm kiếm và scalar subquery `NULLS LAST` khi sắp xếp): hãy luôn đánh chỉ mục B-tree trên cột khoá ngoại của bảng chính (như `orders.customer_id`, `products.category_id`) và cột tiêu đề trên bảng đích khi bảng lên hàng trăm nghìn dòng.

### Thứ tự của bảng lớn: ô trống đứng cuối {#order-index}

Khi xếp từ lớn đến nhỏ, ô trống đứng cuối trên mọi cơ sở dữ liệu. MySQL và SQLite cho kết quả đó với `DESC` thường. PostgreSQL đưa NULL lên đầu, nên với trường kiểu `Option<_>` Tinoleaf gửi `DESC NULLS LAST` kèm khoá chính để phân thứ tự các giá trị bằng nhau. Chỉ mục chỉ dùng được cho thứ tự này khi khai cùng kiểu:

```sql
CREATE INDEX orders_due_on_idx ON orders (due_on DESC NULLS LAST, id DESC);
```

Cột không bao giờ NULL giữ `DESC` thường, chỉ mục bình thường trên `(created_at, id)` dùng được. Xếp từ nhỏ đến lớn thì không đổi: PostgreSQL để ô trống ở cuối, MySQL và SQLite để ở đầu.

### PostgreSQL: chỉ mục biểu thức `GIN` với `pg_trgm` {#postgres-index}

Bật `pg_trgm` một lần trên cơ sở dữ liệu và tạo chỉ mục biểu thức `GIN` trực tiếp trên biểu thức `translate(lower(cast(... as text)), '<from>', '<to>')` lấy từ `crates/tinoleaf/src/search/normalize.rs` (`translate_tables()`) và `crates/tinoleaf/src/search/sql.rs` (`folded_column_sql()`):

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

Vì `translate(...)` là hàm `IMMUTABLE` chuẩn và `gin_trgm_ops` hỗ trợ cả `LIKE '%...%'` lẫn `ILIKE '%...%'`, bộ lập kế hoạch PostgreSQL dùng thẳng chỉ mục biểu thức này mà không cần cài `unaccent` hay tạo hàm SQL tự định nghĩa. Luôn lấy đúng chuỗi `<from>` và `<to>` từ `FOLD` và `MARKS` trong `crates/tinoleaf/src/search/normalize.rs` để biểu thức chỉ mục khớp hoàn toàn với câu truy vấn.

### MySQL / MariaDB: cột sinh (generated column) và chỉ mục {#mysql-index}

MySQL không có chỉ mục trigram `GIN`, và chỉ mục B-tree thông thường không tăng tốc được truy vấn `LIKE '%...%'` có dấu `%` ở đầu. Với bảng MySQL lớn mà ứng dụng cần tìm tiền tố, so khớp chính xác hoặc full-text trên văn bản tiếng Việt đã gấp dấu, hãy tạo cột sinh (`GENERATED ALWAYS AS (...) STORED`) dùng đúng chuỗi `nested_replace` từ `crates/tinoleaf/src/search/sql.rs` và `normalize.rs`, sau đó đánh chỉ mục lên cột sinh đó:

```sql
ALTER TABLE `products`
  ADD COLUMN `name_folded` VARCHAR(255)
  GENERATED ALWAYS AS (
    -- Đúng chuỗi replace(...) lồng theo MARKS + FOLD bọc lower(cast(`name` as char))
    -- định nghĩa trong crates/tinoleaf/src/search/sql.rs và normalize.rs
    replace(replace(lower(cast(`name` as char)), 'đ', 'd'), 'Đ', 'd')
  ) STORED,
  ADD INDEX `products_name_folded_idx` (`name_folded`),
  ADD FULLTEXT INDEX `products_name_folded_ft_idx` (`name_folded`);
```

> [!NOTE]
> Chỉ gắn `.searchable()` cho những cột văn bản quản trị viên thật sự cần tìm (như `name`, `sku`, `code`), kết hợp bộ lọc `SelectFilter` và phạm vi `query(user)` có chỉ mục để thu hẹp tập dòng trước khi so khớp chuỗi.

## Chạy bộ kiểm thử trên cả ba hệ CSDL {#testing-matrix}

Cả bộ test của crate `tinoleaf` lẫn `examples/shop` mặc định chạy SQLite và chuyển sang PostgreSQL hoặc MySQL khi đặt biến môi trường `TINOLEAF_TEST_DATABASE_URL` (có thể kèm `TINOLEAF_TEST_DB_CONNECTION=pgsql|mysql`):

```sh
# SQLite (mặc định)
cargo test -p tinoleaf --locked

# PostgreSQL
TINOLEAF_TEST_DATABASE_URL="postgres://postgres@127.0.0.1:5432/tinoleaf_test" \
  cargo test -p tinoleaf --locked

# MySQL
TINOLEAF_TEST_DATABASE_URL="mysql://root@127.0.0.1:3306/tinoleaf_test" \
  cargo test -p tinoleaf --locked
```

:::cards
- tables/search-and-filters | Tìm kiếm và bộ lọc | Cấu hình cột `.searchable()`, bộ lọc quan hệ và sắp xếp trên bảng.
- getting-started/installation | Cài đặt | Xem lại tính năng driver, đăng ký provider và các bước khởi tạo.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đọc chi tiết đặc tả tìm kiếm không dấu và thoát ký tự `LIKE` ở mục §5.
:::
