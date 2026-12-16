// "My unit" del chofer (v2.23): SUS unidades (las que el taller le asignó
// en el roster), cada una con su diagrama y la última calificación de cada
// llanta, cuándo le toca el PM y la inspección DOT, lo que está abierto en el
// taller (solo para ver) y los problemas reportados que esperan al taller,
// cada uno una vez aunque se haya reportado en varios walkarounds. Mientras
// el taller no lo aprueba (entró con el código del taller) ve solo la espera.
// Una cuenta, varios talleres: arriba elige el taller y abajo suma otro.
//
// Estilo fusión (spec §4.2 y §4.3): talleres arriba de todo, la unidad en
// grande, el bento PM · DOT, la celda de llantas, lo del taller y los
// problemas reportados en listas, y "Start DVIR" fijo en la ActionBar.
//
// Fase 4 del DVIR (propuesta 5.3): arriba de todo, "Last DVIR" de la unidad
// ("Today 7:42 AM", "2 defects"), que abre su detalle, con "My DVIRs" en la
// cabecera. Con un servidor anterior, sin /api/me/dvirs, no se muestra.
// El rojo va solo en lo vencido y en las llantas malas: lo ya reportado
// espera al taller y no es rojo. Lo que vence pronto va en tinta: la cifra ya
// dice cuánto falta, y el ámbar queda para lo que espera (repuestos, la
// aprobación del taller).
import { router } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, View, type ScrollViewInstance } from 'react-native'

import { LastDvirCell } from '@/components/dvir/DvirParts'
import { Bento } from '@/components/myunit/Bento'
import { TiresCell } from '@/components/myunit/TiresCell'
import {
  Button, Cell, Chip, EmptyState, ErrorState, Icon, ListRow, LoadingState, Notice, Screen,
  ScreenHeader, SectionHeader, StatusCard, Txt, isOfflineError, type IconName, type Status,
} from '@/components/ui'
import type { DriverMe, DriverUnitView, DueStatus } from '@/lib/api'
import { defectText } from '@/lib/defectText'
import { useSession } from '@/lib/session'
import { makeStyles, sp, useReducedMotion, useTheme } from '@/lib/theme'
import { useAsync } from '@/lib/useAsync'
import { usePullToRefresh } from '@/lib/usePullToRefresh'
import { useRefreshOnReturn } from '@/lib/useRefreshOnReturn'

// Espacio duro: "500 mi", "79 days" y "Dec 14" no se parten al final de una
// línea (las celdas del bento son angostas).
const NB = '\u00a0'

const mi = (n: number) => `${Math.abs(n).toLocaleString('en-US')}${NB}mi`

function day(iso: string): string {
  // Fechas YYYY-MM-DD del server: sin zona, no correr al día anterior.
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
    .replace(/ /g, NB)
}

type MetricTone = 'ink' | 'urgent' | 'muted'

function pmLine(pm: DueStatus | null): { text: string; tone: MetricTone } {
  if (!pm || pm.status === 'never') {
    return { text: 'No PM on record yet', tone: 'muted' }
  }
  if (pm.to_due == null) {
    return { text: 'Waiting for a mileage reading', tone: 'muted' }
  }
  if (pm.to_due < 0) return { text: `Overdue by ${mi(pm.to_due)}`, tone: 'urgent' }
  return { text: `Due in ${mi(pm.to_due)}`, tone: 'ink' }
}

function dotLine(dot: DueStatus | null): { text: string; tone: MetricTone } {
  if (!dot || !dot.next_due_date || dot.to_due == null) {
    return { text: 'No annual inspection on record', tone: 'muted' }
  }
  if (dot.to_due < 0) {
    return { text: `Overdue since ${day(dot.next_due_date)}`, tone: 'urgent' }
  }
  // Por vencer: en tinta, como pide la tabla de la spec (§4.2); la cifra ya
  // dice cuántos días faltan.
  return { text: `Due ${day(dot.next_due_date)} · ${dot.to_due}${NB}days`, tone: 'ink' }
}

