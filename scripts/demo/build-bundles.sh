#!/usr/bin/env bash
# Build release demo bundles for Shop (Laravel for Rust and Laravel Go) on Linux amd64:
#   dist/demo/tinoleaf-demo-rust-<sha12>.tar.gz
#   dist/demo/tinoleaf-demo-go-<sha12>.tar.gz
#
# Usage:
#   scripts/demo/build-bundles.sh [rust|go|all]
#
# When run inside rtest (where .git is excluded), pass DEMO_SHA=$(git rev-parse --short=12 HEAD).
# Never puts .env files, keys, passwords, or SQLite databases into any bundle.
set -euo pipefail

target="${1:-all}"
case "$target" in
  rust|go|all) ;;
  *)
    echo "Usage: $0 [rust|go|all]" >&2
    exit 2
    ;;
esac

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

raw_sha="${DEMO_SHA:-${GITHUB_SHA:-}}"
if [ -z "$raw_sha" ] && command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  raw_sha="$(git rev-parse --short=12 HEAD)"
fi
sha12="${raw_sha:0:12}"
if ! printf '%s' "$sha12" | grep -Eq '^[0-9a-f]{12}$'; then
  echo "build-bundles: need a 12-char hex commit SHA via git, GITHUB_SHA, or DEMO_SHA (got '${sha12}')" >&2
  exit 2
fi

out_dir="$root/dist/demo"
mkdir -p "$out_dir"

stage="$(mktemp -d)"
cleanup() {
  rm -rf "${stage:?}"
}
trap cleanup EXIT

assert_no_secrets() {
  local dir="$1"
  local bad
  bad="$(find "$dir" \( -name '.env' -o -name '.env.*' -o -name '*.sqlite*' -o -name '*.key' -o -name '*.pem' \) -print)"
  if [ -n "$bad" ]; then
    echo "build-bundles: refusing to pack sensitive files:" >&2
    printf '%s\n' "$bad" >&2
    exit 1
  fi
}

build_rust() {
  local free
  free="$(df --output=avail -BG / | tail -1 | tr -dc 0-9)"
  [ "$free" -ge 40 ] || { echo "build-bundles: đĩa còn ${free}G, cần >= 40G" >&2; exit 3; }

  if [ ! -d "$root/crates/tinoleaf-react/dist" ] || [ -z "$(ls -A "$root/crates/tinoleaf-react/dist")" ]; then
    echo "build-bundles: missing embedded renderer assets in crates/tinoleaf-react/dist" >&2
    exit 1
  fi

  cargo build --release -p shop --locked

  local target_dir bin bundle_dir archive
  target_dir="$(cargo metadata --manifest-path "$root/examples/shop/Cargo.toml" --format-version 1 --no-deps | sed -n 's/.*"target_directory":"\([^"]*\)".*/\1/p')"
  bin="$target_dir/release/shop"
  [ -x "$bin" ] || { echo "build-bundles: missing Rust binary at $bin" >&2; exit 1; }

  # Migrations, schema dumps, seeders, config, and tinoleaf-react dist/ are compiled into the
  # binary. At runtime APP_BASE_PATH needs public/ and resources/views/ (MiniJinja views).
  bundle_dir="$stage/rust"
  mkdir -p "$bundle_dir/public" "$bundle_dir/resources/views"
  install -m 0755 "$bin" "$bundle_dir/shop"
  cp "$root/examples/shop/public/favicon.ico" "$bundle_dir/public/favicon.ico"
  cp "$root/examples/shop/resources/views/app.html" "$bundle_dir/resources/views/app.html"
  printf 'stack=rust\nsha=%s\n' "$sha12" >"$bundle_dir/VERSION"

  assert_no_secrets "$bundle_dir"

  archive="$out_dir/tinoleaf-demo-rust-${sha12}.tar.gz"
  tar -C "$bundle_dir" -czf "$archive" .
  sha256sum "$archive"
}

build_go() {
  if [ ! -d "$root/go/dist" ] || [ -z "$(ls -A "$root/go/dist")" ]; then
    echo "build-bundles: missing embedded renderer assets in go/dist" >&2
    exit 1
  fi

  # Migrations, schema dumps, seeders, views (//go:embed views), and go/dist are compiled into
  # the static binary (modernc.org/sqlite is pure Go). At runtime APP_BASE_PATH needs public/.
  local bundle_dir archive
  bundle_dir="$stage/go"
  mkdir -p "$bundle_dir/public"
  (
    cd "$root/go/examples/shop"
    CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -o "$bundle_dir/shop" .
  )
  chmod 0755 "$bundle_dir/shop"
  cp "$root/go/examples/shop/public/favicon.ico" "$bundle_dir/public/favicon.ico"
  printf 'stack=go\nsha=%s\n' "$sha12" >"$bundle_dir/VERSION"

  assert_no_secrets "$bundle_dir"

  archive="$out_dir/tinoleaf-demo-go-${sha12}.tar.gz"
  tar -C "$bundle_dir" -czf "$archive" .
  sha256sum "$archive"
}

case "$target" in
  rust) build_rust ;;
  go) build_go ;;
  all)
    build_rust
    build_go
    ;;
esac
