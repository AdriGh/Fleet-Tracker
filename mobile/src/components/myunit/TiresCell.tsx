// Celda de llantas de My unit (spec §4.1), la misma para el chofer y para el
// personal. Arriba la etiqueta "Tires"; en el medio el diagrama (lo limita
// el alto: 200 dp) y a su derecha un resumen en texto, una línea por
// calificación, para leer qué llanta está mal sin depender del tamaño del
// dibujo (a este ancho el diagrama no lleva texto, spec §5.8); abajo, el
// pie de hoy. Privado del grupo myunit.
import { View } from 'react-native'

import { UnitDiagram } from '@/components/UnitDiagram'
import { Cell, Icon, LoadingState, Txt, type IconName } from '@/components/ui'
import { geometryFor, type TireMap, type TireState, type UnitLayout } from '@/lib/geometry'
import { makeStyles, sp, useTheme, type Palette } from '@/lib/theme'

const useStyles = makeStyles(() => ({
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  body: { flexDirection: 'row', alignItems: 'center', gap: sp[4] },
  summary: { flex: 1, gap: sp[3] },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: sp[2] },
  // El ícono de 16 centrado en la primera línea del texto meta (alto 20).
  lineIcon: { paddingTop: 2 },
  grow: { flex: 1 },
  // Mientras carga, el lugar del diagrama queda reservado: lo de abajo no
  // salta cuando llega.
  waiting: { minHeight: 200, justifyContent: 'center' },
}))

interface Line {
  key: string
  icon: IconName
  color: string
  tone: 'red' | 'warn' | 'ink2'
  text: string
}

/** Una línea por calificación con al menos una llanta, de la más urgente a
 * la menos: Bad y Fair nombran las posiciones (en el orden del recorrido);
 * Good y sin inspeccionar dicen cuántas. El ícono es la forma (x, barra,
 * check, punteado): no depende del color. */
function summaryLines(walk: readonly string[], map: TireMap, c: Palette): Line[] {
  const bad = walk.filter((p) => map[p]?.rating === 'bad')
  const fair = walk.filter((p) => map[p]?.rating === 'fair')
  const good = walk.filter((p) => map[p]?.rating === 'good').length
  const none = walk.filter((p) => !map[p]).length
  const out: Line[] = []
  if (bad.length) out.push({ key: 'bad', icon: 'x', color: c.red, tone: 'red', text: `Bad: ${bad.join(', ')}` })
  if (fair.length) {
    out.push({ key: 'fair', icon: 'minus', color: c.warn, tone: 'warn', text: `Fair: ${fair.join(', ')}` })
  }
  if (good) out.push({ key: 'good', icon: 'check', color: c.ok, tone: 'ink2', text: `Good: ${good}` })
  if (none) {
    out.push({ key: 'none', icon: 'circleDashed', color: c.ink2, tone: 'ink2', text: `Not inspected: ${none}` })
  }
  return out
}

export function TiresCell({ layout, tires, checked, loading = '' }: {
  /** Sin layout todavía: la celda muestra `loading` en lugar del diagrama. */
  layout: UnitLayout | null | undefined
  tires?: Record<string, TireState>
  /** Formato de la fecha de la última calificación (cada pantalla, el suyo). */
  checked: (iso: string) => string
  loading?: string
}) {
  const t = useTheme()
  const st = useStyles()
  const head = (
    <View style={st.head}>
      <Icon name="walkaround" size={18} color={t.c.ink2} />
      <Txt v="label">Tires</Txt>
    </View>
  )
  if (!layout) {
    return (
      <Cell>
        {head}
        <View style={st.waiting}>
          <LoadingState label={loading} shape="inline" />
        </View>
      </Cell>
    )
  }

  // La última calificación de cada llanta, en el orden del recorrido.
  const map: TireMap = {}
  let last = ''
  for (const p of layout.walk) {
    const s = tires?.[p]
    if (!s) continue
    map[p] = s
    if (s.at && s.at > last) last = s.at
  }
  const g = geometryFor(layout)
  const width = Math.min(160, Math.round((200 * g.width) / g.height))

  return (
    <Cell>
      {head}
      <View style={st.body}>
        <View style={{ width }}>
          <UnitDiagram layout={layout} tires={map} width={width} legend={false} />
        </View>
        <View style={st.summary}>
          {summaryLines(layout.walk, map, t.c).map((l) => (
            <View key={l.key} style={st.line}>
              <View style={st.lineIcon}>
                <Icon name={l.icon} size={16} color={l.color} />
              </View>
              <Txt v="meta" tone={l.tone} style={st.grow}>{l.text}</Txt>
            </View>
          ))}
        </View>
      </View>
      {/* La calificación es la de la última inspección: si el taller ya
          arregló una llanta, sigue así hasta la próxima. */}
      <Txt v="meta">
        {`${layout.label} · ${last ? `ratings as of the last inspection, ${checked(last)}` : 'no tire inspection yet'}`}
      </Txt>
    </Cell>
  )
}
