---
title: Gói sqlitefold và fold
navTitle: Gói sqlitefold và fold
groupTitle: Hướng dẫn
description: Tăng tốc tìm kiếm tiếng Việt không dấu trên SQLite bằng hai gói con github.com/tinovn/tinoleaf/go/sqlitefold và github.com/tinovn/tinoleaf/go/fold.
order: 53
---

Module Go của Tinoleaf tách phần gộp dấu tiếng Việt thành hai gói con độc lập để gói lõi `tinoleaf` không bị ràng buộc cứng vào driver SQLite:

- `github.com/tinovn/tinoleaf/go/fold` — chuẩn hoá chữ tiếng Việt thuần Go và thoát ký tự mẫu `LIKE`.
- `github.com/tinovn/tinoleaf/go/sqlitefold` — đăng ký hàm SQLite tất định `tinoleaf_fold` trên driver `modernc.org/sqlite`.

## Đăng ký `go/sqlitefold` {#dang-ky-sqlitefold}

Thêm dòng import trống trong `bootstrap/app.go` cạnh driver `go.laravel.com/db/sqlite`:

```go file="bootstrap/app.go" check="New"
import (
	tinoleaf "github.com/tinovn/tinoleaf/go"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"
)
```

Trong hàm `init()`, `sqlitefold` gọi `sqlite.RegisterDeterministicScalarFunction("tinoleaf_fold", 1, ...)` trên `modernc.org/sqlite` và bật cờ nguyên tử báo cho bộ tạo truy vấn của `tinoleaf` dùng `tinoleaf_fold(cột)`.

Nếu ứng dụng chạy trên PostgreSQL hay MySQL—hoặc không import `sqlitefold`—gói lõi hoàn toàn không kéo `modernc.org/sqlite` vào binary. Trên SQLite khi thiếu `sqlitefold`, Tinoleaf tự động lùi về chuỗi hàm `replace()` lồng quanh `lower()`, trả về kết quả giống hệt nhưng tốn nhiều phép thay chuỗi hơn.

## Dùng trực tiếp `go/fold` trong ứng dụng {#dung-go-fold}

Gói `github.com/tinovn/tinoleaf/go/fold` xuất công khai các hàm chuẩn hoá để truy vấn riêng hoặc bài test trong ứng dụng dùng chung đúng một quy tắc gộp dấu với panel:

```go check="Fold,Contains,Table,Letter"
import "github.com/tinovn/tinoleaf/go/fold"

plain := fold.Fold("Bánh KEM Đặc") // "banh kem dac"
pattern := fold.Contains(plain)    // "%banh kem dac%" đã thoát \, % và _
```

| Hàm / biến xuất công khai | Công dụng |
| --- | --- |
| `fold.Fold(s string) string` | Bỏ dấu tổ hợp trong dải `U+0300..U+036F` (chuỗi NFD), ánh xạ 132 nguyên âm tiếng Việt có dấu cùng `đ`/`Đ` về chữ cái không dấu và chuyển chữ thường |
| `fold.Contains(s string) string` | Bọc `s` trong `%...%` cho `LIKE ? ESCAPE '\'`, thoát `\`, `%` và `_` bằng `\` |
| `fold.Table` (`[]fold.Letter`) | Bảng tra 7 chữ cái gốc (`a`, `e`, `i`, `o`, `u`, `y`, `d`) tương ứng 134 ký tự tiếng Việt có dấu |

:::cards
- tables/search-and-filters | Tìm kiếm và bộ lọc | Kết hợp cột `.Searchable()` với bộ lọc và sắp xếp trên bảng.
- getting-started/installation | Cài đặt | Xem cấu hình `bootstrap/app.go` hoàn chỉnh kèm `sqlitefold`.
:::
