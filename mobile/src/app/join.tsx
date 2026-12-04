// Chofer: entrar a la app (docs/APP-MOVIL.md §3). Su cuenta es su número;
// la abre con un CÓDIGO que le manda su taller:
//  - código de invitación (`rigsmith://join?invite=…`, o escrito a mano):
//    entra directo, lo invitó el taller (sirve también en un teléfono nuevo);
//  - código del taller (`rigsmith://join?code=…`, el QR del taller): pide
//    además su nombre y queda esperando que el taller lo apruebe.
// Con SMS en el server, el número se confirma con un código de 6 dígitos, y
// también se puede entrar solo con el número.
import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { View } from 'react-native'

import {
  Body, Button, Card, ErrorText, Eyebrow, Field, Screen, Title,
} from '@/components/ui'
import {
  ApiError, createApi, driverUser, isSession, type DriverSession,
} from '@/lib/api'
import { DEFAULT_API_URL, useSession } from '@/lib/session'

// Un server anterior no conoce estas rutas como públicas (401) o no las
// tiene (404/405).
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

type Step = 'code' | 'number' | 'verify'

export default function Join() {
  const params = useLocalSearchParams<{ code?: string; invite?: string }>()
  const { ready, session, isDriver, signIn, notice } = useSession()
  const [server, setServer] = useState(DEFAULT_API_URL)
  const [sms, setSms] = useState(false)
  const [step, setStep] = useState<Step>('code')
  const [code, setCode] = useState(String(params.invite ?? params.code ?? ''))
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [askName, setAskName] = useState(false)
  const [otp, setOtp] = useState('')
  const [sentTo, setSentTo] = useState('')   // a qué taller (o vacío)
  const [viaCode, setViaCode] = useState(true)
  const [busy, setBusy] = useState(false)
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState('')

  // ¿El server tiene SMS? Define si se puede entrar solo con el número.
  useEffect(() => {
    let alive = true
    createApi(server).driverConfig()
      .then((c) => { if (alive) setSms(c.sms) })
      .catch(() => { if (alive) setSms(false) })
    return () => { alive = false }
  }, [server])

  const e164 = toE164(phone)
  const phoneOk = e164.length >= 11

  function fail(e: unknown) {
    if (e instanceof ApiError) {
      if ([401, 404, 405].includes(e.status) && !e.code) {
        setError(OLD_SERVER)
        return
      }
      if (e.code === 'name_required') {
        setAskName(true)
        setError('')
        return
      }
      setError(e.message)
      return
    }
    setError(e instanceof Error ? e.message : 'Something went wrong')
  }

  async function finish(s: DriverSession) {
    setJoining(true)
    const dropped = s.dropped ?? []
    await signIn(server, s.token, driverUser(s.account), s.shop_id,
      dropped.length
        ? `To see ${dropped.join(' and ')} on this phone again, ask them `
          + 'for a code and tap Add a shop.'
        : '')
    router.replace('/')
  }

  async function submitCode() {
    setBusy(true)
    setError('')
    try {
      const r = await createApi(server).joinWithCode(code.trim(), e164,
        name.trim())
      if (isSession(r)) {
        await finish(r)
      } else {
        setSentTo(r.shop)
        setViaCode(true)
        setOtp('')
        setStep('verify')
      }
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  async function submitNumber() {
    setBusy(true)
    setError('')
    try {
      await createApi(server).requestSignIn(e164)
      setSentTo('')
      setViaCode(false)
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
      await finish(await createApi(server).verifyPhone(e164, otp.trim()))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const fromLink = !!(params.invite || params.code)

  // Un chofer que ya entró y abre el link de OTRO taller: lo suma a su
  // cuenta (sin volver a entrar). `joining`: no confundir con la sesión que
  // esta misma pantalla acaba de abrir.
  if (ready && session && isDriver && !joining) {
    const link = String(params.invite ?? params.code ?? '')
    return link
      ? <Redirect href={{ pathname: '/add-shop', params: { code: link } }} />
      : <Redirect href="/" />
  }

  return (
    <Screen>
      <View style={{ gap: 6, marginTop: 24 }}>
        <Eyebrow>Drivers</Eyebrow>
        <Title>{step === 'number' ? 'Sign in with your number'
          : fromLink ? 'You’re invited' : 'Join your shop'}</Title>
        <Body muted>
          Report problems with your truck and see when your next PM is due.
          Your shop pays for it — you just need your phone.
        </Body>
      </View>
      {notice ? <ErrorText>{notice}</ErrorText> : null}

      {step === 'code' && (
        <Card>
          <Field label="Code from your shop" value={code}
            onChangeText={(v) => { setCode(v); setAskName(false) }}
            autoCapitalize="characters" autoCorrect={false}
            placeholder="K7QM-4XPA" />
          <Field label="Your mobile number" value={phone} onChangeText={setPhone}
            keyboardType="phone-pad" textContentType="telephoneNumber"
            placeholder="(312) 555-0142" />
          {askName && (
            <>
              <Body muted>
                That’s your shop’s code. Add your name so they know who you
                are: they approve you before you see your truck.
              </Body>
              <Field label="Your full name" value={name} onChangeText={setName}
                textContentType="name" autoCapitalize="words" />
            </>
          )}
          <Field label="Server" value={server} onChangeText={setServer}
            autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Continue" onPress={submitCode} loading={busy}
            disabled={code.trim().length < 4 || !phoneOk
              || (askName && name.trim().length < 2)} />
        </Card>
      )}

      {step === 'number' && (
        <Card>
          <Field label="Your mobile number" value={phone} onChangeText={setPhone}
            keyboardType="phone-pad" textContentType="telephoneNumber"
            placeholder="(312) 555-0142" />
          <Body muted>
            We text you a code to sign in. No text? Ask your shop for a new
            code instead.
          </Body>
          <Field label="Server" value={server} onChangeText={setServer}
            autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Text me a code" onPress={submitNumber} loading={busy}
            disabled={!phoneOk} />
        </Card>
      )}

      {step === 'verify' && (
        <Card>
          <Body>
            {sentTo
              ? `We texted a 6-digit code to ${pretty(e164)} to confirm it’s `
                + `your number (${sentTo}).`
              // Solo el número: el server no dice si existe (sin enumeración).
              : `If ${pretty(e164)} has a Rigsmith driver account, we just `
                + 'texted it a 6-digit code.'}
          </Body>
          <Field label="Code" value={otp}
            onChangeText={(v) => setOtp(v.replace(/\D/g, ''))}
            keyboardType="number-pad" textContentType="oneTimeCode"
            autoComplete="sms-otp" maxLength={6} />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Verify" onPress={verify} loading={busy}
            disabled={otp.trim().length !== 6} />
          <Button variant="ghost" title="Text me a new code"
            onPress={viaCode ? submitCode : submitNumber} disabled={busy} />
          <Button variant="ghost" title="Change number"
            onPress={() => { setError(''); setStep(viaCode ? 'code' : 'number') }} />
        </Card>
      )}

      {sms && step === 'code' && (
        <Button variant="ghost" title="Already joined? Sign in with your number"
          onPress={() => { setError(''); setStep('number') }} />
      )}
      {step === 'number' && (
        <Button variant="ghost" title="I have a code from my shop"
          onPress={() => { setError(''); setStep('code') }} />
      )}
      <Button variant="ghost" title="Shop staff? Sign in"
        onPress={() => router.replace('/login')} />
    </Screen>
  )
}
