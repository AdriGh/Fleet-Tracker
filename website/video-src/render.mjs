// Renderiza las escenas de la composición cuadro por cuadro con Chromium (playwright-core) y las
// codifica con ffmpeg. Los PNG van por stdin (image2pipe): no se escribe ningún cuadro en disco.
//
//   node render.mjs --scene p1 --lang en              → render/p1-en.mp4   (H.264 yuv420p, CRF 12)
//   node render.mjs --scene t1 --lang es              → render/t1-es.mov   (PNG con alfa)
//   node render.mjs --scene all --lang all --jobs 3   → las 6 escenas × 2 idiomas (3 páginas en paralelo)
//   node render.mjs --scene p2 --lang en --from 6 --to 12   → render/p2-en-6-12.mp4 (un tramo)
//   node render.mjs --scene p1 --lang en --still 9.5,12     → render/still-p1-en-9.5.png, … (cuadros sueltos)
//
// --scene acepta una lista separada por comas (p1,p2,end,t1,t2,t3) o "all"; --lang en, es, "en,es" o "all".
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CHROME, FFMPEG, FPS, H, LANGS, PLAYWRIGHT_CORE, RENDER_DIR, ROOT, SCENES, W } from './config.mjs'

const { chromium } = createRequire(import.meta.url)(PLAYWRIGHT_CORE)

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) throw new Error(`argumento inesperado: ${a}`)
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next == null || next.startsWith('--')) out[key] = true
    else {
      out[key] = next
      i++
    }
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
const list = (v, all) => (v == null || v === true || v === 'all' ? all : String(v).split(',').map((s) => s.trim()))
const scenes = list(args.scene, Object.keys(SCENES))
const langs = list(args.lang, LANGS)
for (const s of scenes) if (!SCENES[s]) throw new Error(`escena desconocida: ${s}`)
for (const l of langs) if (!LANGS.includes(l)) throw new Error(`idioma desconocido: ${l}`)
const jobs = Math.max(1, Number(args.jobs || 1))
const stills = args.still != null && args.still !== true ? String(args.still).split(',').map(Number) : null
const from = args.from != null ? Number(args.from) : null
const to = args.to != null ? Number(args.to) : null

mkdirSync(RENDER_DIR, { recursive: true })
const PAGE_URL = pathToFileURL(join(ROOT, 'index.html')).href

const fmtT = (t) => String(Math.round(t * 1000) / 1000)

function ffmpegArgs(alpha, file) {
  const input = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-']
  if (alpha) {
    // PNG en MOV: alfa sin pérdida (rgba, alfa recta), lo lee cualquier ffmpeg.
    return [...input, '-c:v', 'png', '-pix_fmt', 'rgba', '-an', file]
  }
  return [
    ...input,
    '-vf',
    'scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '12',
    '-pix_fmt',
    'yuv420p',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    '-color_range',
    'tv',
    '-movflags',
    '+faststart',
    '-an',
    file,
  ]
}

async function setupPage(page, scene, lang) {
  await page.goto(PAGE_URL, { waitUntil: 'load' })
  const info = await page.evaluate((o) => window.__setup(o), { scene, lang })
  await page.waitForFunction(() => window.__ready === true)
  return info
}

async function renderOne(page, scene, lang) {
  const { dur, alpha } = await setupPage(page, scene, lang)
  if (stills) {
    for (const t of stills) {
      await page.evaluate((x) => window.__render(x), t)
      const buf = await page.screenshot({ type: 'png', omitBackground: alpha })
      const file = join(RENDER_DIR, `still-${scene}-${lang}-${fmtT(t)}.png`)
      writeFileSync(file, buf)
      console.log(`  ${file}`)
    }
    return
  }
  const t0 = from != null ? from : 0
  const t1 = to != null ? Math.min(to, dur) : dur
  const i0 = Math.round(t0 * FPS)
  const i1 = Math.round(t1 * FPS)
  const partial = from != null || to != null
  const ext = alpha ? 'mov' : 'mp4'
  const file = join(RENDER_DIR, partial ? `${scene}-${lang}-${fmtT(t0)}-${fmtT(t1)}.${ext}` : `${scene}-${lang}.${ext}`)

  const ff = spawn(FFMPEG, ffmpegArgs(alpha, file), { stdio: ['pipe', 'inherit', 'pipe'] })
  let ffErr = ''
  ff.stderr.on('data', (d) => (ffErr += d))
  const done = new Promise((resolve, reject) => {
    ff.on('error', (e) => reject(new Error(`no se pudo ejecutar ffmpeg (${FFMPEG}): ${e.message} · definir RS_FFMPEG`)))
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg salió con ${code}: ${ffErr}`))))
  })
  done.catch(() => {})

  const started = process.hrtime.bigint()
  for (let i = i0; i < i1; i++) {
    await page.evaluate((t) => window.__render(t), i / FPS)
    const buf = await page.screenshot({ type: 'png', omitBackground: alpha })
    if (!ff.stdin.write(buf)) await Promise.race([once(ff.stdin, 'drain'), done])
    if ((i - i0) % 90 === 89) {
      const secs = Number(process.hrtime.bigint() - started) / 1e9
      console.log(`  ${scene}-${lang}: ${i - i0 + 1}/${i1 - i0} cuadros (${(secs / (i - i0 + 1)).toFixed(3)} s/cuadro)`)
    }
  }
  ff.stdin.end()
  await done
  const secs = Number(process.hrtime.bigint() - started) / 1e9
  console.log(`✓ ${file}  (${i1 - i0} cuadros, ${secs.toFixed(1)} s)`)
}

const browser = await chromium.launch({
  executablePath: CHROME, // undefined: el navegador por defecto de playwright-core
  headless: true,
  args: ['--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text', '--hide-scrollbars'],
})
try {
  const tasks = []
  for (const scene of scenes) for (const lang of langs) tasks.push({ scene, lang })
  let next = 0
  const worker = async () => {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    page.on('pageerror', (e) => console.error(`[página] ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') console.error(`[consola] ${m.text()}`)
    })
    while (next < tasks.length) {
      const { scene, lang } = tasks[next++]
      await renderOne(page, scene, lang)
    }
    await context.close()
  }
  await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, worker))
} finally {
  await browser.close()
}
