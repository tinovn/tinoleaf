# Schema v1 · nhật ký thay đổi

## Luật (từ khi chốt, 14/12/2026)
- v1 chỉ được **thêm**: trường tuỳ chọn mới, loại nút mới (giá trị `type` mới), `$defs` mới, giá trị enum mới ở chỗ renderer đã bỏ qua giá trị lạ. Renderer v1 bỏ qua trường lạ và nút có `type` lạ.
- **Không** đổi tên, đổi kiểu, bỏ trường, biến trường tuỳ chọn thành bắt buộc, hay đổi nghĩa của giá trị có sẵn. Việc đó là v2, ngoài MVP 0.1.0.
- Mỗi lần thêm: sửa `tinoleaf.schema.json` + kiểu Rust ở `crates/tinoleaf/src/schema/` + fixture (`page.all-kinds.json` phải dùng mọi loại nút), chạy `pnpm schema:types`, ghi một mục dưới đây (ngày, thêm gì, vì sao), báo renderer (tds-04) và bản Go.
- Máy chủ của mọi ngôn ngữ phát cùng JSON; xem `http-contract.md`.

## 1.1 · 15/12/2026 · thêm `Boot.demo_logins`
Trường tuỳ chọn `demo_logins` (mảng 1–5 `DemoLogin`: `label`, `email`, `password`) trong `Boot`, fixture `boot.demo.json`. Lý do: Sếp muốn trang đăng nhập của demo công khai có sẵn tài khoản để thử (15/12). Rust `Panel::demo_login`, Go `Panel.DemoLogin`; renderer điền sẵn tài khoản đầu. Không đặt thì không phát, panel cũ không đổi.

## 1.0 · 14/12/2026 · chốt
Bản đầu. Nút: cột `text`, `number`, `money`, `badge`, `toggle`, `date`; lọc `select`, `ternary`; action `edit`, `delete`, `bulk_delete`; trường `text`, `textarea`, `select`, `toggle`, `number`, `money`, `date`, `datetime`; widget `stats`, `table`. Phản hồi: `Boot`, `Page`, `Rows`, `Record`, `Saved`, `Options`, `ActionResult`, `Me`, `Error`, `ValidationError`, `StatsData`, `TableWidgetData`; thân gửi `LoginRequest`, `RecordInput`, `BulkActionRequest`.
Không có ở v1 (thêm sau theo luật trên): widget `chart`, action tuỳ chỉnh, chọn nhiều, tải tệp, trang Xem.

## 1.0 · 14/12/2026 · ghi thêm vào `http-contract.md` §6 (không đổi kiểu)
Renderer kiểm `GET _me` trước mỗi lệnh ghi, giữ form khi gặp `401` lúc còn chữ chưa lưu, `PATCH` chỉ gửi trường đã đổi (tds-04 P8). Máy chủ không đổi; bản Go không phải làm gì thêm.

## 1.0 · 14/12/2026 · `http-contract.md` §7 (không đổi kiểu)
Header bảo mật có cả trên `405` (sai phương thức): máy chủ Rust đặt middleware header thêm ở tầng toàn cục (review P8, L9). Bản Go làm tương tự.

## 1.0 · 14/12/2026 · `http-contract.md` §4 (không đổi kiểu)
Bộ đếm đăng nhập: thay bộ đếm theo tài khoản (5 lần / 15 phút) bằng bộ đếm theo tài khoản và IP (5 lần / 15 phút) cộng trần rộng theo tài khoản trên mọi IP (50 lần / 60 phút); bộ đếm theo IP giữ nguyên. Lý do ở `docs/quyet-dinh.md` §13 (review P8, M2). Bản Go làm tương tự.
