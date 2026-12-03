// Paso "Tire map" del walkaround en el teléfono: diagrama de la unidad,
// chips de posiciones en orden de recorrido, Good / Fair / Bad, banda en
// 32avos y "Mark the rest good". Mismas reglas que la web: una banda bajo el
// mínimo DOT (4/32" dirección, 2/32" el resto) deja la llanta en Bad.
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import { UnitDiagram } from '@/components/UnitDiagram'
import {
  minTread, positionName, type TireMap, type TireRating, type UnitLayout,
} from '@/lib/geometry'
import { colors, radius } from '@/lib/theme'

export type TireDraft = { rating: TireRating | ''; tread: number | null; note: string }
export type TireDrafts = Record<string, TireDraft>
export const EMPTY_TIRE: TireDraft = { rating: '', tread: null, note: '' }

const PRESETS = [18, 14, 10, 6, 4, 2]
const RATINGS: { id: TireRating; label: string; color: string }[] = [
  { id: 'good', label: 'Good', color: colors.good },
  { id: 'fair', label: 'Fair', color: colors.fair },
  { id: 'bad', label: 'Bad', color: colors.bad },
]

export function ratedCount(walk: string[], drafts: TireDrafts): number {
  return walk.filter((p) => drafts[p]?.rating).length
}

