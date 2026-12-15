# Chạy 2 bản demo trực tuyến (Shop Rust và Shop Go)

Tài liệu vận hành cho hai bản demo công khai của Tinoleaf chạy chung một tên miền và một chứng chỉ TLS sau nginx trên máy production (`sv251`):

| Dịch vụ | URL công khai | Cổng nội bộ (`127.0.0.1`) | Ứng dụng nguồn |
|---|---|---|---|
| Site tĩnh | `https://tinoleaf.tino.page/` | tĩnh (`site/dist`) | `site/` |
| Demo Laravel for Rust | `https://tinoleaf.tino.page/rust/admin` | `127.0.0.1:8131` | `examples/shop` |
| Demo Laravel Go | `https://tinoleaf.tino.page/go/admin` | `127.0.0.1:8132` | `go/examples/shop` |

Cả hai bản chạy dưới `systemd`, tài khoản Linux không quyền, không cần ra mạng, dùng SQLite cục bộ và đặt lại dữ liệu mẫu mỗi **30 phút**.

## 1. Tài khoản demo công khai

- Email quản trị: `admin@example.com` (và `admin2@example.com`), vào được cả `/admin` và panel Bếp & Kho `/warehouse`, chuyển qua lại ở thanh trên cùng
- Nhân viên kho: `kho@example.com`, chỉ vào được `/warehouse` (đơn cần chuẩn bị, sửa tồn kho)
- Mật khẩu công khai của demo: `tinoleaf-demo-2026`
- Tài khoản không vào được panel (để thử từ chối): `user@example.com`

Mật khẩu không đặt làm mặc định trong mã nguồn; máy chủ truyền qua biến môi trường `SHOP_ADMIN_PASSWORD` khi chạy `scripts/demo/reset.sh`.

## 2. Proxy tin cậy, định tuyến đường dẫn con và header từ nginx

Cả hai Shop chỉ tin cậy duy nhất reverse proxy ở **`127.0.0.1`**, cấu hình bằng API chuẩn của framework:

- **Laravel for Rust 0.3** (`examples/shop/src/app.rs`):
  `middleware.trust_proxies(["127.0.0.1"]);`
- **Laravel Go 0.3** (`go/examples/shop/bootstrap/app.go`):
  `m.Proxies = []string{"127.0.0.1"}`

Nhờ đó:
- Khi request đến từ `127.0.0.1` (nginx cục bộ), framework đọc IP thật của khách từ `X-Forwarded-For` (bộ đếm đăng nhập `5/15 phút` theo email + IP và `20/15 phút` theo IP tính riêng từng khách, không gộp chung về `127.0.0.1`), và đọc `X-Forwarded-Proto: https` để sinh URL `https://` và gắn cờ `Secure` cho cookie.
- Mọi kết nối không đến từ `127.0.0.1` đều bị framework gỡ toàn bộ header `Forwarded` / `X-Forwarded-*`, nên header giả từ khách bị bỏ qua.
- Ở `APP_ENV=production`, `TrustHosts` mặc định của cả hai framework chỉ chấp nhận `Host` khớp `APP_URL` (`tinoleaf.tino.page` và subdomain); host khác nhận `400 Bad Request`.

### Quy tắc định tuyến trên nginx

Hai bản demo dùng chung tên miền `tinoleaf.tino.page` với các quy tắc sau (tương ứng cho `/rust` → `127.0.0.1:8131` và `/go` → `127.0.0.1:8132`):

