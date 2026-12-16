// "My DVIRs" (fase 4 de la fusión DVIR, propuesta 5.4): los DVIR que el
// chofer firmó en este taller en los últimos 30 días de la flota, el más
// nuevo primero. Cada uno abre su detalle de solo lectura.
//
// Es del chofer: el personal ve los DVIR del taller en la web, y acá vuelve
// a My unit. Con un servidor anterior, sin /api/me/dvirs, la app no ofrece
// esta pantalla; si se llega igual (un enlace), lo dice. Los DVIR que el
// personal cargó por el chofer no están: no los firmó él (pregunta D15).
//
// Pantalla del stack, encima de las pestañas, con "Back" fijo abajo.
import { Redirect, router } from 'expo-router'

import {
  openDvir, openText, plural, resultChip, unitLabel,
} from '@/components/dvir/DvirParts'
import {
  Button, Cell, EmptyState, ErrorState, ListRow, LoadingState, Screen, ScreenHeader,
} from '@/components/ui'
import { useSession } from '@/lib/session'
import { useAsync } from '@/lib/useAsync'
import { usePullToRefresh } from '@/lib/usePullToRefresh'
import { signedWhen } from '@/lib/when'

const DAYS = 30

export default function MyDvirs() {
  const { ready, session, isDriver, api, shopId } = useSession()
  // `asked`: el taller con el que se pidió. Si cambia, la lista vieja no se
  // muestra. `list` null = un servidor anterior sin la ruta.
  const q = useAsync(session && isDriver
    ? () => api.myDvirs(DAYS).then((list) => ({ list, asked: shopId })) : null,
  [api, session, isDriver])
  const pull = usePullToRefresh(q.reload, q.loading)

  if (ready && (!session || !isDriver)) return <Redirect href="/" />

  const data = q.data && q.data.asked === shopId ? q.data : null
  const list = data?.list
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'))
  return (
    <Screen inTabs={false} gap={16} onRefresh={list ? pull.onRefresh : undefined}
      refreshing={pull.refreshing} footer={
        <Button kind="outline" icon="chevronLeft" title="Back" onPress={back} />
      }>
      <ScreenHeader eyebrow="DVIR" title="My DVIRs"
        sub={list?.length
          ? `${plural(list.length, 'DVIR')} you signed in the last ${DAYS} days.`
          : `The ones you signed in the last ${DAYS} days.`} />
      {list && list.length > 0 ? (
        <Cell pad={0} gap={0}>
          {list.map((d, i) => {
            const when = signedWhen(d.signed_at, d.fleet_day)
            const chip = resultChip(d)
            const open = openText(d)
            const unit = unitLabel(d.unit, d.unit_kind)
            const meta = [when, open].filter(Boolean).join(' · ')
            return (
              <ListRow key={d.id} title={`DVIR #${d.id} · ${unit}`} meta={meta}
                status={chip} chevron last={i === list.length - 1}
                accessibilityLabel={`DVIR ${d.id}, ${unit}, ${when}, ${chip.label}${open ? `, ${open}` : ''}`}
                onPress={() => openDvir(d.id)} />
            )
          })}
        </Cell>
      ) : list ? (
        <EmptyState icon="dvir" title={`No DVIRs in the last ${DAYS} days`}
          body="When you sign and submit a DVIR, it shows up here." />
      ) : data ? (
        <EmptyState icon="dvir" title="Not available yet"
          body="Your shop’s Rigsmith server doesn’t list DVIRs in the app yet." />
      ) : q.error ? (
        <ErrorState message={q.error} onRetry={q.reload} retrying={q.loading} />
      ) : (
        <LoadingState label="Loading your DVIRs…" shape="list" />
      )}
    </Screen>
  )
}
