/* Composición del video "Demo" del Home de Rigsmith (guion y especificación: storyboard.md).
 *
 * API (la usa render.mjs):
 *   await window.__setup({ scene, lang })   // monta la escena; resuelve con { dur, alpha }
 *   window.__render(t)                      // dibuja el cuadro en t segundos (dentro de la escena)
 *   window.__ready                          // true cuando las fuentes cargaron y la escena quedó montada
 * Escenas: p1 (16 s), p2 (20 s), end (8 s) opacas; t1, t2, t3 (5 s) overlays transparentes.
 *
 * REGLA: todo es función pura de t. Nada de transiciones/animaciones CSS, requestAnimationFrame,
 * setTimeout/setInterval ni Date: cada cuadro escribe estilos y atributos SVG calculados desde t
 * (easings, enfriamiento de Newton y chispas con física cerrada y semilla fija).
 *
 * Previsualización en el navegador: index.html?scene=p1&lang=es&t=9.5  (&scrub=1 agrega un slider).
 */
;(function () {
  'use strict'

  // ================================================================== matemática
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
  const lerp = (a, b, p) => a + (b - a) * p
  const prog = (t, t0, dur) => (dur <= 0 ? (t >= t0 ? 1 : 0) : clamp01((t - t0) / dur))
  const smooth = (p) => p * p * (3 - 2 * p)
  const f2 = (n) => (Math.round(n * 100) / 100).toString()

  /** cubic-bezier(x1, y1, x2, y2) como función 0..1 → 0..1 (bisección sobre x). */
  function bezier(x1, y1, x2, y2) {
    const bx = (u) => 3 * x1 * u * (1 - u) * (1 - u) + 3 * x2 * u * u * (1 - u) + u * u * u
    const by = (u) => 3 * y1 * u * (1 - u) * (1 - u) + 3 * y2 * u * u * (1 - u) + u * u * u
    return (p) => {
      if (p <= 0) return 0
      if (p >= 1) return 1
      let lo = 0
      let hi = 1
      for (let i = 0; i < 46; i++) {
        const mid = (lo + hi) / 2
        if (bx(mid) < p) lo = mid
        else hi = mid
      }
      return by((lo + hi) / 2)
    }
  }
  // Easings del sitio (styles.css / lib/motion.ts).
  const E = {
    strike: bezier(0.2, 0, 0, 1),
    reveal: bezier(0.16, 1, 0.3, 1),
    outSoft: bezier(0.2, 0.7, 0.2, 1),
    spring: bezier(0.34, 1.56, 0.64, 1),
    inOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
    inCubic: (p) => p * p * p,
    outQuad: (p) => 1 - (1 - p) * (1 - p),
  }

  // Enfriamiento de Newton (spec §6.1): heat = 1 − (1 − e^(−3x)) / (1 − e^(−3)); τ = dur / 3.
  const KC = 1 - Math.exp(-3)
  const cooling = (p) => (1 - Math.exp(-3 * clamp01(p))) / KC
  /** Calor en t: cada evento pone heat = 1 y se enfría en `dur` (cool 0.9 s, quench 0.36 s). */
  function heatAt(t, events, dur) {
    let h = 0
    for (const t0 of events) if (t >= t0) h = t - t0 >= dur ? 0 : 1 - cooling((t - t0) / dur)
    return h
  }

  // Patrones con nombre (spec §6.2) a escala de video.
  const reveal = (t, t0, dy = 24, dur = 0.6) => {
    const p = E.reveal(prog(t, t0, dur))
    return { o: p, y: (1 - p) * dy }
  }
  const strike = (t, t0, dy = -9, dur = 0.12) => {
    const p = E.strike(prog(t, t0, dur))
    return { o: p, y: (1 - p) * dy }
  }
  const stamp = (t, t0, dur = 0.16, rot = 0) => {
    const p = E.strike(prog(t, t0, dur))
    return { o: p, s: 1.12 - 0.12 * p, r: rot ? -4 + 2 * p : 0 }
  }

  // ================================================================== color
  const C = {
    ink: '#18181b',
    ink2: '#3f3f46',
    muted: '#52525b',
    faint: '#6b6b76',
    control: '#8a8a94',
    line: '#ececef',
    lineStrong: '#dcdce0',
    lineHeavy: '#c4c4cc',
    surface2: '#f1f1f3',
    brand: '#e11900',
    bright: '#ff4438',
    deep: '#b71400',
    warm: '#b45309',
  }
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
  const mixHex = (a, b, p) => {
    const A = hex(a)
    const B = hex(b)
    return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`
  }

  // ================================================================== DOM
  const SVGNS = 'http://www.w3.org/2000/svg'
  function el(tag, cls, parent, text) {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (text != null) e.textContent = text
    if (parent) parent.appendChild(e)
    return e
  }
  function sv(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag)
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k])
    if (parent) parent.appendChild(e)
    return e
  }
  function box(e, x, y, w, h) {
    e.style.left = `${x}px`
    e.style.top = `${y}px`
    if (w != null) e.style.width = `${w}px`
    if (h != null) e.style.height = `${h}px`
    return e
  }
  /** Escribe transform + opacidad. m = { x, y, s, r, o }. */
  function put(e, m) {
    const x = m.x || 0
    const y = m.y || 0
    const s = m.s == null ? 1 : m.s
    const r = m.r || 0
    let tf = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`
    if (s !== 1) tf += ` scale(${s.toFixed(4)})`
    if (r) tf += ` rotate(${r.toFixed(3)}deg)`
    e.style.transform = tf
    if (m.o != null) e.style.opacity = clamp01(m.o).toFixed(4)
  }
  const op = (e, o) => {
    e.style.opacity = clamp01(o).toFixed(4)
  }
  /** Capa a pantalla completa (agrupa elementos que entran/salen juntos). */
  const layer = (parent) => el('div', 'layer', parent)

  /** "≤" dibujado con trazos (no está en los subsets latin de Geist Mono / Geist / Space Grotesk). */
  function le(parent) {
    const s = sv('svg', { class: 'le', viewBox: '0 0 60 100', 'aria-hidden': 'true' }, parent)
    sv('path', { d: 'M46 22 L14 41 L46 60', fill: 'none', stroke: 'currentColor', 'stroke-width': 8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, s)
    sv('path', { d: 'M14 77 H46', fill: 'none', stroke: 'currentColor', 'stroke-width': 8, 'stroke-linecap': 'round' }, s)
    return s
  }
  /** Texto con "≤" (los ≤ se reemplazan por el glifo dibujado). */
  function textLe(parent, str) {
    const parts = str.split('≤')
    parts.forEach((p, i) => {
      if (i) le(parent)
      if (p) parent.appendChild(document.createTextNode(p))
    })
    return parent
  }

  // ================================================================== componentes
  /** Roll (Odometer, spec §6.2): columnas de dígitos que ruedan con translateY.
   *  template: '0' = dígito base 10, '5' = base 6, '2' = base 3; el resto queda fijo. */
  function Odo(parent, template, cls) {
    const root = el('span', `odo${cls ? ` ${cls}` : ''}`, parent)
    const digits = []
    for (const ch of template) {
      const base = ch === '0' ? 10 : ch === '5' ? 6 : ch === '2' ? 3 : 0
      if (base) {
        const cell = el('span', 'odo-cell', root)
        el('span', 'odo-sizer', cell, '0')
        const strip = el('span', 'odo-strip', cell)
        for (let d = 0; d <= base; d++) el('span', null, strip, String(d % base))
        digits.push({ cell, strip, base })
      } else el('span', 'odo-sep', root, ch)
    }
    return {
      root,
      digits,
      set(pos, vis) {
        digits.forEach((d, i) => {
          d.strip.style.transform = `translateY(${(-pos[i]).toFixed(4)}em)`
          if (vis) d.cell.style.opacity = clamp01(vis[i]).toFixed(3)
        })
      },
    }
  }
  /** Odómetro mecánico: v continuo en la unidad menor; cada columna arrastra a la de su izquierda
   *  durante la última unidad (como un cuentakilómetros). units/bases por columna (izq → der). */
  function mech(v, units, bases) {
    return units.map((U, k) => {
      const whole = Math.floor(v / U + 1e-9)
      const rem = v - whole * U
      return (whole % bases[k]) + clamp01(rem - (U - 1))
    })
  }
  /** Roll discreto (spec §6.2): eventos [{ t, v }]; cada columna va de su dígito anterior al nuevo
   *  en 600 ms ease-out-soft, stagger 40 ms de derecha a izquierda. */
  function roll(t, init, events, units, bases, dur = 0.6) {
    let from = init
    let to = init
    let t0 = -1e9
    for (const ev of events) {
      if (t >= ev.t) {
        from = to
        to = ev.v
        t0 = ev.t
      }
    }
    const n = units.length
    const pos = []
    const ps = []
    for (let k = 0; k < n; k++) {
      const fd = Math.floor(from / units[k] + 1e-9) % bases[k]
      const td = Math.floor(to / units[k] + 1e-9) % bases[k]
      const p = E.outSoft(prog(t, t0 + (n - 1 - k) * 0.04, dur))
      pos.push(lerp(fd, td, p))
      ps.push(p)
    }
    return { pos, ps, from, to }
  }
  /** Roll con la semántica de Odometer.tsx cuando el valor cambia a mitad de un giro (transición CSS
   *  interrumpida): cada cambio arranca desde la posición que se ve en ese instante, dura 600 ms
   *  ease-out-soft y cada columna espera 40 ms más que la de su derecha. Como un odómetro, cuando el
   *  valor sube cada columna gira hacia adelante (9 → 0 pasa por el 0 de abajo) y cuando baja, hacia
   *  atrás. events: [{ t, v }] en orden; devuelve la posición de cada columna (izq → der). */
  function rollChase(t, init, events, units, bases, dur = 0.6, stagger = 0.04) {
    const n = units.length
    const digit = (v, k) => Math.floor(v / units[k] + 1e-9) % bases[k]
    const mod = (a, b) => ((a % b) + b) % b
    const pos = []
    for (let k = 0; k < n; k++) {
      const base = bases[k]
      const delay = (n - 1 - k) * stagger
      let from = digit(init, k) // posiciones "desenrolladas": pueden pasar de base
      let target = from
      let start = -1e9
      let prev = init
      const at = (tt) => (tt <= start ? from : lerp(from, target, E.outSoft(prog(tt, start, dur))))
      for (const ev of events) {
        if (ev.t > t) break
        const d = digit(ev.v, k)
        const td = mod(target, base)
        let next = target
        if (ev.v > prev) next = target + mod(d - td, base)
        else if (ev.v < prev) next = target - mod(td - d, base)
        // una columna cuyo dígito no cambia sigue con su giro (en CSS el estilo no cambia y la
        // transición en curso no se reinicia)
        if (next !== target) {
          from = at(ev.t)
          target = next
          start = ev.t + delay
        }
        prev = ev.v
      }
      pos.push(mod(at(t), base))
    }
    return pos
  }
  const CLOCK_UNITS = [600, 60, 10, 1]
  const CLOCK_BASES = [3, 10, 6, 10]

  /** Chispas (spec §6.4): física cerrada con arrastre lineal y gravedad, semilla fija.
   *  Color por vida restante: heat → brand → brand-deep → transparente (como components/sparks.tsx). */
  function mulberry32(a) {
    return function () {
      a |= 0
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  const SPK = { gravity: 1800, drag: 3, speed: [270, 630], life: [0.28, 0.62], stroke: 3, streak: 0.04 }
  const C_HEAT = [0xff, 0x7a, 0x1a]
  const C_BRAND = [0xe1, 0x19, 0x00]
  const C_DEEP = [0xb7, 0x14, 0x00]
  function sparkColor(r) {
    let c
    let a = 1
    if (r > 2 / 3) c = C_HEAT.map((v, i) => lerp(v, C_BRAND[i], (1 - r) * 3))
    else if (r > 1 / 3) c = C_BRAND.map((v, i) => lerp(v, C_DEEP[i], (2 / 3 - r) * 3))
    else {
      c = C_DEEP
      a = Math.max(0, r * 3)
    }
    return { stroke: `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`, a }
  }
  function Sparks(svg, bursts) {
    const parts = []
    for (const b of bursts) {
      const rnd = mulberry32(b.seed)
      const n = Math.min(16, b.count)
      for (let i = 0; i < n; i++) {
        const dir = ((b.angle + (rnd() - 0.5) * b.spread) * Math.PI) / 180
        const sp = lerp(SPK.speed[0], SPK.speed[1], rnd())
        const life = lerp(SPK.life[0], SPK.life[1], rnd())
        const line = sv('line', { 'stroke-width': SPK.stroke, 'stroke-linecap': 'round', opacity: 0 }, svg)
        parts.push({ t0: b.t, x0: b.x, y0: b.y, vx: Math.cos(dir) * sp, vy: Math.sin(dir) * sp, life, line })
      }
    }
    return {
      render(t) {
        const k = SPK.drag
        const g = SPK.gravity
        for (const p of parts) {
          const tau = t - p.t0
          if (tau < 0 || tau >= p.life) {
            p.line.setAttribute('opacity', '0')
            continue
          }
          const ek = Math.exp(-k * tau)
          const x = p.x0 + (p.vx / k) * (1 - ek)
          const y = p.y0 + (p.vy / k) * (1 - ek) + (g / k) * tau - (g / (k * k)) * (1 - ek)
          const vx = p.vx * ek
          const vy = p.vy * ek + (g / k) * (1 - ek)
          const col = sparkColor(1 - tau / p.life)
          p.line.setAttribute('x1', f2(x - vx * SPK.streak))
          p.line.setAttribute('y1', f2(y - vy * SPK.streak))
          p.line.setAttribute('x2', f2(x))
          p.line.setAttribute('y2', f2(y))
          p.line.setAttribute('stroke', col.stroke)
          p.line.setAttribute('opacity', col.a.toFixed(3))
        }
      },
    }
  }

  /** LiveDot (rs-led): LED de 14 px; pulse = 3 pulsos de 1.2 s y queda fijo (WCAG 2.2.2). */
  function LiveDot(parent, x, y, color) {
    const ring = box(el('span', 'led-ring', parent), x, y)
    ring.style.background = color
    ring.style.border = '0'
    const dot = box(el('span', 'led', parent), x, y)
    dot.style.background = color
    return {
      /** Mueve el LED (centro en x, y): la cabecera lo ubica después de medir la etiqueta de demo. */
      place(nx, ny) {
        box(ring, nx, ny)
        box(dot, nx, ny)
      },
      render(t, t0, n = 3) {
        const k = Math.floor((t - t0) / 1.2)
        if (t < t0 || k >= n) {
          ring.style.opacity = '0'
          return
        }
        const p = E.outSoft((t - t0 - k * 1.2) / 1.2)
        ring.style.transform = `scale(${(1 + 2 * p).toFixed(3)})`
        ring.style.opacity = (0.6 * (1 - p)).toFixed(3)
      },
    }
  }

  function pill(parent, kind, text) {
    return el('span', `pill ${kind}`, parent, text)
  }
  /** Card con capas de calor (ForgeCard): glow (heat-core) + borde caliente + lift. */
  function forgeCard(parent, cls) {
    const card = el('div', `card ${cls || ''}`, parent)
    const glow = el('span', 'glow', card)
    const edge = el('span', 'edge', card)
    const lift = el('span', 'lift', card)
    const body = el('div', 'body', card)
    return {
      card,
      body,
      heat(h) {
        op(glow, h)
        op(edge, h)
      },
      lift(v) {
        op(lift, v)
      },
    }
  }

  /** Título grande + subtítulo (Strike por línea). Ajusta el tamaño para que entre en maxW. */
  function Title(parent, lines, subText) {
    const els = lines.map((ln) => el('div', 'title-line', parent, ln))
    const sub = el('div', 'sub', parent, subText)
    let fs = 92
    return {
      els,
      sub,
      layout(x, maxW, cy, subW) {
        let widest = 0
        for (const e of els) widest = Math.max(widest, e.getBoundingClientRect().width)
        fs = Math.max(72, Math.min(92, Math.floor((92 * maxW) / Math.max(1, widest))))
        const lh = Math.round(fs * 1.07)
        for (const e of els) {
          e.style.fontSize = `${fs}px`
          e.style.lineHeight = `${lh}px`
        }
        sub.style.width = `${Math.min(maxW, subW)}px`
        const subH = sub.getBoundingClientRect().height
        const total = els.length * lh + 32 + subH
        const y0 = Math.round(cy - total / 2)
        els.forEach((e, i) => box(e, x, y0 + i * lh))
        box(sub, x + 2, y0 + els.length * lh + 32)
        return { fs, widest: (widest * fs) / 92 }
      },
      render(t, t0) {
        els.forEach((e, i) => put(e, strike(t, t0 + i * 0.12)))
        put(sub, reveal(t, t0 + 0.3 + els.length * 0.12))
      },
    }
  }

  // ================================================================== copy
  // Solo títulos, subtítulos y el label de demo se traducen: la UI del producto va en inglés en las
  // dos versiones (storyboard §3). {…} marca la hora en mono (como el H1 del sitio).
  const COPY = {
    en: {
      demoTag: 'Demo data · time compressed',
      t1: { eyebrow: '02:14 · TRAILER 4127', lines: ['A reefer faults', 'at {2:14 a.m.}'] },
      t2: { eyebrow: '06:40 · SHOP', lines: ['By dawn, it’s already', 'on the board.'] },
      t3: { eyebrow: '08:15 · BACK ON THE ROAD', lines: ['Fixed, on the record,', 'back on the road.'] },
      p1: { title: ['The work order', 'opens itself.'], sub: 'Within one alert cycle of the alarm reaching Rigsmith.' },
      p2: {
        title: ['Your shop closes it', 'like any other job.'],
        sub: 'Invoices read in about 3 seconds. Every job on the record.',
      },
      end: {
        eyebrow: 'Fleet maintenance · shop × cold chain',
        tagline: ['Your fleet, ', 'forged right.'],
        cta: 'Start free · 30 days · no card',
      },
    },
    es: {
      demoTag: 'Datos de demo · tiempo comprimido',
      t1: { eyebrow: '02:14 · TRAILER 4127', lines: ['Un reefer falla', 'a las {2:14 a.m.}'] },
      t2: { eyebrow: '06:40 · TALLER', lines: ['Al amanecer, ya está', 'en el tablero.'] },
      t3: { eyebrow: '08:15 · DE VUELTA EN LA RUTA', lines: ['Reparado, registrado', 'y de vuelta en la ruta.'] },
      p1: {
        title: ['La orden de trabajo', 'se abre sola.'],
        sub: 'Dentro de un ciclo de alertas desde que la alarma llega a Rigsmith.',
      },
      p2: {
        title: ['Tu taller la cierra', 'como cualquier otro trabajo.'],
        sub: 'Facturas leídas en unos 3 segundos. Cada trabajo queda registrado.',
      },
      end: {
        eyebrow: 'Mantenimiento de flota · taller × cadena de frío',
        tagline: ['Tu flota, ', 'forjada como se debe.'],
        cta: 'Empieza gratis · 30 días · sin tarjeta',
      },
    },
  }

  // ================================================================== piezas comunes
  function background(stage) {
    el('div', 'bg', stage)
    el('div', 'grid', stage)
  }
  /** Etiqueta de demo (storyboard §3 y §4): pastilla `tag` del sitio (ui.ts) en la cabecera de la placa,
   *  como en el instrumento del hero (experience/bridge/Instrument.tsx). Va arriba porque la esquina
   *  inferior izquierda es del botón de play del sitio, que tapa el póster (y, al reproducir, de los
   *  controles nativos). Se crea después de la placa, así queda por encima. */
  function demoTag(stage, lang) {
    return el('div', 'demo-tag', stage, COPY[lang].demoTag)
  }
  const PLATE = { x: 72, y: 84, w: 1776, h: 868 }
  function plate(stage) {
    const p = box(el('div', 'plate', stage), PLATE.x, PLATE.y, PLATE.w, PLATE.h)
    el('div', 'plate-head', p)
    return p
  }
  /** Cabecera de la placa (alto 76 px, centro en y 122): a la izquierda, la etiqueta de demo; después,
   *  LiveDot + eyebrow; a la derecha, el reloj (lo ubica cada escena). La etiqueta no se mueve nunca:
   *  cuando la placa se condensa a la derecha para el título, sigue en el mismo lugar, arriba a la
   *  izquierda (alineada con el título), y se ve mientras haya datos de producto en cuadro. */
  const HDR = { x: 112, cy: 122, gap: 28 }
  function placeHead(tag, live, eyebrow) {
    const r = tag.getBoundingClientRect()
    box(tag, HDR.x, Math.round(HDR.cy - r.height / 2))
    const dot = Math.round(HDR.x + r.width + HDR.gap + 7) // centro del LED de 14 px
    live.place(dot, HDR.cy)
    box(eyebrow, dot + 24, HDR.cy - 14)
  }

  // ================================================================== P1 · El Puente (16 s)
  // Gráfico: dominio 30–46 °F; área de trazado x 176–866, y 268–786 (32.4 px por °F). La línea de
  // tiempos del eje termina en y 822: el póster sale de esta escena y la esquina inferior izquierda
  // (hasta 46 % × 22 % del cuadro = x ≤ 883, y ≥ 842) queda bajo el botón de play del sitio.
  const G = { x0: 176, x1: 866, y0: 268, y1: 786, tLo: 30, tHi: 46 }
  const gy = (T) => G.y0 + ((G.tHi - T) / (G.tHi - G.tLo)) * (G.y1 - G.y0)
  const SIM_END = 134 // 02:14 en minutos sim
  const gx = (s) => G.x0 + (s / SIM_END) * (G.x1 - G.x0)
  const SET = 34.0
  const ALARM = 42.0
  // Retorno: ciclo de frío alrededor de 34.6 °F; desde 01:36 el compresor falla y sube (sin ciclo)
  // hasta 42.3 °F a las 02:14. Muestra por minuto (la alarma se levanta con la muestra de 02:14).
  const osc = (s) => 0.35 * Math.sin((2 * Math.PI * s) / 22) + 0.15 * Math.sin((2 * Math.PI * s) / 7.3)
  const retAt = (s) => {
    const f = smooth(clamp01((s - 96) / 14))
    const g = s <= 96 ? 0 : Math.pow((s - 96) / 38, 2.2)
    return 34.6 + osc(s) * (1 - f) + 7.7 * g
  }
  const SAMPLES = Array.from({ length: SIM_END + 1 }, (_, k) => retAt(k))
  const retHead = (S) => {
    const k = Math.min(SIM_END - 1, Math.floor(S))
    return lerp(SAMPLES[k], SAMPLES[k + 1], clamp01(S - k))
  }
  // Cabeza del trazo (reloj sim): rápida en la noche tranquila, más lenta en la subida; se detiene
  // en 02:14 exactamente a los 5.5 s (Trip). Velocidad v1 → v2 suavizada entre 2.8 y 3.6 s.
  const HEAD = { t0: 1.0, tb0: 2.8, tb1: 3.6, t1: 5.5, v1: 42.1, v2: 18 }
  const HEAD_TABLE = (() => {
    const dt = 0.001
    const n = Math.round((HEAD.t1 - HEAD.t0) / dt)
    const v = (t) => (t < HEAD.tb0 ? HEAD.v1 : t < HEAD.tb1 ? lerp(HEAD.v1, HEAD.v2, smooth((t - HEAD.tb0) / (HEAD.tb1 - HEAD.tb0))) : HEAD.v2)
    const out = new Float64Array(n + 1)
    let s = 0
    for (let i = 1; i <= n; i++) {
      const ta = HEAD.t0 + (i - 1) * dt
      s += ((v(ta) + v(ta + dt)) / 2) * dt
      out[i] = s
    }
    const k = SIM_END / out[n]
    for (let i = 0; i <= n; i++) out[i] *= k
    return out
  })()
  const headS = (t) => {
    if (t <= HEAD.t0) return 0
    if (t >= HEAD.t1) return SIM_END
    const f = (t - HEAD.t0) / 0.001
    const i = Math.floor(f)
    return lerp(HEAD_TABLE[i], HEAD_TABLE[Math.min(HEAD_TABLE.length - 1, i + 1)], f - i)
  }
  const T_TRIP = HEAD.t1
  // Lectura RETURN (Roll, storyboard P1): 34.6 °F fijo mientras el ciclo de frío oscila; desde que
  // empieza la excursión toma una muestra cada 0.25 s, redondeada a 0.1 °F y sin bajar nunca, y rueda
  // con Roll hasta 42.3 °F con la muestra de 02:14 (el Trip, 5.5 s). En décimas de °F.
  const RET_INIT = 346
  const RET_EVENTS = (() => {
    const ev = []
    let last = RET_INIT
    for (let t = 3.5; t <= T_TRIP + 1e-9; t += 0.25) {
      const v = Math.max(last, Math.round(retHead(headS(t)) * 10))
      if (v !== last) ev.push({ t, v })
      last = v
    }
    return ev
  })()
  // Cruce visual de 42.0 °F (entre las muestras de 02:13 y 02:14).
  const S_CROSS = SIM_END - 1 + (ALARM - SAMPLES[SIM_END - 1]) / (SAMPLES[SIM_END] - SAMPLES[SIM_END - 1])
  const S_DEV = 96 // la excursión empieza a las 01:36

  function buildP1(stage, lang) {
    const L = COPY[lang]
    background(stage)
    const pl = plate(stage)

    // --- cabecera de la placa: etiqueta de demo, LiveDot + eyebrow (se ubican en layout) y reloj
    const tag = demoTag(stage, lang)
    const head = layer(stage)
    const live = LiveDot(head, 120, 122, C.control)
    const eyebrow = el('div', 'eyebrow abs', head, 'Cold chain · Trailer 4127 · Live')
    const headR = layer(stage)
    const clockWrap = el('div', 'clock abs', headR)
    const clock = Odo(clockWrap, '20:50')
    const ledX = { v: 0 }
    const led = el('span', 'led', headR)
    const ledHalo = el('span', 'led-halo', headR)

    // --- COLD CHAIN
    const cold = layer(stage)
    box(el('div', 'eyebrow abs', cold, 'Return air vs setpoint · °F'), 112, 196)
    const svg = sv('svg', { width: 1920, height: 1080, viewBox: '0 0 1920 1080', class: 'abs' }, cold)
    const defs = sv('defs', null, svg)
    const grad = sv('linearGradient', { id: 'p1heat', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 0, y2: 1080 }, defs)
    const y42 = gy(ALARM)
    const y38 = gy(38)
    ;[
      [0, C.brand],
      [y42 / 1080, C.brand],
      [y42 / 1080, C.warm],
      [y38 / 1080, C.warm],
      [y38 / 1080, C.ink2],
      [1, C.ink2],
    ].forEach(([o, c]) => sv('stop', { offset: o, 'stop-color': c }, grad))
    // Relleno rojo tenue bajo la curva (Trip): fuerte en el umbral, se desvanece hacia 36 °F.
    const fillG = sv('linearGradient', { id: 'p1fill', gradientUnits: 'userSpaceOnUse', x1: 0, y1: y42, x2: 0, y2: gy(36) }, defs)
    sv('stop', { offset: 0, 'stop-color': C.brand, 'stop-opacity': 0.2 }, fillG)
    sv('stop', { offset: 1, 'stop-color': C.brand, 'stop-opacity': 0 }, fillG)

    const gStatic = sv('g', null, svg)
    sv('rect', { x: G.x0, y: gy(38), width: G.x1 - G.x0, height: gy(30) - gy(38), fill: C.surface2 }, gStatic)
    for (const T of [38, 46]) sv('line', { x1: G.x0, x2: G.x1, y1: gy(T), y2: gy(T), stroke: C.line, 'stroke-width': 2 }, gStatic)
    sv('line', { x1: G.x0, x2: G.x1, y1: gy(30), y2: gy(30), stroke: C.lineStrong, 'stroke-width': 2 }, gStatic)
    sv('line', { x1: G.x0, x2: G.x1, y1: gy(SET), y2: gy(SET), stroke: C.control, 'stroke-width': 2, 'stroke-dasharray': '7 6' }, gStatic)
    sv('line', { x1: G.x0, x2: G.x1, y1: y42, y2: y42, stroke: C.control, 'stroke-width': 2 }, gStatic)
    for (const T of [30, 34, 38, 42, 46]) {
      sv('text', { x: G.x0 - 16, y: gy(T) + 7, 'text-anchor': 'end', class: 'axis' }, gStatic).textContent = String(T)
    }
    ;[
      [0, 'start', '00:00'],
      [45, 'middle', '00:45'],
      [90, 'middle', '01:30'],
      [SIM_END, 'end', '02:14'],
    ].forEach(([s, a, txt]) => {
      sv('text', { x: gx(s), y: G.y1 + 36, 'text-anchor': a, class: 'axis' }, gStatic).textContent = txt
    })
    const tSet = sv('text', { x: G.x0 + 14, y: gy(SET) + 30, class: 'chart-note', fill: C.faint, stroke: C.surface2 }, gStatic)
    tSet.textContent = 'Setpoint 34.0 °F'
    const tAl = sv('text', { x: G.x0 + 14, y: y42 - 14, class: 'chart-note', fill: C.ink2 }, gStatic)
    tAl.textContent = 'Alarm at +8 °F'

    const gData = sv('g', null, svg)
    const area = sv('path', { fill: 'url(#p1fill)', opacity: 0 }, gData)
    const now = sv('line', { y1: G.y0, y2: G.y1, stroke: C.lineHeavy, 'stroke-width': 2, 'stroke-dasharray': '3 6' }, gData)
    const line = sv('path', { fill: 'none', stroke: 'url(#p1heat)', 'stroke-width': 3.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, gData)
    const xc = gx(S_CROSS)
    const knob = sv('circle', { r: 10, fill: '#fff', 'stroke-width': 3 }, gData)
    const tip = sv('circle', { r: 4 }, gData)

    // Chip de la falla (ink, Stamp) colgado arriba a la izquierda del cruce.
    const chip = el('div', 'chip abs', cold, 'Temp deviation · sev 3')
    chip.style.transformOrigin = '100% 100%'

    // Lecturas grandes
    const RX = 912
    const rd = layer(cold)
    box(el('div', 'read-label abs', rd, 'Return'), RX, 252)
    const retBox = box(el('div', 'abs', rd), RX, 284)
    const retOdo = Odo(retBox, '00.0', 'read-big')
    el('span', 'read-unit', retBox, ' °F')
    retBox.style.display = 'flex'
    retBox.style.alignItems = 'baseline'
    retBox.style.gap = '6px'
    box(el('div', 'read-label abs', rd, 'Set'), RX, 494)
    const setBox = box(el('div', 'abs', rd), RX, 526)
    setBox.innerHTML = '<span class="read-mid">34.0</span><span class="read-unit"> °F</span>'
    box(el('div', 'read-label abs', rd, 'Mode'), RX, 626)
    box(el('div', 'read-text abs', rd, 'Continuous'), RX, 658)

    // --- SHOP BOARD (columna OPEN)
    const LANE = { x: 1232, y: 236, w: 580, h: 680 }
    const shop = layer(stage)
    box(el('div', 'eyebrow abs', shop, 'Shop board · Terminal 2'), LANE.x, 196)
    const lane = box(el('div', 'lane', shop), LANE.x, LANE.y, LANE.w, LANE.h)
    box(el('div', 'lane-name', shop, 'Open'), LANE.x + 24, LANE.y + 18)
    const cnt = box(el('div', 'count', shop), LANE.x + LANE.w - 24 - 52, LANE.y + 13)
    cnt.style.minWidth = '52px'
    const cntOdo = Odo(cnt, '0')

    // conduit + bead (ciclo de alertas)
    const CX0 = 880
    const CX1 = LANE.x + 18
    const conduit = box(el('div', 'conduit', stage), CX0, y42 - 1, CX1 - CX0)
    const cLabel = el('div', 'conduit-label', stage)
    textLe(cLabel, 'Alert cycle · ≤ 60 s')
    const trail = el('div', 'trail', stage)
    const beadRing = el('div', 'bead-ring', stage)
    const bead = el('div', 'bead', stage)

    // slot vacío + WO que se forja
    const CARD = { x: LANE.x + 18, y: LANE.y + 64, w: LANE.w - 36 }
    const slot = el('div', 'slot', shop)
    const flash = el('div', 'slot', shop)
    flash.style.border = `3px solid ${C.ink}`
    const wo = forgeCard(shop, 'wo')
    box(wo.card, CARD.x, CARD.y, CARD.w)
    const b = wo.body
    const r1 = el('div', 'wo-head', b)
    const woId = el('div', 'wo-id', r1, '#1042 · Trailer 4127')
    const pHigh = pill(r1, 'ink', 'HIGH')
    const woTitle = el('div', 'wo-title', b, 'Reefer fault: Temp deviation')
    const pills = el('div', 'wo-pills', b)
    const pReefer = pill(pills, 'reefer', 'FROM REEFER FAULT')
    const hr1 = el('div', 'hr wo-hr', b)
    const kvs = [
      ['Setpoint', '34.0 °F'],
      ['Return', '42.3 °F'],
      ['Mode', 'Continuous'],
    ].map(([k, v]) => {
      const row = el('div', 'kv', b)
      el('span', 'k', row, k)
      el('span', 'v', row, v)
      return row
    })
    const hr2 = el('div', 'hr wo-hr', b)
    const actK = el('div', 'wo-act-k', b, 'Operator action')
    const act = el('div', 'wo-act', b, 'Check reefer unit immediately')
    const fields = [r1.firstChild, pHigh, woTitle, pReefer, hr1, kvs[0], kvs[1], kvs[2], hr2, actK, act]

    // #1041 atenuada debajo (la misma que sigue en OPEN en P2)
    const c41 = el('div', 'card bcard', shop)
    const c41b = el('div', 'body', c41)
    el('div', 'bc-id', c41b, '#1041 · Tractor 118')
    el('div', 'bc-title', c41b, 'Air leak, driver side')
    c41.style.opacity = '0.5'

    // chispas del Trip
    const sparkSvg = sv('svg', { width: 1920, height: 1080, viewBox: '0 0 1920 1080', class: 'abs' }, stage)
    const sparks = Sparks(sparkSvg, [{ t: T_TRIP, x: gx(SIM_END), y: gy(retHead(SIM_END)), count: 16, angle: -90, spread: 150, seed: 2214 }])

    const title = Title(stage, L.p1.title, L.p1.sub)

    let cardH = 0
    return {
      layout() {
        placeHead(tag, live, eyebrow)
        // reloj de la cabecera, alineado a la derecha
        const cw = clockWrap.getBoundingClientRect().width
        box(clockWrap, PLATE.x + PLATE.w - 40 - cw, 104)
        ledX.v = PLATE.x + PLATE.w - 40 - cw - 24
        box(led, ledX.v, 122)
        box(ledHalo, ledX.v, 122)
        // chip
        const r = chip.getBoundingClientRect()
        box(chip, xc - 14 - r.width, y42 - 16 - r.height)
        // conduit label centrado bajo el conduit
        const lw = cLabel.getBoundingClientRect().width
        box(cLabel, Math.round((CX0 + CX1) / 2 - lw / 2), y42 + 12)
        // WO + slot + #1041
        cardH = wo.card.getBoundingClientRect().height
        box(slot, CARD.x, CARD.y, CARD.w, cardH)
        box(flash, CARD.x - 4, CARD.y - 4, CARD.w + 8, cardH + 8)
        flash.style.borderRadius = '26px'
        box(c41, CARD.x, CARD.y + cardH + 16, CARD.w)
        // título (columna izquierda una vez que la placa se condensa)
        title.layout(112, 1196 - 72 - 112, 518, 900)
      },
      render(t) {
        // placa: Reveal y, al final, se condensa sobre la columna del taller
        const pr = reveal(t, 0, 24)
        const cond = E.reveal(prog(t, 12.6, 0.6))
        const left = lerp(PLATE.x, 1196, cond)
        pl.style.left = `${left.toFixed(2)}px`
        pl.style.width = `${(PLATE.x + PLATE.w - left).toFixed(2)}px`
        put(pl, pr)
        // la etiqueta de demo entra con la placa (antes que cualquier dato) y ya no se va
        put(tag, pr)
        // el Puente se apaga ANTES de que la placa empiece a condensarse (no queda contenido fuera de la placa)
        const fadeCold = 1 - prog(t, 12.25, 0.3)

        put(head, { ...reveal(t, 0.15, 16), o: reveal(t, 0.15).o * fadeCold })
        put(headR, reveal(t, 0.2, 16))
        live.render(t, 0.45)
        put(cold, { ...reveal(t, 0.3, 20), o: reveal(t, 0.3).o * fadeCold })
        put(rd, reveal(t, 0.5, 16))
        put(shop, reveal(t, 0.4, 20))

        // trazo del retorno
        const S = headS(t)
        const drawOn = prog(t, 0.85, 0.2)
        let d = ''
        const kMax = Math.floor(S)
        for (let k = 0; k <= kMax; k++) d += `${k ? 'L' : 'M'}${f2(gx(k))} ${f2(gy(SAMPLES[k]))}`
        const vh = retHead(S)
        const xh = gx(S)
        const yh = gy(vh)
        d += `L${f2(xh)} ${f2(yh)}`
        line.setAttribute('d', d)
        line.setAttribute('opacity', drawOn.toFixed(3))
        // relleno bajo la excursión (desde 01:36), visible desde el Trip
        if (t >= T_TRIP) {
          let a = `M${f2(gx(S_DEV))} ${f2(gy(SET))}`
          for (let k = S_DEV; k <= SIM_END; k++) a += `L${f2(gx(k))} ${f2(gy(SAMPLES[k]))}`
          a += `L${f2(gx(SIM_END))} ${f2(gy(SET))}Z`
          area.setAttribute('d', a)
        }
        area.setAttribute('opacity', E.strike(prog(t, T_TRIP, 0.3)).toFixed(3))
        now.setAttribute('x1', f2(xh))
        now.setAttribute('x2', f2(xh))
        now.setAttribute('opacity', (drawOn * 0.9).toFixed(3))
        const hot = vh >= ALARM
        knob.setAttribute('cx', f2(xh))
        knob.setAttribute('cy', f2(yh))
        knob.setAttribute('stroke', hot ? C.brand : C.ink)
        knob.setAttribute('opacity', drawOn.toFixed(3))
        tip.setAttribute('cx', f2(xh))
        tip.setAttribute('cy', f2(yh))
        tip.setAttribute('fill', hot ? C.bright : C.ink2)
        tip.setAttribute('opacity', drawOn.toFixed(3))

        // lectura RETURN (Roll por muestras, 34.6 → 42.3 °F) y reloj sim 00:00 → 02:14 (mecánico)
        retOdo.set(rollChase(t, RET_INIT, RET_EVENTS, [100, 10, 1], [10, 10, 10]))
        clock.set(mech(S, CLOCK_UNITS, CLOCK_BASES))

        // Trip: chip con Stamp, LED rojo con halo que se apaga en 1.2 s, chispas
        put(chip, stamp(t, T_TRIP))
        led.style.background = t >= T_TRIP ? C.bright : C.lineHeavy
        op(ledHalo, t >= T_TRIP ? 1 - E.outSoft(prog(t, T_TRIP, 1.2)) : 0)
        sparks.render(t)

        // conduit + bead (6.7–9.0)
        const cd = E.outSoft(prog(t, 6.7, 0.45))
        conduit.style.transform = `scaleX(${cd.toFixed(4)})`
        op(conduit, (cd > 0 ? 1 : 0) * fadeCold)
        put(cLabel, { ...reveal(t, 6.95, 12), o: reveal(t, 6.95).o * fadeCold })
        const appear = E.strike(prog(t, 7.25, 0.2))
        const travel = E.outSoft(prog(t, 8.2, 0.6))
        const bx = lerp(CX0 + 8, CX1, travel)
        const beadO = appear * (1 - prog(t, 8.78, 0.12))
        box(bead, bx, y42)
        put(bead, { s: 0.4 + 0.6 * appear, o: beadO })
        // un pulso mientras espera el próximo ciclo de alertas
        const wp = prog(t, 7.45, 1.2)
        box(beadRing, CX0 + 8, y42)
        put(beadRing, { s: 1 + 3.2 * E.outSoft(wp), o: wp > 0 && wp < 1 ? 0.5 * (1 - E.outSoft(wp)) : 0 })
        const trailLen = travel > 0 && travel < 1 ? Math.min(140, (bx - CX0) * 0.6) * (1 - travel * 0.6) : 0
        box(trail, bx - trailLen, y42, trailLen)
        op(trail, travel > 0 && travel < 1 ? beadO : 0)
        // el tablero acusa la llegada (anillo ink 220 ms, como el veredicto del sitio)
        const fl = prog(t, 8.8, 0.22)
        op(flash, fl > 0 && fl < 1 ? (fl < 0.2 ? fl / 0.2 : fl > 0.75 ? (1 - fl) / 0.25 : 1) : 0)

        // la WO se forja (9.0): slot → card caliente que se enfría (Cool 900 ms); campos con Strike
        const T_WO = 9.0
        op(slot, 1 - prog(t, T_WO, 0.15))
        const woIn = strike(t, T_WO, -9, 0.12)
        put(wo.card, woIn)
        const heat = heatAt(t, [T_WO], 0.9)
        wo.heat(heat)
        woId.style.color = mixHex(C.deep, C.ink, 1 - heat)
        fields.forEach((f, i) => put(f, strike(t, T_WO + 0.04 + i * 0.08)))
        cntOdo.set(roll(t, 1, [{ t: T_WO, v: 2 }], [1], [10]).pos)

        title.render(t, 13.0)
      },
    }
  }

  // ================================================================== P2 · El taller la cierra (20 s)
  const LANES = { x: [112, 542, 972, 1402], y: 184, w: 406, h: 732, names: ['Open', 'Assigned', 'In progress', 'Completed'] }
  const CARD_W = LANES.w - 28
  const CY0 = LANES.y + 64
  const cardX = (i) => LANES.x[i] + 14
  const DETAIL = { x: 160, y: 190, w: 860, h: 684 }
  const INV = { x: 1112, y: 206, w: 624, rot: -1.5 }
  const SWEEP = { t0: 7.6, dur: 3.1 }

  /** Contenido de la #1042 en el tablero (se usa dos veces: card y fantasma de la transición). */
  function card42Content(body) {
    el('div', 'bc-id', body, '#1042 · Trailer 4127')
    const tt = el('div', 'bc-title', body)
    tt.innerHTML = 'Reefer fault:<br>Temp deviation'
    const pills = el('div', 'bc-pills', body)
    const st = el('span', 'pstack', pills)
    const pR = pill(st, 'reefer', 'FROM REEFER FAULT')
    const pD = pill(st, 'reefer-done', 'FROM REEFER FAULT')
    const row = el('div', 'bc-row', body)
    const un = el('div', 'unassigned', row, 'Unassigned')
    const who = el('div', 'who', row)
    const av = el('div', 'avatar', who, 'LC')
    const nm = el('div', 'who-name', who, 'L. Cordero')
    const foot = el('div', 'bc-foot', body)
    const done = pill(foot, 'ok', 'Completed')
    const tot = el('div', 'bc-total', foot, '$286.40')
    const blank = el('div', 'blank', foot)
    blank.style.right = '0'
    blank.style.width = '118px'
    blank.style.bottom = '6px'
    return { pR, pD, un, who, av, nm, done, tot, blank }
  }

  function buildP2(stage, lang) {
    const L = COPY[lang]
    background(stage)
    const pl = plate(stage)
    // cabecera: etiqueta de demo, LiveDot + eyebrow (se ubican en layout) y reloj
    const tag = demoTag(stage, lang)
    const head = layer(stage)
    const live = LiveDot(head, 120, 122, C.control)
    const eyebrow = el('div', 'eyebrow abs', head, 'Shop board · Terminal 2')
    const headR = layer(stage)
    const clockWrap = el('div', 'clock abs', headR)
    const clock = Odo(clockWrap, '20:50')

    // carriles
    const board = layer(stage)
    const laneEls = LANES.x.map((x, i) => {
      const g = layer(board)
      box(el('div', 'lane', g), x, LANES.y, LANES.w, LANES.h)
      box(el('div', 'lane-name', g, LANES.names[i]), x + 20, LANES.y + 18)
      const c = box(el('div', 'count', g), x + LANES.w - 20 - 46, LANES.y + 13)
      return { g, odo: Odo(c, '0') }
    })
    // tarjetas de fondo atenuadas
    const bg = (id, title, kind, label) => {
      const c = el('div', 'card bcard', board)
      const bd = el('div', 'body', c)
      el('div', 'bc-id', bd, id)
      el('div', 'bc-title', bd, title)
      if (kind) pill(el('div', 'bc-pills', bd), kind, label)
      box(c, 0, 0, CARD_W)
      return c
    }
    const c41 = bg('#1041 · Tractor 118', 'Air leak, driver side')
    const c40 = bg('#1040 · Trailer 3310', 'Brake light out', 'warn', 'FROM DEFECT')
    const c38 = bg('#1038 · Tractor 212', 'PM A service', 'info', 'PM')
    // la #1042
    const k42 = forgeCard(stage, 'bcard')
    box(k42.card, 0, 0, CARD_W)
    const c42 = card42Content(k42.body)

    // La Forja: WO en detalle (caja que se transforma desde la card) + factura
    const det = el('div', 'card fcard', stage)
    const detGlow = el('span', 'glow', det)
    const detEdge = el('span', 'edge', det)
    // fantasma de la card compacta (mismo contenido y padding que .bcard .body) para la transición
    const ghost = el('div', 'abs', det)
    ghost.style.width = `${CARD_W - 4}px`
    const gbody = el('div', 'body', ghost)
    gbody.style.padding = '20px 22px 22px'
    const gc = card42Content(gbody)
    gc.un.style.opacity = '0'
    gc.blank.style.opacity = '1'
    gc.tot.style.opacity = '0'
    gc.done.style.opacity = '0'
    gc.pD.style.opacity = '0'
    const dv = el('div', 'body', det)
    dv.style.width = `${DETAIL.w - 4}px`
    const top = el('div', 'f-top', dv)
    el('span', 'label', top, 'Work order')
    pill(top, 'info', 'IN PROGRESS')
    const fh = el('div', 'f-head', dv)
    el('div', 'f-id', fh, '#1042 · Trailer 4127')
    pill(fh, 'reefer', 'FROM REEFER FAULT')
    el('div', 'f-title', dv, 'Reefer fault: Temp deviation')
    const fw = el('div', 'f-who', dv)
    el('div', 'avatar', fw, 'LC')
    el('div', 'who-name', fw, 'L. Cordero')
    el('div', 'hr f-hr', dv)
    el('div', 'label', dv, 'Parts & labor')
    const LINES = [
      { txt: 'Return air temp sensor', qty: '1 × $86.40', amt: '$86.40', cents: 8640 },
      { txt: 'Diagnostic labor', qty: '1.5 h × $125.00', amt: '$187.50', cents: 18750 },
      { txt: 'Shop supplies', qty: '', amt: '$12.50', cents: 1250 },
    ]
    const rows = LINES.map((ln) => {
      const row = el('div', 'f-line', dv)
      const bl = el('div', 'blank', row)
      bl.style.left = '0'
      bl.style.right = '0'
      bl.style.bottom = '10px'
      const land = el('div', 'land', row)
      const left = el('span', null, land)
      el('span', 'txt', left, ln.txt)
      if (ln.qty) {
        el('span', 'qty', left, `  ·  ${ln.qty}`)
      }
      el('span', 'amt', land, ln.amt)
      return { bl, land }
    })
    el('div', 'hr f-hr', dv)
    const ft = el('div', 'f-total', dv)
    el('span', 'k', ft, 'Total')
    const tv = el('span', 'v', ft)
    const dollar = el('span', null, tv, '$')
    dollar.style.position = 'absolute'
    dollar.style.right = '100%'
    const totOdo = Odo(tv, '000.00')
    const totBlank = el('div', 'blank', ft)
    totBlank.style.right = '0'
    totBlank.style.width = '190px'
    totBlank.style.bottom = '12px'

    const inv = el('div', 'invoice', stage)
    box(inv, INV.x, INV.y, INV.w)
    el('div', 'inv-vendor', inv, 'Northline Reefer Service')
    const im = el('div', 'inv-meta', inv)
    el('span', null, im, 'Invoice #20417')
    el('span', null, im, 'Trailer 4127')
    const swept = el('div', 'inv-swept', inv)
    const items = [
      ['Return air temp sensor', '86.40', '1 × 86.40'],
      ['Diagnostic labor', '187.50', '1.5 h × 125.00'],
      ['Shop supplies', '12.50', 'Flat rate'],
    ].map(([a, m, q]) => {
      const it = el('div', 'inv-item', swept)
      const r1 = el('div', 'row1', it)
      el('span', null, r1, a)
      el('span', 'a', r1, m)
      el('div', 'row2', it, q)
      return it
    })
    const beam = el('div', 'beam', swept)
    el('i', null, beam)
    const it = el('div', 'inv-total', inv)
    el('span', null, it, 'Total')
    el('span', null, it, '$286.40')
    // cota "Read in 3.1 s" bajo la factura
    const dim = el('div', 'dim', stage)
    const dl = el('div', 'ln', dim)
    const dt0 = el('div', 'tick', dim)
    const dt1 = el('div', 'tick', dim)
    const dlab = el('div', 'lbl', dim, 'Read in 3.1 s')

    const title = Title(stage, L.p2.title, L.p2.sub)

    let H42 = 0
    let land = [0, 0, 0]
    let sweptH = 0
    let cellW = 0
    let detH = DETAIL.h
    let detY = DETAIL.y
    return {
      layout() {
        placeHead(tag, live, eyebrow)
        const cw = clockWrap.getBoundingClientRect().width
        box(clockWrap, PLATE.x + PLATE.w - 40 - cw, 104)
        H42 = k42.card.getBoundingClientRect().height
        ghost.style.height = `${H42 - 4}px`
        // La Forja centrada en el área útil de la placa (debajo de la cabecera: y 162–950)
        detH = Math.ceil(dv.getBoundingClientRect().height) + 4
        detY = Math.round(556 - detH / 2)
        // factura: cada línea aterriza cuando el haz pasa por su mitad
        sweptH = swept.getBoundingClientRect().height
        const top0 = swept.getBoundingClientRect().top
        land = items.map((e) => {
          const r = e.getBoundingClientRect()
          return SWEEP.t0 + SWEEP.dur * clamp01((r.top + r.height / 2 - top0) / sweptH)
        })
        cellW = totOdo.digits[0].cell.getBoundingClientRect().width
        const ir = inv.getBoundingClientRect()
        const invY = Math.round(556 - (ir.height + 34 + 26) / 2)
        box(inv, INV.x, invY, INV.w)
        box(dim, INV.x + 14, invY + ir.height + 34, INV.w - 28)
        dl.style.left = '0'
        dl.style.right = '0'
        dt0.style.left = '0'
        dt1.style.right = '0'
        const lw = dlab.getBoundingClientRect().width
        dlab.style.left = `${Math.round((INV.w - 28 - lw) / 2)}px`
        title.layout(112, 1362 - 72 - 112, 518, 940)
      },
      render(t) {
        const pr = reveal(t, 0, 24)
        const cond = E.reveal(prog(t, 14.7, 0.6))
        const left = lerp(PLATE.x, 1362, cond)
        pl.style.left = `${left.toFixed(2)}px`
        pl.style.width = `${(PLATE.x + PLATE.w - left).toFixed(2)}px`
        put(pl, pr)
        put(tag, pr) // la etiqueta de demo entra con la placa (antes que cualquier dato) y ya no se va
        const fadeBoard = 1 - prog(t, 14.4, 0.3) // carriles 0–2: se apagan antes de condensar la placa
        put(head, { ...reveal(t, 0.15, 16), o: reveal(t, 0.15).o * fadeBoard })
        put(headR, reveal(t, 0.2, 16))
        live.render(t, 0.45)

        // reloj del taller: 06:40 → 06:52 (en proceso) → 08:02 (completada)
        clock.set(roll(t, 400, [{ t: 4.8, v: 412 }, { t: 12.7, v: 482 }], CLOCK_UNITS, CLOCK_BASES).pos)

        // el tablero se apaga mientras se forja la factura
        const forgeDim = t < 9 ? 1 - prog(t, 6.5, 0.35) : prog(t, 11.6, 0.4)
        put(board, { ...reveal(t, 0.3, 20) })
        laneEls.forEach((ln, i) => {
          const o = forgeDim * (i < 3 ? fadeBoard : 1)
          put(ln.g, { y: reveal(t, 0.3 + i * 0.06, 16).y, o: reveal(t, 0.3 + i * 0.06).o * o })
        })
        const counts = [
          roll(t, 2, [{ t: 1.8, v: 1 }], [1], [10]),
          roll(t, 1, [{ t: 1.8, v: 2 }, { t: 4.8, v: 1 }], [1], [10]),
          roll(t, 0, [{ t: 4.8, v: 1 }, { t: 12.7, v: 0 }], [1], [10]),
          roll(t, 1, [{ t: 12.7, v: 2 }], [1], [10]),
        ]
        counts.forEach((c, i) => laneEls[i].odo.set(c.pos))

        // posiciones de las tarjetas (movimientos ease-out-soft)
        const track = (x, y, moves) => {
          let X = x
          let Y = y
          let lift = 0
          for (const m of moves) {
            const p = E.outSoft(prog(t, m.t0, m.t1 - m.t0))
            X = lerp(X, m.x, p)
            Y = lerp(Y, m.y, p)
            const raw = prog(t, m.t0, m.t1 - m.t0)
            if (raw > 0 && raw < 1) lift = Math.sin(Math.PI * raw)
          }
          return { x: X, y: Y, lift }
        }
        const below = CY0 + H42 + 16
        const p41 = track(cardX(0), below, [{ t0: 1.3, t1: 1.8, x: cardX(0), y: CY0 }])
        const p40 = track(cardX(1), CY0, [
          { t0: 1.22, t1: 1.72, x: cardX(1), y: below },
          { t0: 4.3, t1: 4.8, x: cardX(1), y: CY0 },
        ])
        // #1038 (PM A service) ya está en COMPLETED: cuando llega la #1042 baja un lugar, y la columna
        // que queda a la vista en el cierre tiene dos tarjetas (como OPEN al final de P1).
        const p38 = track(cardX(3), CY0, [{ t0: 12.02, t1: 12.52, x: cardX(3), y: below }])
        const p42 = track(cardX(0), CY0, [
          { t0: 1.2, t1: 1.8, x: cardX(1), y: CY0 },
          { t0: 4.2, t1: 4.8, x: cardX(2), y: CY0 },
          { t0: 12.1, t1: 12.7, x: cardX(3), y: CY0 },
        ])
        const bgIn = (i) => reveal(t, 0.42 + i * 0.06, 16)
        const dimO = 0.5
        ;[
          [c41, p41, 0],
          [c40, p40, 1],
          [c38, p38, 3],
        ].forEach(([c, p, lane], i) => {
          const r = bgIn(i)
          box(c, p.x, p.y)
          put(c, { y: r.y, o: r.o * dimO * forgeDim * (lane < 3 ? fadeBoard : 1) })
        })
        // #1042: oculta mientras la caja de detalle la reemplaza (6.5–12.0)
        const inForge = t >= 6.5 && t < 12.0
        box(k42.card, p42.x, p42.y)
        const r42 = reveal(t, 0.36, 16)
        put(k42.card, { y: r42.y, s: 1 + 0.025 * p42.lift, o: inForge ? 0 : r42.o })
        k42.lift(p42.lift)
        // asignación (2.0): "Unassigned" → avatar LC + L. Cordero
        op(c42.un, 1 - prog(t, 2.0, 0.12))
        put(c42.av, stamp(t, 2.05))
        put(c42.nm, strike(t, 2.14))
        // total después de la factura; completada (12.7): Quench, pill Completed, badge en contorno ink
        op(c42.blank, t < 12 ? 1 : 0)
        op(c42.tot, t < 12 ? 0 : 1)
        const T_DONE = 12.7
        put(c42.done, stamp(t, T_DONE + 0.05))
        const sw = prog(t, T_DONE, 0.2)
        op(c42.pR, 1 - sw)
        op(c42.pD, sw)
        k42.heat(heatAt(t, [T_DONE], 0.36))

        // --- La Forja (6.5–12.0)
        const C42 = { x: cardX(2), y: CY0, w: CARD_W, h: H42 }
        const D = { x: DETAIL.x, y: detY, w: DETAIL.w, h: detH }
        const mIn = E.inOut(prog(t, 6.5, 0.6))
        const mOut = E.inOut(prog(t, 11.5, 0.5))
        const m = mIn * (1 - mOut)
        const shown = t >= 6.5 && t < 12.0
        op(det, shown ? 1 : 0)
        box(det, lerp(C42.x, D.x, m), lerp(C42.y, D.y, m), lerp(C42.w, D.w, m), lerp(C42.h, D.h, m))
        op(ghost, t < 9 ? 1 - prog(t, 6.5, 0.18) : prog(t, 11.62, 0.22))
        // a la vuelta el fantasma ya muestra el total (igual que la card que lo reemplaza a los 12.0 s)
        op(gc.blank, t < 9 ? 1 : 0)
        op(gc.tot, t < 9 ? 0 : 1)
        op(dv, t < 9 ? prog(t, 6.6, 0.3) : 1 - prog(t, 11.5, 0.2))
        // cada línea aterriza con Strike; el total rueda (Roll) hasta $286.40
        rows.forEach((r, i) => {
          op(r.bl, 1 - prog(t, land[i], 0.1))
          put(r.land, strike(t, land[i]))
        })
        const ev = [
          { t: land[0], v: 8640 },
          { t: land[1], v: 27390 },
          { t: land[2], v: 28640 },
        ]
        const tr = roll(t, 0, ev, [10000, 1000, 100, 10, 1], [10, 10, 10, 10, 10])
        const visOf = (v) => [v >= 10000 ? 1 : 0, v >= 1000 ? 1 : 0, 1, 1, 1]
        const vf = visOf(tr.from)
        const vt = visOf(tr.to)
        const vis = vf.map((a, k) => lerp(a, vt[k], tr.ps[k]))
        totOdo.set(tr.pos, vis)
        const hidden = (1 - vis[0]) + (1 - vis[1])
        dollar.style.transform = `translateX(${(hidden * cellW).toFixed(2)}px)`
        put(tv, { ...strike(t, land[0]) })
        op(totBlank, 1 - prog(t, land[0], 0.1))
        const dh = heatAt(t, [land[0], land[2]], 0.9)
        op(detGlow, dh)
        op(detEdge, dh)

        // factura: entra desde la derecha (desliza 72 px y aparece), el haz baja 3.1 s reales, sale a la
        // derecha desvaneciéndose (56 px). Los desplazamientos son cortos para que el papel nunca
        // cruce el borde de la placa (x 1848).
        const ein = E.outSoft(prog(t, 6.8, 0.6))
        const eout = E.outQuad(prog(t, 11.45, 0.3))
        const ix = (1 - ein) * 72 + eout * 56
        put(inv, { x: ix, r: INV.rot, o: clamp01(ein * 1.4) * (1 - eout) })
        const sp = prog(t, SWEEP.t0, SWEEP.dur)
        beam.style.transform = `translateY(${(sp * (sweptH - 2)).toFixed(2)}px)`
        op(beam, t < SWEEP.t0 ? 0 : t <= SWEEP.t0 + SWEEP.dur ? Math.min(1, (t - SWEEP.t0) / 0.08) : 1 - prog(t, SWEEP.t0 + SWEEP.dur, 0.2))
        const dimIn = strike(t, SWEEP.t0 + SWEEP.dur)
        put(dim, { y: dimIn.y, o: dimIn.o * (1 - prog(t, 11.45, 0.2)) })

        title.render(t, 15.0)
      },
    }
  }

  // ================================================================== END · cierre de marca (8 s)
  const MARK_PATHS = {
    r: 'M88 34 H130 Q154 34 154 57 V79 Q154 96 136 101 L164 152 L138 160 L110 104 H88 V82 H118 Q128 82 128 73 V63 Q128 56 118 56 H88 Z',
    head: 'M51 58 L51 36 L58 26 L72 26 L79 36 L79 58 Z M58 26 H72 V43 Q72 50 65 50 Q58 50 58 43 Z',
    shaft: 'M57 50 H74 L71.5 136 H59.5 Z',
    ring: 'M67 133 L81.7 141.5 V158.5 L67 167 L52.3 158.5 V141.5 Z M67 141 L74.8 145.5 V154.5 L67 159 L59.2 154.5 V145.5 Z',
  }
  // rsRatchet (styles.css): 1.6 s, cubic-bezier(.34,1.56,.64,1) por tramo.
  const RATCHET = [
    [0, 0],
    [0.12, -24],
    [0.26, 3],
    [0.34, 0],
    [0.52, -24],
    [0.66, 3],
    [0.74, 0],
    [1, 0],
  ]
  function ratchetAngle(p) {
    if (p <= 0 || p >= 1) return 0
    for (let i = 1; i < RATCHET.length; i++) {
      const [a, va] = RATCHET[i - 1]
      const [bb, vb] = RATCHET[i]
      if (p <= bb) return lerp(va, vb, E.spring((p - a) / (bb - a)))
    }
    return 0
  }
  function buildEnd(stage, lang) {
    const L = COPY[lang]
    background(stage)
    const lockup = layer(stage)
    const MS = 196 // tamaño de la marca
    const mark = sv('svg', { viewBox: '0 0 200 200', width: MS, height: MS, class: 'abs' }, lockup)
    const g = sv('g', { transform: 'translate(8 0) skewX(-7)' }, mark)
    sv('path', { d: MARK_PATHS.r, fill: C.ink }, g)
    const wrench = sv('g', null, g)
    sv('path', { d: MARK_PATHS.head, fill: C.brand, 'fill-rule': 'evenodd', transform: 'rotate(-45 65 40)' }, wrench)
    sv('path', { d: MARK_PATHS.shaft, fill: C.brand }, wrench)
    sv('path', { d: MARK_PATHS.ring, fill: C.brand, 'fill-rule': 'evenodd' }, wrench)
    const word = el('div', 'wordmark', lockup, 'Rigsmith')
    const eb = el('div', 'end-eyebrow', lockup, L.end.eyebrow)
    const tl = el('div', 'tagline', lockup)
    tl.appendChild(document.createTextNode(L.end.tagline[0]))
    el('span', 'hot', tl, L.end.tagline[1])
    const cta = el('div', 'cta-line', lockup, L.end.cta)
    const sparkSvg = sv('svg', { width: 1920, height: 1080, viewBox: '0 0 1920 1080', class: 'abs' }, lockup)
    let sparks = null
    const T_R = 1.0
    return {
      layout() {
        const ww = word.getBoundingClientRect().width
        const gap = 4
        const lockW = MS * 0.86 + gap + ww // la marca tiene ~14 % de aire a la derecha
        const x0 = Math.round(960 - lockW / 2 - MS * 0.06)
        const cy = 378
        mark.style.left = `${x0}px`
        mark.style.top = `${Math.round(cy - MS * 0.47)}px`
        box(word, Math.round(x0 + MS * 0.86 + gap), Math.round(cy - 50))
        const center = (e, y) => {
          const w = e.getBoundingClientRect().width
          box(e, Math.round(960 - w / 2), y)
        }
        center(eb, 522)
        center(tl, 578)
        center(cta, 738)
        const hx = x0 + 0.283 * MS
        const hy = cy - MS * 0.47 + 0.75 * MS
        sparks = Sparks(sparkSvg, [
          { t: T_R + 0.416, x: hx, y: hy, count: 6, angle: -100, spread: 120, seed: 26 },
          { t: T_R + 1.056, x: hx, y: hy, count: 6, angle: -80, spread: 120, seed: 66 },
        ])
      },
      render(t) {
        // Sin empuje de cámara (storyboard §3: "a lo sumo un empuje"): escalar la capa obliga a
        // Chromium a re-rasterizar el texto en cada cuadro y el bloque salta ~1 px en algunos. Así el
        // cierre queda nítido y quieto desde que terminan el ratchet y las chispas (~2.7 s).
        put(mark, reveal(t, 0.25, 24))
        put(word, reveal(t, 0.35, 24))
        const a = ratchetAngle(prog(t, T_R, 1.6))
        wrench.setAttribute('transform', `rotate(${a.toFixed(3)} 67 150)`)
        put(eb, reveal(t, 1.1, 18))
        put(tl, reveal(t, 1.3, 22))
        put(cta, reveal(t, 1.9, 16))
        if (sparks) sparks.render(t)
      },
    }
  }

  // ================================================================== t1 / t2 / t3 · overlays (5 s)
  /** side: 'left' (abajo a la izquierda, como pide el storyboard para A1) o 'right' (bloque alineado a
   *  la izquierda pero apoyado en el margen derecho, para no tapar al sujeto de la toma). */
  function buildOverlay(key, side = 'left') {
    return function (stage, lang) {
      const L = COPY[lang][key]
      const veil = el('div', side === 'right' ? 'veil right' : 'veil', stage)
      const eb = el('div', 'ov-eyebrow', stage, L.eyebrow)
      const lines = L.lines.map((ln) => {
        const d = el('div', 'ov-title', stage)
        const m = ln.match(/^(.*)\{(.+)\}(.*)$/)
        if (m) {
          if (m[1]) d.appendChild(document.createTextNode(m[1]))
          el('span', 'time', d, m[2])
          if (m[3]) d.appendChild(document.createTextNode(m[3]))
        } else d.textContent = ln
        return d
      })
      const MARGIN = 96
      const LH = 94
      const yLast = 1080 - 100 - LH
      const place = (X) => {
        lines.forEach((d, i) => box(d, X, yLast - (lines.length - 1 - i) * LH))
        box(eb, X + 3, yLast - (lines.length - 1) * LH - 50)
      }
      place(MARGIN)
      return {
        layout() {
          if (side !== 'right') return
          let widest = eb.getBoundingClientRect().width + 3
          for (const d of lines) widest = Math.max(widest, d.getBoundingClientRect().width)
          place(Math.round(1920 - MARGIN - widest))
        },
        render(t) {
          const out = 1 - prog(t, 4.5, 0.5)
          op(veil, E.outSoft(prog(t, 0.3, 0.7)) * out)
          const r0 = reveal(t, 0.4, 24)
          put(eb, { y: r0.y, o: r0.o * out })
          lines.forEach((d, i) => {
            const r = reveal(t, 0.48 + i * 0.08, 24)
            put(d, { y: r.y, o: r.o * out })
          })
        },
      }
    }
  }

  // ================================================================== API
  const SCENES = {
    p1: { dur: 16, alpha: false, build: buildP1 },
    p2: { dur: 20, alpha: false, build: buildP2 },
    end: { dur: 8, alpha: false, build: buildEnd },
    t1: { dur: 5, alpha: true, build: buildOverlay('t1') },
    // A2: el técnico camina por el tercio izquierdo; abajo a la izquierda el título le tapaba las piernas
    t2: { dur: 5, alpha: true, build: buildOverlay('t2', 'right') },
    t3: { dur: 5, alpha: true, build: buildOverlay('t3') },
  }
  const FONT_SPECS = [
    '700 92px "Space Grotesk"',
    '600 64px "Space Grotesk"',
    '400 34px "Geist"',
    '700 20px "Geist"',
    '500 22px "Geist Mono"',
    '600 22px "Geist Mono"',
  ]
  let current = null
  window.__ready = false
  window.__setup = async function ({ scene, lang }) {
    window.__ready = false
    const sc = SCENES[scene]
    if (!sc) throw new Error(`escena desconocida: ${scene}`)
    if (lang !== 'en' && lang !== 'es') throw new Error(`idioma desconocido: ${lang}`)
    document.documentElement.lang = lang
    const stage = document.getElementById('stage')
    stage.innerHTML = ''
    const sample = 'AaBbÁáÉéÍíÑñÓóÚú¿¡0123456789·×°$#:.,’'
    await Promise.all(FONT_SPECS.map((f) => document.fonts.load(f, sample)))
    current = sc.build(stage, lang)
    await document.fonts.ready
    current.layout()
    current.render(0)
    window.__scene = { scene, lang, dur: sc.dur, alpha: sc.alpha }
    window.__ready = true
    return { dur: sc.dur, alpha: sc.alpha }
  }
  window.__render = function (t) {
    if (!current) throw new Error('__setup primero')
    current.render(t)
  }
  window.__scenes = Object.fromEntries(Object.entries(SCENES).map(([k, v]) => [k, { dur: v.dur, alpha: v.alpha }]))

  // Previsualización manual: index.html?scene=p1&lang=en&t=9.5&scrub=1
  const q = new URLSearchParams(location.search)
  if (q.get('scene')) {
    window.__setup({ scene: q.get('scene'), lang: q.get('lang') || 'en' }).then(({ dur, alpha }) => {
      if (!alpha) document.body.style.background = '#000'
      else document.body.style.background = '#3a3d42'
      const t0 = Number(q.get('t') || 0)
      window.__render(t0)
      if (q.get('scrub')) {
        const bar = el('div', 'scrub', document.body)
        const r = el('input', null, bar)
        const lab = el('span', null, bar, `${t0.toFixed(2)} s`)
        r.type = 'range'
        r.min = '0'
        r.max = String(dur)
        r.step = String(1 / 30)
        r.value = String(t0)
        r.addEventListener('input', () => {
          window.__render(Number(r.value))
          lab.textContent = `${Number(r.value).toFixed(2)} s`
        })
      }
    })
  }
})()
