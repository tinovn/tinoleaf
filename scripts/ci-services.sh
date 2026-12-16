#!/usr/bin/env bash
# PostgreSQL 18 and MySQL 8.4 of one CI job on the linuxtest runner (no Docker, no root), for
# .github/workflows/ci-db.yml. Same model as tino-feedback's scripts/ci-services.sh.
# The servers belong to the job: started as the runner user, on 127.0.0.1 only, each on a free port >= 32768
# (the runner's egress guard refuses loopback connections below 32768, and its sandbox hides /run/postgresql and
# /run/mysqld), with data, sockets and logs in fresh directories: PostgreSQL under $RUNNER_TEMP, MySQL under /tmp
# (the runner's private /tmp), because the machine's AppArmor profile of /usr/sbin/mysqld lets it write only in
# /var/lib/mysql and the user's /tmp (its temporary files too, so TMPDIR points there). A port another process took between the check and the bind fails the
# start, which is retried on another port. No shared database is touched.
#   start   start both servers, create tinoleaf_lib and tinoleaf_shop on each, append CI_SERVICES_DIR,
#           CI_MYSQL_DIR, PG_LIB_URL, PG_SHOP_URL, MYSQL_LIB_URL and MYSQL_SHOP_URL to $GITHUB_ENV
#   stop    print the server logs, stop both servers, delete both directories (an `if: always()` step)
# A cancelled job can skip `stop`: its servers are listed in ~/.ci-services-active, and the next `start` stops them.
set -euo pipefail

PG_BIN=/usr/lib/postgresql/18/bin
MYSQLD=/usr/sbin/mysqld
ACTIVE=$HOME/.ci-services-active

# A port in 32768-60999 that nothing listens on.
free_port() {
  local port
  for _ in $(seq 50); do
    port=$((32768 + RANDOM % (61000 - 32768)))
    if [[ -z $(ss -Htln "sport = :$port") ]]; then
      echo "$port"
      return 0
    fi
  done
  echo '::error::no free loopback port in 32768-60999' >&2
  return 1
}

# Kill a server left by a cancelled job: only a process of this user whose command line names its directory.
kill_left() {
  local pid=$1 dir=$2
  [[ $pid =~ ^[0-9]+$ ]] || return 0
  if tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null | grep -qF -- "$dir"; then
    kill -9 "$pid" 2>/dev/null || true
  fi
}

reap_left() {
  [[ -f $ACTIVE ]] || return 0
  local dir my_dir pg_pid my_pid
  while read -r dir my_dir pg_pid my_pid; do
    [[ -n ${dir:-} ]] || continue
    echo "::warning::stopping the servers a cancelled job left in $dir and $my_dir"
    kill_left "${pg_pid:-}" "$dir"
    kill_left "${my_pid:-}" "${my_dir:-$dir}"
    rm -rf "${dir:?}"
    [[ -n ${my_dir:-} && $my_dir == /tmp/ci-mysql.* ]] && rm -rf "$my_dir"
  done <"$ACTIVE"
  : >"$ACTIVE"
}

start_postgres() {
  local port=$1
  # Throwaway data: no fsync. max_connections: each test binary opens pools while tests run in parallel.
  if "$PG_BIN/pg_ctl" -D "$dir/pg" -l "$dir/pg.log" -w -t 60 start -o "-p $port -k $dir \
      -c listen_addresses=127.0.0.1 -c max_connections=300 \
      -c fsync=off -c synchronous_commit=off -c full_page_writes=off" >/dev/null; then
    return 0
  fi
  tail -n 5 "$dir/pg.log"
  return 1
}

start_mysql() {
  local port=$1
  # Throwaway data: no binary log, no doublewrite, no flush on commit.
  TMPDIR="$my_dir/tmp" "$MYSQLD" --no-defaults --daemonize --datadir="$my_dir/data" --socket="$my_dir/my.sock" \
    --pid-file="$my_dir/my.pid" --port="$port" --bind-address=127.0.0.1 --mysqlx=OFF --skip-name-resolve \
    --skip-log-bin --log-error="$my_dir/my.log" --tmpdir="$my_dir/tmp" --secure-file-priv="$my_dir/files" \
    --max-connections=500 --innodb-flush-log-at-trx-commit=0 --innodb-doublewrite=OFF >/dev/null 2>&1 || {
    tail -n 5 "$my_dir/my.log" 2>/dev/null
    return 1
  }
  for _ in $(seq 60); do
    mysqladmin --no-defaults -h 127.0.0.1 -P "$port" -u root ping >/dev/null 2>&1 && return 0
    sleep 1
  done
  tail -n 5 "$my_dir/my.log"
  [[ -f $my_dir/my.pid ]] && kill -9 "$(cat "$my_dir/my.pid")" 2>/dev/null || true
  return 1
}

