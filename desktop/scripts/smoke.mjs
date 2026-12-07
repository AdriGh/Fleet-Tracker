// Prueba de humo de la app de escritorio. Abre Electron oculto, con un perfil temporal,
// y por el protocolo DevTools recorre las rutas verificando que:
//   - todo cargue por app:// (fallback SPA, deep links con hash, 404 del sitio),
//   - no haya errores de consola, excepciones ni violaciones de CSP,
//   - no salga ningún request a la red y no se registre ningún service worker,
//   - un asset inexistente dé 404 y un ../ codificado dé 403,
//   - los videos del Home se sirvan por rangos (Range → 206 con Content-Range),
//   - un link externo (Log in → APP_URL) no navegue: se manda al navegador del sistema.
// Guarda una captura por ruta.
//   npm run smoke                     app sin empaquetar (electron .)
//   npm run smoke -- --app=out/Rigsmith-darwin-x64/Rigsmith.app/Contents/MacOS/Rigsmith
//   opciones: --shots=<carpeta> (por defecto out/smoke) · --show (ventana visible)
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import electronPath from 'electron'

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const option = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3)
const appExe = option('app') ? path.resolve(desktop, option('app')) : null
const shotsDir = path.resolve(desktop, option('shots') ?? 'out/smoke')
const show = process.argv.includes('--show')
const ORIGIN = 'app://rigsmith'

const ROUTES = [
  { path: '/', lang: 'en', title: /Shop software that talks to your reefers/, h1: /reefer faults/i },
  { path: '/features', lang: 'en', title: /^Features — Rigsmith$/ },
  { path: '/pricing', lang: 'en', title: /^Pricing — Rigsmith$/ },
  { path: '/about', lang: 'en', title: /^About — Rigsmith$/ },
  { path: '/es', lang: 'es', title: /Software de taller/, h1: /reefer falla/i },
  { path: '/es/features', lang: 'es', title: /^Funciones — Rigsmith$/ },
  { path: '/es/pricing#calculator', lang: 'es', title: /^Precios — Rigsmith$/ },
  { path: '/es/about', lang: 'es', title: /^Nosotros — Rigsmith$/ },
  { path: '/no-such-unit', lang: 'en', title: /^Not found — Rigsmith$/, h1: /isn.t on the map/i },
]

const failures = []
const fail = (msg) => failures.push(msg)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const userData = mkdtempSync(path.join(tmpdir(), 'rigsmith-smoke-'))
mkdirSync(shotsDir, { recursive: true })

