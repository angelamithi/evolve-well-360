#!/usr/bin/env bash
# Daily database backup. Add to crontab (crontab -e):
#   30 2 * * * /opt/evolve-well/deploy/backup.sh >> /var/log/evolve-backup.log 2>&1
# Copy /var/backups/evolve off the server too (e.g. Angani object storage), and keep FERNET_KEY separately.
set -euo pipefail
cd "$(dirname "$0")"
DIR=/var/backups/evolve
mkdir -p "$DIR" && chmod 700 "$DIR"
F="$DIR/evolve-$(date +%F-%H%M).sql.gz"
docker compose exec -T db pg_dump -U evolve -d evolve --no-owner | gzip > "$F"
chmod 600 "$F"
# meal photos
P="$DIR/photos-$(date +%F-%H%M).tar.gz"
docker compose exec -T api tar -C /srv/media -czf - . > "$P"
chmod 600 "$P"
find "$DIR" \( -name 'evolve-*.sql.gz' -o -name 'photos-*.tar.gz' \) -mtime +14 -delete
echo "$(date -Is) backup ok: $F ($(du -h "$F" | cut -f1)), $P ($(du -h "$P" | cut -f1))"
