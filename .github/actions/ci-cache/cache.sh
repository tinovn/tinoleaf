#!/usr/bin/env bash
# Build caches of this repository's self-hosted runner. The runner's home is on /data, a disk it shares
# with the other runners of the machine: wipe this runner's caches when /data has less than 50 GB free
# or is over 80 % used, or when the caches themselves pass 40 GB; prune cache directories no job used
# for 7 days.
set -euo pipefail
family=${1:?cache family}
[[ $family =~ ^[a-z0-9-]+$ ]] || { echo "::error::bad cache family '$family'"; exit 1; }
min_free_gb=50 max_used_pct=80 max_cache_gb=40
root="$HOME/ci-cache"
mkdir -p "$root"

read -r avail_kb used_pct < <(df -Pk "$root" | awk 'NR == 2 { sub("%", "", $5); print $4, $5 }')
avail_gb=$((avail_kb / 1024 / 1024))
cache_gb=$(($(du -sk "$root" | cut -f1) / 1024 / 1024))
if ((avail_gb < min_free_gb || used_pct > max_used_pct || cache_gb > max_cache_gb)); then
  echo "::warning::disk ${used_pct}% used, ${avail_gb} GB free, caches ${cache_gb} GB: wiping ${root}"
  # The Go module cache is read-only (0444 files in 0555 folders): make it writable before removing it.
  chmod -R u+w "$root"
  find "$root" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
fi
find "$root" -mindepth 1 -maxdepth 1 -type d -mtime +7 -print -exec chmod -R u+w {} + -exec rm -rf {} +

dir="$root/target-$family"
mkdir -p "$dir"
touch "$dir" # last use, for the 7-day prune
echo "CARGO_TARGET_DIR=$dir" >>"$GITHUB_ENV"
echo "cache ${dir}: $(du -sh "$dir" | cut -f1); disk ${used_pct}% used, ${avail_gb} GB free; all caches ${cache_gb} GB"
