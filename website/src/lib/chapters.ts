// Capítulos y transcripción del demo del Home (spec §9.2b). Puro, sin DOM ni React (chapters.test.ts).
// El formato es el contrato con el equipo de video: transcript-{lang}.v1.json = [{ start, title, text }]
// (start en segundos desde el inicio, una entrada por capítulo). Los capítulos del sitio salen de ahí,
// así cambiar el video final (mismos nombres de archivo) no toca el código.
// Uso:
//   const chapters = parseTranscript(await res.json())
//   const i = chapterAt(chapters, video.currentTime)   // -1 antes del primero
//   fmtTimestamp(4.5)                                   // '0:04'

export type Chapter = { start: number; title: string; text: string }

/** Valida y normaliza el JSON: descarta entradas inválidas (sin título, start negativo o no
 *  numérico), recorta espacios y ordena por start. Nunca tira: un JSON roto da []. */
export function parseTranscript(data: unknown): Chapter[] {
  if (!Array.isArray(data)) return []
  const out: Chapter[] = []
  for (const item of data) {
    if (!item || typeof item !== 'object') continue
    const { start, title, text } = item as Record<string, unknown>
    if (typeof start !== 'number' || !Number.isFinite(start) || start < 0) continue
    if (typeof title !== 'string' || !title.trim()) continue
    out.push({ start, title: title.trim(), text: typeof text === 'string' ? text.trim() : '' })
  }
  return out.sort((a, b) => a.start - b.start)
}

/** Índice del capítulo que contiene t (el último con start ≤ t); -1 si t es anterior al primero,
 *  si no hay capítulos o si t no es un número. Tolera 50 ms de redondeo del currentTime al saltar. */
export function chapterAt(chapters: readonly Chapter[], t: number): number {
  if (!Number.isFinite(t)) return -1
  let found = -1
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].start <= t + 0.05) found = i
    else break
  }
  return found
}

/** Segundos → 'm:ss', truncado como en un reproductor: 4.5 → '0:04', 62 → '1:02'. */
export function fmtTimestamp(sec: number): string {
  const s = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Duración ISO 8601 para <time dateTime>: 4.5 → 'PT4.5S'. */
export function isoDuration(sec: number): string {
  const s = Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) / 1000 : 0
  return `PT${s}S`
}
