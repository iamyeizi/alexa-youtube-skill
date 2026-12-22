# Se ejecuta dentro del contenedor. login.sh lo copia junto con clipboard.js.
set -eu
umask 077
web=$(mktemp -d)
cp -r /usr/share/novnc/. "$web/"
cp /tmp/clipboard.js "$web/app/clipboard.js"
sed -i 's#</head>#<script type="module" src="app/clipboard.js"></script></head>#' "$web/vnc.html"
password=$(head -c 6 /dev/urandom | base64)
echo "Clave temporal de la consola: $password"
echo "$password" > /tmp/pass
# noprimary: solo viaja lo copiado, no cualquier texto seleccionado.
x11vnc -display :99 -localhost -passwdfile /tmp/pass -forever -shared -rfbport 5900 -noprimary -quiet &
vnc=$!
websockify --web="$web" 6081 127.0.0.1:5900 &
ws=$!
trap 'kill $vnc $ws 2>/dev/null || true; rm -rf /tmp/pass "$web"' EXIT
wait "$ws"
