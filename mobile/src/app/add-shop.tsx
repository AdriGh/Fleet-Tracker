// Chofer con sesión: sumar otro taller a su cuenta (v2.23 — una cuenta,
// varios talleres). Con el código de invitación de ese taller entra directo;
// con el código del taller queda esperando aprobación. No hace falta SMS:
// la cuenta ya es suya.
import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import {
  Body, Button, Card, ErrorText, Eyebrow, Field, Screen, Title,
} from '@/components/ui'
import { ApiError } from '@/lib/api'
import { useSession } from '@/lib/session'

export default function AddShop() {
  const params = useLocalSearchParams<{ code?: string }>()
  const { ready, session, isDriver, api, setShop } = useSession()
  const [code, setCode] = useState(String(params.code ?? ''))
  const [name, setName] = useState('')
  const [askName, setAskName] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (ready && (!session || !isDriver)) {
    return <Redirect href={{ pathname: '/join',
      params: params.code ? { invite: String(params.code) } : {} }} />
  }

  async function add() {
    setBusy(true)
    setError('')
    try {
      const r = await api.addShop(code.trim(), name.trim())
      await setShop(r.shop_id)
      router.replace('/')
    } catch (e) {
      if (e instanceof ApiError && e.code === 'name_required') {
        setAskName(true)
      } else {
        setError(e instanceof Error ? e.message : 'Something went wrong')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View style={{ gap: 6, marginTop: 24 }}>
        <Eyebrow>Drivers</Eyebrow>
        <Title>Add a shop</Title>
        <Body muted>
          Drive for another shop that uses Rigsmith? Enter the code they sent
          you. You keep one account: switch between your shops on My unit.
        </Body>
      </View>
      <Card>
        <Field label="Code from the shop" value={code}
          onChangeText={(v) => { setCode(v); setAskName(false) }}
          autoCapitalize="characters" autoCorrect={false}
          placeholder="K7QM-4XPA" />
        {askName && (
          <>
            <Body muted>
              That’s the shop’s code: they approve you before you see your
              truck. Add your name so they know who you are.
            </Body>
            <Field label="Your full name" value={name} onChangeText={setName}
              textContentType="name" autoCapitalize="words" />
          </>
        )}
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Button title="Add shop" onPress={add} loading={busy}
          disabled={code.trim().length < 4 || (askName && name.trim().length < 2)} />
      </Card>
      <Button variant="ghost" title="Cancel"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </Screen>
  )
}