/** Cuántas veces y desde cuándo: "Reported Dec 12", "Reported 3 times on
 * Dec 15" (todas el mismo día) o "Reported 24 times since Dec 12". */
function reportedWhen(reports: number, first: string, last: string): string {
  if (reports <= 1) return `Reported ${day(last)}`
  return `Reported ${reports} times ${first === last ? 'on' : 'since'} ${day(first)}`
}

type ReportedRow = { key: number; detail: string; when: string }

/** "Reported problems" (fase 1 de la fusión DVIR): los grupos del server,
 * un problema por fila aunque se haya reportado en varios walkarounds, con
 * cuántas veces y desde cuándo. Un server anterior no manda los grupos:
 * entonces van las filas sueltas, como antes. Lo que el taller cierra deja
 * de venir; lo que reabre vuelve con sus reportes. */
function reportedProblems(view: DriverUnitView): { count: number; rows: ReportedRow[] } {
  if (view.defect_groups) {
    return {
      count: view.open_groups ?? view.defect_groups.length,
      rows: view.defect_groups.map((g) => ({
        key: g.id, detail: defectText(g.detail),
        when: reportedWhen(g.reports, g.opened_at ?? g.date, g.date),
      })),
    }
  }
  return {
    count: view.open_defects,
    rows: view.defects.map((d) => ({ key: d.id, detail: d.detail, when: reportedWhen(1, d.date, d.date) })),
  }
}

const WO_STATUS: Record<string, string> = {
  open: 'Waiting', assigned: 'Assigned', in_progress: 'In progress',
}

/** Chip de la orden: los mismos textos de hoy; esperar repuestos es ámbar
 * (espera), "In progress" la placa de avance y "Assigned" lleva su ícono
 * (una persona), distinto del de "Waiting". */
function woStatus(w: DriverUnitView['work_orders'][number]):
  { status: Status; label: string; icon?: IconName } {
  if (w.waiting_parts) return { status: 'warn', label: 'Waiting on parts' }
  if (w.status === 'in_progress') return { status: 'progress', label: WO_STATUS.in_progress }
  if (w.status === 'assigned') return { status: 'neutral', label: WO_STATUS.assigned, icon: 'stAssigned' }
  return { status: 'neutral', label: WO_STATUS[w.status] ?? w.status }
}

/** Cuántos problemas se ven antes de "Show N more". */
const SHOWN_PROBLEMS = 5

const useStyles = makeStyles(() => ({
  // Cabecera de la pantalla (talleres, unidad, chips y aviso): 24 hasta la
  // primera celda.
  top: { gap: sp[3], marginBottom: sp[3] },
  // Talleres: fila con scroll que llega a los bordes de la pantalla; 4 arriba
  // y abajo (que el margen negativo devuelve) para que el anillo de foco no
  // se recorte.
  shops: { flexGrow: 0, marginHorizontal: -sp[4], marginVertical: -sp[1] },
  shopsRow: { paddingHorizontal: sp[4], paddingVertical: sp[1], gap: sp[2] },
  units: { flexDirection: 'row', flexWrap: 'wrap', gap: sp[2] },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: sp[2], padding: sp[4] },
  more: { paddingHorizontal: sp[2], paddingTop: sp[1] },
  noteIcon: { paddingTop: 2 },
  grow: { flex: 1 },
}))

