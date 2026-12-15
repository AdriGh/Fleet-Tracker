import type { SetupStatus } from '../../api'
import { fmtInt } from '../../cockpit/format'
import { Btn } from '../../components/cockpit'

/**
 * Tira de setup (§4.3): solo mientras falta setup. Sin barra de progreso
 * (sería un medidor): el conteo en palabras y el próximo paso. Va debajo del
 * bento, en una línea de 48 px y con el botón de contorno: el bento queda
 * arriba y la fila 2 entra en la primera pantalla a 1024.
 */
export function SetupStrip({ setup, onNavigate, onGuides }: {
  setup?: SetupStatus
  onNavigate: (section: string) => void
  onGuides: () => void
}) {
  if (!setup || setup.total <= 0 || setup.done >= setup.total) return null
  const next = setup.steps.find((s) => !s.done)
  return (
    <section className="fx-tile dsh-setup" aria-labelledby="dsh-setup-title">
      <div className="dsh-setup-id">
        <h2 className="dsh-setup-t" id="dsh-setup-title">Get set up</h2>
        <p className="dsh-setup-count">{fmtInt(setup.done)} of {fmtInt(setup.total)} done</p>
      </div>
      <div className="dsh-setup-actions">
        {next && (
          <Btn size="sm" className="dsh-setup-next" onClick={() => onNavigate(next.section)}>
            Next: {next.label}
          </Btn>
        )}
        <button type="button" className="fx-link-quiet" onClick={onGuides}>All guides</button>
      </div>
    </section>
  )
}
