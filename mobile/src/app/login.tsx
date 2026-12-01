// Login del personal del taller: el mismo usuario y contraseña de la web.
// El servidor es editable (taller local vs. el VPS de Rigsmith). Los
// choferes no tienen contraseña: entran con su teléfono (pantalla Join).
import { Redirect, router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import {
  Body, Button, Card, ErrorText, Eyebrow, Field, Screen, Title,
} from '@/components/ui'
import { createApi } from '@/lib/api'
import { DEFAULT_API_URL, useSession } from '@/lib/session'

export default function Login() {
  const { ready, session, signIn, notice } = useSession()
  const [server, setServer] = useState(DEFAULT_API_URL)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (ready && session) return <Redirect href="/" />

  async function submit() {
    setBusy(true)
    setError('')
    try {
      const r = await createApi(server).login(username.trim(), password)
      await signIn(server, r.token, r.user)
      router.replace('/')
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't sign in")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View style={{ gap: 6, marginTop: 24 }}>
        <Eyebrow>Rigsmith</Eyebrow>
        <Title>Sign in</Title>
        <Body muted>Shop staff: use your Rigsmith username and password.</Body>
      </View>
      {notice ? <ErrorText>{notice}</ErrorText> : null}
      <Card>
        <Field label="Server" value={server} onChangeText={setServer}
          autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Field label="Username" value={username} onChangeText={setUsername}
          autoCapitalize="none" autoCorrect={false} textContentType="username" />
        <Field label="Password" value={password} onChangeText={setPassword}
          secureTextEntry textContentType="password" onSubmitEditing={submit} />
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Button title="Sign in" onPress={submit} loading={busy}
          disabled={!username.trim() || !password} />
      </Card>
      <Card>
        <Body>
          Driver? No password: sign in with your phone number, the link
          your shop texted you or the shop code.
        </Body>
        <Button variant="ghost" title="Driver sign-in" onPress={() => router.push('/join')} />
      </Card>
    </Screen>
  )
}
