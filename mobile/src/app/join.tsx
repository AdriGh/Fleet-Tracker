// Chofer: conectarse con su taller (docs/APP-MOVIL.md §3, A + B). Su cuenta
// es su teléfono, verificado con un código por SMS. Tres caminos, una sola
// pantalla:
//  - con el LINK de la invitación (`rigsmith://join?t=…`): solo el número al
//    que llegó el SMS; entra directo, lo invitó el taller;
//  - con el CÓDIGO DEL TALLER (`rigsmith://join?code=…`, el QR del taller o
//    escrito a mano) + su nombre: queda esperando que el taller lo apruebe;
//  - solo el NÚMERO: una invitación que llegó por SMS pero se abrió la app
//    desde la tienda, o volver a entrar (teléfono nuevo, sesión cerrada).
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import {
  Body, Button, Card, ErrorText, Eyebrow, Field, Screen, Title,
} from '@/components/ui'
import { ApiError, createApi } from '@/lib/api'
import { DEFAULT_API_URL, useSession } from '@/lib/session'
import { colors } from '@/lib/theme'

// Un server anterior a v2.23 no conoce estas rutas como públicas (401) o
// no las tiene (405).
const OLD_SERVER = "This server doesn't support driver sign-in yet. "
  + 'Ask your shop to update Rigsmith.'

function toE164(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  return digits ? `+${digits}` : ''
}

/** +13125550161 → (312) 555-0161 */
function pretty(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164
}

export default function Join() {
  const params = useLocalSearchParams<{ code?: string; t?: string }>()
  const { signIn } = useSession()
  const token = String(params.t ?? '')
  const [server, setServer] = useState(DEFAULT_API_URL)
  const [withCode, setWithCode] = useState(!token && !!params.code)
  const [code, setCode] = useState(String(params.code ?? ''))
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [shop, setShop] = useState<string | null>(null)
  const [step, setStep] = useState<'details' | 'verify'>('details')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const e164 = toE164(phone)
  const usingCode = !token && withCode
  const ready = e164.length >= 11
    && (!usingCode || (code.trim().length >= 4 && name.trim().length >= 2))

  const fail = (e: unknown) => setError(
    e instanceof ApiError && [401, 405].includes(e.status) ? OLD_SERVER
      : e instanceof Error ? e.message : 'Something went wrong')

  async function requestCode() {
    setBusy(true)
    setError('')
    try {
      const r = await createApi(server).requestCode({
        phone: e164,
        t: token || undefined,
        code: usingCode ? code.trim() : undefined,
        name: usingCode ? name.trim() : undefined,
      })
      setShop(r.shop)
      setOtp('')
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
      const r = await createApi(server).verifyPhone(e164, otp.trim())
      await signIn(server, r.token, r.user, r.shop)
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
        <Title>{token ? 'You’re invited' : 'Join your shop'}</Title>
        <Body muted>
          {token
            ? 'Your shop invited you to Rigsmith. Confirm the mobile number '
              + 'they texted and you’re in.'
            : 'Report problems with your truck and see when your next PM is '
              + 'due. Your shop pays for it — you just need your phone.'}
        </Body>
      </View>

      {step === 'details' ? (
        <Card>
          {!token && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([false, true] as const).map((v) => (
                <Pressable key={String(v)} onPress={() => setWithCode(v)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: withCode === v }}
                  style={{
                    flex: 1, paddingVertical: 10, borderRadius: 10,
                    borderWidth: 1.5, alignItems: 'center',
                    borderColor: withCode === v ? colors.accent : colors.borderStrong,
                  }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>
                    {v ? 'I have a shop code' : 'My shop texted me'}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          {usingCode && (
            <>
              <Field label="Shop code" value={code} onChangeText={setCode}
                autoCapitalize="characters" autoCorrect={false}
                placeholder="BRAZ-7K4QM" />
              <Field label="Your full name" value={name} onChangeText={setName}
                textContentType="name" autoCapitalize="words" />
            </>
          )}
          <Field label="Mobile phone" value={phone} onChangeText={setPhone}
            keyboardType="phone-pad" textContentType="telephoneNumber"
            placeholder="(312) 555-0142" />
          {!token && !usingCode && (
            <Body muted>
              Use the number your shop has on file. Already joined? Same
              thing: we text you a code to sign back in.
            </Body>
          )}
          {usingCode && (
            <Body muted>
              Your shop approves you before you see your truck. You’ll get a
              text when they do.
            </Body>
          )}
          <Field label="Server" value={server} onChangeText={setServer}
            autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Text me a code" onPress={requestCode} loading={busy}
            disabled={!ready} />
        </Card>
      ) : (
        <Card>
          <Body>
            {shop
              ? `We texted a 6-digit code to ${pretty(e164)} for ${shop}.`
              // Solo el número: el server no dice si existe (sin enumeración).
              : `If ${pretty(e164)} is on file with a shop, we just texted it `
                + 'a 6-digit code.'}
          </Body>
          <Field label="Code" value={otp}
            onChangeText={(v) => setOtp(v.replace(/\D/g, ''))}
            keyboardType="number-pad" textContentType="oneTimeCode"
            autoComplete="sms-otp" maxLength={6} />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Verify" onPress={verify} loading={busy}
            disabled={otp.trim().length !== 6} />
          <Button variant="ghost" title="Text me a new code"
            onPress={requestCode} disabled={busy} />
          <Button variant="ghost" title="Change number"
            onPress={() => { setError(''); setStep('details') }} />
        </Card>
      )}
      <Button variant="ghost" title="Shop staff? Sign in"
        onPress={() => router.replace('/login')} />
    </Screen>
  )
}
