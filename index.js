const express = require('express')
const { ExpressAdapter } = require('ask-sdk-express-adapter')
const Alexa = require('ask-sdk-core')
const { randomUUID } = require('node:crypto')
const { spawn } = require('node:child_process')
const puppeteer = require('puppeteer-core')

const hide = text => String(text).replace(/https?:\/\/\S+|(?=[a-zA-Z_-]*\d)[a-zA-Z0-9_-]{20,}/g,'…').replace(/\s+/g,' ').slice(0,160)
// Una línea por evento. No registra lo que se pidió escuchar, ni títulos, ni identificadores completos.
function log(event, data = {}) {
  const fields = Object.entries(data).filter(([, v]) => v !== undefined && v !== null && v !== '')
  console.info([event, ...fields.map(([k, v]) => `${k}=${typeof v === 'number' ? v : JSON.stringify(hide(v))}`)].join(' '))
}
const short = token => token?.slice(0, 8)

let browser
async function page() {
  if (!browser?.connected) {
    browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222', defaultViewport: null })
  }
  const pages = await browser.pages()
  return pages.find(p => p.url().startsWith('https://www.youtube.com/')) || browser.newPage()
}

const videoId = url => new URL(url).searchParams.get('v')
const cover = id => id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : undefined

async function nowPlaying(tab) {
  const data = await tab.evaluate(() => {
    const d = document.querySelector('#movie_player')?.getVideoData?.()
    return d?.video_id ? {id: d.video_id, title: d.title, author: d.author} : null
  })
  return data && {title: data.title, author: data.author, art: cover(data.id)}
}

// Deja el video listo y en pausa. Suena recién cuando el Echo se conecta (acción start).
async function hold(tab) {
  const video = await tab.waitForSelector('video', {timeout: 6000})
  await video.evaluate(v => v.pause())
}

let turn = 0
// Devuelve {info, done}: info alcanza para responderle a Alexa y done termina cuando el video está cargado.
async function command(action, query) {
  const mine = ['info','loopOn','loopOff'].includes(action) ? turn : ++turn
  const current = () => { if (mine !== turn) throw Error('Pedido reemplazado') }
  const tab = await page()
  if (action === 'info') return {info: await nowPlaying(tab)}
  if (action === 'likes') {
    await tab.goto('https://www.youtube.com/playlist?list=LL', {waitUntil:'domcontentloaded'})
    if (await tab.evaluate(() => window.ytcfg?.get('LOGGED_IN') === false)) throw Object.assign(Error('Sin sesión'), {code: 'LOGIN'})
    const first = await tab.waitForSelector(
      'yt-lockup-view-model a[href*="/watch?"][href*="list=LL"], ytd-playlist-video-renderer a#video-title', {timeout:12000})
    const href = await first.evaluate(a => a.href)
    current()
    const open = async () => {
      await tab.goto(href, {waitUntil:'domcontentloaded', timeout:20000})
      current()
      await hold(tab)
    }
    return {info: {}, done: open()}
  }
  if (action === 'search' || action === 'list') {
    const list = action === 'list'
    const url = new URL('https://www.youtube.com/results')
    url.searchParams.set('search_query', query)
    if (list) url.searchParams.set('sp', 'EgIQAw==')
    await tab.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 20000 })
    const selector = list
      ? 'ytd-playlist-renderer a[href*="watch?"], yt-lockup-view-model a[href*="watch?"][href*="list="]'
      : 'ytd-video-renderer a#video-title[href^="/watch"]'
    const link = await tab.waitForSelector(selector, {timeout: 12000})
    const found = await link.evaluate(a => ({
      href: a.href,
      title: a.title || a.textContent.trim(),
      author: a.closest('ytd-video-renderer')?.querySelector('#channel-name a')?.textContent.trim()
    }))
    current()
    const target = new URL(found.href)
    if (target.origin !== url.origin || target.pathname !== '/watch') throw Error('Destino inválido')
    const open = async () => {
      await tab.goto(target.href, {waitUntil:'domcontentloaded', timeout:20000})
      current()
      await hold(tab)
    }
    const art = cover(videoId(target.href))
    return {info: list ? {art} : {title: found.title, author: found.author, art}, done: open()}
  }
  if (action === 'next' || action === 'previous') {
    const before = videoId(tab.url())
    if (action === 'next') {
      // El botón puede estar oculto o sin destino mientras carga la página.
      await tab.waitForFunction(() => {
        const b = document.querySelector('.ytp-next-button')
        return b?.href && b.getAttribute('aria-disabled') !== 'true'
      }, {timeout: 5000})
      await tab.evaluate(() => document.querySelector('.ytp-next-button').click())
    }
    else {
      await tab.evaluate(() => history.back())
      await tab.waitForFunction(id => new URL(location.href).searchParams.get('v') !== id, {timeout: 4000}, before).catch(() => {})
      // Antes del primer video está la búsqueda: volvemos y empieza de nuevo.
      if (new URL(tab.url()).pathname !== '/watch') await tab.goForward({waitUntil:'domcontentloaded'})
    }
    const wanted = action === 'next' ? null : videoId(tab.url())
    await tab.waitForFunction((old, id) => {
      const now = document.querySelector('#movie_player')?.getVideoData?.().video_id
      return now && (id ? now === id : now !== old)
    }, {timeout: 6000}, before, wanted)
    current()
    await hold(tab)
    return {info: await nowPlaying(tab)}
  }
  const video = await tab.waitForSelector('video', {timeout: 6000})
  current()
  await video.evaluate((v, action, rewind) => {
    if (action === 'pause') return v.pause()
    if (action === 'loopOn' || action === 'loopOff') { v.loop = action === 'loopOn'; return }
    if (action !== 'start') return
    const ad = document.querySelector('#movie_player')?.classList.contains('ad-showing')
    if (rewind && !ad && Number.isFinite(v.duration)) v.currentTime = 0
    v.muted = false
    return v.play()
  }, action, query === 'rewind')
  return {info: ['resume','restart'].includes(action) ? await nowPlaying(tab) : null}
}

