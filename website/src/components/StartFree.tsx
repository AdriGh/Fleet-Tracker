// CTA primario a la app (spec §7.3). Label default EN "Start free, 30 days" /
// ES "Empieza gratis, 30 días" + flecha. variant 'brand' (rojo) se registra como CTA
// primario en página (el Nav se vuelve ink mientras está en vista); 'ink' no se registra
// (úsalo cuando ya hay un rojo en pantalla). Es un <a> común: salir del sitio nunca usa JS.
// Uso:
//   <StartFree />                                   // md, rojo
//   <StartFree size="lg" fullWidth className="sm:w-auto" />
//   <StartFree variant="ink" label={t.cta} />
import { ArrowRight } from '@phosphor-icons/react'
import { APP_URL } from '../config'
import { btnInk, btnLg, btnPrimary } from '../ui'
import { useCopy } from './i18n'
import { usePrimaryCtaRef } from './primaryCta'

const LABEL = { en: 'Start free, 30 days', es: 'Empieza gratis, 30 días' }

export function StartFree({
  label,
  size = 'md',
  variant = 'brand',
  fullWidth = false,
  className = '',
}: {
  label?: string
  size?: 'md' | 'lg'
  variant?: 'brand' | 'ink'
  fullWidth?: boolean
  className?: string
}) {
  const fallback = useCopy(LABEL)
  const register = usePrimaryCtaRef<HTMLAnchorElement>()
  const base = variant === 'ink' ? btnInk : btnPrimary
  return (
    <a
      href={APP_URL}
      ref={variant === 'brand' ? register : undefined}
      className={`${size === 'lg' ? btnLg(base) : base} ${fullWidth ? 'w-full' : ''} ${className}`}
    >
      {label ?? fallback}
      <ArrowRight aria-hidden="true" size={size === 'lg' ? 18 : 16} weight="bold" className="flex-none" />
    </a>
  )
}

export default StartFree
