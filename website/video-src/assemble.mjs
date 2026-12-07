// Armado final del video "Demo" (storyboard §1, §2 y §6): clips IA gradados + overlays t1–t3,
// escenas p1/p2/end, fundidos cruzados de 0.5 s, y todo lo que consume el sitio.
//
//   node assemble.mjs --lang en          (clips en ./clips/a1.mp4, a2.mp4, a3.mp4; salida en ./out)
//   node assemble.mjs --lang es --a1 <clip> --a2 <clip> --a3 <clip> --out <carpeta>
//
// Lee render/<scene>-<lang>.mp4|.mov (render.mjs) y los clips IA (--a1/--a2/--a3, default
// RS_CLIPS_DIR/aN.mp4), y escribe en --out (default RS_OUT_DIR):
//   demo-<lang>.mp4      H.264 High yuv420p, CRF 20 preset slow, +faststart, sin audio (≤ 12 MB:
//                        si se pasa, sube el CRF de a 1)
//   demo-<lang>.webm     VP9 CRF 31, -b:v 0, -tune-content film, 2 pasadas
//   poster-<lang>.webp   1280×720 (≤ 80 KB) y poster-<lang>.jpg, del cuadro de P1 con la WO ya forjada
//   chapters-<lang>.vtt  capítulos WebVTT con los tiempos finales
//   transcript-<lang>.json  [{ start, title, text }] (contrato de website/src/lib/chapters.ts)
//   contact-<lang>.jpg   hoja de contacto: un cuadro por segundo, con el tiempo escrito
// Verifica la salida: el MP4 y el WebM tienen que medir 56.5 s y 1695 cuadros (si no, sale con error).
// Opciones: --lang all (los dos idiomas), --no-webm (salta el VP9), --keep-master (conserva el
// intermedio render/master-<lang>.mkv).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { CHROME, CLIPS_DIR, FFMPEG, FPS, H, LANGS, OUT_DIR, PLAYWRIGHT_CORE, RENDER_DIR, ROOT, W } from './config.mjs'

// ------------------------------------------------------------------ argumentos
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
if (!args.lang || args.lang === true) throw new Error('falta --lang en|es (o --lang all)')
const langs = args.lang === 'all' ? LANGS : [String(args.lang)]
for (const l of langs) if (!LANGS.includes(l)) throw new Error(`idioma desconocido: ${l}`)
const clip = (k) => resolve(args[k] && args[k] !== true ? String(args[k]) : join(CLIPS_DIR, `${k}.mp4`))
const CLIPS = { a1: clip('a1'), a2: clip('a2'), a3: clip('a3') }
const OUT = resolve(args.out && args.out !== true ? String(args.out) : OUT_DIR)
const MAX_MP4 = 12 * 1024 * 1024
const MAX_POSTER = 80 * 1024

// ------------------------------------------------------------------ línea de tiempo (storyboard §2 y §6)
const XFADE = 0.5
const SEGMENTS = [
  { id: 'a1', dur: 5 },
  { id: 'p1', dur: 16 },
  { id: 'a2', dur: 5 },
  { id: 'p2', dur: 20 },
  { id: 'a3', dur: 5 },
  { id: 'end', dur: 8 },
]
{
  let t = 0
  for (const s of SEGMENTS) {
    s.start = Math.round(t * 1000) / 1000
    t += s.dur - XFADE
  }
}
const TOTAL = SEGMENTS.at(-1).start + SEGMENTS.at(-1).dur // 56.5 s
const EXPECT_FRAMES = Math.round(TOTAL * FPS) // 1695
// Póster: P1 a los 12.0 s (la WO ya se forjó y se enfrió; el título todavía no entró). La esquina de
// abajo a la izquierda va libre para el botón de play del sitio: la etiqueta de demo está arriba, en la
// cabecera de la placa, y el gráfico termina en y 822 (storyboard §3).
const POSTER_T = SEGMENTS[1].start + 12.0
// Un clip IA tiene que cubrir sus 5.0 s: se acepta hasta ~1 cuadro de 24 fps menos (se repite el
// último cuadro); más corto, el armado se corta con un error en vez de inventar imagen.
const CLIP_DUR = 5
const CLIP_MIN = 4.95