const texts = {
  es: {
    help: 'Puedes decir, por ejemplo, pon jazz tranquilo.', ask: '¿Qué quieres escuchar?',
    playing: what => `Reproduciendo ${what}.`, now: what => `Está sonando ${what}.`, silent: 'No hay nada sonando.',
    by: ', de ', likes: 'tus favoritos', list: name => 'la lista ' + name,
    loopOn: 'Repito este video.', loopOff: 'Dejo de repetir.', loopFailed: 'No pude cambiar la repetición.',
    noTitle: 'No entendí el título.', login: 'Falta iniciar sesión en YouTube en el servidor.',
    failed: 'No pude reproducir eso en YouTube.'
  },
  en: {
    help: 'You can say, for example, play relaxing jazz.', ask: 'What would you like to hear?',
    playing: what => `Playing ${what}.`, now: what => `This is ${what}.`, silent: 'Nothing is playing.',
    by: ', by ', likes: 'your liked videos', list: name => 'the playlist ' + name,
    loopOn: 'Repeating this video.', loopOff: 'Repeat is off.', loopFailed: "I couldn't change repeat.",
    noTitle: "I didn't catch the title.", login: 'You need to sign in to YouTube on the server.',
    failed: "I couldn't play that on YouTube."
  }
}

function spoken({title, author}, by) {
  const clean = title.replace(/[([][^)\]]*(oficial|official|video|lyric|letra|audio|hd|4k)[^)\]]*[)\]]/gi, '')
    .replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim().slice(0, 120) || title
  const short = clean.length > 70 ? clean.split(' | ')[0].trim() || clean : clean
  const artist = author && !clean.toLowerCase().includes(author.toLowerCase()) ? by + author : ''
  return Alexa.escapeXmlCharacters(short + artist)
}