1. **Chuyển hướng đường gốc ngắn:** `GET /rust` (và `/rust/`) trả `302` sang `/rust/admin`; `GET /go` (và `/go/`) trả `302` sang `/go/admin`.
2. **Giữ nguyên đường dẫn cho ứng dụng:** `/rust/` chuyển nguyên đường dẫn về `http://127.0.0.1:8131` (ứng dụng nhận `/rust/admin/...`), và `/go/` chuyển nguyên đường dẫn về `http://127.0.0.1:8132` (ứng dụng nhận `/go/admin/...`).
3. **Bỏ tiền tố cho tệp giao diện:** `/rust/vendor/` chuyển về `http://127.0.0.1:8131/vendor/` và `/go/vendor/` chuyển về `http://127.0.0.1:8132/vendor/`. Mỗi bản có mã băm bundle khác nhau nên không dùng chung `/vendor/tinoleaf/`; nhờ `ASSET_PREFIX=/rust` (`/go`), khung HTML phát đường dẫn tương đối gốc `/rust/vendor/tinoleaf/tinoleaf.{css,js}?id=<hash>` (cùng origin với CSP `'self'`), còn ứng dụng vẫn phục vụ bundle tại `/vendor/tinoleaf/`.
4. **Giới hạn tốc độ đăng nhập:** đặt `limit_req` riêng cho `_login` của từng panel (`/rust/admin/_login`, `/rust/warehouse/_login`, và tương tự với `/go`).
5. **Header chuyển tiếp** trên mọi `location` proxy về `127.0.0.1:8131` / `127.0.0.1:8132`:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto https;
```

## 3. Biến môi trường production

Không đưa `.env`, `APP_KEY` hay mật khẩu vào gói build hoặc git. Trên máy chủ đặt trong tệp môi trường của systemd (`EnvironmentFile=`, quyền `0600`).

### Chung cho cả Rust và Go

| Biến | Giá trị (Rust) | Giá trị (Go) | Ghi chú |
|---|---|---|---|
| `APP_NAME` | `Shop` | `Shop` | Tên ứng dụng |
| `APP_ENV` | `production` | `production` | Bật `TrustHosts`, tắt trang lỗi debug |
| `APP_DEBUG` | `false` | `false` | Bắt buộc `false` ở production |
| `APP_KEY` | `base64:...` | `base64:...` | Sinh riêng từng bản bằng `./shop key:generate --show` |
| `APP_URL` | `https://tinoleaf.tino.page` | `https://tinoleaf.tino.page` | Tên miền chung; quyết định host tin cậy (`TrustHosts`) và cờ `Secure` mặc định ở Rust |
| `APP_BASE_PATH` | `<thư mục bản>` | `<thư mục bản>` | Thư mục giải nén gói (chứa `shop`, `public/`, bản Rust thêm `resources/views/`) |
| `ADMIN_PATH` | `/rust/admin` | `/go/admin` | Đường dẫn panel dưới đường dẫn con (mặc định `/admin` nếu không đặt) |
| `WAREHOUSE_PATH` | `/rust/warehouse` | `/go/warehouse` | Đường dẫn panel Bếp & Kho (mặc định `/warehouse`) |
| `ASSET_PREFIX` | `/rust` | `/go` | Tiền tố ghép vào URL `/vendor/tinoleaf/` trong khung HTML (mặc định rỗng) |
| `DEMO_LOGINS` | `Quản trị Shop\|admin@example.com\|…;…` | như bản Rust | Tài khoản demo hiện ở trang đăng nhập (`Nhãn\|email\|mật khẩu`, cách nhau bằng `;`, tối đa 5). Chỉ đặt cho demo công khai |
| `WAREHOUSE_DEMO_LOGINS` | `Nhân viên kho\|kho@example.com\|…;…` | như bản Rust | Như `DEMO_LOGINS`, cho trang đăng nhập của panel Bếp & Kho |
| `SERVER_HOST` | `127.0.0.1` | `127.0.0.1` | Chỉ nghe cục bộ sau nginx |
| `SERVER_PORT` | `8131` | `8132` | Cổng upstream tương ứng |
| `SESSION_DRIVER` | `database` | `database` | Lưu phiên trong SQLite |
| `SESSION_LIFETIME` | `120` | `120` | Thời hạn phiên (phút) |
| `SESSION_PATH` | `/rust` | `/go` | Giới hạn đường dẫn của cả cookie phiên và `XSRF-TOKEN` để hai demo không ghi đè nhau |
| `SESSION_COOKIE` | `tinoleaf_rust_session` | `tinoleaf_go_session` | Tên cookie phiên riêng cho từng bản |
| `SESSION_SECURE_COOKIE` | `true` | `true` | Gắn cờ `Secure` trên cả cookie phiên và `XSRF-TOKEN` |
| `SESSION_SAME_SITE` | `lax` | `lax` | Gắn `SameSite=Lax` |
| `CACHE_STORE` | `database` | `database` | Lưu bộ đếm đăng nhập trong SQLite (không dùng `memory`) |
| `QUEUE_CONNECTION` | `sync` | `sync` | Không cần worker nền |
| `BROADCAST_CONNECTION` | `log` | `log` | Không nối Reverb |
| `MAIL_MAILER` | `log` | `log` | Không gửi thư ra ngoài |
| `LOG_CHANNEL` | `stderr` | `stderr` | Ghi ra journald của systemd, thư mục bản có thể chỉ đọc |
| `OTEL_SDK_DISABLED` | `true` | `true` | Tắt telemetry ra mạng |
| `SHOP_ADMIN_PASSWORD` | `tinoleaf-demo-2026` | `tinoleaf-demo-2026` | Chỉ `reset.sh` đọc khi tạo tài khoản demo (tối thiểu 12 ký tự) |

