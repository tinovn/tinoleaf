#!/usr/bin/env bash
# Weekly re-evaluation gate (Monday, and before a tag): prints what moved around Tinoleaf.
# Read-only: calls the crates.io, Go proxy and GitHub APIs and prints a report. Never builds, never runs
# `cargo update`. Needs curl, jq and an authenticated `gh`.
#   scripts/watch-ecosystem.sh [days]   # commits of the last <days> days (default 7)
set -euo pipefail
days=${1:-7}
since=$(date -u -v-"${days}"d +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -d "${days} days ago" +%Y-%m-%dT%H:%M:%SZ)
ua="tinoleaf-watch-ecosystem"

crate() {
  local body
  body=$(curl -fsS -A "$ua" "https://crates.io/api/v1/crates/$1") || { echo "  $1: không đọc được crates.io"; return; }
  jq -r '"  \(.crate.name): mới nhất \(.crate.max_version) (ổn định \(.crate.max_stable_version // "-")), cập nhật \(.crate.updated_at[0:10])"' <<<"$body"
}

go_module() {
  local list
  list=$(curl -fsS -A "$ua" "https://proxy.golang.org/$1/@v/list") || { echo "  $1: không đọc được Go proxy"; return; }
  echo "  $1: $(sort -V <<<"$list" | tail -3 | tr '\n' ' ')"
}

commits() { # repo branch path
  local out
  out=$(gh api "repos/$1/commits?sha=$2&path=$3&since=$since&per_page=20" \
    --jq '.[] | "    \(.commit.committer.date[0:10]) \(.sha[0:8]) \(.commit.message | split("\n")[0])"' 2>/dev/null) ||
    { echo "  $1@$2/$3: không đọc được"; return; }
  local n
  n=$(grep -c . <<<"$out" || true)
  [ "$n" -lt 20 ] || n="20+"
  echo "  $1@$2/$3: $n commit trong ${days} ngày (5 mới nhất)"
  [ -z "$out" ] || head -5 <<<"$out"
}

listing() { # repo branch path
  gh api "repos/$1/contents/$3?ref=$2" --jq '.[].name' 2>/dev/null | tr '\n' ' ' || echo "(không có)"
}

echo "# Hệ sinh thái Tinoleaf · $(date +%Y-%m-%d) · ${days} ngày gần nhất"
echo
echo "## crates.io"
for c in laravel-rust filament-rust halogen; do crate "$c"; done
echo
echo "## Go (bản Go của Tinoleaf: go/, plan tds-08)"
go_module go.laravel.com
go_module halogenhq.dev/halogen
echo
echo "## Filament cho Laravel for Rust / Go (filamentphp/filament, nhánh 6.x)"
for p in laravel-rust laravel-go rust; do commits filamentphp/filament 6.x "$p"; done
echo "  mô-đun laravel-rust/filament/src: $(listing filamentphp/filament 6.x laravel-rust/filament/src)"
echo "  trang docs laravel-rust/docs: $(listing filamentphp/filament 6.x laravel-rust/docs)"
echo "  mô-đun laravel-go/filament: $(listing filamentphp/filament 6.x laravel-go/filament)"
echo "  trang docs laravel-go/docs: $(listing filamentphp/filament 6.x laravel-go/docs)"
echo
echo "## Halogen (halogenhq/halogen)"
gh api repos/halogenhq/halogen --jq '"  sao: \(.stargazers_count), đẩy lần cuối: \(.pushed_at[0:10])"' 2>/dev/null || echo "  không đọc được"
commits halogenhq/halogen main go
gh api "repos/halogenhq/halogen/releases?per_page=3" --jq '.[] | "    \(.published_at[0:10]) \(.tag_name)"' 2>/dev/null || true
echo
echo "## Starter laravel/rust (nhánh 0.x)"
commits laravel/rust 0.x ""
echo
echo "Tín hiệu dừng (plan tds-03, mục Cổng đánh giá lại): đối thủ ra Table/Resource dùng được, hoặc laravel-rust ra minor mới phá API."
echo "Cùng buổi: chạy canary laravel-rust theo mục Lệnh cổng của plan."
