#!/usr/bin/env bash
# Chạy Shop Go cho test e2e của panel: SQLite mới trong thư mục tạm, dữ liệu mẫu,
# admin@example.com, admin2@example.com (vào được panel) và user@example.com (không vào được),
# cùng mật khẩu SHOP_ADMIN_PASSWORD. Giống hệt examples/shop/scripts/run-shop-e2e.sh của bản Rust.
#
#   SHOP_ADMIN_PASSWORD='...' go/examples/shop/scripts/run-shop-e2e.sh 3606
#
# Mật khẩu chỉ đọc từ biến môi trường. Dừng bằng Ctrl+C hoặc SIGTERM; thư mục tạm bị xoá khi dừng.
set -euo pipefail

port="${1:?Thiếu cổng. Dùng: run-shop-e2e.sh <cổng>}"
: "${SHOP_ADMIN_PASSWORD:?Đặt SHOP_ADMIN_PASSWORD, ít nhất 12 ký tự.}"

shop="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
data="$(mktemp -d)"
server=""
stop() {
    if [ -n "$server" ]; then
        kill "$server" 2>/dev/null || true
        wait "$server" 2>/dev/null || true
    fi
    rm -rf "${data:?}"
}
trap stop EXIT
trap 'exit 130' INT TERM

bin="$data/shop"
(cd "$shop" && go build -o "$bin" .)

cd "$shop"
export APP_ENV=local
export APP_DEBUG=false
export APP_URL="http://127.0.0.1:$port"
export DATABASE_URL="sqlite:$data/shop.sqlite"
export SESSION_DRIVER=database
export CACHE_STORE=database
export QUEUE_CONNECTION=sync
# Emails (the password reset link) go to the log on stderr, where the e2e reads them.
export MAIL_MAILER=log
export LOG_CHANNEL=stderr
export SERVER_HOST=127.0.0.1
export SERVER_PORT="$port"
APP_KEY="$("$bin" key:generate --show)"
export APP_KEY

"$bin" migrate:fresh --seed
"$bin" shop:demo-users
"$bin" serve &
server=$!
wait "$server"