// Normalización de los clips IA (llegan HEVC Main 10, 24 fps, 5.04 s): 30 fps (el filtro fps repite
// 1 de cada 4 cuadros), exactamente 5.0 s, 1920×1080 (escala para cubrir y recorta al centro si llega
// otro tamaño o aspecto) y RGB de 16 bits para graduar sin perder los 10 bits de origen.
const CLIP_IN = [
  `fps=${FPS}`,
  'tpad=stop_mode=clone:stop_duration=0.1',
  `trim=duration=${CLIP_DUR}`,
  'setpts=PTS-STARTPTS',
  `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos+accurate_rnd+full_chroma_int:in_color_matrix=bt709:in_range=tv`,
  'format=gbrp16le',
  `crop=${W}:${H}`,
  'setsar=1',
].join(',')
// Gradación (storyboard §2), igual en las tres tomas y toda en 16 bits: leve desaturación (0.85, con los
// pesos de luma bt709, lo mismo que eq=saturation), contraste 1.02 con un leve levante de negros
// (≈ eq=contrast=1.02:brightness=0.012: el negro de video, 16, queda en 16–17; eq=contrast=1.02 a secas
// lo bajaría a 13, o sea aplastaría negros) y colorbalance hacia azul acero,
// sobre todo en sombras. Se cuantiza una sola vez: RGB 16 → YUV 10 bits (overlay) → yuv420p 8 bits con
// tramado de swscale al final.
const SAT = 0.85
const KR = 0.2126
const KG = 0.7152
const KB = 0.0722
const f5 = (n) => n.toFixed(5)
const GRADE = [
  'colorchannelmixer=' +
    [
      `rr=${f5(SAT + (1 - SAT) * KR)}`,
      `rg=${f5((1 - SAT) * KG)}`,
      `rb=${f5((1 - SAT) * KB)}`,
      `gr=${f5((1 - SAT) * KR)}`,
      `gg=${f5(SAT + (1 - SAT) * KG)}`,
      `gb=${f5((1 - SAT) * KB)}`,
      `br=${f5((1 - SAT) * KR)}`,
      `bg=${f5((1 - SAT) * KG)}`,
      `bb=${f5(SAT + (1 - SAT) * KB)}`,
    ].join(':'),
  // v' = 1.02·v + 0.0038 (rango completo). Ojo: en colorlevels un mínimo de entrada negativo significa
  // "auto" (niveles automáticos por canal); por eso el levante va en el mínimo de SALIDA.
  'colorlevels=rimax=0.97667:gimax=0.97667:bimax=0.97667:romin=0.0038:gomin=0.0038:bomin=0.0038',
  'colorbalance=rs=-0.01:gs=0.006:bs=0.025:rm=-0.006:gm=0.002:bm=0.01',
].join(',')
const TO_YUV10 = 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p10le'

const COLOR_TAGS = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv']

