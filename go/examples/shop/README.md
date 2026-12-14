# Shop: app mẫu của Tinoleaf bản Go

Một tiệm bánh chạy trên Laravel Go (bản chép starter `laravel/go` nhánh `0.x`, commit `31fc80cac8`, giữ Inertia và
trang Welcome; giấy phép MIT ở `LICENSE.md`), có panel quản trị Tinoleaf ở `/admin`. Shop là test tích hợp của
Tinoleaf bản Go, nguồn đoạn mã Go cho trang tài liệu và máy chủ cho test e2e của renderer (cùng ca với Shop Rust ở
`examples/shop`). Không phát hành. Chạy trên SQLite.

Module riêng `github.com/tinovn/tinoleaf/go/examples/shop`, dùng Tinoleaf trong repo qua
`replace github.com/tinovn/tinoleaf/go => ../..`.

Khác starter: driver SQLite thay PostgreSQL (`bootstrap/app.go`, `.env.example`, `tests/tests.go`), đường import
đổi theo tên module, thêm `tinoleaf.New(..)` vào `Packages`.