function UnitDetail({ view }: { view: DriverUnitView }) {
  const t = useTheme()
  const st = useStyles()
  const pm = pmLine(view.pm)
  const dot = dotLine(view.dot)
  const reported = reportedProblems(view)
  // Los más nuevos primero; el resto, a un toque: el número del encabezado
  // tiene que coincidir con lo que se puede ver.
  const [allReported, setAllReported] = useState(false)
  const hiddenReported = Math.max(0, reported.rows.length - SHOWN_PROBLEMS)
  const shownReported = allReported ? reported.rows : reported.rows.slice(0, SHOWN_PROBLEMS)
  const pmAt = view.pm?.next_due_miles != null && view.pm.to_due != null
    ? `At ${view.pm.next_due_miles.toLocaleString('en-US')}${NB}mi`
      + (view.pm.last_date ? ` · last one ${day(view.pm.last_date)}` : '')
    : undefined
  return (
    <>
      <Bento items={[
        { label: 'Next PM', icon: 'pm', value: pm.text, tone: pm.tone, context: pmAt },
        { label: 'DOT annual inspection', icon: 'dot', value: dot.text, tone: dot.tone },
      ]} />

      <TiresCell layout={view.layout} tires={view.tires} checked={day} />

      {view.work_orders.length > 0 && (
        <Cell pad={0} gap={0}>
          <SectionHeader inset title="At the shop" />
          {view.work_orders.map((w, i) => (
            <ListRow key={w.id} title={w.title} titleLines={2}
              meta={w.service_date ? day(w.service_date) : undefined}
              status={woStatus(w)} last={i === view.work_orders.length - 1} />
          ))}
        </Cell>
      )}

      {/* Cuántas veces y desde cuándo van en la línea de abajo (antes la
          fecha iba a la derecha): así el problema usa todo el ancho. El pie
          dice en qué está, con el reloj ámbar de lo que espera. */}
      {shownReported.length > 0 && (
        <Cell pad={0} gap={0}>
          <SectionHeader inset title="Reported problems" detail={`${reported.count} open`} />
          {shownReported.map((r) => (
            <ListRow key={r.key} plain title={r.detail} titleLines={2} meta={r.when}
              accessibilityLabel={`${r.detail}. ${r.when}`} />
          ))}
          {hiddenReported > 0 && (
            <View style={st.more}>
              <Button kind="quiet" size="md" full={false}
                title={allReported ? 'Show fewer' : `Show ${hiddenReported} more`}
                accessibilityHint={allReported ? undefined : 'Shows the older reported problems'}
                onPress={() => setAllReported((v) => !v)} />
            </View>
          )}
          <View style={st.note}>
            <View style={st.noteIcon}>
              <Icon name="clock" size={16} color={t.c.warn} />
            </View>
            <Txt v="meta" style={st.grow}>Reported, waiting for the shop.</Txt>
          </View>
        </Cell>
      )}
    </>
  )
}

/** Talleres de la cuenta, en chips con scroll; con uno solo, nada. Va arriba
 * de todo porque cambia todo el contexto. */
function ShopBar({ me, shopId, onPick }: {
  me: DriverMe
  shopId: number | null
  onPick: (id: number) => void
}) {
  const st = useStyles()
  const reduce = useReducedMotion()
  // El taller elegido siempre a la vista: si su chip queda fuera de la fila
  // (el tercero de tres, por ejemplo), la fila se corre lo justo hasta él,
  // sin animación. Con Tab (o el D-pad), lo mismo con el chip enfocado.
  const row = useRef<ScrollViewInstance | null>(null)
  const box = useRef<{ view: number; x: number; spots: Record<number, { x: number; w: number }> }>(
    { view: 0, x: 0, spots: {} })
  const reveal = (id: number | null, animated: boolean) => {
    const b = box.current
    const s = id == null ? undefined : b.spots[id]
    if (!s || !b.view) return
    const left = s.x - sp[4]
    const right = s.x + s.w + sp[4] - b.view
    if (left < b.x) row.current?.scrollTo({ x: Math.max(0, left), animated })
    else if (right > b.x) row.current?.scrollTo({ x: right, animated })
  }
  if (me.shops.length < 2) return null
  return (
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} style={st.shops}
      contentContainerStyle={st.shopsRow} accessibilityRole="tablist" accessibilityLabel="Shops"
      scrollEventThrottle={16}
      onScroll={(e) => { box.current.x = e.nativeEvent.contentOffset.x }}
      onLayout={(e) => { box.current.view = e.nativeEvent.layout.width; reveal(shopId, false) }}>
      {me.shops.map((s) => (
        <View key={s.id} onLayout={(e) => {
          const l = e.nativeEvent.layout
          box.current.spots[s.id] = { x: l.x, w: l.width }
          if (s.id === shopId) reveal(s.id, false)
        }}>
          <Chip label={s.name} selected={s.id === shopId} onPress={() => onPick(s.id)}
            onFocus={() => reveal(s.id, !reduce)}
            meta={!s.available ? 'not on plan' : s.status !== 'active' ? 'waiting' : undefined} />
        </View>
      ))}
    </ScrollView>
  )
}

