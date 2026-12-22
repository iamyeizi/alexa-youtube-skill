#!/bin/bash
set -eu
for attempt in {1..60}; do
  if docker compose exec -T player node -e 'fetch("http://127.0.0.1:9222/json/version").catch(()=>process.exit(1))' 2>/dev/null; then break; fi
  sleep 2
done
docker compose exec -T player node < smoke.js
docker compose exec -T player ffmpeg -hide_banner -i /tmp/prueba.mp3 -af volumedetect -f null - 2>&1 | grep volume
