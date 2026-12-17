// Un paso de la categoría Tires que no es el mapa de llantas, marcado OK en
// una inspección cuyo mapa tiene llantas en Bad, no se lee como un OK limpio:
// la revisión antes de firmar y el detalle del DVIR lo muestran como defecto
// y nombran las llantas, sin dejar de decir lo que respondió el chofer:
//   "Bad tires: 2LO, 2LI · marked OK"
//   "Bad tires: LF, 2LO, 2LI, 3LO +2 more · marked OK"
// Es solo cómo se lee: no cambia lo guardado ni suma defectos (sigue habiendo
// uno por llanta en Bad). La web tiene la misma regla en
// frontend/src/views/dvir/steps.ts.

/** Cuántas posiciones se nombran; el resto va en "+N more". */
const BAD_TIRES_NAMED = 4

/** Lo que se muestra en lugar de "OK", o '' si el paso se lee como siempre.
 * `bad` son las posiciones en Bad, en el orden del recorrido. Con un servidor
 * anterior, que no manda la categoría del paso, no aplica. */
export function okOverBadTires(
  step: { type: string; category?: string }, verdict: string | null, bad: readonly string[],
): string {
  if (step.type === 'tires' || step.category !== 'Tires') return ''
  if (verdict !== 'ok' || !bad.length) return ''
  const named = bad.slice(0, BAD_TIRES_NAMED).join(', ')
  const more = bad.length > BAD_TIRES_NAMED ? ` +${bad.length - BAD_TIRES_NAMED} more` : ''
  return `Bad tires: ${named}${more} · marked OK`
}
