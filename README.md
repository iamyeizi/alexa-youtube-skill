# Mi YouTube

Skill privada y experimental para escuchar el navegador de este servidor en un Echo. Chromium abre YouTube, PulseAudio recoge la salida del contenedor y FFmpeg transmite MP3 en vivo. Usa el SDK de Amazon para verificar firma, fecha y Skill ID. El enlace del audio es aleatorio y acepta conexiones nuevas durante dos minutos. Cada reproducción tiene un límite de cuatro horas.

## Instalación actual

La skill ya está activa en desarrollo en Español (México). La prueba de Amazon con el nombre anterior («abre mi parlante y pon jazz tranquilo») devolvió AudioPlayer.Play y se comprobó que había sonido en el MP3 público temporal. El nombre nuevo, «mi youtube», ya está cargado en Amazon y «abre mi youtube y pon jazz tranquilo» devolvió AudioPlayer.Play en el simulador. Falta la prueba física del Echo. Si Amazon responde con un error del endpoint, revisá los eventos de Cloudflare. Bot Fight Mode puede bloquear solicitudes legítimas de Amazon.

## Volver a iniciar sesión en Google

1. Desde una computadora de la misma red con acceso SSH al servidor, ejecutá
   ```
   ssh -t -L 6081:127.0.0.1:6081 USUARIO@IP_DEL_SERVIDOR 'cd RUTA_DEL_PROYECTO && ./login.sh'
   ```
   Abrí [la consola temporal](http://127.0.0.1:6081/vnc.html?autoconnect=true&resize=scale), ingresá la clave temporal que muestra tu terminal e iniciá sesión en YouTube. Copiar y pegar funciona en ambos sentidos con Cmd+C y Cmd+V (o Ctrl) si le das permiso de portapapeles al sitio. Usá únicamente este perfil para YouTube. Cerrá la consola con Ctrl+C. La sesión de Google queda en private/profile y se conserva al reiniciar. Sin sesión no funcionan los favoritos y puede haber anuncios. Podés revocarla en [tus dispositivos](https://myaccount.google.com/device-activity).

## Configuración de Amazon

La configuración ya está cargada. El manifiesto está en skill.json y el modelo en model.json. El archivo privado private/config contiene SKILL_ID y PUBLIC_URL. Para limitar el acceso a un único Echo agregá DEVICE_ID con el valor de context.System.device.deviceId de una solicitud del Echo. Por defecto los dispositivos de la misma cuenta habilitados para la skill comparten la reproducción.

El túnel dedicado de Cloudflare ya apunta a http://player:8765 y usa private/tunnel-token. Solo acepta las rutas de audio, salud y Alexa. Nunca publiques el puerto 6081. En Endpoint elegí HTTPS, usá https://alexa.example.com/alexa y la opción de certificado para un subdominio con certificado comodín (*.example.com). Activá Test → Development. [Pruebas en dispositivos](https://developer.amazon.com/en-US/docs/alexa/devconsole/test-your-skill.html).

## Uso

- «Alexa, abre mi YouTube y pon jazz tranquilo».
- «Alexa, pídele a mi YouTube que reproduzca mis favoritos». El reconocimiento puede variar según el idioma. También podés abrir la skill y decir «pon mis favoritos».
- Al pedir algo, Alexa dice «Reproduciendo…» con el título y el canal, y manda título y portada a los dispositivos con pantalla. Si YouTube tarda más de seis segundos, arranca sin anunciarlo.
- Con el audio sonando, sin nombrar la skill: «Alexa, pausa», «continúa», «siguiente», «anterior», «empieza de nuevo», «activa la repetición» y «desactiva la repetición». El modo aleatorio no está implementado.
- «Alexa, pregúntale a mi YouTube qué está sonando».
- «Pon la lista jazz para estudiar» busca una lista pública por nombre. Las listas privadas arbitrarias no están implementadas.
- Los controles dependen del reproductor de YouTube. La transmisión puede incluir anuncios, demoras y silencios. Si Google pide una verificación adicional, usá la consola temporal. No se garantiza que Google acepte el navegador.

## Operación

Con Docker Compose y Node 22.12 o posterior, creá private/profile con permisos 700 y private/config con permisos 600. El contenedor usa UID 1000. Ejecutá `npm ci && npm test` para las pruebas locales y `docker compose up -d --build` para iniciar. Comprobá `curl http://127.0.0.1:8765/health`. El indicador configured refleja solo la presencia de las dos variables. Después de cambiar index.js alcanza con `docker compose exec player pkill -x node`, que no cierra el navegador (si el editor reemplazó el archivo en vez de modificarlo, usá `docker compose restart player`). No uses `docker kill`: Chromium necesita cerrarse normalmente para guardar la sesión. Para detener el sistema ejecutá `docker compose down`.

El acceso al perfil equivale a acceso a la sesión. El navegador corre sin su sandbox interno dentro de un contenedor sin privilegios ni capacidades Linux. No guardes contraseñas en el navegador. El servidor y quienes tengan acceso a Docker deben ser de confianza. Solo se transmite el sonido del contenedor, incluidas otras pestañas que abras allí. El acceso a Google es opcional. Esta integración no es oficial y puede dejar de funcionar con cambios en YouTube.
