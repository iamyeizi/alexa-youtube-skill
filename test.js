const test = require('node:test')
const assert = require('node:assert/strict')
const { createApp } = require('./index')
const id = 'amzn1.ask.skill.example'
const origin = 'https://example.org'
test('skill privada, reproducción, pausa y caducidad', async t => {
  const calls = []
  const {app,skill} = createApp({id, origin,run: async (...args) => {
    calls.push(args)
    return {info:{title:'Jazz & café (Video Oficial)',author:'Canal',art:'https://i.ytimg.com/vi/x/hqdefault.jpg'}}
  }})
  const server = app.listen(0,'127.0.0.1')
  await new Promise(r=>server.once('listening',r))
  t.after(()=>server.close())
  const url = 'http://127.0.0.1:'+server.address().port
  const invoke = (name, applicationId=id) => skill.invoke({
    version:'1.0', context:{System:{application:{applicationId},device:{deviceId:'test'}}},
    request:{type:'IntentRequest',requestId:'123',locale:'es-MX',intent:{name,slots:{query:{value:'jazz'}}}}
  })
  assert.equal((await fetch(url+'/alexa',{method:'POST',body:'{}'})).status,400)
  await assert.rejects(invoke('PlayIntent','foreign'))
  const result = await invoke('PlayIntent')
  const directive = result.response.directives[0]
  assert.equal(directive.type,'AudioPlayer.Play')
  assert.deepEqual(calls,[['search','jazz']])
  assert.match(result.response.outputSpeech.ssml,/Reproduciendo Jazz &amp; café, de Canal\./)
  assert.equal(directive.audioItem.metadata.subtitle,'Canal')
  const path = new URL(directive.audioItem.stream.url).pathname
  assert.equal((await fetch(url+path,{method:'HEAD'})).status,200)
  const pause = await invoke('AMAZON.PauseIntent')
  assert.equal(pause.response.directives[0].type,'AudioPlayer.Stop')
  assert.equal((await fetch(url+path)).status,404)
})

test('bienvenida y comandos de Español (México)', async () => {
  const {skill} = createApp({id,origin})
  const result = await skill.invoke({
    version:'1.0', context:{System:{application:{applicationId:id},device:{deviceId:'test'}}},
    request:{type:'LaunchRequest',requestId:'mexico',locale:'es-MX'}
  })
  assert.match(result.response.outputSpeech.ssml,/pon jazz tranquilo/)
  assert.match(result.response.reprompt.outputSpeech.ssml,/Qué quieres escuchar/)
  const model = require('./model.json').interactionModel.languageModel
  assert.equal(model.invocationName,'mi youtube')
  assert.ok(model.intents.find(i=>i.name==='LikesIntent').samples.includes('pon mis favoritos'))
})

test('controles, demora y errores', async () => {
  const calls = []
  const context = {System:{application:{applicationId:id},device:{deviceId:'test'}}}
  const send = (skill, request) => skill.invoke({version:'1.0',context,request:{requestId:'1',locale:'es-MX',...request}})
  const intent = (skill, name) => send(skill,{type:'IntentRequest',intent:{name,slots:{query:{value:'jazz'}}}})
  const {skill} = createApp({id,origin,run: async (...a) => { calls.push(a); return {info:{title:'Tema'}} }})
  assert.match((await intent(skill,'NowPlayingIntent')).response.outputSpeech.ssml,/No hay nada/)
  for (const [name,action] of [['Next','next'],['Previous','previous'],['StartOver','restart'],['Resume','resume']]) {
    const {response} = await intent(skill,'AMAZON.'+name+'Intent')
    assert.equal(calls.at(-1)[0],action)
    assert.equal(response.directives[0].type,'AudioPlayer.Play')
    assert.equal(response.outputSpeech,undefined)
  }
  assert.match((await intent(skill,'NowPlayingIntent')).response.outputSpeech.ssml,/Está sonando Tema/)
  await intent(skill,'AMAZON.LoopOnIntent')
  assert.equal(calls.at(-1)[0],'loopOn')
  const button = (await send(skill,{type:'PlaybackController.PreviousCommandIssued'})).response
  assert.equal(button.directives[0].type,'AudioPlayer.Play')
  assert.equal(button.shouldEndSession,undefined)
  const slow = createApp({id,origin,wait:20,run: () => new Promise(()=>{})}).skill
  const late = (await intent(slow,'PlayIntent')).response
  assert.equal(late.directives[0].type,'AudioPlayer.Play')
  assert.equal(late.outputSpeech,undefined)
  const broken = createApp({id,origin,run: async () => { throw Error('x') }}).skill
  const bad = (await intent(broken,'PlayIntent')).response
  assert.match(bad.outputSpeech.ssml,/No pude reproducir/)
  assert.equal(bad.directives,undefined)
})

