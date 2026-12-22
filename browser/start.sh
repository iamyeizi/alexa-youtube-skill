set -eu
umask 077
# Only this single container owns the persistent browser profile.
for link in "$HOME"/profile/Singleton{Lock,Cookie,Socket}; do
  if [ -L "$link" ]; then unlink "$link"; fi
done
# Un reinicio deja bloqueos de la pantalla y del audio que impiden arrancar.
rm -f /tmp/.X99-lock /tmp/.X11-unix/X99
rm -rf /tmp/pulse-* "$HOME"/.config/pulse/*-runtime
Xvfb :99 -screen 0 1280x800x24 -nolisten tcp &
sleep 0.5
openbox >/dev/null 2>&1 &
pulseaudio --start --exit-idle-time=-1
pactl load-module module-null-sink sink_name=pieza rate=48000
pactl set-default-sink pieza
chromium --no-sandbox --disable-gpu --disable-dev-shm-usage --disable-background-timer-throttling --disable-features=Translate --no-first-run --no-default-browser-check --password-store=basic --autoplay-policy=no-user-gesture-required --start-maximized --user-data-dir=/home/player/profile --remote-debugging-port=9222 https://www.youtube.com/ >/tmp/browser.log 2>&1 &
chrome=$!
# El servidor se reinicia aparte (pkill -x node) para no cerrar el navegador ni su sesión.
while true; do node index.js || true; sleep 1; done &
# Con SIGTERM Chromium sale sin guardar las cookies recientes y se pierde la sesión.
# Por eso se le pide un cierre normal y SIGTERM queda solo como respaldo.
finish() {
  trap '' TERM INT
  timeout 8 node -e '
    require("puppeteer-core").connect({browserURL: "http://127.0.0.1:9222"}).then(b => b.close())
      .then(() => process.exit(), () => process.exit(1))' || kill -TERM "$chrome" 2>/dev/null || true
  for _ in {1..75}; do kill -0 "$chrome" 2>/dev/null || break; sleep 0.2; done
  exit 0
}
trap finish TERM INT
wait "$chrome"
