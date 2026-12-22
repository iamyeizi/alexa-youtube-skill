[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/iamyeizi)

# My YouTube for Alexa

**English** · [Español](README.es.md)

Listen to YouTube on your Echo with your own account, from your own server.

> “Alexa, open my youtube and play relaxing jazz”

It understands and speaks **English** (en-US) and **Spanish** (es-MX). You can adapt it to [other languages](#other-languages).

This is a personal, experimental project. Each person installs their own copy in development mode. It is unofficial, is not affiliated with Amazon, Google or YouTube, and may stop working if any of them changes something. Review their terms of use before installing it.

**Contents:** [How it works](#how-it-works) · [Requirements](#requirements) · [Installation](#installation) · [Usage](#usage) · [Other languages](#other-languages) · [Maintenance](#maintenance) · [Limitations](#limitations) · [Troubleshooting](#troubleshooting) · [Security](#security) · [Development](#development)

## How it works

1. Alexa receives your request and sends it to your server over HTTPS.
2. Chromium, running in a container, finds the video and plays it on YouTube.
3. PulseAudio captures the container's sound and FFmpeg streams it to the Echo as MP3.

The server uses Amazon's SDK to verify the signature, timestamp and skill ID. Each audio link is random and accepts new connections for two minutes.

## Requirements

- **A stable public HTTPS address.** Amazon requires one on port 443 with a valid certificate. You can use **any tunnel** or reverse proxy that provides it. I used Cloudflare Tunnel, which is included in `compose.yaml` and needs **your own domain** in your Cloudflare account. Other services, such as Tailscale Funnel or ngrok, give you an address of their own, so you don't need a domain.
- An always-on Linux server with Docker Compose and about 2 GB of free memory.
- An [Alexa developer](https://developer.amazon.com/alexa/console/ask) account, using the same Amazon account as your Echo.
- An Echo set to **English (US)** or **Spanish (Mexico)**. To use another language or region, see [Other languages](#other-languages).
- Optional: a YouTube account. You need one to play your liked videos, and Premium removes the ads.

## Installation

In the examples, replace `alexa.example.com` with your address.

### 1. Prepare the files

```bash
git clone https://github.com/iamyeizi/alexa-youtube-skill.git
cd alexa-youtube-skill
mkdir -p private/profile
chmod 700 private private/profile
```

The container runs as UID 1000. If your user has a different one, run `sudo chown -R 1000:1000 private/profile`.

### 2. Create the tunnel

#### With Cloudflare (included)

1. In Cloudflare, create a Cloudflared tunnel and copy its token.
2. Add a public address, such as `alexa.example.com`, that points to the service `http://player:8765`.
3. Save only the token in `private/tunnel-token`, with permissions 600. The tunnel also runs as UID 1000 and must be able to read it.

#### With another tunnel

1. Point it to `http://127.0.0.1:8765` from the same server.
2. Use the address it gives you instead of `https://alexa.example.com` in every step. It must be permanent: if it changes, you have to update it in Amazon and in `private/config`.
3. You don't need `private/tunnel-token`. In step 4, and when updating, start only the player with `docker compose up -d --build player`.

I have only tested Cloudflare; other services may need some adjustments.

#### In either case

Never expose ports 6081 or 9222: they give control of the browser.

### 3. Create the skill in Amazon

In the [Alexa console](https://developer.amazon.com/alexa/console/ask):

1. Create a *Custom* skill in your Echo's language, with *Provision your own* hosting. You can add the other language later.
2. Under **Interfaces**, turn on **Audio Player**.
3. In the model's **JSON Editor**, paste the contents of `model.en-US.json` for English or `model.json` for Spanish. Save and build it. If you use both, do this in each language.
4. Under **Endpoint**, choose HTTPS and enter `https://alexa.example.com/alexa`. Choose the certificate type your address uses: for a Cloudflare subdomain, it is the *wildcard* certificate option.
5. Under **Test**, enable the skill in *Development*.

`skill.json` is the equivalent manifest, in case you prefer ASK CLI. Change its address before uploading it.

### 4. Configure and start

Create `private/config` with your skill ID and address:

```
SKILL_ID=amzn1.ask.skill.YOUR-ID
PUBLIC_URL=https://alexa.example.com
```

```bash
chmod 600 private/config
docker compose up -d --build
curl https://alexa.example.com/health
```

It should return `{"configured":true}`. This means the server is reachable and both variables are set, not that their values are correct.

To accept a single Echo, add `DEVICE_ID` with the value of `context.System.device.deviceId` from one of its requests. After changing `private/config`, run `docker compose up -d`.

### 5. Sign in to YouTube (optional)

From your computer:

```bash
ssh -t -L 6081:127.0.0.1:6081 USER@SERVER_IP 'cd PROJECT_PATH && ./login.sh'
```

Open [the temporary console](http://127.0.0.1:6081/vnc.html?autoconnect=true&resize=scale), enter the password shown in the terminal (“Clave temporal”) and sign in. It closes after 10 minutes, or when you press Ctrl+C.

You can copy and paste with Cmd or Ctrl if you give the site permission. The text is typed key by key, so every line break presses Enter.

The session is stored in `private/profile` and survives restarts, although Google may ask you to verify it again. You can revoke it from [your devices](https://myaccount.google.com/device-activity).

## Usage

| English | Spanish | What it does |
|---|---|---|
| “Alexa, open my youtube and play relaxing jazz” | «Alexa, abre mi youtube y pon jazz tranquilo» | Plays the first result |
| “Alexa, open my youtube and play my favorites” | «Alexa, abre mi youtube y pon mis favoritos» | Plays your liked videos |
| “Alexa, open my youtube and play the playlist study jazz” | «Alexa, abre mi youtube y pon la lista jazz para estudiar» | Finds a public playlist |
| “Alexa, ask my youtube what's playing” | «Alexa, pregúntale a mi youtube qué está sonando» | Says the title |
| “Alexa, pause”, “resume”, “next”, “previous” | «Alexa, pausa», «continúa», «siguiente», «anterior» | Controls playback |
| “Alexa, start over” | «Alexa, empieza de nuevo» | Starts over |
| “Alexa, loop on”, “loop off” | «Alexa, activa la repetición», «desactiva la repetición» | Turns repeat on or off |

In Spanish, say “abre” to ask for everything in one sentence: in Amazon's simulator, “abrí mi youtube y poné…” does not reach the skill.

## Other languages

English (US) and Spanish (Mexico) are included. For another region of the same language, such as English (UK), use the same model file: replies already follow the language. For a new language:

1. In the Alexa console, add your language to the skill.
2. Copy `model.en-US.json` and translate `invocationName` and the phrases in `samples`. Don't change the intent names or `{query}`, and always keep at least one word next to `{query}`.
3. In `index.js`, copy one of the blocks in `texts` and translate it. Use the two-letter language code as its name, such as `fr`.
4. Set your Echo to that same language and region.

Translations are welcome.

## Maintenance

To update:

```bash
git pull
docker compose up -d --build
docker compose restart player
```

If `model.json` or `model.en-US.json` changed, paste it into the Alexa console again and build it.

To stop everything, run `docker compose down`. Your YouTube session is not deleted.

To use a name other than “my youtube”, change `invocationName` in the model for your language, in lowercase, and build the model again in Amazon. Also update the name that `test.js` expects.

## Limitations

- There is a single browser, so only one thing can play at a time.
- There is no shuffle mode, and you can't ask for your private playlists by name.
- Each playback session lasts four hours at most.
- Without Premium, there may be ads.
- If YouTube takes more than six seconds, playback starts without announcing the title.

## Troubleshooting

- **Alexa doesn't recognize “my youtube”:** check that the Echo uses the same Amazon account and a language you added to the skill, and that the skill is in *Development*.
- **The skill doesn't respond:** check `docker compose logs player`. If requests don't arrive, check your tunnel. In Cloudflare, look at the security events: Bot Fight Mode can block Amazon.
- **Alexa ignores “pause” or “stop”:** run `docker compose logs -f -t player` and repeat the command. If `pedido tipo="AMAZON.PauseIntent"` or `"AMAZON.StopIntent"` doesn't appear, Alexa didn't send it to the skill. The logs, in Spanish, also show errors, when the audio opens or closes, and why it stops. They don't record what you asked to hear.
- **“You need to sign in to YouTube on the server”:** repeat step 5.
- **“I couldn't play that on YouTube”:** YouTube may have changed its design. The selectors are in `index.js`.

## Security

- `private/` contains your Google session and the tunnel token. It is in `.gitignore`: don't upload or share it. Anyone who has it can access your account.
- Consider using a separate YouTube account, and don't save passwords in that browser.
- Chromium runs without its internal sandbox, inside a container with no Linux privileges or capabilities. You must trust the server and anyone who uses Docker on it.

## Development

With Node 22.12 or later:

```bash
npm ci
npm test
```

After editing `index.js`, this command restarts only the server and leaves the browser open:

```bash
docker compose exec player pkill -x node
```

If your editor replaces the file instead of modifying it, use `docker compose restart player`. Don't use `docker kill`: Chromium has to close normally to save the session.

## License

[MIT](LICENSE)