// ------------------------------------------------------------------ capítulos y transcripción
const CHAPTERS = {
  en: {
    a1: [
      '2:14 a.m. — a reefer faults',
      'Night at the yard, in the rain. The reefer on Trailer 4127 faults at 2:14 a.m., and a red light blinks on its panel.',
    ],
    p1: [
      'The work order opens itself',
      'In Rigsmith (demo data, time compressed), the return air of Trailer 4127 climbs from 34.6 °F past the alarm line at +8 °F over the 34.0 °F setpoint: Temp deviation · sev 3. Within one alert cycle (≤ 60 s), work order #1042 opens itself on the shop board — priority High, from reefer fault, with setpoint, return, mode and the operator action attached.',
    ],
    a2: [
      'Dawn at the shop',
      '6:40 a.m. A technician walks out of the shop toward the trailer, tablet in hand: the work order is already on the board.',
    ],
    p2: [
      'The shop closes it',
      'The order is assigned to L. Cordero and the job starts. The Northline Reefer Service invoice is read in about 3 seconds — sensor, diagnostic labor and shop supplies land on the order, $286.40 in total — and the work order is completed.',
    ],
    a3: ['Back on the road', '8:15 a.m. The trailer heads down the road at sunrise, repaired and on the record.'],
    end: [
      'Your fleet, forged right',
      'The Rigsmith logo and the tagline: Your fleet, forged right. Start free · 30 days · no card.',
    ],
  },
  es: {
    a1: [
      '2:14 a.m. — un reefer falla',
      'De noche en el patio, bajo la lluvia. El reefer del Trailer 4127 falla a las 2:14 a.m. y en su panel parpadea una luz roja.',
    ],
    p1: [
      'La orden de trabajo se abre sola',
      'En Rigsmith (datos de demo, tiempo comprimido), el aire de retorno del Trailer 4127 sube desde 34.6 °F y cruza la línea de alarma a +8 °F sobre el setpoint de 34.0 °F: Temp deviation · sev 3. Dentro de un ciclo de alertas (≤ 60 s), la orden de trabajo #1042 se abre sola en el tablero del taller —prioridad High, desde la falla del reefer, con setpoint, retorno, modo y la acción del operador—.',
    ],
    a2: [
      'Amanecer en el taller',
      '6:40 a.m. Un técnico sale del taller hacia el tráiler con la tablet en la mano: la orden ya está en el tablero.',
    ],
    p2: [
      'El taller la cierra',
      'La orden se asigna a L. Cordero y empieza el trabajo. La factura de Northline Reefer Service se lee en unos 3 segundos —el sensor, la mano de obra de diagnóstico y los insumos del taller llegan a la orden, $286.40 en total— y la orden queda completada.',
    ],
    a3: ['De vuelta en la ruta', '8:15 a.m. El tráiler sale a la ruta con el amanecer, reparado y registrado.'],
    end: [
      'Tu flota, forjada como se debe',
      'El logo de Rigsmith y el lema: Tu flota, forjada como se debe. Empieza gratis · 30 días · sin tarjeta.',
    ],
  },
}

