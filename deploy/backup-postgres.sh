#!/usr/bin/env bash
set -euo pipefail
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
BACKUP_DIR=${BACKUP_DIR:-/opt/grandmaster-arena/backups}
mkdir -p "$BACKUP_DIR"
docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-gma}" "${POSTGRES_DB:-grandmaster_arena}" | gzip -9 > "$BACKUP_DIR/gma-db-$STAMP.sql.gz"
find "$BACKUP_DIR" -name "gma-db-*.sql.gz" -mtime +14 -delete
echo "Backup saved: $BACKUP_DIR/gma-db-$STAMP.sql.gz"
