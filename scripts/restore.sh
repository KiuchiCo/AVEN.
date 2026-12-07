#!/usr/bin/env bash
# Restores a backup written by scripts/backup.sh into an EMPTY database (never over a live one), and optionally the uploaded files into an empty directory.
# Usage: TARGET_DATABASE_URL=postgresql://.../aven_restore ./scripts/restore.sh <aven-....sql.gz[.gpg]> [<aven-files-....tar.gz[.gpg]> <empty-files-dir>]
# Encrypted backups need the matching private key in your GPG keyring. The target is checked to be empty first; the script refuses otherwise.
set -euo pipefail
umask 077
: "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL to an empty scratch or replacement database}"
db_file="${1:?Give the database backup file}"; files_file="${2:-}"; files_dir="${3:-}"
url="${TARGET_DATABASE_URL%%\?*}"
count="$(psql "$url" -At -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"
[ "$count" = "0" ] || { echo "Refusing: the target database already has $count tables. Restore into an empty database." >&2; exit 1; }
unpack() { case "$1" in *.gpg) gpg --batch --decrypt "$1" ;; *) cat "$1" ;; esac; }
unpack "$db_file" | gunzip | psql "$url" -v ON_ERROR_STOP=1 -q -o /dev/null
echo "Database restored: $(psql "$url" -At -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'") tables."
if [ -n "$files_file" ]; then
  [ -n "$files_dir" ] || { echo "Give the empty directory for the files as the third argument" >&2; exit 1; }
  mkdir -p "$files_dir"; [ -z "$(ls -A "$files_dir")" ] || { echo "Refusing: $files_dir is not empty." >&2; exit 1; }
  unpack "$files_file" | tar -xzf - -C "$files_dir"
  echo "Files restored into $files_dir"
fi
