#!/usr/bin/env bash
# Agent 6 restore drill: back up SOURCE_DATABASE_URL with scripts/backup.sh, restore into a new scratch database, compare row counts of every table,
# time each stage, then drop the scratch database. Never touches the source. Usage: SOURCE_DATABASE_URL=postgresql://... ./scripts/a6-restore-drill.sh
set -euo pipefail
: "${SOURCE_DATABASE_URL:?Set SOURCE_DATABASE_URL}"
src="${SOURCE_DATABASE_URL%%\?*}"; name="aven_a6_restore_$(date +%s)"; admin="${src%/*}/postgres"; scratch="${src%/*}/$name"
dir="$(mktemp -d)"
# No PostgreSQL client on this host: run the tools inside the Postgres container instead (CONTAINER=aven-postgres-1).
if ! command -v pg_dump >/dev/null; then mkdir -p "$dir/bin"; for tool in pg_dump psql; do printf '#!/bin/sh\nexec docker exec -i %s %s "$@"\n' "${CONTAINER:-aven-postgres-1}" "$tool" > "$dir/bin/$tool"; chmod +x "$dir/bin/$tool"; done; export PATH="$dir/bin:$PATH"; fi
trap 'psql "$admin" -qc "DROP DATABASE IF EXISTS \"$name\" WITH (FORCE)" >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
t() { date +%s; }
a=$(t); DATABASE_URL="$src" "$(dirname "$0")/backup.sh" "$dir" >/dev/null; b=$(t)
file=$(ls "$dir"/aven-*.sql.gz | head -1); psql "$admin" -qc "CREATE DATABASE \"$name\"" ; c=$(t)
gunzip -c "$file" | psql "$scratch" -q -v ON_ERROR_STOP=1 >/dev/null; d=$(t)
counts() { psql "$1" -Atc "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1" </dev/null | while read -r tbl; do echo "$tbl $(psql "$1" -Atc "SELECT count(*) FROM \"$tbl\"" </dev/null)"; done; }
diff <(counts "$src") <(counts "$scratch") && echo "row counts identical across $(counts "$scratch" | wc -l | tr -d ' ') tables"
echo "backup $((b-a))s, restore $((d-c))s, size $(du -h "$file" | cut -f1)"
