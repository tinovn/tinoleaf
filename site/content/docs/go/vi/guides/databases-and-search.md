---
title: Cơ sở dữ liệu và tìm kiếm
navTitle: Cơ sở dữ liệu và tìm kiếm
description: Chạy Tinoleaf Go trên SQLite, PostgreSQL hoặc MySQL với tìm kiếm tiếng Việt không dấu tự động và cách đánh chỉ mục cho bảng lớn.
order: 96
---

Tinoleaf tự động nhận diện dialect cơ sở dữ liệu từ kết nối `go.laravel.com/db` đang mở (`SQLite`, `Postgres`, `MySQL` hoặc `MariaDB`). Mọi bề mặt tìm kiếm — bảng danh sách (`_rows`), danh sách chọn quan hệ (`_options`), bảng quan hệ con và tuỳ chọn đính kèm (`_relations`), xuất CSV có lọc (`_export`) và tìm toàn panel (`_search`) — đều khớp tiếng Việt không phân biệt dấu, chữ `đ`/`Đ`, hoa thường lẫn dạng dựng sẵn NFC và tổ hợp NFD mà không cần đổi khai báo resource.

## Đăng ký driver cơ sở dữ liệu {#drivers}

Đăng ký các driver ứng dụng sử dụng trong `bootstrap/app.go` (`laravel.Options.Drivers`). Chỉ giữ import trống `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` khi ứng dụng dùng SQLite; PostgreSQL và MySQL không cần kéo `modernc.org/sqlite`:

```go file="bootstrap/app.go" check="New"
import (
	laravel "go.laravel.com"
	"go.laravel.com/db"
	"go.laravel.com/db/mysql"
	"go.laravel.com/db/postgres"
	"go.laravel.com/db/sqlite"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"
)

// Trong laravel.Options:
// Drivers: []db.Driver{sqlite.Driver, postgres.Driver, mysql.Driver},
// Packages: []laravel.Package{tinoleaf.New(admin.Panel())},
```

Đặt `DATABASE_URL` trong `.env` (xem mẫu đầy đủ tại `go/examples/shop/.env.postgres.example` và `go/examples/shop/.env.mysql.example`):

```dotenv file=".env (PostgreSQL)"
DATABASE_URL=postgres://postgres@127.0.0.1:5432/shop
```

```dotenv file=".env (MySQL / MariaDB)"
DATABASE_URL=mysql://root@127.0.0.1:3306/shop
```

## Biểu thức tìm kiếm không dấu theo từng hệ CSDL {#sql-per-dialect}