function AddShopButton() {
  return (
    <Button kind="outline" size="md" title="Add a shop"
      onPress={() => router.push('/add-shop')} />
  )
}

/** Ceja de las pantallas de estado: la misma de la vista principal ("My unit"
 * más el taller, si se sabe), con rol de encabezado porque no hay título
 * grande: el título del estado va en su celda. */
function StateEyebrow({ shop }: { shop?: string }) {
  return (
    <Txt v="mono" accessibilityRole="header">{shop ? `My unit · ${shop}` : 'My unit'}</Txt>
  )
}

export function DriverHome() {
  const {
    api, unit, setUnit, shopId, setShop, refreshToken, notice, clearNotice,
  } = useSession()
  const st = useStyles()
  // `asked`: con qué taller se pidió. Al cambiar de taller, la respuesta
  // anterior queda vieja: no se muestra ni se usa para elegir.
  const q = useAsync(() => api.me().then((d) => ({ d, asked: shopId })), [api])
  const fresh = q.data && q.data.asked === shopId ? q.data.d : null
  const me = { ...q, data: fresh }
  const shop = fresh?.shop ?? null
  const units = shop?.units ?? []
  const current = units.find((u) => u.unit === unit) ?? units[0]
  const view = useAsync(
    current ? () => api.myUnit(current.unit) : null, [api, current?.unit])
  // Sus DVIR de los últimos 30 días (todas sus unidades): "Last DVIR" toma
  // el más nuevo de la unidad a la vista. Como `me`, con el taller pedido.
  const dq = useAsync(
    () => api.myDvirs(30).then((list) => ({ list, asked: shopId })), [api])
  const dvirs = { ...dq, data: dq.data && dq.data.asked === shopId ? dq.data : null }

  // Al volver a My unit (de la inspección, de otra pestaña o con la app de
  // vuelta al frente): la unidad, lo que el taller cerró o reabrió y el
  // último DVIR.
  const reloadMe = q.reload
  const reloadUnit = view.reload
  const reloadDvirs = dq.reload
  const refresh = useCallback(() => {
    reloadMe()
    reloadUnit()
    reloadDvirs()
  }, [reloadMe, reloadUnit, reloadDvirs])
  useRefreshOnReturn(refresh)
  const pull = usePullToRefresh(refresh, q.loading || view.loading || dq.loading)

  // Sesión deslizante: el server manda un token renovado.
  useEffect(() => { void refreshToken(q.data?.d.token) }, [q.data, refreshToken])

  // El server confirma el taller elegido (o, con uno solo, lo elige él);
  // si el elegido ya no está, el primero que funcione.
  useEffect(() => {
    if (!fresh || fresh.shops.length === 0) return
    if (fresh.shop) {
      if (shopId !== fresh.shop.id) void setShop(fresh.shop.id)
      return
    }
    const pick = fresh.shops.find((s) => s.status === 'active' && s.available)
      ?? fresh.shops[0]
    void setShop(pick.id)
  }, [fresh, shopId, setShop])

  // La unidad elegida vive en la sesión (la usa la inspección).
  useEffect(() => {
    if (current && current.unit !== unit) void setUnit(current.unit)
  }, [current, unit, setUnit])

  if (!me.data) {
    return (
      <Screen>
        <StateEyebrow />
        {me.error
          ? <ErrorState message={me.error} onRetry={me.reload} retrying={me.loading} />
          : <LoadingState label="Loading…" />}
      </Screen>
    )
  }

  const shopBar = (
    <ShopBar me={me.data} shopId={shop?.id ?? shopId}
      onPick={(id) => void setShop(id)} />
  )
  const noticeBox = notice ? (
    <Notice tone="info" onDismiss={clearNotice}>{notice}</Notice>
  ) : null
  const checkAgain = { label: 'Check again', onPress: me.reload, loading: me.loading }

  if (me.data.shops.length === 0) {
    return (
      <Screen>
        <StateEyebrow />
        <EmptyState icon="shop" title="No shop yet"
          body={'You’re not connected to any shop right now. Ask the shop that '
            + 'services your truck for a code.'}
          actions={[
            { label: 'Add a shop', onPress: () => router.push('/add-shop') },
            { ...checkAgain, kind: 'outline' },
          ]} />
      </Screen>
    )
  }

  if (!shop) {
    return (
      <Screen>
        {shopBar}
        <StateEyebrow />
        {noticeBox}
        <LoadingState label="Loading your shop…" />
      </Screen>
    )
  }

  if (!shop.available) {
    return (
      <Screen>
        {shopBar}
        <StateEyebrow shop={shop.name} />
        {noticeBox}
        <StatusCard title="Not available"
          body={`${shop.name}’s Rigsmith plan doesn’t include the driver app `
            + 'right now. Ask them about it.'}
          action={checkAgain} />
        <AddShopButton />
      </Screen>
    )
  }

  if (shop.status === 'pending_approval') {
    return (
      <Screen>
        {shopBar}
        <StateEyebrow shop={shop.name} />
        {noticeBox}
        <StatusCard title="Waiting for approval" status={{ status: 'warn', label: 'Waiting' }}
          body={`${shop.name} needs to confirm who you are before you see your `
            + 'truck. Check again after they approve you.'}
          action={checkAgain} />
        <AddShopButton />
      </Screen>
    )
  }

  if (!current) {
    return (
      <Screen>
        {shopBar}
        <StateEyebrow shop={shop.name} />
        {noticeBox}
        <EmptyState icon="fleet" title="No unit yet"
          body={`You’re connected, but ${shop.name} hasn’t assigned you a truck `
            + 'in the roster yet. Ask them to add it.'}
          actions={[checkAgain]} />
        <AddShopButton />
      </Screen>
    )
  }

  const shownView = view.data && view.data.unit === current.unit ? view.data : null

  return (
    <Screen onRefresh={pull.onRefresh} refreshing={pull.refreshing} footer={
      <Button title="Start DVIR" iconRight="arrowRight"
        onPress={() => router.push('/inspect')} />
    }>
      <View style={st.top}>
        {shopBar}
        <ScreenHeader hero eyebrow={`My unit · ${shop.name}`} title={current.unit}
          sub={current.title || undefined} />
        {units.length > 1 && (
          <View style={st.units} accessibilityRole="tablist" accessibilityLabel="Unit">
            {units.map((u) => (
              <Chip key={u.unit} selected={u.unit === current.unit}
                icon={u.kind === 'trailer' ? 'trailer' : 'fleet'}
                label={`${u.kind === 'trailer' ? 'Trailer' : 'Truck'} ${u.unit}`}
                onPress={() => void setUnit(u.unit)} />
            ))}
          </View>
        )}
        {noticeBox}
      </View>

      {/* Si una recarga falla con la unidad ya a la vista (la red todavía no
          volvió, por ejemplo), lo de antes sigue: basta una nota con "Try
          again", no la tarjeta de error encima. */}
      {view.error && !shownView
        ? <ErrorState message={view.error} onRetry={view.reload} retrying={view.loading} />
        : null}
      {view.error && shownView && !view.loading ? (
        <Notice tone="info" live icon={isOfflineError(view.error) ? 'wifiOff' : undefined}
          action={{ label: 'Try again', onPress: view.reload }}>
          Couldn’t refresh your unit. What you see may be out of date.
        </Notice>
      ) : null}
      {shownView ? (
        <>
          <LastDvirCell state={dvirs} unit={current.unit}
            empty="None from you in the last 30 days."
            onAll={() => router.push('/dvirs')} />
          <UnitDetail key={shownView.unit} view={shownView} />
        </>
      ) : !view.error && <LoadingState label="Loading your unit…" />}

      <AddShopButton />
    </Screen>
  )
}
