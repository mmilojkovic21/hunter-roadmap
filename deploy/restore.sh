#!/usr/bin/env bash
# Vraća backup koji je napravio backup.sh: zamenjuje trenutnu bazu i ključeve. Aplikacija je za to vreme
# zaustavljena. Pre bilo kakve izmene traži potvrdu:
#
#   deploy/restore.sh /var/backups/hunter/2026-12-15T0230Z
set -euo pipefail
cd "$(dirname "$0")"

backup="${1:?Upotreba: restore.sh <folder backup-a sa hunter.dump i keys.tar>}"
[[ -f "$backup/hunter.dump" && -f "$backup/keys.tar" ]] || { echo "U $backup nema hunter.dump i keys.tar" >&2; exit 1; }
compose=(docker compose -f docker-compose.yml)

read -r -p "Ovo zamenjuje bazu i ključeve sadržajem iz $backup. Upiši 'vrati' za nastavak: " answer
[[ "$answer" == "vrati" ]] || { echo "Ništa nije promenjeno."; exit 1; }

"${compose[@]}" stop app
"${compose[@]}" exec -T db psql -U hunter -d postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS hunter WITH (FORCE)" -c "CREATE DATABASE hunter OWNER hunter"
"${compose[@]}" exec -T db pg_restore -U hunter -d hunter --no-owner --exit-on-error < "$backup/hunter.dump"
# Folder ključeva se menja ceo, da ključevi napravljeni posle backup-a ne ostanu.
"${compose[@]}" run --rm --no-deps -T --entrypoint bash app \
  -c 'find /data/keys -mindepth 1 -delete && tar -C /data -xf -' < "$backup/keys.tar"
"${compose[@]}" start app

echo "Vraćeno iz $backup. Proveri prijavu i napredak u aplikaciji."