export function TireInspector({ layout, drafts, cursor, onCursor, onPatch,
  onRestGood }: {
  layout: UnitLayout
  drafts: TireDrafts
  cursor: string
  onCursor: (pos: string) => void
  onPatch: (pos: string, p: Partial<TireDraft>) => void
  onRestGood: () => void
}) {
  const walk = layout.walk
  const cur = walk.includes(cursor) ? cursor : walk[0]
  const idx = walk.indexOf(cur)
  const d = drafts[cur] ?? EMPTY_TIRE
  const min = minTread(cur)
  const below = d.tread != null && d.tread < min
  const rated = ratedCount(walk, drafts)
  const map: TireMap = {}
  for (const p of walk) {
    const t = drafts[p]
    if (t?.rating) map[p] = { rating: t.rating, tread: t.tread }
  }
  const setTread = (n: number | null) =>
    onPatch(cur, n != null && n < min ? { tread: n, rating: 'bad' } : { tread: n })

  return (
    <View style={st.wrap}>
      <View style={st.head}>
        <Text style={st.headText}>{layout.label}</Text>
        <Text style={st.headCount}>{rated}/{walk.length} rated</Text>
      </View>
      <UnitDiagram layout={layout} tires={map} selected={cur} onSelect={onCursor}
        width={240} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={st.chips}>
        {walk.map((p) => {
          const r = drafts[p]?.rating
          const dot = r ? RATINGS.find((x) => x.id === r)?.color : undefined
          return (
            <Pressable key={p} onPress={() => onCursor(p)}
              accessibilityRole="tab" accessibilityState={{ selected: p === cur }}
              accessibilityLabel={`${p}${r ? `, ${r}` : ', not inspected'}`}
              style={[st.chip, p === cur && st.chipSel]}>
              <Text style={st.chipText}>{p}</Text>
              <View style={[st.chipDot, dot ? { backgroundColor: dot, borderColor: dot } : null]} />
            </Pressable>
          )
        })}
      </ScrollView>

      <View style={st.card}>
        <View style={st.titleRow}>
          <Text style={st.pos}>{cur}</Text>
          <Text style={st.posName}>{positionName(cur)}</Text>
        </View>
        <Text style={st.sub}>TIRE CONDITION</Text>
        <View style={st.row3} accessibilityRole="radiogroup">
          {RATINGS.map((r) => {
            const sel = d.rating === r.id
            const off = below && r.id !== 'bad'
            return (
              <Pressable key={r.id} disabled={off}
                accessibilityRole="radio" accessibilityState={{ checked: sel, disabled: off }}
                onPress={() => onPatch(cur, { rating: r.id })}
                style={[st.rate, sel && { borderColor: r.color, backgroundColor: `${r.color}26` },
                  off && { opacity: 0.4 }]}>
                <Text style={[st.rateText, sel && { color: r.color }]}>{r.label}</Text>
              </Pressable>
            )
          })}
        </View>
        <Text style={st.sub}>
          TREAD DEPTH (32NDS) · OPTIONAL{d.tread != null ? ` — ${d.tread}/32"` : ''}
        </Text>
        <View style={st.tread}>
          {PRESETS.map((n) => (
            <Pressable key={n} onPress={() => setTread(d.tread === n ? null : n)}
              accessibilityLabel={`${n} thirty-seconds`}
              style={[st.treadChip, d.tread === n && st.treadSel]}>
              <Text style={st.treadText}>{n}/32"</Text>
            </Pressable>
          ))}
          <TextInput keyboardType="number-pad" placeholder="32nds"
            placeholderTextColor={colors.muted} style={st.treadInput}
            accessibilityLabel={`Tread depth of ${cur} in 32nds`}
            value={d.tread != null ? String(d.tread) : ''}
            onChangeText={(v) => {
              const n = v.trim() === '' ? null : Math.max(0, Math.min(32, Math.round(Number(v))))
              setTread(Number.isNaN(n as number) ? null : n)
            }} />
        </View>
        {below && (
          <Text style={st.warn}>
            Below the DOT minimum ({min}/32" for this tire): rated Bad.
          </Text>
        )}
        {(d.rating === 'fair' || d.rating === 'bad') && (
          <TextInput placeholder="What did you see? (optional)"
            placeholderTextColor={colors.muted} style={st.note}
            value={d.note} onChangeText={(v) => onPatch(cur, { note: v })} />
        )}
      </View>

      <View style={st.nav}>
        <Pressable disabled={idx <= 0} onPress={() => onCursor(walk[idx - 1])}
          accessibilityLabel="Previous tire"
          style={[st.navBtn, idx <= 0 && { opacity: 0.4 }]}>
          <Text style={st.navText}>‹ Prev</Text>
        </Pressable>
        <Pressable onPress={onRestGood} disabled={rated === walk.length}
          accessibilityLabel="Mark every tire you haven't touched as Good">
          <Text style={[st.rest, rated === walk.length && { color: colors.muted }]}>
            Mark the rest good
          </Text>
        </Pressable>
        <Pressable disabled={idx >= walk.length - 1} onPress={() => onCursor(walk[idx + 1])}
          accessibilityLabel="Next tire"
          style={[st.navBtn, idx >= walk.length - 1 && { opacity: 0.4 }]}>
          <Text style={st.navText}>Next ›</Text>
        </Pressable>
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  wrap: { gap: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between' },
  headText: { color: colors.muted, fontSize: 13 },
  headCount: { color: colors.text, fontSize: 13, fontWeight: '700' },
  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13,
    paddingVertical: 9, borderRadius: radius.sm, borderWidth: 1.5,
    borderColor: colors.borderStrong, backgroundColor: colors.surface,
  },
  chipSel: { borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chipDot: {
    width: 8, height: 8, borderRadius: 4, borderWidth: 1.5,
    borderColor: colors.borderStrong,
  },
  card: {
    backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1,
    borderRadius: radius.lg, padding: 16, gap: 10,
  },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  pos: { color: colors.text, fontSize: 22, fontWeight: '800' },
  posName: { color: colors.muted, fontSize: 13 },
  sub: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  row3: { flexDirection: 'row', gap: 8 },
  rate: {
    flex: 1, paddingVertical: 14, borderRadius: radius.md, borderWidth: 1.5,
    borderColor: colors.borderStrong, alignItems: 'center',
  },
  rateText: { color: colors.text, fontSize: 16, fontWeight: '800' },
  tread: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignItems: 'center' },
  treadChip: {
    paddingHorizontal: 11, paddingVertical: 8, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface2,
  },
  treadSel: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  treadText: { color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
  treadInput: {
    width: 76, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface2,
    color: colors.text,
  },
  warn: { color: colors.danger, fontWeight: '600' },
  note: {
    borderRadius: radius.sm, borderWidth: 1, borderColor: colors.borderStrong,
    backgroundColor: colors.surface2, color: colors.text, paddingHorizontal: 12,
    paddingVertical: 11, fontSize: 15,
  },
  nav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  navBtn: {
    paddingHorizontal: 16, paddingVertical: 11, borderRadius: radius.sm,
    borderWidth: 1.5, borderColor: colors.borderStrong,
  },
  navText: { color: colors.text, fontWeight: '700' },
  rest: { color: colors.accent, fontWeight: '700' },
})
