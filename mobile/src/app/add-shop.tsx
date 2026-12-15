// Chofer con sesión: sumar otro taller a su cuenta (v2.23 — una cuenta,
// varios talleres). Con el código de invitación de ese taller entra directo;
// con el código del taller queda esperando aprobación. No hace falta SMS:
// la cuenta ya es suya.
//
// Estilo fusión (spec §6.3): el formulario en una celda con "Add shop" de
// tinta después de los campos y "Cancel" outline abajo. El único rojo es el
// aviso de un error que bloquea.
import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { CodeField } from '@/components/resto/CodeField'
import {
  Button, Cell, Field, Notice, Screen, ScreenHeader, Txt,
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
    <Screen inTabs={false} gap={24}>
      <ScreenHeader eyebrow="Drivers" title="Add a shop"
        sub={'Drive for another shop that uses Rigsmith? Enter the code they sent '
          + 'you. You keep one account: switch between your shops on My unit.'} />
      <Cell gap={16}>
        <CodeField label="Code from the shop" value={code}
          onChangeText={(v) => { setCode(v); setAskName(false) }}
          placeholder="K7QM-4XPA" />
        {askName && (
          <>
            {/* Aparece después de tocar Add shop: se anuncia. */}
            <Txt tone="ink2" accessibilityLiveRegion="polite">
              That’s the shop’s code: they approve you before you see your
              truck. Add your name so they know who you are.
            </Txt>
            <Field label="Your full name" value={name} onChangeText={setName}
              autoCapitalize="words" autoComplete="name" textContentType="name" />
          </>
        )}
        {error ? <Notice tone="urgent">{error}</Notice> : null}
        <Button title="Add shop" onPress={add} loading={busy}
          disabled={code.trim().length < 4 || (askName && name.trim().length < 2)} />
      </Cell>
      <Button kind="outline" size="md" title="Cancel"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </Screen>
  )
}
