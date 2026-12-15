// Login del personal del taller: el mismo usuario y contraseña de la web.
// El servidor es editable (taller local vs. el VPS de Rigsmith). Los
// choferes no tienen contraseña: entran con su teléfono (pantalla Join).
//
// Estilo fusión (spec §6.1): la marca arriba, el formulario en una celda y
// "Sign in" de tinta justo después de los campos, dentro del scroll, para que
// siga a la vista con el teclado abierto. El único rojo es el aviso de un
// error que bloquea la entrada.
import { Redirect, router } from 'expo-router'
import { useState } from 'react'

import {
  Button, Cell, Field, Logo, Notice, Screen, ScreenHeader, Txt,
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
    <Screen inTabs={false} gap={24}>
      <Logo />
      <ScreenHeader title="Sign in"
        sub="Shop staff: use your Rigsmith username and password." />
      {/* Por qué se cerró la sesión: informa, no bloquea (se entra acá mismo). */}
      {notice ? <Notice>{notice}</Notice> : null}
      <Cell gap={16}>
        <Field label="Server" value={server} onChangeText={setServer}
          keyboardType="url" autoCapitalize="none" autoCorrect={false}
          textContentType="URL" />
        <Field label="Username" value={username} onChangeText={setUsername}
          autoCapitalize="none" autoCorrect={false} autoComplete="username"
          textContentType="username" />
        <Field label="Password" value={password} onChangeText={setPassword}
          secureTextEntry autoComplete="current-password" textContentType="password"
          onSubmitEditing={submit} />
        {error ? <Notice tone="urgent">{error}</Notice> : null}
        <Button title="Sign in" onPress={submit} loading={busy}
          disabled={!username.trim() || !password} />
      </Cell>
      <Cell>
        <Txt>Driver? No password: join with the code your shop sent you.</Txt>
        <Button kind="outline" size="md" title="Driver sign-in"
          onPress={() => router.push('/join')} />
      </Cell>
    </Screen>
  )
}
