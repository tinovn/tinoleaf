# tinoleaf-react

Renderer React của Tinoleaf: bản dựng của `renderer/` (Tino Design System v2), nhúng vào binary của ứng dụng bằng `laravel::embed!("dist")`. Máy chủ phục vụ tệp ở `/vendor/tinoleaf/…`; trang khung tải `tinoleaf.js` và `tinoleaf.css`, font nằm trong `fonts/`.

```rust
use tinoleaf::TinoleafServiceProvider;
use tinoleaf_react::React;

providers.add(TinoleafServiceProvider::<React>::new().panel(admin_panel));
```

## `dist/`
- Được commit vào git: crate cần nó lúc biên dịch. `dist/BUILD.txt` ghi phiên bản renderer, schema, tino-ui, commit nguồn và cỡ từng tệp (cả cỡ sau gzip).
- Dựng lại sau khi sửa `renderer/`: commit phần sửa trước, rồi `pnpm build:embed` trên linuxtest (cùng máy với CI) và commit `dist/`.
- CI chạy `pnpm check:dist`: dựng lại vào thư mục tạm, so sha256 từng tệp với `dist/` đã commit; lệch thì báo chạy lại `pnpm build:embed`. `tinoleaf.js` sau gzip không quá 250 000 byte.
- Bản dựng chạy dưới CSP của Tinoleaf: không script hay style nội tuyến, font và ảnh chỉ từ cùng nguồn.

## Giấy phép
MIT.
