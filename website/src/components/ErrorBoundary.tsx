// Límite de error de la ruta (QA PF-01). Un chunk lazy que no carga (pestaña abierta
// durante un deploy: el hash viejo ya no existe; navegación offline) o cualquier error de
// render de una página muestra un panel dentro de <main>; Nav, LangHint y Footer siguen
// montados (sin este límite, React desmontaba todo #root: página en blanco).
// - Se limpia SOLO al cambiar de pathname (prop resetKey), sin `key`: el cambio EN↔ES no
//   remonta el árbol del Home y la navegación lazy sigue usando la transición del router.
// - "Recargar" es un <button> con location.reload(): un <a> a la URL actual con hash sería
//   una navegación de fragmento, no una recarga.
// - La recarga automática de una sola vez para el chunk viejo vive en main.tsx
//   ('vite:preloadError'); si no aplica (offline, storage bloqueado, < 30 s), queda este panel.
// Uso (solo App): <RouteBoundary><Suspense …><Routes>…</Routes></Suspense></RouteBoundary>
import { Component, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useCopy } from './i18n'
import { btnGhost, shell } from '../ui'

const EN = {
  title: 'This page didn’t load.',
  reload: 'Reload',
}
const ES: typeof EN = {
  title: 'Esta página no cargó.',
  reload: 'Recargar',
}

function RouteError() {
  const t = useCopy({ en: EN, es: ES })
  return (
    <div className={`${shell} flex min-h-[60vh] flex-col items-start justify-center py-16`}>
      {/* role=alert en un contenedor (no en el h1): se anuncia al aparecer y el h1 sigue siendo título. */}
      <div role="alert">
        <h1 className="max-w-[18ch] font-display text-[clamp(2.25rem,1.4rem+2.6vw,3.5rem)] font-bold leading-none tracking-[-0.035em] text-ink">
          {t.title}
        </h1>
      </div>
      <button type="button" onClick={() => window.location.reload()} className={`${btnGhost} mt-8`}>
        {t.reload}
      </button>
    </div>
  )
}

type Props = { resetKey: string; children: ReactNode }
type State = { failed: boolean }

class Boundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidUpdate(prev: Props, prevState: State) {
    // Solo un error que YA estaba en pantalla se limpia al navegar a otro pathname. El commit
    // que captura el error de la navegación misma (prevState sin error) no lo limpia: si no,
    // la página rota se volvería a renderizar (y a tirar) una vez más.
    if (this.state.failed && prevState.failed && prev.resetKey !== this.props.resetKey) {
      this.setState({ failed: false })
    }
  }

  render() {
    return this.state.failed ? <RouteError /> : this.props.children
  }
}

/** Límite de error para las rutas: se reinicia al cambiar de página (pathname). */
export function RouteBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <Boundary resetKey={pathname}>{children}</Boundary>
}

export default RouteBoundary
