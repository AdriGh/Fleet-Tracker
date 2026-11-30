// Genera los íconos de la app desde los SVG de build/ (solo macOS: usa Google Chrome
// headless para rasterizar con fondo transparente, sips para escalar e iconutil para
// el .icns). Los resultados se versionan, así que solo hace falta correrlo si cambia
// la marca:   npm run icons
//   build/icon.svg      → build/icon.png (1024, Dock en desarrollo) y build/icon.icns
//   build/icon-win.svg  → build/icon.ico (16–256, PNG embebidos)
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const build = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'build')
const work = mkdtempSync(path.join(tmpdir(), 'rigsmith-icons-'))

// Rasteriza SVGs a PNG 1024×1024 con alfa, vía el protocolo DevTools de Chrome.
async function rasterize(jobs) {
  const profile = mkdtempSync(path.join(tmpdir(), 'rigsmith-chrome-'))
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      let buf = ''
      const timer = setTimeout(() => reject(new Error('Chrome no arrancó en 90 s')), 90000)
      chrome.stderr.on('data', (chunk) => {
        buf += chunk
        const match = buf.match(/DevTools listening on (ws:\/\/\S+)/)
        if (match) {
          clearTimeout(timer)
          resolve(match[1])
        }
      })
    })
    const ws = new WebSocket(wsUrl)
    await new Promise((resolve, reject) => {
      ws.onopen = resolve
      ws.onerror = reject
    })
    let id = 0
    const pending = new Map()
    const events = new Set()
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id)
        pending.delete(msg.id)
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)
      } else for (const listener of events) listener(msg)
    }
    const send = (method, params = {}, sessionId) =>
      new Promise((resolve, reject) => {
        const mid = ++id
        pending.set(mid, { resolve, reject })
        ws.send(JSON.stringify({ id: mid, method, params, sessionId }))
      })
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const s = (method, params) => send(method, params, sessionId)
    await s('Page.enable')
    await s('Emulation.setDeviceMetricsOverride', { width: 1024, height: 1024, deviceScaleFactor: 1, mobile: false })
    await s('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
    for (const { svg, png } of jobs) {
      const loaded = new Promise((resolve) => {
        const listener = (msg) => {
          if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') {
            events.delete(listener)
            resolve()
          }
        }
        events.add(listener)
      })
      await s('Page.navigate', { url: pathToFileURL(svg).href })
      await loaded
      const shot = await s('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1024, height: 1024, scale: 1 } })
      writeFileSync(png, Buffer.from(shot.data, 'base64'))
    }
    ws.close()
  } finally {
    // Los procesos auxiliares de Chrome heredan stderr: soltarlo para que Node termine.
    chrome.kill('SIGKILL')
    chrome.stderr.destroy()
    chrome.unref()
    setTimeout(() => rmSync(profile, { recursive: true, force: true }), 300).unref()
  }
}

const resize = (src, size, dest) => execFileSync('sips', ['-z', String(size), String(size), src, '--out', dest], { stdio: 'ignore' })

// .ico con PNG embebidos (Windows Vista en adelante los acepta en todos los tamaños).
function writeIco(images, dest) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const dir = Buffer.alloc(16 * images.length)
  let offset = header.length + dir.length
  images.forEach(({ size, data }, i) => {
    const at = i * 16
    dir.writeUInt8(size >= 256 ? 0 : size, at)
    dir.writeUInt8(size >= 256 ? 0 : size, at + 1)
    dir.writeUInt8(0, at + 2)
    dir.writeUInt8(0, at + 3)
    dir.writeUInt16LE(1, at + 4)
    dir.writeUInt16LE(32, at + 6)
    dir.writeUInt32LE(data.length, at + 8)
    dir.writeUInt32LE(offset, at + 12)
    offset += data.length
  })
  writeFileSync(dest, Buffer.concat([header, dir, ...images.map((img) => img.data)]))
}

const macPng = path.join(work, 'mac-1024.png')
const winPng = path.join(work, 'win-1024.png')
await rasterize([
  { svg: path.join(build, 'icon.svg'), png: macPng },
  { svg: path.join(build, 'icon-win.svg'), png: winPng },
])

// macOS: .iconset → .icns, y el PNG de 1024 para el Dock en desarrollo.
const iconset = path.join(work, 'icon.iconset')
mkdirSync(iconset)
for (const base of [16, 32, 128, 256, 512]) {
  resize(macPng, base, path.join(iconset, `icon_${base}x${base}.png`))
  resize(macPng, base * 2, path.join(iconset, `icon_${base}x${base}@2x.png`))
}
execFileSync('iconutil', ['-c', 'icns', iconset, '-o', path.join(build, 'icon.icns')])
writeFileSync(path.join(build, 'icon.png'), readFileSync(macPng))

// Windows: .ico multi-tamaño.
const images = [16, 24, 32, 48, 64, 128, 256].map((size) => {
  const dest = path.join(work, `win-${size}.png`)
  resize(winPng, size, dest)
  return { size, data: readFileSync(dest) }
})
writeIco(images, path.join(build, 'icon.ico'))

rmSync(work, { recursive: true, force: true })
console.log(`Íconos generados en ${build}: icon.icns, icon.png, icon.ico`)
