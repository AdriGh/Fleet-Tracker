// Cabecera de sección (spec §5.1, §7.3): eyebrow mono faint (nunca rojo) + título + sub.
// as='h2' (default): font-display text-h2. as='h1': H1 de página interna (36→56 px,
// sin text-h1). El `id` va en el TÍTULO, para aria-labelledby de la sección.
// Uso:
//   <section aria-labelledby="forge-title" id="forge" className={section}>
//     <div className={shell}>
//       <SectionHead id="forge-title" eyebrow={t.eyebrow} title={t.h2} sub={t.sub} className="max-w-[720px]" />
//   <SectionHead as="h1" eyebrow="PRICING" title={…} sub={…} align="center">{/* CTAs */}</SectionHead>
import type { ReactNode } from 'react'
import { eyebrow as eyebrowCls } from '../ui'

const H1 =
  'font-display font-bold leading-none tracking-[-0.035em] text-[clamp(2.25rem,1.4rem+2.6vw,3.5rem)] text-ink'
const H2 = 'font-display text-h2 text-ink'

export function SectionHead({
  id,
  eyebrow,
  title,
  sub,
  align = 'left',
  as = 'h2',
  className = '',
  children,
}: {
  id?: string
  eyebrow?: ReactNode
  title: ReactNode
  sub?: ReactNode
  align?: 'left' | 'center'
  as?: 'h1' | 'h2'
  className?: string
  children?: ReactNode
}) {
  const center = align === 'center'
  const Heading = as
  return (
    <div className={`${center ? 'mx-auto text-center' : ''} ${className}`}>
      {eyebrow != null && <p className={`${eyebrowCls} mb-4`}>{eyebrow}</p>}
      <Heading
        id={id}
        className={`${as === 'h1' ? `${H1} max-w-[22ch]` : `${H2} max-w-[26ch]`} ${center ? 'mx-auto' : ''}`}
      >
        {title}
      </Heading>
      {sub != null && (
        <p className={`mt-5 max-w-[62ch] text-lead text-muted ${center ? 'mx-auto' : ''}`}>{sub}</p>
      )}
      {children != null && (
        <div className={`mt-8 flex flex-wrap items-center gap-3 ${center ? 'justify-center' : ''}`}>{children}</div>
      )}
    </div>
  )
}

export default SectionHead
