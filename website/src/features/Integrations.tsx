// Integraciones de Features (spec §11.1.6): H2 propio + sub de §9.5, las 4 entradas y las
// 4 salidas de §9.5 alrededor del hub "Rigsmith · ONE RECORD PER UNIT", y la nota del ELD.
// Honesto (§3): solo entradas que existen hoy en el código; nada de la lista prohibida.
// Un solo "cable rojo", como en el Home: telemática OEM del reefer → órdenes que se abren solas.
// Desktop: dos buses de acero (line-heavy) con ramales hacia el hub; el cable rojo es CONTINUO
// (ramal de la entrada → tramo del bus → ramal del hub → hub → ramal → tramo del bus → ramal de
// la salida) y las tarjetas quedan neutras, como en el Home. Mobile: apilado con flechas, y la
// entrada y la salida del cable con borde brand (§9.5).
import { ArrowDown } from '@phosphor-icons/react'
import { eyebrow, h2, lead } from '../ui'

type Node = { title: string; sub: string; hot?: boolean }

// Bus de acero de cada columna (md+): las 4 tarjetas tienen el mismo alto h (auto-rows-fr,
// manda la más alta) y el bus va del centro de la primera al de la última, con cualquier
// largo de texto: h/2 = (100% − 3 huecos de 10 px) / 8. Si cambia la cantidad, cambia el 8.
const BUS =
  'md:auto-rows-fr md:before:absolute md:before:top-[calc((100%-30px)/8)] md:before:bottom-[calc((100%-30px)/8)] md:before:w-px md:before:bg-line-heavy'

// Tramo rojo del bus (md+, en el ::after libre del ul: un <ul> solo admite <li>): del centro
// de la tarjeta del cable al centro del ul, donde sale el ramal rojo del hub (el hub está
// centrado en la fila: items-center). Centro de la tarjeta i desde arriba:
// (100% − 30px)·(2i + 1)/8 + 10px·i; las de abajo, simétricas desde el borde inferior.
const HOT_RUN: Record<number, string> = {
  0: 'md:after:top-[calc((100%-30px)/8)] md:after:bottom-1/2',
  1: 'md:after:top-[calc((100%-30px)*3/8+10px)] md:after:bottom-1/2',
  2: 'md:after:top-1/2 md:after:bottom-[calc((100%-30px)*3/8+10px)]',
  3: 'md:after:top-1/2 md:after:bottom-[calc((100%-30px)/8)]',
}
const hotRun = (nodes: Node[], side: 'md:after:right-0' | 'md:after:left-0') => {
  const run = HOT_RUN[nodes.findIndex((n) => n.hot)]
  return run ? `md:after:absolute md:after:w-px md:after:bg-brand ${side} ${run}` : ''
}

export function Integrations({
  id,
  copy,
}: {
  id: string
  copy: {
    eyebrow: string
    title: string
    sub: string
    inputs: Node[]
    hub: { title: string; sub: string }
    outputs: Node[]
    inLabel: string
    outLabel: string
    note: string
  }
}) {
  const node = (n: Node, side: 'in' | 'out') => (
    <li
      key={n.title}
      className={`relative flex min-h-[62px] flex-col justify-center rounded-[12px] bg-surface px-4 py-3 ${
        n.hot ? 'border-[1.5px] border-brand md:border md:border-line-strong' : 'border border-line-strong'
      } md:after:absolute md:after:top-1/2 md:after:h-px md:after:w-[33px] ${
        side === 'in' ? 'md:after:left-full' : 'md:after:right-full'
      } ${n.hot ? 'md:after:bg-brand' : 'md:after:bg-line-heavy'}`}
    >
      <p className="text-[13.5px] font-semibold leading-snug text-ink">{n.title}</p>
      <p className="mt-0.5 font-mono text-[10px] leading-snug text-faint">{n.sub}</p>
    </li>
  )

  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="border-t border-line-strong py-12 md:py-16"
      style={{ scrollMarginTop: 'var(--fx-anchor, 88px)' }}
    >
      <p className={`${eyebrow} mb-4`}>{copy.eyebrow}</p>
      <h2 id={`${id}-title`} tabIndex={-1} className={`${h2} max-w-[22ch]`}>
        {copy.title}
      </h2>
      <p className={`${lead} mt-5 max-w-[62ch]`}>{copy.sub}</p>

      {/* Columna central = hub de 188 px + 32 px de aire a cada lado: los ramales del hub van
          de cada bus al borde del hub (bus → hub → bus), no flotan entre tarjetas. Los ramales
          se miden desde el borde interno de su caja: tarjeta = 1 px de borde + 32 px de aire
          = 33 px (el bus está dentro del borde del ul); hub = 1.5 px + 32 px + el bus de 1 px,
          que queda fuera de su columna = 34.5 px. */}
      <div className="mt-10 grid items-center gap-3 md:mt-12 md:grid-cols-[minmax(0,1fr)_252px_minmax(0,1fr)] md:gap-0">
        {/* Entradas + bus derecho */}
        <ul
          aria-label={copy.inLabel}
          className={`relative grid gap-2.5 md:pr-8 md:before:right-0 ${BUS} ${hotRun(copy.inputs, 'md:after:right-0')}`}
        >
          {copy.inputs.map((n) => node(n, 'in'))}
        </ul>

        <ArrowDown aria-hidden="true" size={18} className="mx-auto text-control md:hidden" />

        {/* Hub con ramales a ambos buses */}
        <div className="relative rounded-[14px] border-[1.5px] border-control bg-surface px-4 py-5 text-center md:mx-8 md:before:absolute md:before:right-full md:before:top-1/2 md:before:h-px md:before:w-[34.5px] md:before:bg-brand md:after:absolute md:after:left-full md:after:top-1/2 md:after:h-px md:after:w-[34.5px] md:after:bg-brand">
          <p className="font-display text-[18px] font-bold tracking-[-0.02em] text-ink">{copy.hub.title}</p>
          <p className="mt-1 font-mono text-label uppercase text-faint">{copy.hub.sub}</p>
        </div>

        <ArrowDown aria-hidden="true" size={18} className="mx-auto text-control md:hidden" />

        {/* Salidas + bus izquierdo */}
        <ul
          aria-label={copy.outLabel}
          className={`relative grid gap-2.5 md:pl-8 md:before:left-0 ${BUS} ${hotRun(copy.outputs, 'md:after:left-0')}`}
        >
          {copy.outputs.map((n) => node(n, 'out'))}
        </ul>
      </div>

      <p className="mt-8 max-w-[62ch] text-small text-muted">{copy.note}</p>
    </section>
  )
}

export default Integrations
