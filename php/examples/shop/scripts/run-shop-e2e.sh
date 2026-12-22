#!/usr/bin/env bash
# Chạy Shop PHP cho test e2e của panel: SQLite mới trong thư mục tạm, dữ liệu mẫu,
# admin@example.com, admin2@example.com, kho@example.com và user@example.com cùng mật khẩu
# SHOP_ADMIN_PASSWORD. Tương đương go/examples/shop/scripts/run-shop-e2e.sh.
#
#   SHOP_ADMIN_PASSWORD='...' php/examples/shop/scripts/run-shop-e2e.sh 3606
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

cd "$shop"
if [ ! -f vendor/autoload.php ]; then
    composer install -q --no-interaction --no-progress
fi

touch "$data/shop.sqlite"
php -r '(new PDO("sqlite:".$argv[1]))->exec("PRAGMA journal_mode=WAL;");' "$data/shop.sqlite" >/dev/null

export APP_ENV=local
export APP_DEBUG=false
export APP_URL="http://127.0.0.1:$port"
export BCRYPT_ROUNDS=4
export DB_CONNECTION=sqlite
export DB_DATABASE="$data/shop.sqlite"
export DB_URL=""
export SESSION_DRIVER=database
export CACHE_STORE=database
export QUEUE_CONNECTION=sync
export FILESYSTEM_DISK=local
# Emails (the password reset link) go to storage/logs/laravel.log, where the e2e reads them.
export MAIL_MAILER=log
export LOG_CHANNEL=single

APP_KEY="$(php artisan key:generate --show --no-ansi)"
export APP_KEY

php artisan migrate:fresh --seed --force
php artisan shop:demo-users

PHP_CLI_SERVER_WORKERS=8 php artisan serve --host=127.0.0.1 --port="$port" --no-reload &
server=$!
wait "$server"
