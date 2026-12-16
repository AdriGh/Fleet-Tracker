// El texto de un problema reportado, para el chofer. El server lo manda como
// lo lee la cola del taller: "<Categoría> - <paso>: <nota>". Si el paso ya
// nombra la categoría, la categoría sobra:
//   "Lights - Lights & reflectors: Left marker lamp out" → "Lights & reflectors: Left marker lamp out"
//   "Air Lines - Coupling & air lines: Chafed hose"      → "Coupling & air lines: Chafed hose"
// Si no, queda separada con un punto medio, como en la web:
//   "Tires - LF: bad, 2/32\" (below DOT minimum)"        → "Tires · LF: bad, 2/32\" (below DOT minimum)"
export function defectText(detail: string | null | undefined): string {
  const text = (detail ?? '').trim()
  const at = text.indexOf(' - ')
  if (at <= 0) return text
  const category = text.slice(0, at).trim()
  const body = text.slice(at + 3).trim()
  const colon = body.indexOf(': ')
  const label = colon > 0 ? body.slice(0, colon) : body
  if (label && label.toLowerCase().includes(category.toLowerCase())) return body
  return body ? `${category} · ${body}` : category
}
