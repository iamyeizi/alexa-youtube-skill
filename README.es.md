[![Apoyame en Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/iamyeizi)

# Mi YouTube para Alexa

[English](README.md) · **Español**

Escuchá YouTube en tu Echo con tu propia cuenta, desde un servidor tuyo.

> «Alexa, abre mi youtube y pon jazz tranquilo»

Entiende y habla **español** (es-MX) e **inglés** (en-US). Podés adaptarla a [otros idiomas](#otros-idiomas).

Es un proyecto personal y experimental, pensado para que cada persona instale su propia copia en modo desarrollo. No es oficial, no está afiliado a Amazon, Google ni YouTube y puede dejar de funcionar si alguno cambia algo. Revisá sus condiciones de uso antes de instalarlo.

**Contenido:** [Cómo funciona](#cómo-funciona) · [Qué necesitás](#qué-necesitás) · [Instalación](#instalación) · [Uso](#uso) · [Otros idiomas](#otros-idiomas) · [Mantenimiento](#mantenimiento) · [Limitaciones](#limitaciones) · [Problemas comunes](#problemas-comunes) · [Seguridad](#seguridad) · [Desarrollo](#desarrollo)

## Cómo funciona

1. Alexa recibe el pedido y se lo manda a tu servidor por HTTPS.
2. Un Chromium dentro de un contenedor busca y reproduce el video en YouTube.
3. PulseAudio toma el sonido del contenedor y FFmpeg lo transmite en MP3 al Echo.

El servidor usa el SDK de Amazon para verificar la firma, la fecha y el ID de la skill. Cada enlace de audio es aleatorio y acepta conexiones nuevas durante dos minutos.

## Qué necesitás

- **Una dirección HTTPS pública y estable.** Amazon la exige, en el puerto 443 y con un certificado válido. Podés usar **cualquier túnel** o proxy inverso que te la dé. Yo usé Cloudflare Tunnel, que es lo que trae `compose.yaml` y necesita un **dominio propio** en tu cuenta de Cloudflare. Otros servicios, como Tailscale Funnel o ngrok, te dan una dirección suya y no necesitás dominio.
- Un servidor Linux siempre encendido, con Docker Compose y unos 2 GB de memoria libres.
- Una cuenta de [desarrollador de Alexa](https://developer.amazon.com/alexa/console/ask), la misma que usa tu Echo.
- Un Echo configurado en **Español (México)** o **Inglés (EE. UU.)**. Para usar otro idioma o región, mirá [Otros idiomas](#otros-idiomas).
- Opcional: una cuenta de YouTube. Hace falta para los favoritos y, si tenés Premium, evita los anuncios.

## Instalación

En los ejemplos, reemplazá `alexa.example.com` por tu dirección.

### 1. Prepará los archivos

```bash
git clone https://github.com/iamyeizi/alexa-youtube-skill.git
cd alexa-youtube-skill
mkdir -p private/profile
chmod 700 private private/profile
```

El contenedor usa el UID 1000. Si tu usuario tiene otro, ejecutá `sudo chown -R 1000:1000 private/profile`.

### 2. Creá el túnel

#### Con Cloudflare (incluido)

1. En Cloudflare, creá un túnel de tipo Cloudflared y copiá su token.
2. Agregale una dirección pública, por ejemplo `alexa.example.com`, que apunte al servicio `http://player:8765`.
3. Guardá solo el token en `private/tunnel-token`, con permisos 600. El túnel también corre con el UID 1000 y tiene que poder leerlo.

#### Con otro túnel

1. Apuntalo a `http://127.0.0.1:8765` desde el mismo servidor.
2. Usá la dirección que te dé en lugar de `https://alexa.example.com` en todos los pasos. Tiene que ser fija: si cambia, hay que actualizarla en Amazon y en `private/config`.
3. No hace falta `private/tunnel-token`. En el paso 4, y al actualizar, iniciá solo el reproductor con `docker compose up -d --build player`.

Solo probé Cloudflare; con otros servicios puede hacer falta algún ajuste.

#### En cualquier caso

Nunca publiques los puertos 6081 ni 9222: dan control del navegador.

### 3. Creá la skill en Amazon

En la [consola de Alexa](https://developer.amazon.com/alexa/console/ask):

1. Creá una skill personalizada (*Custom*) en el idioma de tu Echo, con alojamiento propio (*Provision your own*). El otro idioma lo podés agregar después.
2. En **Interfaces**, activá **Audio Player**.
3. En el **JSON Editor** del modelo, pegá el contenido de `model.json` para español o de `model.en-US.json` para inglés. Guardá y compilá. Si usás los dos, hacelo en cada idioma.
4. En **Endpoint**, elegí HTTPS y poné `https://alexa.example.com/alexa`. Elegí el tipo de certificado que use tu dirección: para un subdominio de Cloudflare es la opción de certificado comodín (*wildcard*).
5. En **Test**, habilitá la skill en *Development*.

`skill.json` es el manifiesto equivalente, por si preferís usar ASK CLI. Cambiale la dirección antes de cargarlo.

### 4. Configurá e iniciá

Creá `private/config` con el ID de tu skill y tu dirección:

```
SKILL_ID=amzn1.ask.skill.TU-ID
PUBLIC_URL=https://alexa.example.com
```

```bash
chmod 600 private/config
docker compose up -d --build
curl https://alexa.example.com/health
```

Tiene que responder `{"configured":true}`. Eso indica que el servidor está publicado y tiene las dos variables, no que sean correctas.

Para aceptar un único Echo, agregá `DEVICE_ID` con el valor de `context.System.device.deviceId` de una solicitud suya. Después de cambiar `private/config`, ejecutá `docker compose up -d`.

### 5. Iniciá sesión en YouTube (opcional)

Desde tu computadora:

```bash
ssh -t -L 6081:127.0.0.1:6081 USUARIO@IP_DEL_SERVIDOR 'cd RUTA_DEL_PROYECTO && ./login.sh'
```

Abrí [la consola temporal](http://127.0.0.1:6081/vnc.html?autoconnect=true&resize=scale), poné la clave que muestra la terminal e iniciá sesión. Se cierra a los 10 minutos o con Ctrl+C.

Podés copiar y pegar con Cmd o Ctrl si le das permiso al sitio. El texto se escribe tecla por tecla, así que cada salto de línea aprieta Enter.

La sesión queda en `private/profile` y se conserva al reiniciar, aunque Google puede volver a pedir una verificación. Podés revocarla en [tus dispositivos](https://myaccount.google.com/device-activity).

## Uso

| Español | Inglés | Qué hace |
|---|---|---|
| «Alexa, abre mi youtube y pon jazz tranquilo» | “Alexa, open my youtube and play relaxing jazz” | Pone el primer resultado |
| «Alexa, abre mi youtube y pon mis favoritos» | “Alexa, open my youtube and play my favorites” | Pone tus videos con «Me gusta» |
| «Alexa, abre mi youtube y pon la lista jazz para estudiar» | “Alexa, open my youtube and play the playlist study jazz” | Busca una lista pública |
| «Alexa, pregúntale a mi youtube qué está sonando» | “Alexa, ask my youtube what's playing” | Dice el título |
| «Alexa, pausa», «continúa», «siguiente», «anterior» | “Alexa, pause”, “resume”, “next”, “previous” | Controla la reproducción |
| «Alexa, empieza de nuevo» | “Alexa, start over” | Vuelve al principio |
| «Alexa, activa la repetición», «desactiva la repetición» | “Alexa, loop on”, “loop off” | Repite el video o deja de hacerlo |

En español, para pedir todo en una frase decí «abre»: en el simulador de Amazon, «abrí mi youtube y poné…» no llega a la skill.

## Otros idiomas

Vienen incluidos el español (México) y el inglés (EE. UU.). Para otra región del mismo idioma, como Español (España), usá el mismo archivo de modelo: las respuestas ya siguen el idioma. Para un idioma nuevo:

1. En la consola de Alexa, agregá tu idioma a la skill.
2. Copiá `model.json` y traducí `invocationName` y las frases de `samples`. No cambies los nombres de los intents ni `{query}`, y dejá siempre alguna palabra junto a `{query}`.
3. En `index.js`, copiá uno de los bloques de `texts` y traducilo. Usá como nombre el código de dos letras del idioma, por ejemplo `fr`.
4. Configurá el Echo en ese mismo idioma y región.

Las traducciones son bienvenidas.

## Mantenimiento

Para actualizar:

```bash
git pull
docker compose up -d --build
docker compose restart player
```

Si cambió `model.json` o `model.en-US.json`, volvé a pegarlo en la consola de Alexa y compilalo.

Para detener todo, ejecutá `docker compose down`. La sesión de YouTube no se borra.

Para usar otro nombre en vez de «mi youtube», cambiá `invocationName` en el modelo de tu idioma, en minúsculas, y volvé a compilar el modelo en Amazon. Actualizá también el nombre que espera `test.js`.

## Limitaciones

- Hay un solo navegador, así que suena una sola cosa a la vez.
- No hay modo aleatorio ni acceso por nombre a tus listas privadas.
- Cada reproducción dura como máximo cuatro horas.
- Sin Premium puede haber anuncios.
- Si YouTube tarda más de seis segundos, empieza sin anunciar el título.

## Problemas comunes

- **Alexa no reconoce «mi youtube»:** revisá que el Echo use la misma cuenta de Amazon y un idioma que hayas agregado a la skill, y que la skill esté en *Development*.
- **La skill no responde:** mirá `docker compose logs player`. Si los pedidos no llegan, revisá tu túnel. En Cloudflare, mirá los eventos de seguridad: Bot Fight Mode puede bloquear a Amazon.
- **Alexa no hace caso a «pausa» o «stop»:** ejecutá `docker compose logs -f -t player` y repetí la orden. Si no aparece `pedido tipo="AMAZON.PauseIntent"` o `"AMAZON.StopIntent"`, Alexa no se la mandó a la skill. Los logs también muestran errores, cuándo se abre o se corta el audio y por qué se detiene. No guardan lo que pediste escuchar.
- **«Falta iniciar sesión en YouTube en el servidor»:** repetí el paso 5.
- **«No pude reproducir eso en YouTube»:** puede que YouTube haya cambiado su diseño. Los selectores están en `index.js`.

## Seguridad

- `private/` contiene la sesión de Google y el token del túnel. Está en `.gitignore`: no la subas ni la compartas. Quien la tenga puede acceder a tu cuenta.
- Conviene usar una cuenta de YouTube aparte y no guardar contraseñas en ese navegador.
- Chromium corre sin su aislamiento interno, dentro de un contenedor sin privilegios ni capacidades de Linux. El servidor y quienes usen Docker en él tienen que ser de confianza.

## Desarrollo

Con Node 22.12 o posterior:

```bash
npm ci
npm test
```

Después de editar `index.js`, este comando reinicia solo el servidor y deja abierto el navegador:

```bash
docker compose exec player pkill -x node
```

Si tu editor reemplaza el archivo en vez de modificarlo, usá `docker compose restart player`. No uses `docker kill`: Chromium necesita cerrarse normalmente para guardar la sesión.

## Licencia

[MIT](LICENSE)
