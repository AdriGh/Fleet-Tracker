// Color del texto sobre el acento del tenant (white-label, §2.3/§2.7).

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ]
}

// Luminancia relativa WCAG.
function luminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function contrast(a: number, b: number): number {
  const hi = Math.max(a, b)
  const lo = Math.min(a, b)
  return (hi + 0.05) / (lo + 0.05)
}

const INK_L = luminance([0x18, 0x18, 0x1b])   // #18181b
const WHITE_L = 1

/**
 * 'dark' si #18181b contrasta más que el blanco sobre el acento; si no (o si
 * el hex es inválido), null. Acepta #rgb y #rrggbb.
 */
export function accentOnFor(hex: string): 'dark' | null {
  const rgb = parseHex(hex)
  if (!rgb) return null
  const l = luminance(rgb)
  return contrast(INK_L, l) > contrast(WHITE_L, l) ? 'dark' : null
}
