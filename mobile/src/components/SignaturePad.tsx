// Firma con el dedo (paso 'sign' del walkaround). Los trazos son paths SVG
// y al pasar de paso se captura la vista como PNG (react-native-view-shot)
// para subirla como foto del paso — igual que el canvas de la web.
//
// El papel es blanco con trazo oscuro en los dos temas (spec §5.6): es lo que
// se captura y va al reporte. La línea guía con la X va superpuesta, fuera
// de la vista que se captura, así que no sale en la imagen.
import { useMemo, useRef, useState, type RefObject } from 'react'
import {
  PanResponder, Platform, StyleSheet, View, type HostInstance,
} from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { captureRef } from 'react-native-view-shot'

import { Icon } from '@/components/ui'
import type { UploadFile } from '@/lib/api'
import { lines, makeStyles, palettes, radii, sp, useTheme } from '@/lib/theme'

// RN 0.88: el ref de una View es el elemento nativo (HostInstance), no el
// componente View.
export type PadRef = RefObject<HostInstance | null>

// Sobre el papel (siempre claro) van los tokens claros: la X de la guía en el
// ink2 claro se ve igual en los dos temas.
const PAPER_MARK = palettes.light.ink2

const useStyles = makeStyles((t) => ({
  // aspectRatio 2/1 con un mínimo de 180: hoy era 8/3 (unos 134 dp), poco
  // para un dedo con guante.
  frame: {
    width: '100%', aspectRatio: 2, minHeight: 180, borderRadius: radii.well,
    overflow: 'hidden', backgroundColor: t.c.sigPaper,
    // En claro, borde de control; en oscuro, el papel blanco ya se separa solo.
    ...(t.dark ? null : { borderWidth: lines.ctl, borderColor: t.c.lineCtl }),
  },
  pad: { ...StyleSheet.absoluteFill, backgroundColor: t.c.sigPaper },
  // Guía decorativa: una línea al 72 % del alto con 24 a los lados y la X
  // al principio, encima de la línea.
  baseline: {
    position: 'absolute', left: sp[5], right: sp[5], top: '72%', height: lines.ctl,
    backgroundColor: t.c.sigBaseline, pointerEvents: 'none',
  },
  mark: { position: 'absolute', left: sp[5], top: '72%', marginTop: -22, pointerEvents: 'none' },
}))

export function SignaturePad({ padRef, strokes, onStrokes }: {
  padRef: PadRef
  strokes: string[]
  onStrokes: (s: string[]) => void
}) {
  const t = useTheme()
  const st = useStyles()
  const [live, setLive] = useState('')
  const current = useRef('')
  // Los callbacks del responder leen el último valor por ref: el responder
  // se crea una sola vez.
  const strokesRef = useRef(strokes)
  strokesRef.current = strokes

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      const { locationX: x, locationY: y } = e.nativeEvent
      current.current = `M${x.toFixed(1)} ${y.toFixed(1)}`
      setLive(current.current)
    },
    onPanResponderMove: (e) => {
      const { locationX: x, locationY: y } = e.nativeEvent
      current.current += ` L${x.toFixed(1)} ${y.toFixed(1)}`
      setLive(current.current)
    },
    onPanResponderRelease: () => {
      if (current.current) onStrokes([...strokesRef.current, current.current])
      current.current = ''
      setLive('')
    },
  }), [onStrokes])

  return (
    <View style={st.frame}>
      <View ref={padRef} collapsable={false} style={st.pad} {...responder.panHandlers}
        accessibilityLabel="Signature pad, sign with your finger">
        <Svg width="100%" height="100%">
          {[...strokes, live].filter(Boolean).map((d, i) => (
            <Path key={i} d={d} stroke={t.c.sigInk} strokeWidth={3} fill="none"
              strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </Svg>
      </View>
      <View style={st.baseline} aria-hidden />
      <View style={st.mark} aria-hidden>
        <Icon name="x" size={16} color={PAPER_MARK} />
      </View>
    </View>
  )
}

/** La firma como PNG listo para subir al paso. */
export async function captureSignature(padRef: PadRef): Promise<UploadFile> {
  if (Platform.OS === 'web') {
    // En web view-shot no escribe archivos: se pide un data URI y se
    // convierte a Blob para el FormData.
    const uri = await captureRef(padRef, { format: 'png', result: 'data-uri' })
    const file = await (await fetch(uri)).blob()
    return { uri, name: 'signature.png', type: 'image/png', file }
  }
  const uri = await captureRef(padRef, {
    format: 'png', quality: 1, result: 'tmpfile',
  })
  return { uri, name: 'signature.png', type: 'image/png' }
}