# Retries a start function on fresh ports; prints the port it got.
on_free_port() {
  local name=$1 fn=$2 attempt port
  for attempt in 1 2 3 4 5; do
    port=$(free_port)
    if "$fn" "$port" >&2; then
      echo "$port"
      return 0
    fi
    echo "::warning::$name failed to start on port $port (attempt $attempt)" >&2
  done
  echo "::error::$name failed to start 5 times" >&2
  return 1
}

start() {
  : "${RUNNER_TEMP:?}" "${GITHUB_ENV:?}"
  reap_left
  dir=$(mktemp -d "$RUNNER_TEMP/ci-services.XXXXXX")
  my_dir=$(mktemp -d /tmp/ci-mysql.XXXXXX)
  {
    echo "CI_SERVICES_DIR=$dir"
    echo "CI_MYSQL_DIR=$my_dir"
  } >>"$GITHUB_ENV"

  "$PG_BIN/initdb" -D "$dir/pg" -U postgres --auth=trust --encoding=UTF8 --locale=C.UTF-8 >"$dir/pg-init.log" ||
    { cat "$dir/pg-init.log"; return 1; }
  local pg_port my_port pg_pid my_pid
  pg_port=$(on_free_port PostgreSQL start_postgres)
  pg_pid=$(head -n 1 "$dir/pg/postmaster.pid")
  echo "$dir $my_dir $pg_pid" >>"$ACTIVE"

  mkdir -m 0700 "$my_dir/tmp" "$my_dir/files"
  TMPDIR="$my_dir/tmp" "$MYSQLD" --no-defaults --initialize-insecure --datadir="$my_dir/data" \
    --tmpdir="$my_dir/tmp" --log-error="$my_dir/my-init.log" ||
    { cat "$my_dir/my-init.log"; return 1; }
  my_port=$(on_free_port MySQL start_mysql)
  my_pid=$(cat "$my_dir/my.pid")
  sed -i "\|^$dir |d" "$ACTIVE"
  echo "$dir $my_dir $pg_pid $my_pid" >>"$ACTIVE"

  # MySQL: root exists only at localhost (the socket); the tests connect over TCP as tinoleaf@127.0.0.1, which
  # may do anything in databases named tinoleaf* (the frameworks add one per test worker, such as
  # tinoleaf_lib_test_1 or tinoleaf_lib_unit_3) and nothing else.
  local db
  for db in tinoleaf_lib tinoleaf_shop; do
    "$PG_BIN/createdb" -h "$dir" -p "$pg_port" -U postgres "$db"
  done
  mysql --no-defaults -S "$my_dir/my.sock" -u root -e "CREATE USER 'tinoleaf'@'127.0.0.1';
    GRANT ALL PRIVILEGES ON \`tinoleaf%\`.* TO 'tinoleaf'@'127.0.0.1';
    CREATE DATABASE tinoleaf_lib; CREATE DATABASE tinoleaf_shop;"
  {
    echo "PG_LIB_URL=postgres://postgres@127.0.0.1:$pg_port/tinoleaf_lib?sslmode=disable"
    echo "PG_SHOP_URL=postgres://postgres@127.0.0.1:$pg_port/tinoleaf_shop?sslmode=disable"
    echo "MYSQL_LIB_URL=mysql://tinoleaf@127.0.0.1:$my_port/tinoleaf_lib"
    echo "MYSQL_SHOP_URL=mysql://tinoleaf@127.0.0.1:$my_port/tinoleaf_shop"
  } >>"$GITHUB_ENV"
  echo "PostgreSQL $("$PG_BIN/postgres" --version | awk '{print $3}') on 127.0.0.1:$pg_port," \
    "MySQL $("$MYSQLD" --version | awk '{print $3}') on 127.0.0.1:$my_port, data in $dir and $my_dir"
}

stop() {
  dir=${CI_SERVICES_DIR:?}
  my_dir=${CI_MYSQL_DIR:-}
  local log
  for log in "$dir/pg.log" "$my_dir/my.log"; do
    if [[ -s $log ]]; then
      echo "::group::$(basename "$log") (last 50 lines)"
      tail -n 50 "$log"
      echo '::endgroup::'
    fi
  done
  if [[ -f $dir/pg/postmaster.pid ]]; then
    "$PG_BIN/pg_ctl" -D "$dir/pg" -m immediate -w stop || true
  fi
  if [[ -n $my_dir && -f $my_dir/my.pid ]]; then
    kill -9 "$(cat "$my_dir/my.pid")" 2>/dev/null || true
  fi
  rm -rf "${dir:?}"
  [[ $my_dir == /tmp/ci-mysql.* ]] && rm -rf "$my_dir"
  [[ -f $ACTIVE ]] && sed -i "\|^$dir |d" "$ACTIVE"
  return 0
}

case ${1:-} in
  start) start ;;
  stop) stop ;;
  *)
    echo "usage: $0 start|stop" >&2
    exit 2
    ;;
esac
