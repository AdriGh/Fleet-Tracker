// Aviso "disponible en Fleet" (v2.20) para una pantalla que el plan de la org
// no trae. Reusa el empty-state de setup (map-setup) de Live Map / Cold Chain
// para verse como el resto de los avisos de la app. El backend corta igual
// con 403: esto evita pedir datos que no van a llegar y explica por qué.
// Ojo con el copy: solo nombra lo que la app hace HOY (regla de verdad).
import type { PlanFeature } from '../api'
import { FEATURE_LABEL, REQUIRED_PLAN, usePlan } from '../plan'

const STROKE = {
  fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
  strokeLinecap: 'round', strokeLinejoin: 'round',
} as const

/** Chip chico con el plan que trae una función ("Fleet"). */
export function PlanBadge({ feature, className = '' }: {
  feature: PlanFeature
  className?: string
}) {
  return (
    <span className={`plan-badge ${className}`}
      title={`${FEATURE_LABEL[feature]} is on the ${REQUIRED_PLAN[feature]} plan`}>
      {REQUIRED_PLAN[feature]}
    </span>
  )
}

/** Lo que suma el plan siguiente, en una línea (mismo orden que el sitio). */
export const UPGRADE_LINE =
  'Fleet adds cold chain monitoring with reefer → work order, '
  + 'AI invoice scanning, the Live Map and the driver app.'

export default function PlanGate({ feature, title, sub }: {
  feature: PlanFeature
  title: string
  sub: string
}) {
  const plan = usePlan()
  return (
    <div className="page page-wide">
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="page-sub">{sub}</p>
        </div>
      </div>
      <div className="card">
        <div className="card-body map-setup">
          <span className="map-setup-ico">
            <svg viewBox="0 0 24 24" {...STROKE}>
              <rect x="4" y="10" width="16" height="10" rx="2.5" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2.5" />
            </svg>
          </span>
          <h2>
            {FEATURE_LABEL[feature]} is on the {REQUIRED_PLAN[feature]} plan
          </h2>
          <p>
            Your organization is on the {plan.label} plan. {UPGRADE_LINE}
          </p>
          <p className="plan-gate-foot">
            To change plans, contact your account manager.
          </p>
        </div>
      </div>
    </div>
  )
}
