# Chạy 2 bản demo trực tuyến (Shop Rust và Shop Go)

Tài liệu vận hành cho hai bản demo công khai của Tinoleaf chạy sau nginx trên máy production (`sv251`):

| Dịch vụ | Tên miền | Cổng nội bộ (`127.0.0.1`) | Ứng dụng nguồn |
|---|---|---|---|
| Site tĩnh | `https://tinoleaf.tino.page` | tĩnh (`site/dist`) | `site/` |
| Demo Laravel for Rust | `https://rust.tinoleaf.tino.page/admin` | `127.0.0.1:8131` | `examples/shop` |
| Demo Laravel Go | `https://go.tinoleaf.tino.page/admin` | `127.0.0.1:8132` | `go/examples/shop` |

Cả hai bản chạy dưới `systemd`, tài khoản Linux không quyền, không cần ra mạng, dùng SQLite cục bộ và đặt lại dữ liệu mẫu mỗi **30 phút**.

## 1. Tài khoản demo công khai

- Email quản trị: `admin@example.com` (và `admin2@example.com`)
- Mật khẩu công khai của demo: `tinoleaf-demo-2026`
- Tài khoản không vào được panel (để thử từ chối): `user@example.com`

Mật khẩu không đặt làm mặc định trong mã nguồn; máy chủ truyền qua biến môi trường `SHOP_ADMIN_PASSWORD` khi chạy `scripts/demo/reset.sh`.

## 2. Proxy tin cậy và header từ nginx

Cả hai Shop chỉ tin cậy duy nhất reverse proxy ở **`127.0.0.1`**, cấu hình bằng API chuẩn của framework (không sửa mã panel):

- **Laravel for Rust 0.3** (`examples/shop/src/app.rs`):
  `middleware.trust_proxies(["127.0.0.1"]);`
- **Laravel Go 0.3** (`go/examples/shop/bootstrap/app.go`):
  `m.Proxies = []string{"127.0.0.1"}`

Nhờ đó:
- Khi request đến từ `127.0.0.1` (nginx cục bộ), framework đọc IP thật của khách từ `X-Forwarded-For` (bộ đếm đăng nhập `5/15 phút` theo email + IP và `20/15 phút` theo IP tính riêng từng khách, không gộp chung về `127.0.0.1`), và đọc `X-Forwarded-Proto: https` để sinh URL `https://` và gắn cờ `Secure` cho cookie.
- Mọi kết nối không đến từ `127.0.0.1` đều bị framework gỡ toàn bộ header `Forwarded` / `X-Forwarded-*`, nên header giả từ khách bị bỏ qua.
- Ở `APP_ENV=production`, `TrustHosts` mặc định của cả hai framework chỉ chấp nhận `Host` khớp `APP_URL` (và subdomain); host khác nhận `400 Bad Request`.

Nginx cần chuyển tiếp các header sau về `127.0.0.1:8131` / `127.0.0.1:8132`:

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
| `APP_NAME` | `Shop` | `Shop` | Tên app; cookie phiên mặc định là `shop_session` |
| `APP_ENV` | `production` | `production` | Bật `TrustHosts`, tắt trang lỗi debug |
| `APP_DEBUG` | `false` | `false` | Bắt buộc `false` ở production |
| `APP_KEY` | `base64:...` | `base64:...` | Sinh riêng từng bản bằng `./shop key:generate --show` |
| `APP_URL` | `https://rust.tinoleaf.tino.page` | `https://go.tinoleaf.tino.page` | Quyết định host tin cậy (`TrustHosts`) và cờ `Secure` mặc định ở Rust |
| `APP_BASE_PATH` | `<thư mục bản>` | `<thư mục bản>` | Thư mục giải nén gói (chứa `shop`, `public/`, bản Rust thêm `resources/views/`) |
| `SERVER_HOST` | `127.0.0.1` | `127.0.0.1` | Chỉ nghe cục bộ sau nginx |
| `SERVER_PORT` | `8131` | `8132` | Cổng upstream tương ứng |
| `SESSION_DRIVER` | `database` | `database` | Lưu phiên trong SQLite |
| `SESSION_LIFETIME` | `120` | `120` | Thời hạn phiên (phút) |
| `SESSION_SECURE_COOKIE` | `true` | `true` | Gắn cờ `Secure` trên cả `shop_session` và `XSRF-TOKEN` |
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
