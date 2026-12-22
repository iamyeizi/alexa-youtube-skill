// Portapapeles en ambos sentidos para la consola noVNC.
// Lo local se envía solo al pegar; lo copiado en el servidor llega solo.
import UI from './ui.js'
import keysyms from '../core/input/keysymdef.js'

const keys = {c: 0x63, x: 0x78, v: 0x76, a: 0x61}
const codes = {c: 'KeyC', x: 'KeyX', v: 'KeyV', a: 'KeyA'}
const modifiers = [[0xffe7,'MetaLeft'],[0xffe8,'MetaRight'],[0xffeb,'MetaLeft'],[0xffec,'MetaRight'],[0xffe9,'AltLeft'],
  [0xffe3,'ControlLeft'],[0xffe4,'ControlRight']]

// x11vnc pasa los bytes tal cual y Chromium usa UTF-8, pero noVNC los trata como Latin-1.
function decode(text) {
  try {
    return new TextDecoder('utf-8', {fatal: true}).decode(Uint8Array.from(text, c => c.charCodeAt(0)))
  } catch {
    return text
  }
}

function release() {
  // En Mac, Cmd ya se envió al servidor: hay que soltarlo antes de mandar Ctrl.
  for (const [keysym, code] of modifiers) UI.rfb.sendKey(keysym, code, false)
}

function press(key) {
  release()
  UI.rfb.sendKey(0xffe3, 'ControlLeft', true)
  UI.rfb.sendKey(keys[key], codes[key])
  UI.rfb.sendKey(0xffe3, 'ControlLeft', false)
}

// x11vnc repite el texto anterior si se pega dos veces seguidas, así que se escribe tecla por tecla.
const known = new Set()
async function type(text) {
  release()
  text = text.normalize('NFC').replace(/\r\n?/g, '\n')
  // Soltar una tecla nueva hace que x11vnc la agregue al teclado sin escribirla; sin esto se pierde la primera vez.
  const fresh = [...new Set(text)].filter(c => c > '~' && !known.has(c))
  // El teclado virtual solo tiene lugar para 18 símbolos que no estén en el teclado inglés.
  if (known.size + fresh.length > 18) {
    UI.showStatus('No se pegó: hay demasiados símbolos especiales distintos', 'error')
    return
  }
  for (const char of fresh) {
    UI.rfb.sendKey(keysyms.lookup(char.codePointAt(0)), 'Unidentified', false)
    known.add(char)
  }
  if (fresh.length) await new Promise(done => setTimeout(done, 400))
  let sent = 0
  for (const char of text) {
    UI.rfb.sendKey(char === '\n' ? 0xff0d : char === '\t' ? 0xff09 : keysyms.lookup(char.codePointAt(0)), null)
    if (++sent % 10 === 0) await new Promise(done => setTimeout(done, 20))
  }
}

window.addEventListener('keydown', async e => {
  const key = e.key.toLowerCase()
  if (!UI.rfb || !UI.connected || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || !(key in keys)) return
  if (e.target.matches?.('#noVNC_control_bar *, input')) return
  if (key !== 'v' && !e.metaKey) return
  e.preventDefault()
  e.stopImmediatePropagation()
  if (e.repeat) return
  if (key !== 'v') return press(key)
  try {
    const text = await navigator.clipboard.readText()
    if (!text) return
    await type(text)
  } catch {
    UI.showStatus('Permití el acceso al portapapeles para este sitio y volvé a pegar', 'error')
  }
}, true)

let connected, pending
async function save() {
  if (pending === undefined || !document.hasFocus()) return
  const text = pending
  try {
    await navigator.clipboard.writeText(text)
    if (pending === text) pending = undefined
  } catch {}
}
window.addEventListener('focus', save)
setInterval(() => {
  if (!UI.rfb || UI.rfb === connected) return
  connected = UI.rfb
  connected.addEventListener('clipboard', e => { pending = decode(e.detail.text); save() })
}, 300)
