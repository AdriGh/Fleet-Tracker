// El nombre (spec §13.4, id="name"): la marca a 160 px (120 en mobile, arriba del texto)
// es un <button> "Ratchet the wrench / Girar la llave".
//   - Al entrar en vista (≥ 50 %, una vez): la llave ratchetea 3 ciclos (clase `auto` del Logo).
//   - Click / Enter / Espacio: 1 ciclo (cambia `playKey`) + 6 chispas desde el anillo hex
//     (MARK_HEX_RING) en el instante del golpe: la llave cruza 0° en la primera vuelta atrás
//     (keyframes 12 %→26 % con cubic-bezier(.34,1.56,.64,1) => ~257 ms del ciclo de 1.6 s).
//   - Hover: 1 ciclo (CSS del Logo), como dice el texto ("Put a cursor on it…"). Para que el
//     hover siga funcionando después de un click, el SVG vuelve a su versión sin animación
//     inline cuando el puntero se va (solo con puntero fino: en táctil el :hover queda
//     "pegado" y reharía el ciclo).
// Reducido: estático (sin autoplay, sin ratchet, sin chispas). Como el botón no tendría nada
// que hacer, la marca deja de ser un control: se muestra como imagen ("Rigsmith"), sin foco,
// cursor ni placa de hover (§6.5: ningún control "vivo" que no hace nada). El envoltorio es
// estable para que el in-view y el origen de las chispas sobrevivan al toggle en caliente.
import { useEffect, useRef, useState } from 'react'
import { useInView } from 'motion/react'
import { MARK_HEX_RING, RigsmithMark } from '../components/Logo'
import { useReducedEffects } from '../components/effects'
import { useCopy } from '../components/i18n'
import { useSparks } from '../components/sparks'
import { finePointer } from '../lib/platform'
import { band, eyebrow, section, shell } from '../ui'

const CYCLE_MS = 1600
const AUTO_CYCLES = 3
const SNAP_MS = 260
const SPARKS = 6

const EN = {
  eyebrow: 'The name',
  title: 'Rig, the machine. Smith, the craft.',
  body: 'A rig is the truck. A smith is the person who works metal until it is right. The mark says the same thing: a faceted R for the rig, with a combination wrench as its stem, open jaw up, hex ring down. Put a cursor on it and it ratchets.',
  // Tagline partido en dos: si no entra, corta SOLO después de la coma (§8.2: "Tu flota, / forjada como se debe.").
  tagline: ['Your fleet,', 'forged right.'],
  ratchet: 'Ratchet the wrench',
}
const ES: typeof EN = {
  eyebrow: 'El nombre',
  title: 'Rig, la máquina. Smith, el oficio.',
  body: 'Un rig es el camión. Un smith es quien trabaja el metal hasta que queda bien. La marca dice lo mismo: una R facetada por el rig, con una llave combinada como asta, boca arriba y anillo abajo. Pon el cursor encima y ratchetea.',
  tagline: ['Tu flota,', 'forjada como se debe.'],
  ratchet: 'Girar la llave',
}