const vttTime = (t) => {
  const ms = Math.round(t * 1000)
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const r = ms % 1000
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`
}
function chaptersVtt(lang) {
  const lines = ['WEBVTT', '']
  SEGMENTS.forEach((s, i) => {
    const end = i + 1 < SEGMENTS.length ? SEGMENTS[i + 1].start : TOTAL
    lines.push(s.id, `${vttTime(s.start)} --> ${vttTime(end)}`, CHAPTERS[lang][s.id][0], '')
  })
  return lines.join('\n')
}
function transcriptJson(lang) {
  const data = SEGMENTS.map((s) => ({ start: s.start, title: CHAPTERS[lang][s.id][0], text: CHAPTERS[lang][s.id][1] }))
  return `${JSON.stringify(data, null, 2)}\n`
}

// ------------------------------------------------------------------ ffmpeg
function ff(argv, { input, label } = {}) {
  return new Promise((resolvePromise, reject) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-nostdin', ...argv], { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] })
    const out = []
    let err = ''
    p.stdout.on('data', (d) => out.push(d))
    p.stderr.on('data', (d) => (err += d))
    p.on('error', (e) => reject(new Error(`no se pudo ejecutar ffmpeg (${FFMPEG}): ${e.message} · definir RS_FFMPEG`)))
    p.on('close', (code) => {
      if (code === 0) resolvePromise({ stdout: Buffer.concat(out), stderr: err })
      else reject(new Error(`ffmpeg (${label || argv.at(-1)}) salió con ${code}:\n${err.slice(-3000)}`))
    })
    if (input) {
      p.stdin.on('error', () => {})
      p.stdin.end(input)
    }
  })
}
/** Duración (Duration: del contenedor), cuadros (contados sin decodificar), tamaño y fps. */
async function probe(file) {
  const { stderr } = await ff(['-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'], { label: `probe ${file}` })
  const d = stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/)
  const frames = [...stderr.matchAll(/frame=\s*(\d+)/g)].at(-1)
  const stream = stderr.match(/Stream #0:0[^\n]*Video:[^\n]*/)
  const desc = stream ? stream[0].replace(/^.*Video:\s*/, '') : ''
  const wh = desc.match(/\b(\d{2,5})x(\d{2,5})\b/)
  const fps = desc.match(/([\d.]+) fps/)
  return {
    duration: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : NaN,
    frames: frames ? Number(frames[1]) : NaN,
    width: wh ? Number(wh[1]) : NaN,
    height: wh ? Number(wh[2]) : NaN,
    fps: fps ? Number(fps[1]) : NaN,
    stream: desc,
  }
}
/** Corta el armado si un archivo final no mide lo que tiene que medir. */
function expectLength(label, p) {
  if (p.frames !== EXPECT_FRAMES || !(Math.abs(p.duration - TOTAL) <= 0.02)) {
    throw new Error(`${label}: mide ${p.duration} s y ${p.frames} cuadros; tiene que medir ${TOTAL} s y ${EXPECT_FRAMES} cuadros`)
  }
}
const size = (f) => statSync(f).size
const kb = (n) => `${(n / 1024).toFixed(1)} KB`
const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`

// ------------------------------------------------------------------ clips IA
async function checkClips() {
  for (const [k, f] of Object.entries(CLIPS)) {
    if (!existsSync(f)) throw new Error(`falta el clip ${k}: ${f}`)
    const p = await probe(f)
    if (!(p.duration >= CLIP_MIN)) {
      throw new Error(`el clip ${k} (${f}) dura ${p.duration} s: cada toma IA tiene que durar al menos ${CLIP_DUR} s (entra entera en el armado)`)
    }
    if (!(p.width > 0 && p.height > 0)) throw new Error(`no pude leer el tamaño del clip ${k}: ${p.stream}`)
    const notes = []
    if (p.width !== W || p.height !== H) {
      notes.push(Math.abs(p.width / p.height - W / H) > 0.01 ? `escala y recorta al centro a ${W}×${H}` : `escala a ${W}×${H}`)
    }
    if (p.fps !== FPS) notes.push(`${p.fps} → ${FPS} fps`)
    if (p.duration > CLIP_DUR + 0.05) notes.push(`usa los primeros ${CLIP_DUR}.0 s`)
    else if (p.duration < CLIP_DUR) notes.push('repite el último cuadro hasta 5.0 s')
    const codec = p.stream.split(/[\s,(]/)[0]
    const pix = (p.stream.match(/\b(yuva?\d{3}p\w*|gbrap?\w*|rgba?\w*|nv12|p010\w*)\b/) || [])[1] || ''
    console.log(`  ${k}: ${codec} ${pix} · ${p.width}×${p.height} · ${p.fps} fps · ${p.duration.toFixed(2)} s${notes.length ? `  · normaliza: ${notes.join(', ')}` : ''}`)
  }
}

// ------------------------------------------------------------------ armado
async function buildMaster(lang, master) {
  const R = (name) => {
    const f = join(RENDER_DIR, name)
    if (!existsSync(f)) throw new Error(`falta ${f}: correr antes  node render.mjs --scene all --lang ${lang}`)
    return f
  }
  const inputs = [
    CLIPS.a1,
    R(`t1-${lang}.mov`),
    R(`p1-${lang}.mp4`),
    CLIPS.a2,
    R(`t2-${lang}.mov`),
    R(`p2-${lang}.mp4`),
    CLIPS.a3,
    R(`t3-${lang}.mov`),
    R(`end-${lang}.mp4`),
  ]
  const norm = (i, dur) => `[${i}:v]fps=${FPS},trim=duration=${dur},setpts=PTS-STARTPTS`
  const tail = 'setsar=1,settb=AVTB'
  // Clip IA → 1920×1080 · 30 fps · 5.0 s, gradado en 16 bits; overlay con alfa en 10 bits; 8 bits al final.
  const shot = (ci, oi, k) =>
    `[${ci}:v]${CLIP_IN},${GRADE},${TO_YUV10},${tail}[g${k}];` +
    `${norm(oi, CLIP_DUR)},scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuva420p10le,${tail}[o${k}];` +
    `[g${k}][o${k}]overlay=0:0:format=yuv420p10:alpha=straight:eof_action=pass,format=yuv420p,${tail}[s${k}]`
  const scene = (i, dur, k) => `${norm(i, dur)},format=yuv420p,${tail}[s${k}]`
  const graph = [
    shot(0, 1, 0),
    scene(2, 16, 1),
    shot(3, 4, 2),
    scene(5, 20, 3),
    shot(6, 7, 4),
    scene(8, 8, 5),
  ]
  let prev = 's0'
  for (let k = 1; k < SEGMENTS.length; k++) {
    const outLabel = k === SEGMENTS.length - 1 ? 'v' : `x${k}`
    graph.push(`[${prev}][s${k}]xfade=transition=fade:duration=${XFADE}:offset=${SEGMENTS[k].start}[${outLabel}]`)
    prev = outLabel
  }
  const argv = []
  for (const f of inputs) argv.push('-i', f)
  argv.push(
    '-filter_complex',
    graph.join(';'),
    '-map',
    '[v]',
    '-t',
    String(TOTAL),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '6',
    '-pix_fmt',
    'yuv420p',
    ...COLOR_TAGS,
    '-an',
    '-y',
    master,
  )
  await ff(argv, { label: 'master' })
  expectLength(`intermedio ${master}`, await probe(master))
}

async function encodeMp4(master, file) {
  const keys = SEGMENTS.map((s) => s.start).join(',')
  for (let crf = 20; crf <= 28; crf++) {
    await ff(
      [
        '-i',
        master,
        '-c:v',
        'libx264',
        '-preset',
        'slow',
        '-crf',
        String(crf),
        '-profile:v',
        'high',
        '-level:v',
        '4.1',
        '-pix_fmt',
        'yuv420p',
        '-g',
        '60',
        '-force_key_frames',
        keys,
        ...COLOR_TAGS,
        '-movflags',
        '+faststart',
        '-an',
        '-y',
        file,
      ],
      { label: 'mp4' },
    )
    const n = size(file)
    console.log(`  mp4 CRF ${crf}: ${mb(n)}`)
    if (n <= MAX_MP4) return crf
  }
  throw new Error(`el MP4 no baja de 12 MB ni con CRF 28: ${file}`)
}

// El sitio lista el WebM antes que el MP4, así que es lo que ven Chrome, Edge y Firefox. Con los ajustes
// por defecto libvpx alisa el grano de los clips IA: se perdía la lluvia fina de A1 y el cielo de A3
// quedaba plano. Medido sobre el mismo master (|laplaciano| medio de la luma), bajar el CRF casi no cambia
// eso (34 → 31 → 25: A1 queda en 0.63–0.66 del detalle del master); lo que lo recupera es
// `-tune-content film` (0.66–0.68 en A1, 0.69–0.70 en A3; el MP4 CRF 20 queda en 0.75–0.79), que no
// cambia las escenas de producto y pesa apenas un poco más.
// CRF 31 (el storyboard dice "~34"; el revisor pidió 30–31): sigue muy por debajo de los 12 MB.
const VP9_CRF = 31
async function encodeWebm(master, file) {
  const dir = mkdtempSync(join(tmpdir(), 'rs-vp9-'))
  const log = join(dir, 'pass')
  const keys = SEGMENTS.map((s) => s.start).join(',')
  const common = ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(VP9_CRF), '-tune-content', 'film', '-row-mt', '1', '-tile-columns', '2', '-g', '120', '-force_key_frames', keys, '-deadline', 'good', '-passlogfile', log, '-pix_fmt', 'yuv420p']
  try {
    await ff(['-i', master, ...common, '-cpu-used', '4', '-pass', '1', '-an', '-f', 'null', '-'], { label: 'webm 1/2' })
    await ff(['-i', master, ...common, '-cpu-used', '2', '-pass', '2', ...COLOR_TAGS, '-an', '-y', file], { label: 'webm 2/2' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function posters(master, webp, jpg) {
  // Cuadro a 1280×720 en RGB (matriz bt709 explícita) → WebP (calidad máxima que entre en 80 KB) y JPEG.
  const { stdout: png } = await ff(
    [
      '-ss',
      String(POSTER_T),
      '-i',
      master,
      '-frames:v',
      '1',
      '-vf',
      'scale=1280:720:flags=lanczos+accurate_rnd+full_chroma_int:in_color_matrix=bt709:in_range=tv,format=rgb24',
      '-f',
      'image2pipe',
      '-c:v',
      'png',
      '-',
    ],
    { label: 'póster' },
  )
  let chosen = null
  for (const q of [92, 88, 84, 80, 76, 72, 68, 64, 60, 55, 50, 45, 40, 35, 30]) {
    await ff(['-f', 'png_pipe', '-i', '-', '-c:v', 'libwebp', '-lossless', '0', '-quality', String(q), '-compression_level', '6', '-preset', 'picture', '-frames:v', '1', '-y', webp], { input: png, label: 'webp' })
    if (size(webp) <= MAX_POSTER) {
      chosen = q
      break
    }
  }
  if (chosen == null) throw new Error('el póster WebP no entra en 80 KB')
  await ff(['-f', 'png_pipe', '-i', '-', '-c:v', 'mjpeg', '-q:v', '3', '-frames:v', '1', '-update', '1', '-y', jpg], { input: png, label: 'jpg' })
  return chosen
}

/** Hoja de contacto: un cuadro por segundo del MP4 final (n = 0, 30, 60…), con el tiempo y el
 *  segmento escritos con Geist Mono (Chromium dibuja la grilla; drawtext no lee woff2). El encabezado
 *  lleva la duración y los cuadros MEDIDOS en el archivo. */
async function contactSheet(mp4, file, lang, measured) {
  const { stdout } = await ff(
    [
      '-i',
      mp4,
      '-vf',
      `select='not(mod(n\\,${FPS}))',scale=384:216:flags=lanczos:in_color_matrix=bt709:in_range=tv:out_color_matrix=bt601:out_range=pc,format=yuvj420p`,
      '-fps_mode',
      'vfr',
      '-c:v',
      'mjpeg',
      '-q:v',
      '3',
      '-f',
      'image2pipe',
      '-',
    ],
    { label: 'contacto' },
  )
  // Partir el flujo MJPEG en JPEGs (SOI FFD8 … EOI FFD9).
  const jpgs = []
  let start = -1
  for (let i = 0; i < stdout.length - 1; i++) {
    if (stdout[i] === 0xff && stdout[i + 1] === 0xd8 && start < 0) start = i
    else if (stdout[i] === 0xff && stdout[i + 1] === 0xd9 && start >= 0) {
      jpgs.push(stdout.subarray(start, i + 2))
      start = -1
      i++
    }
  }
  const seg = (t) => {
    let id = SEGMENTS[0].id
    for (const s of SEGMENTS) if (t >= s.start) id = s.id
    return id.toUpperCase()
  }
  const mono = readFileSync(join(ROOT, 'fonts', 'geist-mono-latin-wght-normal.woff2')).toString('base64')
  const cols = 8
  const cells = jpgs
    .map((b, i) => {
      const t = `${Math.floor(i / 60)}:${String(i % 60).padStart(2, '0')}`
      return `<figure><img src="data:image/jpeg;base64,${b.toString('base64')}"><figcaption><b>${t}</b><span>${seg(i)}</span></figcaption></figure>`
    })
    .join('')
  const head = `RIGSMITH · DEMO-${lang.toUpperCase()} · ${measured.duration.toFixed(2)} s · ${measured.frames} cuadros · ${jpgs.length} en la hoja (1 por segundo, n = 0, 30, 60…)`
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:GM;src:url(data:font/woff2;base64,${mono}) format('woff2');font-weight:100 900;font-display:block}
*{box-sizing:border-box;margin:0}
body{background:#18181b;color:#f5f5f6;font-family:GM,monospace;padding:20px;width:${cols * 392 + 32}px}
h1{font-size:20px;font-weight:500;letter-spacing:.06em;margin:0 0 16px}
main{display:grid;grid-template-columns:repeat(${cols},384px);gap:8px}
figure{background:#27272a}
img{display:block;width:384px;height:216px}
figcaption{display:flex;justify-content:space-between;align-items:baseline;padding:6px 10px 8px;font-size:22px}
figcaption b{font-weight:600}
figcaption span{font-size:16px;color:#a1a1aa;letter-spacing:.12em}
</style></head><body><h1>${head}</h1><main>${cells}</main></body></html>`

  const { chromium } = createRequire(import.meta.url)(PLAYWRIGHT_CORE)
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--force-color-profile=srgb'] })
  try {
    const page = await browser.newPage({ viewport: { width: cols * 392 + 32, height: 600 }, deviceScaleFactor: 1 })
    await page.setContent(html, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    writeFileSync(file, await page.screenshot({ type: 'jpeg', quality: 82, fullPage: true }))
  } finally {
    await browser.close()
  }
  return jpgs.length
}

// ------------------------------------------------------------------ main
async function main() {
  mkdirSync(OUT, { recursive: true })
  console.log('clips IA:')
  await checkClips()
  for (const lang of langs) {
    const t0 = Date.now()
    console.log(`\n== demo-${lang} (${TOTAL} s, ${EXPECT_FRAMES} cuadros) ==`)
    const master = join(RENDER_DIR, `master-${lang}.mkv`)
    const mp4 = join(OUT, `demo-${lang}.mp4`)
    const webm = join(OUT, `demo-${lang}.webm`)
    const webp = join(OUT, `poster-${lang}.webp`)
    const jpg = join(OUT, `poster-${lang}.jpg`)
    const vtt = join(OUT, `chapters-${lang}.vtt`)
    const json = join(OUT, `transcript-${lang}.json`)
    const contact = join(OUT, `contact-${lang}.jpg`)

    await buildMaster(lang, master)
    console.log(`  master listo (${mb(size(master))})`)
    const crf = await encodeMp4(master, mp4)
    const pm = await probe(mp4)
    expectLength(mp4, pm)
    let pw = null
    if (!args['no-webm']) {
      await encodeWebm(master, webm)
      pw = await probe(webm)
      expectLength(webm, pw)
    }
    const q = await posters(master, webp, jpg)
    writeFileSync(vtt, chaptersVtt(lang))
    writeFileSync(json, transcriptJson(lang))
    const n = await contactSheet(mp4, contact, lang, pm)
    if (!args['keep-master']) rmSync(master, { force: true })

    const lines = [`  ${mp4}  ${mb(size(mp4))}  ${pm.duration.toFixed(3)} s  ${pm.frames} cuadros  CRF ${crf}  [${pm.stream}]`]
    if (pw) lines.push(`  ${webm}  ${mb(size(webm))}  ${pw.duration.toFixed(3)} s  ${pw.frames} cuadros  CRF ${VP9_CRF} film  [${pw.stream}]`)
    lines.push(
      `  ${webp}  ${kb(size(webp))} (calidad ${q})`,
      `  ${jpg}  ${kb(size(jpg))}`,
      `  ${vtt}`,
      `  ${json}`,
      `  ${contact}  ${kb(size(contact))} (${n} cuadros)`,
    )
    console.log(lines.join('\n'))
    console.log(`  listo en ${((Date.now() - t0) / 1000).toFixed(0)} s`)
  }
}

try {
  await main()
} catch (e) {
  console.error(`\n✗ ${e.message}`)
  process.exitCode = 1
}