const child = spawn(appExe ?? electronPath, [...(appExe ? [] : [desktop]), '--remote-debugging-port=0'], {
  env: {
    ...process.env,
    RIGSMITH_HIDDEN: show ? '0' : '1',
    RIGSMITH_EXTERNAL: 'log',
    RIGSMITH_USER_DATA: userData,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let stdout = ''
child.stdout.on('data', (chunk) => (stdout += chunk))
let exited = false
child.on('exit', () => (exited = true))

const finish = (code) => {
  try {
    child.kill('SIGTERM')
  } catch {}
  setTimeout(() => {
    try {
      child.kill('SIGKILL')
    } catch {}
    rmSync(userData, { recursive: true, force: true })
    process.exit(code)
  }, 1500)
}
const hardTimeout = setTimeout(() => {
  console.error('smoke: timeout (300 s)')
  finish(2)
}, 300000)

try {
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = ''
    const timer = setTimeout(() => reject(new Error('Electron no abrió el puerto de DevTools en 120 s')), 120000)
    child.stderr.on('data', (chunk) => {
      buf += chunk
      const match = buf.match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) {
        clearTimeout(timer)
        resolve(match[1])
      }
    })
    child.on('exit', (code) => reject(new Error(`La app terminó al arrancar (código ${code}). stderr:\n${buf.slice(-2000)}`)))
  })

  const ws = new WebSocket(wsUrl)
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = reject
  })
  let id = 0
  const pending = new Map()
  const listeners = new Set()
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)
    } else for (const listener of listeners) listener(msg)
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const mid = ++id
      pending.set(mid, { resolve, reject })
      ws.send(JSON.stringify({ id: mid, method, params, sessionId }))
    })

  // La ventana de la app (página app://rigsmith/…).
  let target
  for (let i = 0; i < 60 && !target; i++) {
    const { targetInfos } = await send('Target.getTargets')
    target = targetInfos.find((t) => t.type === 'page' && t.url.startsWith(ORIGIN))
    if (!target) await sleep(500)
  }
  if (!target) throw new Error('No apareció la ventana app://rigsmith')
  const { sessionId } = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true })
  const s = (method, params) => send(method, params, sessionId)

  const errors = []
  const requests = []
  listeners.add((msg) => {
    if (msg.sessionId !== sessionId) return
    if (msg.method === 'Runtime.exceptionThrown')
      errors.push(`[exception] ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`)
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(msg.params.type))
      errors.push(`[console.${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`)
    if (msg.method === 'Log.entryAdded' && ['error', 'warning'].includes(msg.params.entry.level))
      errors.push(`[log.${msg.params.entry.level}] ${msg.params.entry.text} ${msg.params.entry.url ?? ''}`)
    if (msg.method === 'Network.requestWillBeSent') requests.push(msg.params.request.url)
  })
  await s('Page.enable')
  await s('Runtime.enable')
  await s('Log.enable')
  await s('Network.enable')
  await s('Page.addScriptToEvaluateOnNewDocument', {
    source:
      "addEventListener('securitypolicyviolation', (e) => console.error('CSP violation:', e.violatedDirective, e.blockedURI))",
  })
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const navigate = async (url) => {
    const loaded = new Promise((resolve) => {
      const listener = (msg) => {
        if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') {
          listeners.delete(listener)
          resolve()
        }
      }
      listeners.add(listener)
    })
    await s('Page.navigate', { url })
    await Promise.race([loaded, sleep(20000)])
  }

  const PROBE = `(async () => {
    await document.fonts.ready
    const h1 = document.querySelector('h1')
    // En app:// Chromium ni siquiera permite consultar service workers (InvalidStateError):
    // eso cuenta como cero registros, que es lo que se busca.
    let regs = []
    try {
      regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : []
    } catch {}
    return {
      href: location.href,
      lang: document.documentElement.lang,
      title: document.title,
      h1: h1 ? h1.innerText.replace(/\\s+/g, ' ').trim() : null,
      h1Font: h1 ? getComputedStyle(h1).fontFamily : null,
      fonts: [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family))],
      overflow: document.documentElement.scrollWidth > innerWidth,
      serviceWorkers: regs.length,
      electronUa: /Electron/.test(navigator.userAgent),
      viewport: [innerWidth, innerHeight],
      scrollY: Math.round(scrollY),
    }
  })()`

  const report = []
  for (const route of ROUTES) {
    errors.length = 0
    requests.length = 0
    await navigate(ORIGIN + route.path)
    await sleep(1800)
    const probe = await evaluate(PROBE)
    const slug = route.path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home'
    const shot = await s('Page.captureScreenshot', { format: 'png' })
    const file = path.join(shotsDir, `${slug}.png`)
    writeFileSync(file, Buffer.from(shot.data, 'base64'))
    const external = requests.filter((url) => !/^(app|data|blob):/.test(url))
    const where = `${route.path}:`
    if (!probe.href.startsWith(ORIGIN + route.path.split('#')[0])) fail(`${where} terminó en ${probe.href}`)
    if (probe.lang !== route.lang) fail(`${where} <html lang="${probe.lang}">, se esperaba ${route.lang}`)
    if (!route.title.test(probe.title)) fail(`${where} título "${probe.title}"`)
    if (route.h1 && !route.h1.test(probe.h1 ?? '')) fail(`${where} h1 "${probe.h1}"`)
    if (!probe.fonts.length) fail(`${where} no cargó ninguna fuente del sitio`)
    if (probe.overflow) fail(`${where} scroll horizontal`)
    if (probe.serviceWorkers) fail(`${where} se registró un service worker`)
    if (!probe.electronUa) fail(`${where} el userAgent no dice Electron (el SW se registraría)`)
    if (external.length) fail(`${where} requests fuera de app://: ${external.join(', ')}`)
    if (errors.length) fail(`${where} ${errors.join(' | ')}`)
    report.push({ route: route.path, ...probe, requests: requests.length, shot: file })
  }

  // Deep link con hash: el calculador debe quedar a la vista (no arriba de todo).
  const calc = report.find((r) => r.route === '/es/pricing#calculator')
  if (calc && calc.scrollY < 200) fail(`/es/pricing#calculator: no bajó hasta #calculator (scrollY ${calc.scrollY})`)

  // Protocolo: asset inexistente → 404; ../ codificado → 403.
  await navigate(`${ORIGIN}/`)
  await sleep(1200)
  const statuses = await evaluate(`(async () => ({
    missing: (await fetch('/assets/does-not-exist.js')).status,
    traversal: (await fetch('/..%2Fpackage.json')).status,
    index: (await fetch('/')).headers.get('content-security-policy'),
    media: await (async () => {
      const res = await fetch('/media/hero-loop.v1.webm', { headers: { Range: 'bytes=0-99' } })
      return { status: res.status, range: res.headers.get('content-range'), bytes: (await res.arrayBuffer()).byteLength }
    })(),
  }))()`)
  if (statuses.missing !== 404) fail(`asset inexistente devolvió ${statuses.missing}, se esperaba 404`)
  if (statuses.traversal !== 403) fail(`../ codificado devolvió ${statuses.traversal}, se esperaba 403`)
  if (!/script-src 'self'/.test(statuses.index ?? '')) fail('index.html sin la cabecera CSP')
  if (statuses.media?.status !== 206 || statuses.media.bytes !== 100 || !/^bytes 0-99\//.test(statuses.media.range ?? ''))
    fail(`video por rangos: ${JSON.stringify(statuses.media)} (se esperaba 206 con 100 bytes y Content-Range)`)

  // Link externo: no navega dentro de la app; el proceso principal lo manda afuera.
  const href = await evaluate(`(() => {
    const a = [...document.querySelectorAll('a[href^="http"]')].find((el) => el.offsetParent !== null)
    if (!a) return null
    a.click()
    return a.href
  })()`)
  await sleep(1500)
  const after = await evaluate('location.href')
  if (!href) fail('no hay ningún link externo visible en / para probar')
  else {
    if (!after.startsWith(`${ORIGIN}/`)) fail(`el link externo navegó la ventana a ${after}`)
    if (!stdout.includes(`[external] ${href}`)) fail(`el link externo ${href} no se mandó al navegador del sistema`)
  }

  ws.close()
  clearTimeout(hardTimeout)
  console.log(
    JSON.stringify(
      {
        app: appExe ?? `electron ${desktop}`,
        ok: failures.length === 0,
        failures,
        statuses,
        externalLink: href,
        routes: report.map(({ route, title, h1, lang, viewport, requests, scrollY, shot }) => ({
          route,
          title,
          h1,
          lang,
          viewport,
          requests,
          scrollY,
          shot,
        })),
        fonts: report[0]?.fonts,
      },
      null,
      1,
    ),
  )
  finish(failures.length ? 1 : 0)
} catch (error) {
  clearTimeout(hardTimeout)
  console.error(`smoke: ${error.message}`)
  if (exited) console.error('(la app ya había terminado)')
  finish(2)
}
