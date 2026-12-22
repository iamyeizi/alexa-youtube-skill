#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
echo 'Abrí http://127.0.0.1:6081/vnc.html?autoconnect=true&resize=scale por el túnel SSH.'
echo 'La consola se cierra a los 10 minutos. Cerrala antes con Ctrl+C.'
for file in console.sh clipboard.js; do docker compose cp "browser/$file" "player:/tmp/$file" 2>/dev/null || { echo "No pude preparar la consola. ¿Está corriendo el contenedor?"; exit 1; }; done
docker compose exec player timeout 600 bash /tmp/console.sh