test('inglés y español', async () => {
  const context = {System:{application:{applicationId:id},device:{deviceId:'test'}}}
  const say = async (skill, locale, request) => (await skill.invoke({version:'1.0',context,
    request:{requestId:'1',locale,...request}})).response
  const intent = name => ({type:'IntentRequest',intent:{name,slots:{query:{value:'jazz'}}}})
  const run = async action => ({info: ['likes','list'].includes(action) ? {} : {title:'Song',author:'Band'}})
  const {skill} = createApp({id,origin,run})
  const cases = [
    ['PlayIntent',/Playing Song, by Band\./,/Reproduciendo Song, de Band\./],
    ['LikesIntent',/Playing your liked videos\./,/Reproduciendo tus favoritos\./],
    ['ListIntent',/Playing the playlist jazz\./,/Reproduciendo la lista jazz\./],
    ['NowPlayingIntent',/This is Song/,/Está sonando Song/],
    ['AMAZON.LoopOnIntent',/Repeating/,/Repito/]
  ]
  for (const [name,en,es] of cases) {
    assert.match((await say(skill,'en-US',intent(name))).outputSpeech.ssml,en)
    assert.match((await say(skill,'es-MX',intent(name))).outputSpeech.ssml,es)
  }
  assert.match((await say(skill,'en-GB',{type:'LaunchRequest'})).outputSpeech.ssml,/play relaxing jazz/)
  assert.match((await say(skill,'fr-FR',{type:'LaunchRequest'})).outputSpeech.ssml,/pon jazz/)
  const names = file => require(file).interactionModel.languageModel.intents.map(i => i.name)
  assert.deepEqual(names('./model.en-US.json'),names('./model.json'))
  assert.equal(require('./model.en-US.json').interactionModel.languageModel.invocationName,'my youtube')
})

test('los logs identifican el pedido sin datos privados', async t => {
  const lines = []
  t.mock.method(console,'info',line => lines.push(line))
  const deviceId = 'amzn1.ask.device.'+'A1'.repeat(20)
  const {skill} = createApp({id,origin,run: async () => ({info:{title:'Título privado'}})})
  const send = request => skill.invoke({version:'1.0',request:{requestId:'1',locale:'es-MX',...request},
    context:{System:{application:{applicationId:id},device:{deviceId}},AudioPlayer:{playerActivity:'PLAYING',offsetInMilliseconds:5000}}})
  const {response} = await send({type:'IntentRequest',intent:{name:'PlayIntent',slots:{query:{value:'búsqueda privada'}}}})
  await send({type:'IntentRequest',intent:{name:'AMAZON.StopIntent'}})
  await send({type:'AudioPlayer.PlaybackFailed',token:'viejo',error:{type:'MEDIA_ERROR_SERVICE_UNAVAILABLE',message:'falla\nen https://example.org/audio/x.mp3 '+deviceId}})
  await send({type:'PlaybackController.PreviousCommandIssued'})
  const all = lines.join('\n')
  assert.match(all,/^pedido tipo="AMAZON.StopIntent" .*estado="PLAYING" posicion=5000/m)
  assert.match(all,/^detener motivo="AMAZON.StopIntent"/m)
  assert.match(all,/^respuesta tipo="AMAZON.StopIntent" .*directivas="AudioPlayer.Stop"/m)
  assert.match(all,/error="MEDIA_ERROR_SERVICE_UNAVAILABLE" detalle="falla en … amzn1.ask.device.…"/)
  assert.match(all,/tipo="PlaybackController.PreviousCommandIssued"/)
  const {url,token} = response.directives[0].audioItem.stream
  for (const secret of ['privad',deviceId,url,token,'example.org']) assert.ok(!all.includes(secret),secret)
})
