#!/bin/sh
# Starts a throwaway PostgreSQL for the tests in .pgdata, on a local socket and port 54329.
set -eu
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -n "$BIN" ] || BIN="$(dirname "$(command -v postgres)")"
DIR="${PG_DIR:-$PWD/.pgdata}"
RUN=""
# PostgreSQL refuses to run as root, so hand it to the postgres user there.
if [ "$(id -u)" = 0 ]; then DIR="${PG_DIR:-/tmp/ledger-pgdata}"; mkdir -p "$DIR"; chown postgres "$DIR"; RUN="su postgres -s /bin/sh -c"; fi
run() { if [ -n "$RUN" ]; then su postgres -s /bin/sh -c "$1"; else sh -c "$1"; fi; }
[ -f "$DIR/PG_VERSION" ] || run "$BIN/initdb -D $DIR -U ledger_owner -A trust -E UTF8 --locale=C.UTF-8 >/dev/null"
run "$BIN/pg_ctl -D $DIR status >/dev/null 2>&1" || run "$BIN/pg_ctl -D $DIR -w -l $DIR/server.log -o '-p 54329 -k /tmp -c listen_addresses=127.0.0.1' start >/dev/null"
echo "PostgreSQL ready: postgres://ledger_owner@127.0.0.1:54329/postgres"
