// Campo para códigos: el de invitación o del taller (Join, Add a shop) y el
// de 6 dígitos por SMS. Es un Field con el texto en mono 20/600, espaciado
// y números tabulares (spec §6.2): cada carácter se lee por separado, al sol
// y con guantes, y "0"/"O" o "1"/"I" no se confunden tanto.
import type { ComponentProps } from 'react'

import { Field } from '@/components/ui'
import { fonts, makeStyles } from '@/lib/theme'

const useStyles = makeStyles(() => ({
  code: {
    fontFamily: fonts.mono, fontSize: 20, fontWeight: '600', letterSpacing: 1.5,
    fontVariant: ['tabular-nums'],
  },
}))

/** Field para códigos. Por defecto en mayúsculas y sin autocorrección; el
 * resto de las props pasa tal cual al Field. */
export function CodeField({ style, ...props }: ComponentProps<typeof Field>) {
  const st = useStyles()
  return (
    <Field autoCapitalize="characters" autoCorrect={false} {...props}
      style={[st.code, style]} />
  )
}
