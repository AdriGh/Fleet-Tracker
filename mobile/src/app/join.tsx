// Chofer: unirse al taller con el código (o el link) de invitación y su
// teléfono, verificado por SMS. Es la propuesta recomendada en
// docs/APP-MOVIL.md §3 (A + B). El BACKEND TODAVÍA NO EXISTE: si el server no
// tiene /api/driver/join, la pantalla lo dice en vez de fallar a ciegas.
//
// Llega con el link de la invitación (`rigsmith://join?code=…` o el link
// universal cuando haya dominio) o a mano desde el login.
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import {
  Body, Button, Card, ErrorText, Eyebrow, Field, Screen, Title,
} from '@/components/ui'
import { ApiError, createApi } from '@/lib/api'
import { DEFAULT_API_URL, useSession } from '@/lib/session'

const PENDING = "Driver invitations aren't turned on for this server yet. "
  + 'Ask your shop to invite you once they are.'

function toE164(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  return digits ? `+${digits}` : ''
}

export default function Join() {
  const params = useLocalSearchParams<{ code?: string; t?: string }>()
  const { signIn } = useSession()
  const [server, setServer] = useState(DEFAULT_API_URL)
  const [code, setCode] = useState(String(params.code ?? params.t ?? ''))
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [step, setStep] = useState<'details' | 'verify'>('details')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Un server sin las rutas de invitación responde 401 (el middleware no las
  // conoce como públicas) o 404/405: en todos los casos, "todavía no".
  const fail = (e: unknown) => setError(
    e instanceof ApiError && [401, 404, 405].includes(e.status) ? PENDING
      : e instanceof Error ? e.message : 'Something went wrong')

  async function requestCode() {
    setBusy(true)
    setError('')
    try {
      await createApi(server).joinShop(code.trim(), toE164(phone), name.trim())
      setStep('verify')
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  async function verify() {
    setBusy(true)
    setError('')
    try {
      const r = await createApi(server).verifyPhone(toE164(phone), otp.trim())
      await signIn(server, r.token, r.user)
      router.replace('/')
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View style={{ gap: 6, marginTop: 24 }}>
        <Eyebrow>Drivers</Eyebrow>
        <Title>Join your shop</Title>
        <Body muted>
          Report problems with your unit and see your upcoming PM. Your shop
          sends you a code or a link.
        </Body>
      </View>
      {step === 'details' ? (
        <Card>
          <Field label="Invitation code" value={code} onChangeText={setCode}
            autoCapitalize="characters" placeholder="BRZS-4821" />
          <Field label="Your name" value={name} onChangeText={setName}
            textContentType="name" />
          <Field label="Mobile phone" value={phone} onChangeText={setPhone}
            keyboardType="phone-pad" textContentType="telephoneNumber"
            placeholder="(555) 010-0199" />
          <Field label="Server" value={server} onChangeText={setServer}
            autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Text me a code" onPress={requestCode} loading={busy}
            disabled={!code.trim() || !name.trim() || toE164(phone).length < 11} />
        </Card>
      ) : (
        <Card>
          <Body>We texted a 6-digit code to {toE164(phone)}.</Body>
          <Field label="Code" value={otp} onChangeText={setOtp}
            keyboardType="number-pad" textContentType="oneTimeCode" maxLength={6} />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Verify and join" onPress={verify} loading={busy}
            disabled={otp.trim().length !== 6} />
          <Button variant="ghost" title="Change phone" onPress={() => setStep('details')} />
        </Card>
      )}
      <Button variant="ghost" title="Back to sign in" onPress={() => router.replace('/login')} />
    </Screen>
  )
}
