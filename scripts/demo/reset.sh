#!/usr/bin/env bash
# Reset the SQLite database for a Tinoleaf Shop demo (Rust or Go) to fresh deterministic seed data
# and demo users. Designed for systemd ExecStartPre while the service is stopped; requires no
# network access.
#
# Usage:
#   SHOP_ADMIN_PASSWORD='...' scripts/demo/reset.sh <rust|go> <bundle-dir> <data-dir>
set -euo pipefail

if [ "$#" -ne 3 ]; then
  echo "Usage: $0 <rust|go> <bundle-dir> <data-dir>" >&2
  exit 2
fi

stack="$1"
bundle_arg="$2"
data_arg="$3"

case "$stack" in
  rust|go) ;;
  *)
    echo "reset: stack must be 'rust' or 'go' (got '$stack')" >&2
    exit 2
    ;;
esac

if [ -z "${SHOP_ADMIN_PASSWORD:-}" ] || [ "${#SHOP_ADMIN_PASSWORD}" -lt 12 ]; then
  echo "reset: set SHOP_ADMIN_PASSWORD (at least 12 characters)" >&2
  exit 2
fi

if [ ! -d "$bundle_arg" ]; then
  echo "reset: bundle directory does not exist: $bundle_arg" >&2
  exit 2
fi
bundle_dir="$(cd "$bundle_arg" && pwd)"
bin="$bundle_dir/shop"
if [ ! -x "$bin" ]; then
  echo "reset: executable not found: $bin" >&2
  exit 2
fi

if [ -z "$data_arg" ] || [ "$data_arg" = "/" ]; then
  echo "reset: invalid data directory: '$data_arg'" >&2
  exit 2
fi
mkdir -p "$data_arg"
data_dir="$(cd "$data_arg" && pwd)"
if [ "$data_dir" = "/" ]; then
  echo "reset: refusing to use / as data directory" >&2
  exit 2
fi

db_file="$data_dir/shop.sqlite"
rm -f -- "$db_file" "${db_file}-wal" "${db_file}-shm" "${db_file}-journal"

export APP_BASE_PATH="$bundle_dir"
export APP_DEBUG=false
export SESSION_DRIVER="${SESSION_DRIVER:-database}"
export CACHE_STORE="${CACHE_STORE:-database}"
export QUEUE_CONNECTION="${QUEUE_CONNECTION:-sync}"
export BROADCAST_CONNECTION="${BROADCAST_CONNECTION:-log}"
export MAIL_MAILER="${MAIL_MAILER:-log}"
export LOG_CHANNEL="${LOG_CHANNEL:-stderr}"
export OTEL_SDK_DISABLED="${OTEL_SDK_DISABLED:-true}"

if [ "$stack" = "rust" ]; then
  export DB_CONNECTION=sqlite
  export DATABASE_URL="sqlite://${db_file}?mode=rwc"
else
  export DATABASE_URL="sqlite:${db_file}"
fi

cd "$bundle_dir"

if [ -z "${APP_KEY:-}" ]; then
  APP_KEY="$("$bin" key:generate --show)"
  export APP_KEY
fi

"$bin" migrate:fresh --seed --force
# shop:demo-users guards against accidental execution in production; override APP_ENV only for
# seeding the public demo accounts into the freshly created SQLite file.
APP_ENV=local "$bin" shop:demo-users