function createApp({id, origin, run = command, device, wait = 6000} = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.get('/health', (_, res) => res.json({configured: Boolean(id && origin)}))
  if (!id || !origin) return {app}
  if (new URL(origin).protocol !== 'https:') throw Error('Se requiere HTTPS')
  let active, encoder, timer
  function stop(reason) {
    log('detener', {motivo: reason, audio: short(active?.token)})
    active = null
    clearTimeout(timer)
    encoder?.kill()
    run('pause').catch(err => log('error', {accion: 'pause', detalle: err.message}))
  }
  const handler = {
    canHandle: () => true,
    async handle(input) {
      const {request: r, context} = input.requestEnvelope
      const began = Date.now()
      const player = context?.AudioPlayer
      log('pedido', {tipo: r.intent?.name || r.type, idioma: r.locale, audio: short(r.token || player?.token),
        estado: player?.playerActivity, posicion: r.offsetInMilliseconds ?? player?.offsetInMilliseconds,
        motivo: r.reason, error: r.error?.type, detalle: r.error?.message})
      try {
        const response = await respond(input)
        log('respuesta', {tipo: r.intent?.name || r.type, ms: Date.now() - began,
          directivas: response.directives?.map(d => d.type).join(','), habla: response.outputSpeech ? 'si' : 'no'})
        return response
      } catch (err) {
        log('error', {tipo: r.intent?.name || r.type, ms: Date.now() - began, detalle: err.message})
        throw err
      }
    }
  }
  async function respond({requestEnvelope: e, responseBuilder: b}) {
    const r = e.request
    const t = texts[r.locale?.slice(0, 2)] || texts.es
    if (device && e.context.System.device.deviceId !== device) {
      log('ignorado', {motivo: 'otro dispositivo'})
      return b.getResponse()
    }
    if (r.type === 'AudioPlayer.PlaybackFailed' && active?.token === r.token) stop('fallo en el Echo')
    if (r.type === 'LaunchRequest' || r.intent?.name === 'AMAZON.HelpIntent')
      return b.speak(t.help).reprompt(t.ask).getResponse()
    const name = r.intent?.name || r.type
    if (['AMAZON.StopIntent','AMAZON.CancelIntent','AMAZON.PauseIntent','PlaybackController.PauseCommandIssued'].includes(name)) {
      stop(name)
      return b.addAudioPlayerStopDirective().getResponse()
    }
    const voice = r.type === 'IntentRequest'
    if (name === 'NowPlayingIntent') {
      const info = active && (await run('info').catch(() => null))?.info
      return b.speak(info ? t.now(spoken(info, t.by)) : t.silent).getResponse()
    }
    if (name === 'AMAZON.LoopOnIntent' || name === 'AMAZON.LoopOffIntent') {
      const on = name === 'AMAZON.LoopOnIntent'
      const ok = await run(on ? 'loopOn' : 'loopOff').then(() => true, () => false)
      return b.speak(!ok ? t.loopFailed : on ? t.loopOn : t.loopOff).getResponse()
    }
    const action = {LikesIntent:'likes',PlayIntent:'search', ListIntent:'list','AMAZON.ResumeIntent':'resume',
      'AMAZON.NextIntent':'next','AMAZON.PreviousIntent':'previous',
      'AMAZON.StartOverIntent':'restart','AMAZON.RepeatIntent':'restart',
      'PlaybackController.PlayCommandIssued':'resume','PlaybackController.PreviousCommandIssued':'previous',
      'PlaybackController.NextCommandIssued':'next'}[name]
    if (!action) return b.getResponse()
    const query = r.intent?.slots?.query?.value?.trim()
    if (['search','list'].includes(action) && !query) return b.speak(t.noTitle).getResponse()
    clearTimeout(timer)
    encoder?.kill()
    const item = active = {token: randomUUID(), key: randomUUID(), expires: Date.now()+120000, rewind: action !== 'resume'}
    timer = setTimeout(stop, 120000, 'el Echo no pidió el audio').unref()
    const failed = err => {
      log('error', {accion: action, audio: short(item.token), nombre: err.name, detalle: err.message})
      if (active === item) stop('fallo de reproducción')
      return {failed: true}
    }
    const asked = Date.now()
    const started = Promise.resolve(run(action, query))
    item.ready = started.then(result => result?.done).then(() => { log('video listo', {accion: action, audio: short(item.token), ms: Date.now() - asked}); return true }, err => { failed(err); return false })
    // Alexa corta a los 8 segundos: si YouTube tarda más, arranca sin anunciar el título.
    let late
    const result = await Promise.race([
      started.catch(err => ({failed: true, login: err.code === 'LOGIN'})),
      new Promise(done => { late = setTimeout(done, wait) })
    ])
    clearTimeout(late)
    if (result?.failed) return voice ? b.speak(result.login ? t.login : t.failed).getResponse() : b.getResponse()
    const info = result?.info
    if (info && action === 'likes') info.title = t.likes
    if (info && action === 'list') info.title = t.list(query)
    if (info && ['search','list','likes'].includes(action)) b.speak(t.playing(spoken(info, t.by)))
    const metadata = info ? {title: info.title, subtitle: info.author || 'YouTube',
      ...(info.art && {art: {sources: [{url: info.art}]}})} : undefined
    b.addAudioPlayerPlayDirective('REPLACE_ALL', origin+'/audio/'+item.key+'.mp3', item.token, 0, undefined, metadata)
    return voice ? b.withShouldEndSession(true).getResponse() : b.getResponse()
  }
  const skill = Alexa.SkillBuilders.custom().withSkillId(id).addRequestHandlers(handler).create()
  app.post('/alexa', (req, res, next) => {
    const send = res.send.bind(res)
    res.send = body => {
      if (res.statusCode >= 400) {
        log('rechazado', {estado: res.statusCode, detalle: body})
        return send('Request rejected')
      }
      return send(body)
    }
    next()
  }, new ExpressAdapter(skill,true,true).getRequestHandlers())
  app.get('/audio/:key.mp3', (req,res) => {
    if (!active || active.key !== req.params.key || active.expires < Date.now()) {
      log('audio rechazado', {motivo: !active ? 'nada activo' : active.key !== req.params.key ? 'enlace viejo' : 'enlace vencido'})
      return res.sendStatus(404)
    }
    res.set({'Content-Type':'audio/mpeg','Cache-Control':'private, no-store','Accept-Ranges':'none'})
    if (req.method === 'HEAD') return res.end()
    clearTimeout(timer)
    encoder?.kill()
    const proc = encoder = spawn('ffmpeg',['-loglevel','error','-f','pulse','-i','pieza.monitor',
      '-ac','2','-ar','48000','-b:a','128k','-f','mp3','pipe:1'], {stdio:['ignore','pipe','inherit']})
    const item = active
    const opened = Date.now()
    let bytes = 0
    proc.stdout.on('data', chunk => { bytes += chunk.length })
    log('audio abierto', {audio: short(item.token), reconexion: item.begun ? 'si' : 'no'})
    timer = setTimeout(stop, 4*3600000, 'máximo de cuatro horas')
    if (!item.begun) {
      item.begun = true
      item.ready.then(ok => ok && active === item && run('start', item.rewind ? 'rewind' : undefined))
        .catch(err => log('error', {accion: 'start', audio: short(item.token), nombre: err.name, detalle: err.message}))
    }
    res.flushHeaders()
    proc.stdout.pipe(res)
    proc.on('error', err => { log('error', {accion: 'ffmpeg', detalle: err.message}); res.end() })
    res.on('close', () => {
      log('audio cerrado', {audio: short(item.token), segundos: Math.round((Date.now() - opened) / 1000), kb: Math.round(bytes / 1024),
        origen: active !== item ? 'detenido' : encoder !== proc ? 'reemplazado' : proc.exitCode !== null ? 'ffmpeg' : 'Echo o túnel'})
      proc.kill()
      if (active === item && encoder === proc) {
        clearTimeout(timer)
        timer = setTimeout(stop, 12000, 'el Echo no volvió a conectarse')
      }
    })
  })
  return {app, skill}
}
if (require.main === module) {
  log('inicio', {configurado: process.env.SKILL_ID && process.env.PUBLIC_URL ? 'si' : 'no', filtro: process.env.DEVICE_ID ? 'si' : 'no'})
  createApp({id:process.env.SKILL_ID, origin:process.env.PUBLIC_URL, device:process.env.DEVICE_ID}).app.listen(8765)
}
module.exports = {createApp, command, page}
