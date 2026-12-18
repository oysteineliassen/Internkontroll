#!/usr/bin/env bash
# Kjører migrasjoner + seed + RLS/synk-tester mot en midlertidig lokal Postgres.
# Krever: PostgreSQL 15+ (initdb/pg_ctl/psql) på PATH eller i /usr/lib/postgresql/*/bin.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PGBIN:$PATH"
DATA="$(mktemp -d)"
# Sikring: slett bare en ikke-tom midlertidig mappe vi selv laget (aldri / eller en symbolsk lenke)
case "$DATA" in /tmp/tmp.*|"${TMPDIR:-/tmp}"/tmp.*) ;; *) echo "Uventet midlertidig mappe: $DATA" >&2; exit 1;; esac
[ -d "$DATA" ] && [ ! -L "$DATA" ] || { echo "Ugyldig mappe: $DATA" >&2; exit 1; }
PORT="${PGPORT_TEST:-54329}"
RUN_AS=""
if [ "$(id -u)" = "0" ]; then chown postgres "$DATA"; RUN_AS="sudo -u postgres env PATH=$PATH"; fi
cleanup() { $RUN_AS pg_ctl -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; [ -n "$DATA" ] && [ "$DATA" != "/" ] && [ ! -L "$DATA" ] && rm -rf -- "$DATA"; }
trap cleanup EXIT
$RUN_AS initdb -D "$DATA" -U postgres >/dev/null 2>&1
$RUN_AS pg_ctl -D "$DATA" -o "-p $PORT -k /tmp -c listen_addresses=''" -w start >/dev/null
PSQL="psql -X -q -v ON_ERROR_STOP=1 -h /tmp -p $PORT -U postgres -d postgres"
$PSQL -f "$HERE/local_shim.sql"
for f in "$ROOT"/migrations/*.sql; do echo "→ $(basename "$f")"; $PSQL -f "$f"; done
echo "→ seed.sql";  $PSQL -f "$ROOT/seed.sql"
echo "→ seed.sql (2. gang, idempotens)"; $PSQL -f "$ROOT/seed.sql"
echo "→ tests/rls_and_sync_test.sql"; $PSQL -o /dev/null -f "$HERE/rls_and_sync_test.sql" 2>&1 | sed "s/^psql:[^ ]* //"
echo "OK – alle databasetester bestått"
