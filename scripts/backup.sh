#!/usr/bin/env bash
# Writes a compressed PostgreSQL backup (and, when STORAGE_DIR is set, an archive of the uploaded files) and removes backups older than KEEP_DAYS (default 14).
# Usage: DATABASE_URL=postgresql://... [STORAGE_DIR=/var/lib/aven/files] [OFFSITE_COMMAND='...'] ./scripts/backup.sh [directory]
#
# Off-site copy (optional, provider-neutral): OFFSITE_COMMAND is a shell command run once per new backup file, with the file path in $BACKUP_FILE.
#   OFFSITE_COMMAND='rclone copyto "$BACKUP_FILE" remote:aven-backups/$(basename "$BACKUP_FILE")'
#   OFFSITE_COMMAND='aws s3 cp "$BACKUP_FILE" s3://your-bucket/aven/'
# It is read from the environment of the scheduled job, never written to a file by this script. If it fails, the script exits non-zero so the scheduler alerts you.
# Use BACKUP_GPG_RECIPIENT so the files are encrypted before they leave the machine. Without it they hold every workspace's content in the clear.
set -euo pipefail
umask 077 # a backup holds everyone's data: readable by its owner only
: "${DATABASE_URL:?Set DATABASE_URL to the database to back up}"
dir="${1:-backups}"; keep="${KEEP_DAYS:-14}"
mkdir -p "$dir"; chmod 700 "$dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
written=()
suffix=""; [ -n "${BACKUP_GPG_RECIPIENT:-}" ] && suffix=".gpg"
finish() { mv "$1" "$2"; written+=("$2"); echo "Wrote $2"; } # finish <partial-file> <final-file>

# Database. Strip Prisma's ?schema=... which pg_dump does not understand.
file="$dir/aven-$stamp.sql.gz$suffix"
if [ -n "$suffix" ]; then
  pg_dump --no-owner --no-privileges "${DATABASE_URL%%\?*}" | gzip | gpg --batch --yes --encrypt --recipient "$BACKUP_GPG_RECIPIENT" > "$file.partial"
else
  pg_dump --no-owner --no-privileges "${DATABASE_URL%%\?*}" | gzip > "$file.partial"
fi
finish "$file.partial" "$file"

# Uploaded files (STORAGE_DRIVER=local). With an object store, use the bucket's own versioning or replication instead and leave STORAGE_DIR unset.
if [ -n "${STORAGE_DIR:-}" ]; then
  [ -d "$STORAGE_DIR" ] || { echo "STORAGE_DIR '$STORAGE_DIR' is not a directory" >&2; exit 1; }
  files="$dir/aven-files-$stamp.tar.gz$suffix"
  if [ -n "$suffix" ]; then
    tar -C "$STORAGE_DIR" -czf - . | gpg --batch --yes --encrypt --recipient "$BACKUP_GPG_RECIPIENT" > "$files.partial"
  else
    tar -C "$STORAGE_DIR" -czf "$files.partial" .
  fi
  finish "$files.partial" "$files"
fi

find "$dir" \( -name 'aven-*.sql.gz' -o -name 'aven-*.sql.gz.gpg' -o -name 'aven-files-*.tar.gz' -o -name 'aven-files-*.tar.gz.gpg' \) -mtime +"$keep" -delete

if [ -n "${OFFSITE_COMMAND:-}" ]; then
  for BACKUP_FILE in "${written[@]}"; do export BACKUP_FILE; bash -c "$OFFSITE_COMMAND"; echo "Pushed $(basename "$BACKUP_FILE") off-site"; done
else
  echo "No OFFSITE_COMMAND set: these backups exist only on this machine." >&2
fi