export default function TheName() {
  const t = useCopy({ en: EN, es: ES })
  const reduced = useReducedEffects()
  const sparks = useSparks()
  // Envoltorio estable (botón con efectos, imagen sin ellos): mide el in-view y ubica el anillo hex.
  const wrap = useRef<HTMLDivElement>(null)
  const inView = useInView(wrap, { once: true, amount: 0.5 })

  const [auto, setAuto] = useState(false)
  const [play, setPlay] = useState(0)
  const clicks = useRef(0)
  const autoDone = useRef(false)
  const hovering = useRef(false)
  const cycleDone = useRef(true)
  const sparkTimer = useRef(0)
  const cycleTimer = useRef(0)

  // 3 ciclos al entrar, UNA sola vez. Después `auto` se apaga para que el hover vuelva a andar.
  useEffect(() => {
    if (!inView || reduced || autoDone.current) return
    autoDone.current = true
    setAuto(true)
    let finished = false
    const id = window.setTimeout(() => {
      finished = true
      setAuto(false)
    }, AUTO_CYCLES * CYCLE_MS + 80)
    return () => {
      window.clearTimeout(id)
      if (finished) return
      // Desmontado antes de terminar (StrictMode en dev): se puede volver a armar.
      autoDone.current = false
      setAuto(false)
    }
  }, [inView, reduced])

  // Reducido en caliente (toggle del footer): cortar todo. Va DESPUÉS del efecto de arriba (su
  // cleanup re-arma el autoplay): si la marca ya se vio, el autoplay queda consumido y volver
  // a "On" no lo repite; si todavía no se vio, se reproduce al llegar a ella.
  useEffect(() => {
    if (!reduced) return
    if (inView) autoDone.current = true
    window.clearTimeout(sparkTimer.current)
    window.clearTimeout(cycleTimer.current)
    // el botón se desmonta: su pointerleave ya no llega
    hovering.current = false
    cycleDone.current = true
    setAuto(false)
    setPlay(0)
  }, [reduced, inView])

  useEffect(
    () => () => {
      window.clearTimeout(sparkTimer.current)
      window.clearTimeout(cycleTimer.current)
    },
    [],
  )

  // Devuelve el SVG sin animación inline (así el :hover del Logo vuelve a ratchetear).
  const settle = () => {
    if (finePointer() && !hovering.current) setPlay(0)
  }

  const ratchet = () => {
    if (reduced) return // (con efectos reducidos no se renderiza el botón; guarda por las dudas)
    autoDone.current = true // un input del visitante corta el autoplay
    setAuto(false)
    clicks.current += 1
    setPlay(clicks.current)
    cycleDone.current = false

    window.clearTimeout(sparkTimer.current)
    sparkTimer.current = window.setTimeout(() => {
      const svg = wrap.current?.querySelector('svg')
      if (!svg) return
      const r = svg.getBoundingClientRect()
      sparks(
        { x: r.left + MARK_HEX_RING.x * r.width, y: r.top + MARK_HEX_RING.y * r.height },
        { count: SPARKS, angle: -110, spread: 100 },
      )
    }, SNAP_MS)

    window.clearTimeout(cycleTimer.current)
    cycleTimer.current = window.setTimeout(() => {
      cycleDone.current = true
      settle()
    }, CYCLE_MS + 40)
  }

  return (
    <section id="name" aria-labelledby="name-title" className={band}>
      <div className={`${shell} ${section} grid gap-8 md:grid-cols-12 md:items-center md:gap-6`}>
        <div className="md:col-span-4 md:flex md:justify-center lg:col-span-5">
          {/* El envoltorio mide exactamente la marca: el margen negativo del hijo deja la placa
              de hover (y el anillo de foco) por fuera sin correr la marca. */}
          <div ref={wrap} className="flex w-fit">
            {reduced ? (
              <span className="-m-3 flex p-3 md:-m-5 md:p-5">
                <RigsmithMark className="h-30 w-30 md:h-40 md:w-40" />
              </span>
            ) : (
              <button
                type="button"
                aria-label={t.ratchet}
                onClick={ratchet}
                onPointerEnter={() => {
                  hovering.current = true
                }}
                onPointerLeave={() => {
                  hovering.current = false
                  if (cycleDone.current) settle()
                }}
                className="-m-3 flex cursor-pointer rounded-stage p-3 transition-[background-color,transform] duration-150 ease-out-soft hover:bg-bg active:translate-y-px md:-m-5 md:p-5"
              >
                <RigsmithMark className="h-30 w-30 md:h-40 md:w-40" auto={auto} playKey={play} />
              </button>
            )}
          </div>
        </div>
        <div className="md:col-span-8 lg:col-span-7">
          <p className={eyebrow}>{t.eyebrow}</p>
          <h2 id="name-title" className="mt-4 max-w-[20ch] font-display text-h2 text-ink">
            {t.title}
          </h2>
          <p className="mt-5 max-w-[58ch] text-lead text-muted">{t.body}</p>
          <p className="mt-7 flex items-start gap-3 font-display text-[1.375rem] font-semibold leading-tight tracking-[-0.02em] text-ink">
            {/* la regla se centra en la PRIMERA línea aunque el tagline parta en dos */}
            <span aria-hidden="true" className="flex h-[1.25em] flex-none items-center">
              <span className="h-px w-8 bg-line-heavy" />
            </span>
            <span>
              {t.tagline[0]} <span className="whitespace-nowrap">{t.tagline[1]}</span>
            </span>
          </p>
        </div>
      </div>
    </section>
  )
}
