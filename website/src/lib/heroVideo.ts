// ¿Se puede reproducir el video de fondo del hero? (spec §9.1.1). Función pura: home/HeroBackdrop.tsx
// lee el entorno (useReducedEffects, navigator.connection, matchMedia, document.visibilityState) y
// decide con esto. Sin DOM ni React: se prueba con node --test (heroVideo.test.ts).
// Uso:
//   const blocker = heroVideoBlocker(env)                      // null = se puede; si no, el primer motivo
//   heroVideoBlocker(env, { requested: true })                 // el clip ya se pidió en esta vista
//   if (canPlayHeroVideo(env)) montar()
// El video es decorativo: ante la duda (o con cualquier pedido de ahorro), no se monta.

/** Debajo de este ancho (px CSS) el hero apila los CTAs y el video no se monta. */
export const HERO_VIDEO_MIN_WIDTH = 768

export type HeroVideoEnv = {
  /** prefers-reduced-motion del SO o el toggle "Effects: Reduced" del footer (useReducedEffects()). */
  reducedEffects: boolean
  /** navigator.connection.saveData o prefers-reduced-data: reduce. */
  saveData: boolean
  /** navigator.connection.effectiveType ('slow-2g' | '2g' | '3g' | '4g'). undefined (o '') = el
   *  navegador no lo expone (Safari, Firefox): no se sabe si es lenta, así que no bloquea. */
  effectiveType?: string
  /** Ancho del viewport en px CSS (innerWidth). */
  viewportWidth: number
  /** document.visibilityState === 'hidden'. */
  hidden: boolean
}

export type HeroVideoOptions = {
  /** El clip ya se pidió en esta vista (el video llegó a activarse). Desde ahí Save-Data y la
   *  conexión dejan de contar: desmontarlo no ahorra nada (ya está pedido) y un effectiveType que
   *  oscila 4g ↔ 3g lo haría aparecer y desaparecer. Siguen contando efectos reducidos, ancho y
   *  pestaña. */
  requested?: boolean
}

/** Motivos, en orden de precedencia (se informa el primero que aplica). */
export type HeroVideoBlocker = 'reduced-effects' | 'save-data' | 'slow-connection' | 'narrow' | 'hidden'

export function heroVideoBlocker(env: HeroVideoEnv, opts: HeroVideoOptions = {}): HeroVideoBlocker | null {
  if (env.reducedEffects) return 'reduced-effects'
  if (!opts.requested) {
    if (env.saveData) return 'save-data'
    if (env.effectiveType && env.effectiveType !== '4g') return 'slow-connection'
  }
  // `!(… >= …)` y no `<`: un ancho NaN (entorno raro) también bloquea.
  if (!(env.viewportWidth >= HERO_VIDEO_MIN_WIDTH)) return 'narrow'
  if (env.hidden) return 'hidden'
  return null
}

export function canPlayHeroVideo(env: HeroVideoEnv, opts: HeroVideoOptions = {}): boolean {
  return heroVideoBlocker(env, opts) === null
}
