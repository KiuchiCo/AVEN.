# Backup schedule examples (provider-neutral)

Nothing here is installed or running. Pick one scheduler on the machine that holds the database client tools (`pg_dump`, `psql`). The job needs `DATABASE_URL` (and `STORAGE_DIR`, `BACKUP_GPG_RECIPIENT`, `OFFSITE_COMMAND` as described in `scripts/backup.sh`) in its protected environment file, never on the command line.

## cron

```cron
# /etc/cron.d/aven-backup  (daily at 02:15 UTC; mail or alert on non-zero exit)
15 2 * * * aven set -a; . /etc/aven/backup.env; set +a; /opt/aven/scripts/backup.sh /var/backups/aven >> /var/log/aven-backup.log 2>&1
```

## systemd timer

`/etc/systemd/system/aven-backup.service`

```ini
[Unit]
Description=AVEN. database and files backup
[Service]
Type=oneshot
User=aven
EnvironmentFile=/etc/aven/backup.env
ExecStart=/opt/aven/scripts/backup.sh /var/backups/aven
```

`/etc/systemd/system/aven-backup.timer`

```ini
[Unit]
Description=Daily AVEN. backup
[Timer]
OnCalendar=*-*-* 02:15:00 UTC
Persistent=true
RandomizedDelaySec=300
[Install]
WantedBy=timers.target
```

Enable with `systemctl enable --now aven-backup.timer`. Alert on `systemctl is-failed aven-backup.service` (a failed off-site push makes the script exit non-zero).

## Restore drill (do this before you need it)

```
createdb aven_restore
TARGET_DATABASE_URL=postgresql://.../aven_restore ./scripts/restore.sh /var/backups/aven/aven-<stamp>.sql.gz.gpg \
   /var/backups/aven/aven-files-<stamp>.tar.gz.gpg /tmp/aven-files-restore
```

Then point a scratch API at the copy and call `/api/v1/health/ready`. Off-site storage (the `OFFSITE_COMMAND` target) is an owner decision and is not configured by this repository.
