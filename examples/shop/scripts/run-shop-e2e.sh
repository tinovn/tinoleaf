#!/usr/bin/env bash
# Chạy Shop cho test e2e của panel: SQLite mới trong thư mục tạm, dữ liệu mẫu,
# admin@example.com, admin2@example.com (vào được panel) và user@example.com (không vào được),
# cùng mật khẩu SHOP_ADMIN_PASSWORD.
#
#   SHOP_ADMIN_PASSWORD='...' examples/shop/scripts/run-shop-e2e.sh 3606
#
# Mật khẩu chỉ đọc từ biến môi trường. Dừng bằng Ctrl+C hoặc SIGTERM; thư mục tạm bị xoá khi dừng.
set -euo pipefail

port="${1:?Thiếu cổng. Dùng: run-shop-e2e.sh <cổng>}"
: "${SHOP_ADMIN_PASSWORD:?Đặt SHOP_ADMIN_PASSWORD, ít nhất 12 ký tự.}"

shop="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cargo build --manifest-path "$shop/Cargo.toml" --locked --quiet
target="$(cargo metadata --manifest-path "$shop/Cargo.toml" --format-version 1 --no-deps | sed -n 's/.*"target_directory":"\([^"]*\)".*/\1/p')"
bin="$target/debug/shop"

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

export APP_ENV=local
export APP_DEBUG=false
export APP_URL="http://127.0.0.1:$port"
export APP_BASE_PATH="$shop"
export DB_CONNECTION=sqlite
export DATABASE_URL="sqlite://$data/shop.sqlite?mode=rwc"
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

"$bin" &
server=$!
wait "$server"
