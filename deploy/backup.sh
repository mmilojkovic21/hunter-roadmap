#!/usr/bin/env bash
# Noćni backup (faza 4, po uzoru na Zalihe): baza i ključevi kolačića prijave. Bez ključeva baza radi, ali
# su svi odjavljeni, pa idu zajedno. Čuva se BACKUP_KEEP_DAYS dana na serveru i, ako je BACKUP_REMOTE zadat,
# kopira rclone-om na drugo mesto (šifrovan remote). BACKUP_PING_URL se pozove tek kad je sve uspelo, pa
# monitor javi ako neke noći izostane. Pokreće ga cron:
#
#   30 3 * * * /srv/hunter/deploy/backup.sh >> /var/log/hunter-backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"

set -a
# shellcheck source=/dev/null  # .env postoji samo na serveru
. ./.env
set +a

dir="${BACKUP_DIR:-/var/backups/hunter}"
keep_days="${BACKUP_KEEP_DAYS:-30}"
stamp="$(date -u +%Y-%m-%dT%H%MZ)"
target="$dir/$stamp"
compose=(docker compose -f docker-compose.yml)

mkdir -p "$target"
chmod 700 "$dir" "$target"

# Custom format je kompresovan i vraća se pg_restore-om (restore.sh). Prvo privremeno ime, da nedovršen
# dump nikad ne izgleda kao gotov.
"${compose[@]}" exec -T db pg_dump -U hunter -d hunter --format=custom > "$target/hunter.dump.part"
mv "$target/hunter.dump.part" "$target/hunter.dump"
"${compose[@]}" exec -T app tar -C /data -cf - keys > "$target/keys.tar"
chmod 600 "$target"/*

# Dump koji ne može da se pročita nije backup: lista sadržaja je provera.
"${compose[@]}" exec -T db pg_restore --list < "$target/hunter.dump" > /dev/null

find "$dir" -mindepth 1 -maxdepth 1 -type d -mtime +"$keep_days" -exec rm -rf {} +

if [[ -n "${BACKUP_REMOTE:-}" ]]; then
  rclone copy "$target" "$BACKUP_REMOTE/$stamp"
  rclone delete --min-age "${keep_days}d" "$BACKUP_REMOTE"
  rclone rmdirs --leave-root "$BACKUP_REMOTE"
fi

echo "Backup $stamp: $(du -sh "$target" | cut -f1)"

# Namerno poslednje: set -e prekida skriptu na svakoj grešci iznad, pa poziv znači završen backup.
# Neuspeo poziv samo upozori: backup je gotov, a monitor će javiti da poziva nije bilo.
if [[ -n "${BACKUP_PING_URL:-}" ]]; then
  curl -fsS -m 10 --retry 3 -o /dev/null "$BACKUP_PING_URL" || echo "Backup ping nije uspeo" >&2
fi
