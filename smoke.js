const {createApp,page} = require('./index')
const id = 'amzn1.ask.skill.test'
const {app,skill} = createApp({id, origin:'https://example.org'})
const server = app.listen(8777,'127.0.0.1')
async function invoke(name) {
  return skill.invoke({
    version:'1.0', context:{System:{application:{applicationId:id},device:{deviceId:'test'}}},
    request:{type:'IntentRequest',requestId:'test',locale:'es-MX',intent:{name,slots:{query:{value:'Big Buck Bunny Blender Foundation'}}}}
  })
}
async function test() {
  const result = await invoke('PlayIntent')
  const path = new URL(result.response.directives[0].audioItem.stream.url).pathname
  const res = await fetch('http://127.0.0.1:8777'+path)
  const out = require('fs').createWriteStream('/tmp/prueba.mp3')
  const end = Date.now()+25000
  for await (const chunk of res.body) {
    out.write(chunk)
    if (Date.now()>end) break
  }
  out.end()
  const tab = await page()
  console.log(await tab.evaluate(() => [document.title,document.querySelector('video')?.currentTime,document.querySelector('video')?.paused,document.querySelector('.ytp-error-content-wrap')?.innerText]))
  await invoke('AMAZON.PauseIntent')
  await new Promise(r=>setTimeout(r,600))
  console.log('Pausa',await tab.evaluate(()=>document.querySelector('video')?.paused))
}
test().then(()=>process.exit(0)).catch(e=>{console.error(e); process.exit(1)})
