# Tinoleaf

Khu quản trị (admin panel) cho [Laravel for Rust](https://laravel.com/rust): khai báo resource, form, bảng và widget bằng Rust có kiểu; Tinoleaf phát **schema JSON v1** kèm dữ liệu mà policy cho phép, renderer React nhúng trong binary vẽ giao diện theo Tino Design System v2.

Điểm khác biệt: tiếng Việt trước (có tiếng Anh), tiền VND, tìm không dấu, giao diện Tino v2. Schema v1 không gắn với Rust: bản cho Laravel Go sau này phát cùng JSON và dùng chung renderer.

> Đang làm bản 0.1.0. Repo private, chưa đăng crates.io.

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `crates/tinoleaf` | crate lõi: kiểu schema v1; sắp có builder, provider, handler, tìm kiếm, lệnh |
| `crates/tinoleaf-react` | renderer React đã dựng, nhúng bằng `laravel::embed!("dist")` |
| `schema/v1` | hợp đồng: `tinoleaf.schema.json`, `fixtures/`, `types.gen.ts`, `http-contract.md`, `CHANGELOG.md` |
| `docs/quyet-dinh.md` | quyết định kỹ thuật và lý do |
| `scripts/watch-ecosystem.sh` | báo cáo hệ sinh thái hằng tuần (chỉ đọc) |

## Yêu cầu
- Rust ≥ 1.99 (`rust-toolchain.toml` ghim 1.99.1); `laravel-rust` ≥ 0.3.0, < 0.4.
- Sinh `schema/v1/types.gen.ts`: Node 26, pnpm 11, chạy `pnpm install` rồi `pnpm schema:types`.

## Kiểm tra
Ba bước của CI (`.github/workflows/ci-rust.yml`): `fmt --check`, `clippy -D warnings`, `test`, trên cả workspace. `cargo build -p tinoleaf` một mình không biên dịch: crate chỉ bật tính năng `database` của `laravel-rust`, app chọn driver (xem `docs/quyet-dinh.md`).

## Giấy phép
MIT.
