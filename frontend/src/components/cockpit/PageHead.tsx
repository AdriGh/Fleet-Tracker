import type { ReactNode } from 'react'

type PageHeadProps = {
  title: string
  /** Subtítulo de 14 px bajo el h1 (frescura, conteos). */
  sub?: ReactNode
  /** Algo junto al h1, p. ej. el chip de fuente de Cold Chain. */
  titleAside?: ReactNode
  actions?: ReactNode
  /** @deprecated No se pinta. Se borra en la fase C. */
  eyebrow?: string
  /** @deprecated Se pinta como `sub` si no hay `sub`. Se borra en la fase C. */
  readout?: ReactNode
}

/** Cabecera de pantalla: h1 de 56 px, subtítulo y acciones alineadas abajo. */
export function PageHead({ title, sub, titleAside, actions, readout }: PageHeadProps) {
  const subtitle = sub ?? readout
  return (
    <header className="fx-head">
      <div className="fx-head-id">
        {titleAside != null ? (
          <div className="fx-head-title">
            <h1 className="fx-h1">{title}</h1>
            {titleAside}
          </div>
        ) : (
          <h1 className="fx-h1">{title}</h1>
        )}
        {subtitle != null && <div className="fx-sub">{subtitle}</div>}
      </div>
      {actions != null && <div className="fx-head-actions">{actions}</div>}
    </header>
  )
}
