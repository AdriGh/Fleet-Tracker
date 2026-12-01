// La Forja (spec §9.3, WP2): el segundo momento mágico — factura → work order en ~3 s,
// en tiempo real — y el momento de marca "forja". Sección 3 del Home (#forge), fondo bg
// con la grilla de plano detrás del stage. Todo el demo vive en experience/forge/.
// `isolate`: la grilla (z negativo) queda sobre el fondo y bajo el título y el stage.
// `overflow-x-clip`: la grilla sale 64 px por los lados (md) sin crear scroll horizontal.
import { Fragment } from 'react'
import { useCopy } from '../components/i18n'
import { SectionHead } from '../components/SectionHead'
import Reveal from '../components/Reveal'
import { section, shell } from '../ui'
import { FORGE_COPY } from '../experience/forge/copy'
import { ForgeStage } from '../experience/forge/ForgeStage'

/** Una oración por línea (como Bilingual.tsx): el H2 nunca se parte a mitad de frase (a
 *  320–390 px el balance global de títulos daba "…invoice. The work / order writes itself.").
 *  El espacio entre oraciones queda en el texto: copy y nombre accesible intactos. */
function Sentences({ text }: { text: string }) {
  // Sin lookbehind en la regex (Safari < 16.4 no la parsea): se corta en ". " y se repone el punto.
  const parts = text.split('. ').map((p, i, all) => (i < all.length - 1 ? `${p}.` : p))
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="block">{p}</span>
        </Fragment>
      ))}
    </>
  )
}

export default function Forge() {
  const t = useCopy(FORGE_COPY)
  return (
    <section id="forge" aria-labelledby="forge-title" className={`${section} isolate overflow-x-clip`}>
      <div className={shell}>
        <Reveal>
          <SectionHead
            id="forge-title"
            eyebrow={t.eyebrow}
            title={<Sentences text={t.title} />}
            sub={t.sub}
            className="max-w-[720px]"
          />
        </Reveal>
        <ForgeStage labelledBy="forge-title" className="mt-10 md:mt-12" />
      </div>
    </section>
  )
}
