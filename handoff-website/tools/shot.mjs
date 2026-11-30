#!/usr/bin/env node
// shot.mjs — headless screenshots + console capture via the installed Google
// Chrome and the DevTools protocol. Zero npm deps (Node >= 22 global WebSocket).
// Uses a throwaway temp profile; never touches the user's Chrome profile.
//
// Usage:
//   node shot.mjs <url> <out.png> [options]
// Options:
//   --size 1440x900[,390x844]  one or more viewports (multi -> out-<w>.png)
//   --full                     full-page capture (scrolls through first so
//                              in-view reveals fire)
//   --scroll                   scroll through the page before capturing
//   --reduced                  emulate prefers-reduced-motion: reduce
//   --dark                     emulate prefers-color-scheme: dark (default light)
//   --lang en-US               browser language (navigator.language + Accept-Language).
//                              Default en-US. Use es-419 / es-US to see the
//                              Spanish hint bar ("¿Prefieres español?") on EN pages.
//   --cpu 4                    CPU throttling rate (1 = none)
//   --wait 1500                ms to wait after load (default 1500)
//   --eval "js"                async JS body run before the shot (can await;
//                              return a value to have it printed)
//   --selector "css"           capture only that element
//   --scrollto 1200            scroll to this Y (px) before the shot
// Prints JSON {files, logs} — logs = console errors/warnings + exceptions.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Chrome o Edge (ambos Chromium, con headless y DevTools). CHROME_PATH lo fuerza.
const local = process.env.LOCALAPPDATA ?? ''
const CHROME = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  local && join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((p) => p && existsSync(p))
if (!CHROME) {
  console.error('shot.mjs: no encontré Chrome ni Edge. Instala uno o define CHROME_PATH.')
  process.exit(2)
}
const args = process.argv.slice(2)
if (args.length < 2 || args[0].startsWith('--')) {
  console.error('usage: node shot.mjs <url> <out.png> [--size WxH[,WxH]] [--full] [--scroll] [--reduced] [--dark] [--lang en-US] [--cpu n] [--wait ms] [--eval js] [--selector css] [--scrollto y]')
  process.exit(2)
}
const [url, out] = args
const opt = (name, def) => {
  const i = args.indexOf('--' + name)
  return i > -1 ? args[i + 1] : def
}
const flag = (name) => args.includes('--' + name)
const sizes = opt('size', '1440x900').split(',').map((s) => s.trim().split('x').map(Number))
const waitMs = Number(opt('wait', '1500'))
const evalJs = opt('eval', null)
const selector = opt('selector', null)
const scrollTo = opt('scrollto', null)
const lang = opt('lang', 'en-US')
const cpu = Number(opt('cpu', '1'))
const full = flag('full')
const reduced = flag('reduced')
const doScroll = flag('scroll') || full
const dark = flag('dark')

const userDir = mkdtempSync(join(tmpdir(), 'shot-'))
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDir}`,
    `--lang=${lang}`,
    `--accept-lang=${lang}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--mute-audio',
    '--enable-unsafe-swiftshader',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, LANG: lang.replace('-', '_') + '.UTF-8' } },
)
const cleanup = (code) => {
  try { chrome.kill('SIGKILL') } catch {}
  setTimeout(() => {
    try { rmSync(userDir, { recursive: true, force: true }) } catch {}
    process.exit(code)
  }, 250)
}
const hardTimeout = setTimeout(() => {
  console.error('shot.mjs: hard timeout (90s)')
  cleanup(1)
}, 90000)