Trên cả ba hệ CSDL, Tinoleaf luôn chuẩn hoá từ khoá bằng `fold.Contains(fold.Fold(text))` trong `github.com/tinovn/tinoleaf/go/fold`: gỡ dấu tổ hợp (`U+0300..U+036F`), gấp toàn bộ 134 nguyên âm có dấu cùng `đ`/`Đ` sang chữ ASCII thường và thoát các ký tự đại diện `LIKE` (`\`, `%`, `_`) trước khi bind tham số. Nhờ vậy chuỗi như `100%`, `SKU_01` hay `a\b` luôn khớp đúng chính nó, không khớp tràn sang `1000` hay `SKU901`.

Ở phía cột SQL, hàm `searchedColumn()` trong `go/search.go` sinh biểu thức theo dialect từ `fold.Table` (`go/fold`) và mảng `marks` (`go/search.go`):

| Hệ CSDL | Điều kiện SQL Tinoleaf sinh ra | Trích dẫn định danh và thoát `LIKE` |
| --- | --- | --- |
| **SQLite** | `tinoleaf_fold("table"."column") like ? escape '\'` (hoặc `replace()` lồng quanh `lower("table"."column")` khi không import `sqlitefold`) | Ngoặc kép `"table"."column"`; `escape '\'` |
| **PostgreSQL** | `translate(lower(cast("table"."column" as text)), '<from>', '<to>') like ? escape '\'` sinh một lần từ `translateTables()` | Ngoặc kép `"table"."column"`; `escape '\'`; không cần extension ngoài |
| **MySQL / MariaDB** | Chuỗi `replace()` lồng theo `marks` và `fold.Table` bọc ``lower(cast(`table`.`column` as char))`` + `like ? escape '\\'` | Dấu huyền `` `table`.`column` ``; trong chuỗi MySQL, `'\\'` biểu diễn một dấu `\` |

Vì `translate(str, from, to)` của PostgreSQL tự xoá mọi ký tự nằm ở cuối `from` vượt quá độ dài của `to`, nối 8 dấu tổ hợp tiếng Việt (`U+0300`, `U+0301`, `U+0302`, `U+0303`, `U+0306`, `U+0309`, `U+031B`, `U+0323`) vào cuối `from` giúp gấp sạch cả chuỗi NFC (`Bánh mì Đắk Lắk`) lẫn NFD (`Ba\u0301nh mi\u0300`) chỉ trong một lời gọi hàm.

## Đánh chỉ mục cho bảng lớn {#indexing}

Tinoleaf luôn chạy các điều kiện có chỉ mục trước — `Resource.Query(ctx, user)`, bộ lọc đang bật và `deleted_at IS NULL` — rồi mới chạy biểu thức `.Searchable()`. Khi bật `.Searchable()` hoặc `.Sortable()` trên cột quan hệ `BelongsTo`, Tinoleaf chạy subquery có phạm vi trên bảng đích (`fk IN (SELECT ...)` khi tìm kiếm và scalar subquery `NULLS LAST` khi sắp xếp): hãy đánh chỉ mục B-tree trên cột khoá ngoại của bảng chính (như `orders.customer_id`, `products.category_id`) và đánh chỉ mục trên cột tiêu đề bảng đích khớp đúng biểu thức Tinoleaf sinh ra.

### Thứ tự của bảng lớn: ô trống đứng cuối {#order-index}

Khi xếp từ lớn đến nhỏ, ô trống đứng cuối trên mọi cơ sở dữ liệu. MySQL và SQLite cho kết quả đó với `DESC` thường. PostgreSQL đưa NULL lên đầu, nên với trường kiểu con trỏ Tinoleaf gửi `DESC NULLS LAST` kèm khoá chính để phân thứ tự các giá trị bằng nhau. Chỉ mục chỉ dùng được cho thứ tự này khi khai cùng kiểu:

```sql
CREATE INDEX orders_due_on_idx ON orders (due_on DESC NULLS LAST, id DESC);
```

Cột không bao giờ NULL giữ `DESC` thường, chỉ mục bình thường trên `(created_at, id)` dùng được. Xếp từ nhỏ đến lớn thì không đổi: PostgreSQL để ô trống ở cuối, MySQL và SQLite để ở đầu.

### PostgreSQL: chỉ mục biểu thức `GIN` với `pg_trgm` {#postgres-index}

Bật `pg_trgm` một lần trên cơ sở dữ liệu và tạo chỉ mục biểu thức `GIN` trực tiếp trên biểu thức `translate(lower(cast(... as text)), '<from>', '<to>')` lấy từ `go/fold` (`fold.Table`) và `go/search.go` (`marks`, `translateTables()`):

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

`translate(...)` là hàm `IMMUTABLE` dựng sẵn của PostgreSQL và `gin_trgm_ops` tăng tốc trực tiếp câu `LIKE '%...%'` mà không cần `unaccent` hay hàm SQL tuỳ biến. Luôn lấy đúng chuỗi `<from>` và `<to>` từ `fold.Table` (`go/fold`) và `marks` (`go/search.go`) để chỉ mục khớp hoàn toàn câu truy vấn.

### MySQL / MariaDB: cột sinh (generated column) và chỉ mục {#mysql-index}

MySQL không có chỉ mục trigram `GIN`, và chỉ mục B-tree không tăng tốc được truy vấn `LIKE '%...%'` có ký tự `%` ở đầu. Với bảng MySQL lớn cần hỗ trợ tìm tiền tố, so khớp chính xác hoặc full-text trên văn bản đã gấp dấu, tạo cột sinh (`GENERATED ALWAYS AS (...) STORED`) dùng đúng chuỗi `nestedReplace` trong `go/search.go` và `go/fold`, rồi đánh chỉ mục lên cột đó:

```sql
ALTER TABLE `products`
  ADD COLUMN `name_folded` VARCHAR(255)
  GENERATED ALWAYS AS (
    -- Đúng chuỗi replace(...) lồng theo marks + fold.Table bọc lower(cast(`name` as char))
    -- định nghĩa trong go/search.go và go/fold
    replace(replace(lower(cast(`name` as char)), 'đ', 'd'), 'Đ', 'd')
  ) STORED,
  ADD INDEX `products_name_folded_idx` (`name_folded`),
  ADD FULLTEXT INDEX `products_name_folded_ft_idx` (`name_folded`);
```

> [!NOTE]
> Chỉ gắn `.Searchable()` lên những cột văn bản thật sự cần tìm (như `Name`, `SKU`, `Code`), kết hợp `NewSelectFilter` và `Query(ctx, user)` có chỉ mục để thu hẹp tập dòng trước khi gấp dấu chuỗi.

## Chạy bộ kiểm thử trên cả ba hệ CSDL {#testing-matrix}

Cả bộ test của module `go/` lẫn `go/examples/shop` mặc định dùng SQLite trong bộ nhớ và chuyển sang PostgreSQL hoặc MySQL khi đặt biến môi trường `TINOLEAF_TEST_DATABASE_URL`:

```sh
# SQLite (mặc định)
go test -count=1 ./...

# PostgreSQL
TINOLEAF_TEST_DATABASE_URL="postgres://postgres@127.0.0.1:5432/tinoleaf_test" \
  go test -count=1 ./...

# MySQL
TINOLEAF_TEST_DATABASE_URL="mysql://root@127.0.0.1:3306/tinoleaf_test" \
  go test -count=1 ./...
```

:::cards
- tables/search-and-filters | Tìm kiếm và bộ lọc | Cấu hình cột `.Searchable()`, bộ lọc quan hệ và sắp xếp trên bảng Go.
- tables/sqlitefold | Gói sqlitefold và fold | Xem sâu cơ chế `go/sqlitefold` và `go/fold` khi chạy SQLite.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đọc chi tiết đặc tả tìm kiếm không dấu và thoát ký tự `LIKE` ở mục §5.
:::
