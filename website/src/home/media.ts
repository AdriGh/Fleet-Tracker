// Medios del Home: única fuente de rutas y tiempos (spec §9.1.1, §9.2b, §16.1).
// - Todo vive en public/media/ con la versión en el nombre (.v1): nginx lo sirve como inmutable
//   (location /media/). Nada pasa por /assets/: el SW cachea /assets/ con cache-first y la
//   respuesta 206 de un pedido por rangos (así pide video el navegador) no se puede guardar.
// - Contenido nuevo = nombre nuevo (.v2): nunca se pisa un archivo publicado con otro contenido.
//   nginx sirve /media/ como inmutable (1 año): un archivo pisado seguiría viejo en los cachés de
//   navegadores y proxies. Al cambiar un medio, el nombre nuevo va aquí (y, si es el video del
//   hero, también en desktop/scripts/smoke.mjs, que lo pide para verificar el 206).
// - El código solo depende de los nombres y del formato: transcript = [{ start, title, text }]
//   (lib/chapters.ts) y chapters = WebVTT. La fuente de los videos está en website/video-src/.
// - hero-loop-poster.v1.jpg es el respaldo JPEG que genera el encode: el código no lo usa (el
//   `poster` del hero es el WebP) y no entra al paquete de escritorio (desktop/scripts/copy-site.mjs).
import type { Lang } from '../components/i18n'

/** Tipo de las fuentes WebM (VP9, el formato acordado): el navegador que no decodifica VP9 la salta
 *  sin pedirla y va al MP4 (H.264). El MP4 va sin `codecs`: el perfil exacto puede cambiar. */
export const WEBM_TYPE = 'video/webm; codecs="vp9"'

/** Fondo del hero (HeroBackdrop): clip de 10 s a 24 fps, 1280×720, sin audio. El primer y el último
 *  cuadro son casi iguales: entre vueltas no salta y al terminar queda quieto en el último. */
export const HERO_VIDEO = {
  webm: '/media/hero-loop.v1.webm',
  webmType: WEBM_TYPE,
  mp4: '/media/hero-loop.v1.mp4',
  /** Primer cuadro (= el último). Solo se asigna al activar el video. Hoy no llega a verse (la capa
   *  entra en `loadeddata`, con el cuadro ya listo): es el requisito, con un pedido de ~33 KB. */
  poster: '/media/hero-loop-poster.v1.webp',
  /** Vueltas finitas (WCAG 2.2.2, spec §6.3): después queda quieto en el último cuadro. */
  plays: 3,
  /** Entrada: fade de opacidad (spec §6.3: solo transform/opacity). */
  fadeMs: 600,
} as const

/** Demo del Home (DemoReel): ~1 min, sin audio, un archivo por idioma. */
export const DEMO_VIDEO = {
  /** Duración del armado final (storyboard §2): 56.5 s. Solo informativo (la UI dice "1 min"). */
  durationSec: 56.5,
  /** Capítulos del armado final (storyboard §6): la lista reserva este alto mientras llega el JSON. */
  chapters: 6,
  /** Póster 16:9 (WebP con respaldo JPEG). */
  posterWidth: 1280,
  posterHeight: 720,
} as const

/** Corta la descarga de un <video> que React ya sacó del DOM: sin esto el navegador la sigue hasta
 *  el GC (con el demo, varios MB en segundo plano). Llamarlo en la limpieza de un efecto con
 *  el elemento capturado en el cuerpo del efecto (en la limpieza el ref ya vale null). Si el
 *  elemento sigue conectado no hace nada: el desmontaje simulado de StrictMode (dev) no lo toca. */
export function releaseVideo(v: HTMLVideoElement): void {
  if (v.isConnected) return
  v.pause()
  for (const s of v.querySelectorAll('source')) s.removeAttribute('src')
  v.removeAttribute('src')
  v.load()
}

export type DemoMedia = {
  webm: string
  mp4: string
  posterWebp: string
  posterJpg: string
  /** WebVTT de capítulos (<track kind="chapters">). */
  chapters: string
  /** JSON [{ start, title, text }]: lista de capítulos y texto alternativo (WCAG 1.2.1). */
  transcript: string
}

export function demoMedia(lang: Lang): DemoMedia {
  return {
    webm: `/media/demo-${lang}.v1.webm`,
    mp4: `/media/demo-${lang}.v1.mp4`,
    posterWebp: `/media/poster-${lang}.v1.webp`,
    posterJpg: `/media/poster-${lang}.v1.jpg`,
    chapters: `/media/chapters-${lang}.v1.vtt`,
    transcript: `/media/transcript-${lang}.v1.json`,
  }
}