try {
  const wsUrl = await new Promise((res, rej) => {
    let buf = ''
    const t = setTimeout(() => rej(new Error('Chrome did not start in 20s')), 20000)
    chrome.stderr.on('data', (d) => {
      buf += d
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/)
      if (m) { clearTimeout(t); res(m[1]) }
    })
    chrome.on('exit', (c) => rej(new Error('Chrome exited with ' + c)))
  })
  const ws = new WebSocket(wsUrl)
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
  let id = 0
  const pending = new Map()
  const listeners = new Set()
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id)
      pending.delete(msg.id)
      msg.error ? rej(new Error(msg.error.message)) : res(msg.result)
    } else for (const l of listeners) l(msg)
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((res, rej) => {
      const mid = ++id
      pending.set(mid, { res, rej })
      ws.send(JSON.stringify({ id: mid, method, params, sessionId }))
    })

  const logs = []
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const s = (m, p) => send(m, p, sessionId)
  listeners.add((msg) => {
    if (msg.sessionId !== sessionId) return
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(msg.params.type))
      logs.push(`[console.${msg.params.type}] ` + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400))
    if (msg.method === 'Runtime.exceptionThrown')
      logs.push('[exception] ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text).slice(0, 600))
    if (msg.method === 'Log.entryAdded' && ['error', 'warning'].includes(msg.params.entry.level))
      logs.push(`[log.${msg.params.entry.level}] ` + msg.params.entry.text.slice(0, 300) + ' ' + (msg.params.entry.url || ''))
  })
  await s('Page.enable')
  await s('Runtime.enable')
  await s('Log.enable')
  await s('Network.enable')
  // Language: navigator.language / navigator.languages / Accept-Language / Intl.
  try { await s('Emulation.setLocaleOverride', { locale: lang }) } catch {}
  try {
    const { userAgent } = await send('Browser.getVersion')
    await s('Network.setUserAgentOverride', { userAgent: userAgent.replace('HeadlessChrome', 'Chrome'), acceptLanguage: lang })
  } catch {}
  if (cpu > 1) await s('Emulation.setCPUThrottlingRate', { rate: cpu })
  const media = [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }]
  if (reduced) media.push({ name: 'prefers-reduced-motion', value: 'reduce' })
  await s('Emulation.setEmulatedMedia', { features: media })

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const evaluate = async (expr) => {
    const r = await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
    return r.result.value
  }

  const files = []
  for (const [w, h] of sizes) {
    await s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 })
    const loaded = new Promise((r) => {
      const l = (msg) => {
        if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') { listeners.delete(l); r() }
      }
      listeners.add(l)
    })
    await s('Page.navigate', { url })
    await Promise.race([loaded, sleep(20000)])
    await sleep(waitMs)
    if (doScroll) {
      await evaluate(`(async () => {
        const step = ${Math.max(200, Math.floor(h * 0.6))}
        for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
          window.scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 220))
        }
        window.scrollTo({ top: 0, behavior: 'instant' }); await new Promise(r => setTimeout(r, 900))
      })()`)
    }
    if (scrollTo) { await evaluate(`window.scrollTo({ top: ${Number(scrollTo)}, behavior: 'instant' })`); await sleep(700) }
    if (evalJs) {
      const v = await evaluate(`(async () => { ${evalJs} })()`)
      if (v !== undefined && v !== null) logs.push('[eval] ' + JSON.stringify(v).slice(0, 4000))
      await sleep(400)
    }
    let clip
    if (selector) {
      const rect = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({block:'center'}); const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: Math.ceil(r.width), height: Math.ceil(r.height) } })()`)
      if (!rect) throw new Error('selector not found: ' + selector)
      await sleep(300)
      clip = { ...rect, scale: 1 }
    } else if (full) {
      const H = await evaluate('document.documentElement.scrollHeight')
      clip = { x: 0, y: 0, width: w, height: Math.min(H, 16000), scale: 1 }
    }
    const shot = await s('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: !!(full || selector),
      ...(clip ? { clip } : {}),
    })
    const file = sizes.length > 1 ? out.replace(/\.png$/, `-${w}.png`) : out
    writeFileSync(file, Buffer.from(shot.data, 'base64'))
    files.push(file)
  }
  console.log(JSON.stringify({ files, logs }, null, 1))
  clearTimeout(hardTimeout)
  ws.close()
  cleanup(0)
} catch (e) {
  console.error('shot.mjs error: ' + (e && e.message))
  clearTimeout(hardTimeout)
  cleanup(1)
}