### Khác biệt CSDL giữa Rust và Go

| Biến | Rust (`examples/shop`) | Go (`go/examples/shop`) |
|---|---|---|
| `DB_CONNECTION` | `sqlite` | *(không cần)* |
| `DATABASE_URL` | `sqlite://<thư mục dữ liệu>/shop.sqlite?mode=rwc` | `sqlite:<thư mục dữ liệu>/shop.sqlite` |

> Lưu ý cú pháp `DATABASE_URL`: bản Rust dùng `sqlite:///var/lib/.../shop.sqlite?mode=rwc` (hai gạch chéo sau `sqlite:` cộng đường dẫn tuyệt đối bắt đầu bằng `/`), còn bản Go dùng `sqlite:/var/lib/.../shop.sqlite`.

## 4. Dựng gói phát hành

Chạy trên máy Linux amd64 (ví dụ `linuxtest` qua `rtest`, glibc 2.43 giống `sv251`):

```sh
~/bin/rtest env CI=1 CARGO_PROFILE_DEV_DEBUG=line-tables-only \
  DEMO_SHA="$(git rev-parse --short=12 HEAD)" \
  bash scripts/demo/build-bundles.sh </dev/null
```

Script tạo hai gói trong `dist/demo/` (không commit vào git):
- `dist/demo/tinoleaf-demo-rust-<sha12>.tar.gz`: `shop`, `VERSION`, `public/favicon.ico`, `resources/views/app.html`. (Migration, schema, seeder, config và renderer `crates/tinoleaf-react/dist` đã biên dịch sẵn trong binary.)
- `dist/demo/tinoleaf-demo-go-<sha12>.tar.gz`: `shop` (tĩnh `CGO_ENABLED=0`), `VERSION`, `public/favicon.ico`. (Migration, schema, seeder, `resources/views` và renderer `go/dist` đã nhúng sẵn trong binary.)

Script tự kiểm tra và từ chối đóng gói nếu thấy `.env`, `*.sqlite*`, `*.key` hoặc `*.pem`.

## 5. Đặt lại dữ liệu và khởi chạy

Giải nén gói vào `<thư mục bản>` (có thể cấp quyền chỉ đọc cho user chạy dịch vụ) và chuẩn bị `<thư mục dữ liệu>` ghi được cho SQLite:

```sh
# Đặt lại SQLite về dữ liệu mẫu (dùng làm ExecStartPre của systemd, chạy khi app đã dừng)
scripts/demo/reset.sh rust /opt/tinoleaf-demo-rust /var/lib/tinoleaf-demo-rust
scripts/demo/reset.sh go   /opt/tinoleaf-demo-go   /var/lib/tinoleaf-demo-go
```

`reset.sh` xoá `shop.sqlite` (cùng `-wal`, `-shm`, `-journal` nếu có), chạy `migrate:fresh --seed --force`, rồi chạy `APP_ENV=local ./shop shop:demo-users` với `SHOP_ADMIN_PASSWORD` từ môi trường. Không cần mạng.

Lệnh chạy dịch vụ (`ExecStart` của systemd, với `WorkingDirectory=<thư mục bản>` và `APP_BASE_PATH=<thư mục bản>`):

```sh
# Rust (cổng 8131)
/opt/tinoleaf-demo-rust/shop

# Go (cổng 8132)
/opt/tinoleaf-demo-go/shop serve
```

Để đặt lại mỗi 30 phút, cấu hình một `systemd.timer` (`OnCalendar=*:00,30:00`) gọi `systemctl restart` dịch vụ tương ứng: khi restart, systemd dừng tiến trình cũ trước, chạy `ExecStartPre=…/reset.sh …` tạo lại SQLite sạch, rồi khởi động lại binary.
