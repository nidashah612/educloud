#!/usr/bin/env bash
# Backup: ./scripts/backup.sh     Restore: ./scripts/backup.sh restore backups/educloud.sql
mkdir -p backups
if [ "$1" = "restore" ]; then
  docker compose exec -T db psql -U edu postgres -c "DROP DATABASE educloud WITH (FORCE)" -c "CREATE DATABASE educloud"
  docker compose exec -T db psql -U edu educloud < "${2:-backups/educloud.sql}" >/dev/null && echo "restored from ${2:-backups/educloud.sql}"
else
  docker compose exec -T db pg_dump -U edu educloud > backups/educloud.sql && echo "backup saved to backups/educloud.sql"
fi
