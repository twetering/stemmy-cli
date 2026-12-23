#!/bin/bash
# Echokamer bijwerken op de Hetzner-server (via Tailscale). Draai vanuit de repo-root:
#   bash echo/kamer/deploy/bijwerken.sh
#
# Wat live staat is altijd een commit: met niet-gecommitte wijzigingen in echo/kamer of echo/tafel weigert dit script
# (forceren: TOCH=1). Na een geslaagde uitrol krijgt die commit een tag deploy/echokamer-JJJJMMDD-UUMM,
# en de server weet welke versie hij draait (/kamer/status → versie).
#
# Terug naar een eerdere versie:
#   git tag -l 'deploy/echokamer-*'                       # wat er ooit live stond
#   git checkout <tag> -- echo/kamer echo/tafel && TOCH=1 bash echo/kamer/deploy/bijwerken.sh
#   git checkout HEAD -- echo/kamer echo/tafel             # daarna je werkmap weer terug
set -e
HOST=${HOST:-root@100.90.23.44}
cd "$(git rev-parse --show-toplevel)"

VUIL=$(git status --porcelain -- echo/kamer echo/tafel)
if [ -n "$VUIL" ] && [ -z "$TOCH" ]; then
  echo "Niet-gecommitte wijzigingen; eerst committen (of TOCH=1):"; echo "$VUIL"; exit 1
fi
COMMIT=$(git rev-parse --short HEAD)${VUIL:+ +werkmap}
TAK=$(git rev-parse --abbrev-ref HEAD)

rsync -a --delete --exclude data/ --exclude __pycache__ echo/kamer/ "$HOST":/opt/echokamer/echo/kamer/
# De Tafel (podcast-VR): pagina's, en het pakket met clips zoals gebouwd door echo/tafel/bouw.py
rsync -a --delete --exclude data/ --exclude __pycache__ echo/tafel/ "$HOST":/opt/echokamer/echo/tafel/
[ -f echo/tafel/data/pakket.json ] && rsync -a echo/tafel/data/pakket.json echo/tafel/data/clips "$HOST":/opt/echokamer/echo/tafel/data/
# Aanschuiven (speeltuin): de talkshowclips zoals gebouwd door talkshow.py (alleen tafel.json + mp3)
[ -d echo/kamer/data/talkshow ] && rsync -a --exclude 'proef_*' --exclude 'stil_*' --include '*/' --include 'tafel.json' --include '*.mp3' --exclude '*' \
  echo/kamer/data/talkshow/ "$HOST":/opt/echokamer/echo/kamer/data/talkshow/
# De rode draad (speeltuin): de ingesproken zinnen van de voorlichter en de binnenstem
[ -d echo/kamer/data/verteller ] && rsync -a --include '*.mp3' --exclude '*' echo/kamer/data/verteller/ "$HOST":/opt/echokamer/echo/kamer/data/verteller/
# Het koor: Kamerleden over de Kamer zelf (koor.py)
[ -f echo/kamer/data/koor/koor.json ] && rsync -a --include 'koor.json' --include '*.mp3' --exclude '*' echo/kamer/data/koor/ "$HOST":/opt/echokamer/echo/kamer/data/koor/
# De krenten (krenten.py) en de oude clips in vol geluid (helder.py)
for m in krenten helder; do [ -d echo/kamer/data/$m ] && rsync -a --include '*.json' --include '*.mp3' --exclude '*' echo/kamer/data/$m/ "$HOST":/opt/echokamer/echo/kamer/data/$m/; done
# Elders (speeltuin): alleen de twee proefclips; Bundestag-zinnen knipt de server zelf
ls echo/kamer/data/elders/*.mp3 >/dev/null 2>&1 && ssh "$HOST" mkdir -p /opt/echokamer/echo/kamer/data/elders && \
  rsync -a echo/kamer/data/elders/*.mp3 "$HOST":/opt/echokamer/echo/kamer/data/elders/
printf '{"commit": "%s", "tak": "%s", "uitgerold": "%s"}\n' "$COMMIT" "$TAK" "$(date -u +%Y-%m-%dT%H:%MZ)" \
  | ssh "$HOST" 'cat > /opt/echokamer/echo/kamer/data/versie.json'
ssh "$HOST" 'chown -R echokamer:echokamer /opt/echokamer &&
  cp /opt/echokamer/echo/kamer/deploy/echokamer.service /etc/systemd/system/ &&
  cp /opt/echokamer/echo/kamer/deploy/Caddyfile.echokamer /etc/caddy/sites/echokamer.caddy &&
  systemctl daemon-reload && systemctl restart echokamer && systemctl reload caddy &&
  systemctl is-active echokamer caddy'

if [ -z "$VUIL" ]; then
  TAG="deploy/echokamer-$(date +%Y%m%d-%H%M)"
  git tag "$TAG" HEAD && echo "uitgerold: $COMMIT ($TAK) · tag $TAG"
  # back-up buiten deze Mac: de tak en de tag naar GitHub (lukt het niet, dan is de uitrol toch gelukt)
  git push -q origin "$TAK" "refs/tags/$TAG" 2>/dev/null && echo "naar GitHub: $TAK + $TAG" || echo "let op: push naar GitHub mislukt"

else
  echo "uitgerold: $COMMIT ($TAK) · GEEN tag: er stonden niet-gecommitte wijzigingen live"
fi
