// Rutas de herramientas y carpetas del video "Demo" del Home.
// Es el ÚNICO archivo que arma rutas absolutas. Cada herramienta se puede fijar con una variable
// de entorno; si falta, se busca en los lugares de instalación estándar (sin rutas de ninguna
// máquina en particular escritas acá: el repo es público).
//
//   RS_FFMPEG            ffmpeg con libx264, libvpx-vp9 y libwebp
//                        · si falta: el binario de imageio-ffmpeg de un Python de %LOCALAPPDATA%\Python,
//                          y si no, `ffmpeg` del PATH
//   RS_PLAYWRIGHT_CORE   carpeta del paquete playwright-core (se carga por ruta, sin npm install)
//                        · si falta: playwright-core instalado junto al repo, y si no, el más nuevo de
//                          la caché de npx (%LOCALAPPDATA%\npm-cache\_npx o ~/.npm/_npx)
//   RS_CHROME            ejecutable de Chromium (chrome.exe o chrome-headless-shell.exe)
//                        · si falta: el Chromium más nuevo de la carpeta de navegadores de Playwright
//                          (PLAYWRIGHT_BROWSERS_PATH, %LOCALAPPDATA%\ms-playwright, ~/.cache/ms-playwright
//                          o ~/Library/Caches/ms-playwright), y si no, el que elija playwright-core
//   RS_CLIPS_DIR         clips IA finales a1.mp4, a2.mp4, a3.mp4 · default ./clips (en .gitignore)
//   RS_OUT_DIR           salida del armado (demo-<lang>.mp4/.webm, póster, VTT…) · default ./out (en .gitignore)
//   RS_RENDER_DIR        escenas renderizadas (<scene>-<lang>.mp4/.mov) · default ./render (en .gitignore)
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const env = (key) => {
  const v = process.env[key]
  return v && v.trim() ? v.trim() : null
}
const subdirs = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  } catch {
    return []
  }
}
const num = (s) => (s.match(/\d+/g) || []).map(Number)
const newer = (a, b) => {
  const x = num(a)
  const y = num(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}
const LOCAL = env('LOCALAPPDATA') // solo Windows
const HOME = homedir()

/** Carpeta de la composición (donde vive este archivo). */
export const ROOT = HERE

function findFfmpeg() {
  const fixed = env('RS_FFMPEG')
  if (fixed) return fixed
  if (LOCAL) {
    // imageio-ffmpeg trae un ffmpeg estático con libx264, libvpx y libwebp.
    const py = join(LOCAL, 'Python')
    for (const d of subdirs(py).sort((a, b) => (newer(a, b) ? -1 : 1))) {
      const bin = join(py, d, 'Lib', 'site-packages', 'imageio_ffmpeg', 'binaries')
      let names = []
      try {
        names = readdirSync(bin).filter((n) => /^ffmpeg.*\.exe$/i.test(n))
      } catch {}
      if (names.length) return join(bin, names.sort((a, b) => (newer(a, b) ? -1 : 1))[0])
    }
  }
  return 'ffmpeg' // del PATH (si no está, spawn falla y el mensaje nombra RS_FFMPEG)
}

function findPlaywrightCore() {
  const fixed = env('RS_PLAYWRIGHT_CORE')
  if (fixed) return fixed
  try {
    return dirname(createRequire(import.meta.url).resolve('playwright-core/package.json'))
  } catch {}
  let best = null
  let bestV = ''
  for (const cache of [LOCAL && join(LOCAL, 'npm-cache', '_npx'), join(HOME, '.npm', '_npx')].filter(Boolean)) {
    for (const d of subdirs(cache)) {
      const pkg = join(cache, d, 'node_modules', 'playwright-core')
      try {
        const v = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).version
        if (!best || newer(v, bestV)) {
          best = pkg
          bestV = v
        }
      } catch {}
    }
  }
  if (best) return best
  throw new Error('No encuentro playwright-core: definir RS_PLAYWRIGHT_CORE con la carpeta del paquete')
}

function findChrome() {
  const fixed = env('RS_CHROME')
  if (fixed) return fixed
  const roots = [
    env('PLAYWRIGHT_BROWSERS_PATH'),
    LOCAL && join(LOCAL, 'ms-playwright'),
    join(HOME, '.cache', 'ms-playwright'),
    join(HOME, 'Library', 'Caches', 'ms-playwright'),
  ].filter(Boolean)
  const exes = [
    ['chrome-win64', 'chrome.exe'],
    ['chrome-win', 'chrome.exe'],
    ['chrome-linux64', 'chrome'],
    ['chrome-linux', 'chrome'],
    ['chrome-mac-arm64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
    ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
  ]
  for (const root of roots) {
    const revs = subdirs(root)
      .filter((d) => /^chromium-\d+$/.test(d))
      .sort((a, b) => (newer(a, b) ? -1 : 1))
    for (const r of revs)
      for (const parts of exes) {
        const exe = join(root, r, ...parts)
        if (existsSync(exe)) return exe
      }
  }
  return undefined // playwright-core usa su navegador por defecto
}

export const FFMPEG = findFfmpeg()
export const PLAYWRIGHT_CORE = findPlaywrightCore()
export const CHROME = findChrome()

export const CLIPS_DIR = resolve(env('RS_CLIPS_DIR') || join(HERE, 'clips'))
export const OUT_DIR = resolve(env('RS_OUT_DIR') || join(HERE, 'out'))
export const RENDER_DIR = resolve(env('RS_RENDER_DIR') || join(HERE, 'render'))

/** Formato fijo del video (storyboard §1). */
export const W = 1920
export const H = 1080
export const FPS = 30

/** Escenas: duración en segundos; las t* son overlays con alfa para ir encima de los clips IA. */
export const SCENES = {
  p1: { dur: 16, alpha: false },
  p2: { dur: 20, alpha: false },
  end: { dur: 8, alpha: false },
  t1: { dur: 5, alpha: true },
  t2: { dur: 5, alpha: true },
  t3: { dur: 5, alpha: true },
}
export const LANGS = ['en', 'es']
