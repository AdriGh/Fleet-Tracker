// Bento de My unit (spec §4.1): dos métricas lado a lado, cada una en su
// celda y las dos del mismo alto. Pasan a una columna (métricas grandes) con
// un teléfono angosto (< 360 dp) o con la letra del sistema grande (> 1,3),
// para que nada se corte; una sola métrica también va a todo el ancho.
// Privado del grupo myunit.
import { useWindowDimensions, View } from 'react-native'

import { Cell, Metric } from '@/components/ui'
import { makeStyles, sp } from '@/lib/theme'

export type BentoItem = Omit<Parameters<typeof Metric>[0], 'size'>

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'stretch', gap: sp[3] },
  col: { flexDirection: 'column' },
  half: { flex: 1 },
}))

export function Bento({ items }: { items: BentoItem[] }) {
  const st = useStyles()
  const { width, fontScale } = useWindowDimensions()
  const stack = items.length < 2 || width < 360 || fontScale > 1.3
  return (
    <View style={[st.row, stack ? st.col : null]}>
      {items.map((m) => (
        <Cell key={m.label} style={stack ? null : st.half}>
          <Metric {...m} size={stack ? 'lg' : 'md'} />
        </Cell>
      ))}
    </View>
  )
}
