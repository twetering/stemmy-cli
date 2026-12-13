#!/bin/bash
# Echokamer bijwerken op de Hetzner-server (via Tailscale). Draai vanuit de repo-root:
#   bash echo/kamer/deploy/bijwerken.sh
set -e
HOST=${HOST:-root@100.90.23.44}
rsync -a --delete --exclude data/ --exclude __pycache__ echo/kamer/ "$HOST":/opt/echokamer/echo/kamer/
ssh "$HOST" 'chown -R echokamer:echokamer /opt/echokamer &&
  cp /opt/echokamer/echo/kamer/deploy/echokamer.service /etc/systemd/system/ &&
  cp /opt/echokamer/echo/kamer/deploy/Caddyfile.echokamer /etc/caddy/sites/echokamer.caddy &&
  systemctl daemon-reload && systemctl restart echokamer && systemctl reload caddy &&
  systemctl is-active echokamer caddy'
