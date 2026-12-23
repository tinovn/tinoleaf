---
title: Crate bộ hiển thị
navTitle: Crate bộ hiển thị
description: Cách trait tinoleaf::Renderer tách biệt crate lõi với tinoleaf-react và nhúng trọn bộ tài nguyên giao diện vào tệp thực thi Rust.
order: 22
---

Ở bản Rust, Tinoleaf tách phần máy chủ và phần tài sản trình duyệt thành hai crate riêng: `tinoleaf` (builder có kiểu, HTTP handler, tìm kiếm và lệnh CLI) và `tinoleaf-react` (gói giao diện React 19 + Tailwind CSS v4 đã dựng sẵn). Hai crate nối với nhau qua trait `tinoleaf::Renderer`.

## Trait `Renderer` {#trait-renderer}

`crates/tinoleaf/src/renderer.rs` định nghĩa giao ước giữa lõi máy chủ và gói giao diện trình duyệt:

```rust check="Renderer,SCHEMA_VERSION,ID,assets"
pub trait Renderer: 'static {
    const ID: &'static str;
    const SCHEMA_VERSION: u32;

    fn assets() -> laravel::embed::Embedded;
}
```

- `ID` định danh bộ hiển thị (`"react"` trên `tinoleaf_react::React`).
- `SCHEMA_VERSION` ghi nhận phiên bản schema JSON chính mà gói giao diện hỗ trợ (`1` ở bản `0.4.1`, phủ các bản mở rộng `v1.0`–`v1.22`).
- `assets()` trả kho tệp nhúng `laravel::embed::Embedded` chứa `tinoleaf.js`, `tinoleaf.css`, các tệp phông chữ `.woff2` tự host và `BUILD.txt`.

## Chốt phiên bản schema ngay lúc biên dịch {#chot-phien-ban-bien-dich}

Cả `tinoleaf-react` lẫn `TinoleafServiceProvider::<R>::default()` đều kiểm tra hằng `const` đảm bảo `R::SCHEMA_VERSION == tinoleaf::SCHEMA_VERSION`:

```rust file="src/app.rs" check="TinoleafServiceProvider,React,panel"
TinoleafServiceProvider::<tinoleaf_react::React>::new()
    .panel(crate::admin::panel)
```

Nếu ứng dụng nâng phiên bản `tinoleaf` mà quên nâng `tinoleaf-react` tương ứng khi đổi schema, `cargo build` sẽ dừng ngay lập tức thay vì để máy chủ phát JSON lệch phiên bản khi chạy thật.

## Cơ chế phục vụ tệp tĩnh `/vendor/tinoleaf/` {#phuc-vu-vendor-assets}

Trong `ServiceProvider::register`, `TinoleafServiceProvider` gắn `R::assets()` vào không gian tên `"tinoleaf"` thông qua `app.routing().assets("tinoleaf", R::assets())`:

1. Framework phục vụ trực tiếp các tệp nhúng từ bộ nhớ tại `/vendor/tinoleaf/<tệp>?id=<mã-băm>` kèm tham số băm nội dung.
2. Trang khung HTML (`GET {path}` và `GET {path}/{*rest}`) chỉ gắn thẻ `<link rel="stylesheet">` và `<script type="module">` trỏ tới các đường dẫn đó—không có script nội tuyến, không có style nội tuyến—thoả mãn CSP chỉ cho phép `'self'`.
3. Khi panel chạy dưới đường dẫn con sau reverse proxy (ví dụ `/rust/admin`), `.asset_prefix("/rust")` ghép thêm `/rust` vào đường dẫn tài sản trong khung HTML, còn ứng dụng vẫn phục vụ `/vendor/tinoleaf/` như cũ.

## Gói giao diện của riêng bạn {#goi-giao-dien-rieng}

Muốn vẽ [component React của bạn](/vi/docs/rust/0.x/panels/custom-pages#app-blocks), hãy dựng một gói chứa cả bộ hiển thị lẫn mã của bạn (từ `0.4`). `examples/shop/panel` trong repo là một gói chạy được.

Cài bộ hiển thị từ đúng thẻ phiên bản của hai crate. Với pnpm, một thư mục trong repo Git có thể làm gói phụ thuộc:

```json file="panel/package.json"
{
  "type": "module",
  "scripts": { "build": "vite build" },
  "dependencies": {
    "@tinoleaf/renderer": "github:tinovn/tinoleaf#v0.4.1&path:/renderer",
    "react": "19.3.1",
    "react-dom": "19.3.1"
  },
  "devDependencies": { "vite": "8.3.7" }
}
```

Bộ cấu hình Vite có sẵn ghi ra `panel/dist` đúng các tệp mà máy chủ cần (`tinoleaf.js`, `tinoleaf.css`, `chunks/`, `fonts/`):

```txt file="panel/vite.config.ts"
import { tinoleafVite } from '@tinoleaf/renderer/vite';
import { defineConfig } from 'vite';

export default defineConfig(tinoleafVite({ entry: 'src/main.tsx' }));
```

Tệp vào gắn panel cùng các phần của bạn. Tệp này phải tự nạp phần kiểu dáng:

```txt file="panel/src/main.tsx"
import { mount } from '@tinoleaf/renderer';
import '@tinoleaf/renderer/styles.css';
import { lazy } from 'react';

mount({
    blocks: { 'support.inbox': lazy(() => import('./inbox')) },
});
```

| Lựa chọn của `mount` | Tác dụng |
| --- | --- |
| `blocks` | Component của bạn theo tên, dùng cho khối `app` trên trang tuỳ biến và mục `app` trên bản ghi. |
| `topbarEnd` | Vẽ ở thanh trên cùng, trước nút tài khoản, khi đã đăng nhập. |
| `overlays` | Luôn nằm trên màn hình khi chuyển trang, ví dụ khung chat nổi. |
| `search` | `{ placeholder, load }`: ô tìm ở thanh trên cùng hiện ở mọi trang và liệt kê kết quả của `load` sau các mục menu khớp. |
| `onSignedIn(me)`, `onSignedOut()` | Chạy khi phiên bắt đầu hoặc kết thúc. `onSignedIn` cũng chạy khi mở trang mà phiên còn sống. |

Component của hệ thiết kế lấy từ `@tinoleaf/renderer/tino-ui`. Sau đó nhúng `dist` bằng một bộ hiển thị của riêng bạn và đưa vào provider:

```rust file="src/panel_bundle.rs" check="Renderer,SCHEMA_VERSION,ID,assets,React"
pub struct PanelBundle;

impl Renderer for PanelBundle {
    const ID: &'static str = "shop";
    const SCHEMA_VERSION: u32 = tinoleaf_react::React::SCHEMA_VERSION;

    fn assets() -> laravel::embed::Embedded {
        laravel::embed!("panel/dist")
    }
}
```

Dùng `TinoleafServiceProvider::<PanelBundle>::new()` ở `src/app.rs`, và dựng gói trước khi `cargo build`: các tệp được nhúng lúc biên dịch.

> [!NOTE]
> Ở bản Go, module `github.com/tinovn/tinoleaf/go` nhúng thẳng thư mục `go/dist` bằng `//go:embed dist` và đối chiếu `BUILD.txt` với `tinoleaf.SchemaVersion` lúc khởi động.

:::cards
- production | Triển khai production | Đóng gói một tệp thực thi, cấu hình `asset_prefix` và reverse proxy.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem toàn bộ kiểm tra lúc biên dịch và lúc khởi động của provider.
:::
