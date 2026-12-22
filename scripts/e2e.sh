#!/usr/bin/env bash
# pnpm e2e — the renderer's end-to-end gate, one linuxtest job on its own port (E2E_PORT, default 3600):
# build and embed the renderer, start Shop through examples/shop/scripts/run-shop-e2e.sh (fresh SQLite, demo
# data, accounts with a password made for this run), wait for it, run Playwright, stop Shop.
#   ~/bin/rtest env CI=1 E2E_PORT=3600 CARGO_PROFILE_DEV_DEBUG=line-tables-only bash scripts/e2e.sh </dev/null
# E2E_SHOP=go runs the same tests against the Go Shop (go/examples/shop/scripts/run-shop-e2e.sh) instead, and
# E2E_SHOP=php against the PHP Shop (php/examples/shop/scripts/run-shop-e2e.sh).
# Extra arguments go to Playwright (a spec file, --grep …).
# Shop sends its emails to its log (MAIL_MAILER=log); E2E_MAIL_LOG names that file for password-reset.spec.ts:
# Shop's own output for Rust and Go, storage/logs/laravel.log for PHP.
set -euo pipefail
cd "$(dirname "$0")/.."

free=$(df --output=avail -BG / | tail -1 | tr -dc 0-9)
[ "$free" -ge 40 ] || { echo "e2e: only ${free}G free on /, need 40G"; exit 3; }

port="${E2E_PORT:-3600}"
SHOP_ADMIN_PASSWORD="e2e-$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
export SHOP_ADMIN_PASSWORD E2E_PORT="$port"

pnpm install --frozen-lockfile >/dev/null
node scripts/build-embed.mjs >/dev/null

log=$(mktemp)
E2E_MAIL_LOG="$log"
case "${E2E_SHOP:-rust}" in
  rust) start=examples/shop/scripts/run-shop-e2e.sh ;;
  go) start=go/examples/shop/scripts/run-shop-e2e.sh ;;
  php)
    start=php/examples/shop/scripts/run-shop-e2e.sh
    E2E_MAIL_LOG="$PWD/php/examples/shop/storage/logs/laravel.log"
    ;;
  *) echo "e2e: E2E_SHOP must be rust, go or php"; exit 2 ;;
esac
export E2E_MAIL_LOG
"$start" "$port" >"$log" 2>&1 &
shop=$!
trap 'kill "$shop" 2>/dev/null || true; wait "$shop" 2>/dev/null || true; rm -f "$log"' EXIT

# run-shop-e2e.sh builds Shop first: allow up to 15 minutes.
ready=""
for _ in $(seq 1 900); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$port/admin/login"; then ready=1; break; fi
  kill -0 "$shop" 2>/dev/null || break
  sleep 1
done
[ -n "$ready" ] || { tail -n 60 "$log"; echo "e2e: Shop did not answer on port $port"; exit 1; }

pnpm -C renderer e2e "$@"
