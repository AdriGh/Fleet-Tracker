# Estado del QA global del sitio

Generado: 2026-11-30T23:14:45.857Z desde el journal del workflow de QA (Mac).
Agentes iniciados: 23. Fases: revisión (8) → verificación escéptica (8) → triage → correcciones por dueño → integración → compuerta.

## Hallazgos

| Dimensión | Hallazgos | Confirmados | Refutados | Del dueño |
|---|---|---|---|---|
| Home visual | 6 | 5 | 1 | 0 |
| Pages visual | 10 | 9 | 1 | 0 |
| Accessibility | 9 | 8 | 1 | 0 |
| Performance/PWA/native | 8 | 7 | 1 | 0 |
| Code | 15 | 9 | 5 | 1 |
| Copy & Spanish | 6 | 6 | 0 | 0 |
| Motion & color | 5 | 3 | 2 | 0 |
| Art direction | 9 | 8 | 1 | 0 |

## Triage

55 confirmed findings (all 'confirmed'; none unverified) reduce to 44 root issues after 11 duplicates were merged: CP-01 ← PV-03/CQ-02/AD-02, PV-01 ← CQ-04, PF-01 ← CQ-01, MC-01 ← CQ-03, PV-06 ← MC-03, AX-01 ← MC-05, HV-02 ← AD-01, HV-03 ← CP-06 and CQ-08 ← CP-02.

**The plan:** 62 owner items plus 1 integration item, 63 in all.
- By owner: F 16, WP1 13, WP2 4, WP3 14, WP4 7, WP5 4, WP6 4, integration 1.
- By severity: 0 blockers, 16 majors, 47 minors. The majors are F 6 (PF-01, PF-02, PF-03, CP-01-a, PV-01, PV-02), WP1 4, WP2 1, WP3 3, WP4 1 and integration 1.

**Per-owner splits:** HV-02 a–e (WP1, WP3, WP4, WP2, WP5), CP-01 a–c (F, WP4, WP5), CP-04 a–d, AD-08 a–c, and two parts each for AX-01, AX-08, PV-08, PV-10, CQ-05, CQ-06, CQ-09 and CQ-13.

**Integration:** only AX-02 goes there. Its styles.css rule and the WP3 data-sticky-bar attribute are one contract; the CSS alone makes chip focus jump about 14 px at 390.

**Conflicts.** Each was resolved toward the spec or the variant that was verified in the browser:
- PV-06 vs MC-03: brand bar per §11.1.2, and font-medium is dropped because it wraps the ES label.
- AX-01 vs MC-05: a contained scrollBy reveal. scrollIntoView can also scroll the overflow-hidden stage.
- HV-02 vs AD-01: one block per sentence plus an ES 'a las' binding. Binding 'work order' leaves 'itself.' alone on a line.
- PF-01 vs CQ-01:
  - Keep an error boundary inside main, with no key={pathname}.
  - Add a guarded auto-reload: at most once per 30 s, and only if the timestamp round-trips through storage, so a blocked storage never loops.
  - Reload with location.reload(). An <a> to the current URL does not reload when the URL has a hash.
- AX-02: scroll-margin on main :focus-visible. html scroll-padding-top would make the page jump 276–462 px.

**Triage measurement.** I measured /es/pricing at 320: 'Sin letra pequeña.' needs 293 px and the box gives 288. HV-02-e therefore keeps one break opportunity in that sentence.

**Do in one pass:** PV-01 + PV-02 (ScrollManager), PF-01 + PF-02 (App.tsx), PV-07 + AX-06 (Nav).

**Deliberate spec deviations.** These are justified in their items and listed in deferred SPEC-SYNC for a docs update: PV-01, PV-02, PF-02, PF-03, PF-08, AX-02, HV-02, AD-09 and CP-01-a.

**Deferred and rejected:**
- Rejected by verification or not a defect (deferred): CQ-03 timing, AX-06 dialog, AD-04 other cards, AD-03 Spark cap, the Gauge fork merge.
- Contradicts the spec: deleting PHOTOS (§17.1 keeps it exported).
- Optional cleanups: CQ-09 satisfies in WP4/WP5, useMountHashScroll/TheName workarounds.
- Owner-gated: ES-REVIEW (§19.11) for the new strings.
- No item needs package.json, the Dockerfile or anything outside website/, except the SPEC-SYNC docs update.

Screenshot and script paths in the evidence are relative to /private/tmp/claude-501/-Users-admin-Documents-rigsmith/1b08fe27-4fbf-4e27-851f-68e492e7d0ef/scratchpad/qa/.

## Correcciones

Ítems: 63 · corregidos: 0 · saltados (no reales o contra la spec): 0 · **pendientes: 63**
Correctores que terminaron: ninguno.

### Pendientes (hacer en la sesión nueva)

- **PF-01** (F, major) — A failed lazy-route chunk (stale tab after a deploy, offline navigation) or any render error blanks the whole site: no error boundary
  - Archivos: website/src/components/ErrorBoundary.tsx, website/src/App.tsx, website/src/main.tsx, website/src/lib/storage.ts
  - Fix: F only.

1. New website/src/components/ErrorBoundary.tsx:
   - class Boundary with getDerivedStateFromError → {error} and a resetKey prop.
   - componentDidUpdate clears the error only when the error is set AND prevProps.resetKey !== props.resetKey.
   - No `key`.
   - Export RouteBoundary, which renders <Boundary resetKey={useLocation().pathname}>.
   - Fallback: an inline panel in the shell (min-h-[60vh] py-16). useCopy text EN 'This page didn’t load.' / ES 'Esta página no cargó.', plus a btnGhost <button type='button' onClick={() => window.location.reload()}> labelled 'Reload' / 'Recargar'. Not an <a> to the current URL.
2. App.tsx: wrap the existing <Suspense>…</Suspense> inside <main> with <RouteBoundary>. Nav, LangHint and Footer stay mounted.
3. main.tsx: add a 'vite:preloadError' listener:
   - Return if !navigator.onLine.
   - Read last = Number(readPref('rs-reload')) || 0. Return if Date.now() - last < 30000.
   - writePref('rs-reload', String(Date.now())). Reload only if readPref returns that same value, so blocked storage never loops.
   - Then window.location.reload(). Otherwise the boundary panel shows.
4. lib/storage.ts: add 'rs-reload' to PrefKey and to the key comment.

The new copy has no spec source (see ES-REVIEW).

Verify on a scratch production build:
- A lazy chunk returning 404 triggers one automatic reload, then the panel shows with nav and footer.
- Navigating to another page recovers.
- EN↔ES keeps the Home tree (same #reefer-bridge node).
- In-app /features#integrations still lands on Slow 4G.
- **PF-02** (F, major) — CLS 0.32–0.33 on every first load of a lazy page: the 60vh Suspense fallback paints the footer in the first viewport, then it is pushed off-screen
  - Archivos: website/src/App.tsx
  - Fix: App.tsx only.
1. Line 54: <Suspense fallback={<div className='min-h-[calc(100dvh-4rem)]' />}>. The 4rem is the 64 px nav; dvh matches the wrapper's min-h-[100dvh].
2. Line 20: import NotFound eagerly (import NotFound from './pages/NotFound'). This adds 0.7 KB gz; the entry becomes about 148.6 KB of the 160 KB budget.

Both deviate from §14.5's literal (min-h-[60vh], lazy NotFound) to meet §16.1. Say so in App.tsx's header comment; the spec text goes in SPEC-SYNC.

Re-measure on a production build at 1440×900 and 390×844, for the lazy routes and /no-such-unit: CLS ≤ 0.02.
- **PF-03** (F, major) — Service worker: an offline reload after one visit is a blank page (entry JS/CSS/fonts never cached); fails the §18 acceptance check
  - Archivos: website/public/sw.js
  - Fix: sw.js only (F).

1. Install handler (l.6-8): after c.addAll(SHELL), precache the assets the HTML references:
   const html = await (await c.match('/')).text(); await c.addAll([...new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css|woff2)/g) || [])])
   This covers the entry JS, the CSS and the 2 preloaded fonts, all from the HTTP cache.

   Recommended in the same pass, inside a try/catch so a parse miss never fails install:
   - Read the cached entry JS text and add '/assets/' + each match of /(?:Features|Pricing|About|NotFound)-[\w-]+\.js/g. These are the route chunks, about 33 KB gz, so every route works offline.
   - Read the cached CSS text and add each match of /\/assets\/[\w-]+-latin-wght-normal-[\w-]+\.woff2/g. This adds geist-mono; latin only, not every subset.
2. Line 2: CACHE = 'rigsmith-v2'. The activate handler already deletes old caches.
3. Do NOT add a cache-first branch for SHELL paths: it would pin the manifest and icons against nginx's no-cache.

Re-test: fresh profile, one https visit, then an offline reload of / and of /es must render. The spec text goes in SPEC-SYNC.
- **CP-01-a** (F, major) — Footer 'Contact / Contacto' (every route) lands on the empty #contact anchor while CONTACT_EMAIL is empty
  - Archivos: website/src/components/Footer.tsx
  - Fix: Footer.tsx only:
- Import { contactHref } from '../config'.
- In the links map (l.93), iterate over c.links.filter((l) => l.to !== '/about#contact' || contactHref() !== null).

This covers EN (:31) and ES (:61). The Company column then lists only About / Nosotros.

Keep about/Contact.tsx's empty <div id='contact'/> (§13.6). The link comes back on its own when the owner sets CONTACT_EMAIL.
- **PV-01** (F, major) — Cold-loaded deep links into lazy pages (/features#integrations, /about#rig, /es/…) stay at the top on slow networks: ScrollManager gives up after 30 frames
  - Archivos: website/src/components/ScrollManager.tsx
  - Fix: ScrollManager.tsx, in the same pass as PV-02.

Replace the frame counter with a time budget:
- Check for the element immediately.
- Keep retrying with requestAnimationFrame until the element exists or about 10 s have passed (a performance.now() deadline).
- Stop early on 'wheel', 'touchstart' or 'pointerdown' (all passive) or 'keydown': the visitor has taken over.
- Also stop in the effect cleanup (the next navigation). stop() removes those listeners.

Keep 'instant' on first load, smooth for the same path, and the lang-only rule. Update the header comment ('30 frames').

Pricing's useMountHashScroll can stay (harmless); removing it is optional (deferred).

Verify on a cold-cache production build at Fast 3G and Slow 4G: /features#integrations, /features#day, /about#rig and /es/about#name land at top 88–96 px.
- **PV-02** (F, major) — Browser Back/Forward does not restore the scroll position: ScrollManager forces the top on POP and races Chrome's smooth restoration
  - Archivos: website/src/components/ScrollManager.tsx
  - Fix: ScrollManager.tsx, in the same pass as PV-01.

1. On mount: history.scrollRestoration = 'manual' (try/catch).
2. Save scrollY per location.key:
   - Use a passive, rAF-throttled scroll listener.
   - Update the 'current key' in a useLayoutEffect, so the clamp after a route commit is not saved under the previous entry.
   - Keep the map in memory and mirror it to sessionStorage (try/catch, e.g. key 'rs-scroll'). The mirror is required: with 'manual' the browser no longer restores on reload.
3. In the effect: if useNavigationType() === 'POP', key !== 'default' (a typed URL or first visit has key 'default') and a saved y exists:
   - window.scrollTo({ top: y, behavior: 'instant' }).
   - Retry each frame until scrollHeight − innerHeight ≥ y (lazy routes), within the PV-01 time budget and with the same stop-on-input rule.
   - This also covers Back to /features from /features#units, and reloads.
4. Otherwise keep today's hash/top logic. PUSH, REPLACE and lang-only navigations are unchanged.

Verify the flows above on a production build at 1440 and 390: the restored y is within ±2 px, with no visible animation from the top.
- **PV-07** (F, minor) — Two red 'Start free' buttons on screen when the mobile menu is open at 640–1023 px
  - Archivos: website/src/components/Nav.tsx
  - Fix: Nav.tsx l.102-105: use 'bg-ink hover:bg-ink-2' when (ctaInk || open).

Below 640 nothing changes, because the compact CTA is hidden there.
- **AX-06** (F, minor) — Mobile menu sheet: the page behind is not inert, and aria-controls points to an unmounted id while closed
  - Archivos: website/src/components/Nav.tsx
  - Fix: Nav.tsx only.

1. In the `open` effect:
   - const hdr = button.current?.closest('header'); const others = hdr?.parentElement ? [...hdr.parentElement.children].filter((el) => el !== hdr) : []
   - others.forEach((el) => el.setAttribute('inert', ''))
   - In the cleanup: others.forEach((el) => el.removeAttribute('inert'))
   This covers the skip link, LangHint, <main> and <footer>. setAttribute avoids React 18's missing `inert` prop type.
2. Keep div#mobile-menu always mounted with hidden={!open} instead of {open && …}, so aria-controls always resolves. Tailwind v4 preflight keeps [hidden] at display:none.

Do not move focus on open and do not add role=dialog.
- **AX-04** (F, minor) — LangSwitch current language is ~1.1:1 against the track and lacks the §5.5 selection tick
  - Archivos: website/src/components/LangSwitch.tsx
  - Fix: LangSwitch.tsx l.36-48:
- Add `relative` to the Link className.
- Inside the Link, after the label, add {current && <span aria-hidden='true' className='pointer-events-none absolute bottom-[2px] left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full bg-ink' />}.

Use ink, not brand: the switch sits in the sticky nav on every viewport, and §14.1 keeps nav selection ink (the bridge severity selector also uses an ink tick). Accessible names are unchanged; no weight change.
- **AX-09** (F, minor) — Spanish hint bar sits outside every landmark, and focus drops to <body> when it is dismissed
  - Archivos: website/src/components/LangHint.tsx
  - Fix: LangHint.tsx only.
1. Render the wrapper as <aside lang='es' aria-label='Idioma' className='border-b border-line-strong bg-surface'>. Same place, same look.
2. In the 'No, gracias' onClick, call document.getElementById('main')?.focus({ preventScroll: true }) before setHidden(true). <main> already has tabIndex −1.

App.tsx is unchanged.
- **PF-04** (F, minor) — Footer Effects toggle misses the 150 ms INP budget: synchronous app-wide re-render plus whole-document restyle in one task
  - Archivos: website/src/components/effects.tsx, website/src/components/Footer.tsx
  - Fix: effects.tsx l.55-58:
const setMode = useCallback((m: Mode) => { writePref(KEY, m); startTransition(() => setModeState(m)) }, [])
Import startTransition from 'react'.

Footer.tsx l.77-78 and 124-133: hold a local optimistic value.
- const [pending, setPending] = useState<'full' | 'reduced' | null>(null)
- const value = system ? 'reduced' : pending ?? mode
- Segmented onChange={(v) => { setPending(v); setMode(v) }}
- useEffect(() => { if (pending !== null && pending === mode) setPending(null) }, [pending, mode])

The click's next paint then restyles only the Segmented. The app re-render and the html[data-effects] flip land in later frames.

Keep styles.css §6.5 unchanged. Re-measure: the toggle's Event Timing should be ≤ 60 ms at 1x.
- **MC-01** (F, minor) — RigsmithMark one-shot ratchet leaves a permanent inline animation that disables hover (FinalCta mark dead on hover after one click)
  - Archivos: website/src/components/Logo.tsx
  - Fix: Logo.tsx only (F).
- In MarkSvg, keep the one-shot as state: const [spent, setSpent] = useState(false). It starts fresh on every playKey remount via key={playKey ?? 0}.
- On the .rs-wrench <g>:
  - style={once && !spent ? ONCE : undefined}
  - onAnimationEnd={once && !spent ? (e) => { if (e.animationName === 'rsRatchet') setSpent(true) } : undefined}
- Import useState.

Validated live:
- Hovering again after a click ratchets (26.3°).
- With the pointer kept on the mark there is no extra cycle (same animation-name, so no restart).
- The click burst is unchanged.
- About is unchanged. Under reduced effects the forced 1 ms animation still ends and clears.

No change in FinalCta.tsx or styles.css.
- **PF-08** (F, minor) — nginx stamps 404s under /assets/ with the one-year immutable Cache-Control (add_header … always)
  - Archivos: website/nginx.conf
  - Fix: nginx.conf line 21 only: remove the trailing `always` from the /assets/ Cache-Control add_header. Without it, nginx adds the header only to 200, 201, 204, 206, 301, 302, 303, 304, 307 and 308 responses.

Keep line 22 (X-Content-Type-Options … always) and every other `always`.

Add a one-line comment: this deviates from §17.1.c but keeps its intent (hashed assets are immutable). The spec text update is in SPEC-SYNC.
- **CP-04-b** (F, minor) — 404 page copy uses straight apostrophes while the rest of the EN copy uses ’
  - Archivos: website/src/pages/NotFound.tsx
  - Fix: NotFound.tsx:
- l.8: you’re (visible change, Geist body).
- l.7: isn’t (source consistency).

Wording unchanged; ES untouched.
- **AD-08-c** (F, minor) — 404 'Back to home →' puts the arrow glyph inside the underlined 16 px label, unlike every other tertiary link
  - Archivos: website/src/pages/NotFound.tsx
  - Fix: NotFound.tsx:
- Drop ' →' from `back`: EN 'Back to home', ES 'Volver al inicio'.
- Render <ArrowRight aria-hidden='true' size={14} weight='bold' /> (from '@phosphor-icons/react', already a dependency) after the label.
- Add `gap-1.5 text-[15px]` to the link, matching ProductTabs.tsx:298-300.
- **CQ-13-b** (F, minor) — main.tsx keeps LazyMotion non-strict with an outdated comment (no motion.* component is left)
  - Archivos: website/src/main.tsx
  - Fix: main.tsx:
- <LazyMotion features={domAnimation} strict>.
- Rewrite l.1-3 to say that every component uses m.* and that strict makes a stray motion.* fail in dev.

Afterwards, load all 10 routes on the dev server and check for invariant errors.

Do not delete PHOTOS from config.ts (deferred: §7.2 and §17.1 keep it exported).
- **HV-01** (WP1, major) — Hero instrument grows 88–188 px during autoplay on phones (20–27 px on tablets), pushing the page down: CLS 0.027–0.051 > §16.1's 0.02
  - Archivos: website/src/experience/bridge/ShopBoard.tsx
  - Fix: ShopBoard.tsx (WP1). Reserve the SHOP column's end-of-autoplay height from the first render by rendering the real elements invisibly. Do not use a fixed px value: the height depends on width and pointer type.

1. Slot (l.266-273):
   - Make it a one-cell grid.
   - While there is no WO, render an invisible + aria-hidden + inert ghost <WoCard> of the WO the autoplay forges (WO-2041 from initialState('final'), with a no-op headingRef).
   - Put it in the same cell ([grid-area:1/1]) under the dashed placeholder, and let the placeholder stretch to the ghost's height.
2. Action row (l.275): render it also when !wo, with the button `invisible` and tabIndex={-1} until a WO exists.
3. Hint (l.289):
   - While state.phase is 'idle' or 'autoplay', keep the hint span mounted with `invisible`.
   - Fade it in at 'free' as today.
   - After the visitor's first input it may unmount, because that shift is input-initiated.

This also removes the tablet growth and the regrowth about 2.5 s after 'Watch it happen' / 'Run it again'.

Re-measure on a production build at 360×800 and 390×844, fine and coarse pointer, scrolling 300 px every 450–600 ms, EN and ES: CLS ≤ 0.02. Only the ≈0.001–0.005 log-row prepend may remain.
- **HV-02-a** (WP1, major) — Hero H1 breaks mid-sentence on phones ('…falla a / las 2:14 a.m. La / orden…', '…The work / order…') because the sentence break is md-only
  - Archivos: website/src/home/Hero.tsx
  - Fix: Hero.tsx l.85-95: render one sentence per block at every width, keeping the ' ' between them so text content and accessible name are unchanged:
<span className='block'>{t.h1a}{' '}<span className='whitespace-nowrap'><Led …/><time …>2:14 a.m.</time></span></span>{' '}<span className='block'>{t.h1b}</span>
Drop the md-only <br>.

In the ES copy (l.29), bind the preposition to its article: h1a: 'Un reefer falla a las'.

Do not bind 'work order' / 'orden de trabajo'.

Check EN and ES at 320 / 360 / 390 / 430 / 480 / 768 / 1440:
- 4 sentence-aligned lines at 360–480;
- 2 lines from md;
- the 1440×900 first-viewport fit unchanged (§17.2).
- **AX-03** (WP1, major) — El Puente toast covers the focused WO action button and 'Reset demo' for up to 4 s; no Esc to dismiss
  - Archivos: website/src/experience/bridge/ShopBoard.tsx
  - Fix: ShopBoard.tsx only.
1. Line 212: anchor the non-compact toast with `absolute inset-x-3 top-3` instead of bottom-3. Optionally use initial y −8 so it drops in from the top. Anchored at the top it covers only the eyebrow and the stepper, which have no controls (ax03-top-1440.png). Do not render it in flow (that would shift the layout).
2. In ToastCard, add a useEffect that registers a document keydown listener while the toast is mounted: if (e.key === 'Escape') act.dismissToast(). Remove it on cleanup.
   - It does not move focus; the existing cleanup already restores focus when it was inside the toast.
   - Esc is also what keeps the compact, viewport-fixed toast within WCAG 2.4.11.

useBridge.ts is unchanged.
- **AX-01-a** (WP1, major) — Mobile El Puente 'Break it:' row: a focused scenario button stays under the edge mask (not revealed) and its focus ring is clipped
  - Archivos: website/src/experience/bridge/Instrument.tsx
  - Fix: Instrument.tsx l.196, compact branch only (EN and ES share it).
1. Change `pb-0.5` to `pb-1` to give the 4 px ring room.
2. Add to that row:
   onFocus={compact ? (e) => { const sc = e.currentTarget; const box = (e.target as HTMLElement).getBoundingClientRect(); const port = sc.getBoundingClientRect(); const l = box.left - port.left - 16; const r = box.right - port.right + 24; const d = l < 0 ? l : r > 0 ? r : 0; if (d) sc.scrollBy({ left: d }) } : undefined}
   This is the same math as ProductTabs.reveal(). The row has no snap areas, so scrollBy is stable.

Leave .rs-scroll-x in styles.css untouched.
- **AX-05** (WP1, minor) — Keyboard: the focused WO action button is pushed below the fold when the tech note appears (before completion)
  - Archivos: website/src/experience/bridge/ShopBoard.tsx
  - Fix: ShopBoard.tsx l.279:
onClick={done ? undefined : (e) => { const el = e.currentTarget; act.advance(); requestAnimationFrame(() => { if (el.matches(':focus-visible') && el.getBoundingClientRect().bottom > window.innerHeight) el.scrollIntoView({ block: 'nearest' }) }) }}

- Keyboard only; mouse behaviour is unchanged.
- Focus does not move (§10.9).
- html scroll-behavior is already instant under reduced effects.
- **PF-07** (WP1, minor) — At the 1024×700 desktop minimum (tablet layout 768–1099) the autoplay and 'Watch it happen' forge WO-2041 below the fold
  - Archivos: website/src/experience/bridge/useBridge.ts
  - Fix: useBridge.ts only, and only in the tablet layout (!wide && !compact, l.176-177). Mobile and ≥1100 are unchanged.

1. Arming:
   - Also observe the WO slot ([data-bridge-slot], ShopBoard.tsx:266; query it from the stage element) in the same IntersectionObserver (l.813-845), with fine thresholds (e.g. 51 steps, as in useForge).
   - In maybeStart (l.533-540), require the slot to be in view by useForge's rule (seen ≥ min(h − 24, 0.75·vh); useForge.ts:63-65, 382), in addition to the chart ≥50%.
   - At 1024×700 this arms at scrollY ≈655 (chart ≈85%, stage ≈74%).
2. watch() and replay() (l.772-788): in that layout, bring the slot into view instead of the stage top: slotEl.scrollIntoView({ block: 'end', behavior: reduced ? 'auto' : 'smooth' }). Both then start at once with the crossing and the WO visible.

Verify at 1024×700 and 900×700, EN and ES.
- **HV-03** (WP1, minor) — Hero eyebrow and microcopy wrap mid-phrase ('CADENA / DE FRÍO', '$3 / per asset/mo') instead of at the '·' separators
  - Archivos: website/src/home/Hero.tsx
  - Fix: Hero.tsx l.83 and l.105: render both strings as whitespace-nowrap segments split on ' · ':
- t.eyebrow.split(' · ')
- t.micro(TRIAL_DAYS, PER_ASSET).split(' · ')

Glue the separator to the end of the previous segment with a no-break space ({seg} ·), and put a plain space between segments. A line can then break only after a '·' and never starts with one.

Copy keys and text stay unchanged in EN and ES. Don't use the stamp's breakpoint trick: the wrap ranges differ by language (the ES eyebrow wraps below 480, the EN one below 360).
- **HV-05** (WP1, minor) — Hero WO card id breaks at the hyphen at 320 px ('WO- / 2041')
  - Archivos: website/src/experience/bridge/ShopBoard.tsx
  - Fix: ShopBoard.tsx l.112: add `whitespace-nowrap flex-none` to the WO id <h3>'s className.
- **HV-06** (WP1, minor) — Trip chip keeps the full 'TEMP DEVIATION · SEV 3 · …' label after the alarm clears and covers the return line
  - Archivos: website/src/experience/bridge/HeatChart.tsx
  - Fix: HeatChart.tsx:
- When the temperature alarm is no longer active (alarm && !alarmOn), render the chip label (l.466) as just fmtClock(alarm.raisedAt). That text is already part of t.chip, and the chip is aria-hidden.
- Keep the ink dot at the crossing, and keep the full label while the alarm is active.

chipW is re-measured in the layout effect keyed on alarmOn (l.186-197), so the side/shift logic (l.131-153) then works with a ~70 px label.

Verify at 1440 and 1024: Schedule → Start → Complete, then 'Door left open' ×6. No return-line samples should fall inside the label rect.
- **CP-03** (WP1, minor) — Loop-closure sentence keeps saying 'The 6:00 a.m. load goes out cold.' after the reefer is broken again
  - Archivos: website/src/experience/bridge/ShopBoard.tsx
  - Fix: ShopBoard.tsx:
1. Import tempAlarm next to activeWorkOrder from './reducer.ts' (l.20).
2. After `first` (l.247-249), add:
   const temp = tempAlarm(state)
   const warmAgain = !!temp?.active && first?.completedAt != null && temp.raisedAt > first.completedAt
   (Both values are sim-clock seconds.)
3. l.342: {first?.kind === 'temp_deviation' && !warmAgain && <> {t.goesCold}</>}

The sentence shows at the first completion exactly as today, hides only while a temperature alarm raised after the loop closed is active, and returns when that alarm clears. 'Loop closed in m:ss. Fields typed by hand: 0.' stays unchanged.
- **AD-06** (WP1, minor) — Hero H1: the Geist Mono word space makes '2:14 a.m.' read as two words
  - Archivos: website/src/home/Hero.tsx
  - Fix: Hero.tsx l.89: add `[word-spacing:-0.34em]` to the <time> classes. Keep font-mono font-semibold text-[0.9em] leading-[0] tracking-[-0.02em] tnum as they are.
- **AD-08-a** (WP1, minor) — Hero 'Watch it happen ↓' and closure 'Run it again ↺' use Unicode glyphs next to Phosphor icons ('↺' even falls back to a system font)
  - Archivos: website/src/home/Hero.tsx, website/src/experience/bridge/ShopBoard.tsx
  - Fix: Import from '@phosphor-icons/react' (already a dependency).
- Hero.tsx l.102: replace <span aria-hidden>↓</span> with <ArrowDown aria-hidden='true' size={18} weight='bold' className='flex-none' />.
- ShopBoard.tsx l.347: replace the ↺ span with <ArrowCounterClockwise aria-hidden='true' size={14} weight='bold' /> (the quiet button is 13 px).

Labels and EN/ES parity are unchanged.
- **AD-09** (WP1, minor) — Hero instrument at ≥1100 px: the COLD CHAIN heading sits 4 px below the BRIDGE and SHOP headings
  - Archivos: website/src/experience/bridge/Instrument.tsx
  - Fix: Instrument.tsx l.164: add `min-[68.75rem]:pt-4` to the COLD CHAIN column. Keep `p-4 md:p-5` for the sides and bottom.

Tablet and mobile are unaffected.
- **HV-02-d** (WP2, major) — Forge H2 breaks mid-sentence on phones ('…invoice. The work / order writes itself.')
  - Archivos: website/src/home/Forge.tsx
  - Fix: Forge.tsx l.19: title={<Sentences text={t.title} />}, with a local always-block helper copied from Bilingual.tsx:178-190:
- split on '. ' and re-add the period;
- wrap each sentence in <span className='block'>;
- keep the ' ' between spans, so copy and accessible name are unchanged.

EN and ES.
- **AX-08-a** (WP2, minor) — Text-spacing override (WCAG 1.4.12) truncates the Forge invoice line to 'Brake chamber T30 (x…', losing the quantity
  - Archivos: website/src/experience/forge/Invoice.tsx
  - Fix: Invoice.tsx l.84-86:
- Change the <li> class h-7 to min-h-7.
- Replace `truncate` on the description span with `min-w-0`, so the line wraps instead of losing '(x2)'.

At normal spacing every row stays 28 px. The scan beam already measures each row's offsetTop/offsetHeight (useForge.ts:92-94), so taller rows stay in sync.
- **AD-08-b** (WP2, minor) — 'Forge again ↺' uses a glyph Geist lacks (rendered from a macOS system-font fallback)
  - Archivos: website/src/experience/forge/ForgeStage.tsx
  - Fix: ForgeStage.tsx l.160: replace the ↺ glyph with <ArrowCounterClockwise aria-hidden='true' size={16} weight='bold' /> (from '@phosphor-icons/react'), inside an `inline-flex items-center gap-1.5` span.

Keep both stacked labels (grid-area 1/1) so the button width does not change.
- **CP-04-d** (WP2, minor) — Forge H2 source uses a straight apostrophe (shop's) while the rest of the EN copy uses ’
  - Archivos: website/src/experience/forge/copy.ts
  - Fix: forge/copy.ts l.10: shop’s (U+2019). Wording unchanged.
- **HV-02-b** (WP3, major) — ProductTabs H2 and Features headings break mid-sentence ('One dashboard. The / whole shop loop.', 'Escanea la / factura. La orden / se escribe sola.', 'The whole shop / loop, in one place.')
  - Archivos: website/src/home/ProductTabs.tsx, website/src/pages/Features.tsx, website/src/features/copy.ts
  - Fix: 1. ProductTabs.tsx l.135: change `md:block` to `block`.
2. Features.tsx l.97: render a.title through an always-block sentence helper (export ProductTabs' Sentences or add a small features/ helper). Only the work-orders title has two sentences.
3. features/copy.ts, so a line never ends on 'la' or 'se':
   - l.21: 'The whole shop loop, in one place.'
   - l.209: 'Escanea la factura. La orden se escribe sola.'

Check EN and ES at 360 / 390 / 768 / 1024 / 1280 / 1440.
- **PV-04** (WP3, major) — DayReplay plate changes height with the time, so the scrubber and Play/Pause jump 37–62 px while dragging or playing
  - Archivos: website/src/features/DayReplay.tsx
  - Fix: DayReplay.tsx:
- Event paragraph (l.257): change `min-h-[3.2em]` to `min-h-[4.8em] sm:min-h-[3.2em]`.
- Value span (l.294): add `min-h-[2.75em]`, which is 2 lines of leading-snug at 13.5 px.

Verified by CSS injection: the plate stays at 438 px (360/390, EN and ES), 356 (1440) and 350 (1024).

Exact alternative: stack every state text of each cell, and every event text, invisibly in one grid area.
- **AX-01-b** (WP3, major) — Features chip bar: a keyboard-focused chip is left partly off-screen or under the edge mask (only the active chip is revealed)
  - Archivos: website/src/features/FeatureIndex.tsx
  - Fix: FeatureIndex.tsx l.143-159:
- Move the active-chip effect body into bring(li: HTMLElement | null):
  - left = li.offsetLeft − 16; right = li.offsetLeft + li.offsetWidth + 24.
  - If either falls outside [scrollLeft, scrollLeft + clientWidth], call sc.scrollTo({ left: Math.max(0, left), behavior: reduced ? 'auto' : 'smooth' }).
- Keep calling it from the effect.
- Also call it from onFocus on the <ul> (l.159) with (e.target as HTMLElement).closest<HTMLElement>('[data-chip]').

Scrolling to the chip's own snap position keeps proximity snapping from pulling it back. Validated by injection: every chip is fully visible, forward and backward, at 390 and 960.
- **PV-05** (WP3, minor) — Features scrollspy keeps a stale item marked current after an instant scroll jump (reduced effects)
  - Archivos: website/src/features/FeatureIndex.tsx
  - Fix: FeatureIndex.tsx l.45-52: make the existing passive scroll listener also call pick() (rAF-throttled), before the bottom-of-page rule. The existing 'first section below the band → null' rule then applies after any jump. No other change.
- **PV-06** (WP3, minor) — Features index active item uses an ink bar instead of the spec's 2 px brand bar, and its bold weight wraps the ES label mid-scroll
  - Archivos: website/src/features/FeatureIndex.tsx, website/src/features/copy.ts
  - Fix: FeatureIndex.tsx:
- l.111: active classes 'border-brand text-ink'. Drop font-medium so the width never changes. Inactive and hover classes unchanged.
- l.3: update the header comment to 'activo = ink + barra izquierda 2 px brand + aria-current'.
- l.9-10: remove or rewrite the red-budget note.

features/copy.ts l.35 and l.186: put a no-break space before each '·', so a wrapped line never starts with '·':
- 'DVIR · map · notices · reports'
- 'DVIR · mapa · avisos · reportes'

Mobile chips are unchanged: the spec defines only the desktop marker.
- **PF-06** (WP3, minor) — Features at 390 px: the LCP paragraph is wrapped in Reveal (fades from opacity 0), pushing LCP to ~4.1–4.8 s
  - Archivos: website/src/pages/Features.tsx
  - Fix: Features.tsx only.
- Give Area (l.81-121) a `reveal = true` prop.
- When it is false, render both columns as plain <div>s with the same classNames instead of <Reveal>: the text column (l.90) and the visual (l.115, also in the first viewport at 1440).
- In the map (l.153-169), pass reveal={i > 0}. EN and ES share the map.
- Later areas, the support cards and the CTA keep Reveal.

Re-check at 390×844 on /features and /es/features: LCP should be the body paragraph at content render.
- **PV-08-a** (WP3, minor) — Features CTA plate switches to a row at md and squeezes the heading at tablet width ('Míralo con / tu propia / flota.')
  - Archivos: website/src/pages/Features.tsx
  - Fix: Features.tsx l.213: replace md:flex-row md:items-center md:justify-between with lg:flex-row lg:items-center lg:justify-between lg:gap-12. Keep md:px-12 md:py-14. The button group at l.218 already stacks into sm:flex-row under the text.

Optional parity: add shadow-plate and px-5 sm:px-8.
- **CP-05** (WP3, minor) — Cold-chain mock header truncates 'OEM telematics · refreshed every minute' at 390 px
  - Archivos: website/src/home/mocks.tsx
  - Fix: mocks.tsx l.61 (MockHeader right label): replace `min-w-0 truncate` with `min-w-0 text-right leading-snug text-balance`.

At container widths of 520 px and up, every label still fits on one line. The other 8 headers are unchanged at 390, and the Home frame's reserved height does not change.
- **AX-08-b** (WP3, minor) — Mobile Work orders mock truncates the vendor ('Northline Reef…') under text spacing (and at 360 px)
  - Archivos: website/src/home/mocks.tsx
  - Fix: mocks.tsx l.172: remove `truncate` from the vendor span (keep min-w-0), so the vendor wraps within its row.

The WO mock is the initial tab, so any extra line at 360 is laid out before first paint (no CLS). Confirm the Home frame (ProductTabs.tsx:281, min-h-[410px]) still looks right at 360 and 390.
- **AD-05** (WP3, minor) — Features integrations: the 'single red cable' is drawn as two disconnected 33 px red stubs over gray buses
  - Archivos: website/src/features/Integrations.tsx
  - Fix: Integrations.tsx, md and up only.
1. Hub (l.78): change md:before:bg-line-heavy and md:after:bg-line-heavy to md:before:bg-brand and md:after:bg-brand.
2. Draw red bus overlays with each ul's unused ::after (a <ul> may only contain <li>). The hub is centred at the ul's 50% (measured 139 of 278 px).
   - Inputs ul (reefer = index 1): `md:after:absolute md:after:right-0 md:after:w-px md:after:bg-brand md:after:bottom-1/2 md:after:top-[calc((100%-30px)*3/8+10px)]`
   - Outputs ul (index 0): `md:after:absolute md:after:left-0 md:after:w-px md:after:bg-brand md:after:bottom-1/2 md:after:top-[calc((100%-30px)/8)]`
3. Hot chips (l.38): n.hot ? 'border-[1.5px] border-brand md:border md:border-line-strong' : 'border border-line-strong'. Keep the red md:after stubs.
- **AD-04** (WP3, minor) — BridgeMini (Features) typesets WO-2041 differently from its hero twin: sans muted labels and an uppercase footer
  - Archivos: website/src/features/BridgeMini.tsx
  - Fix: BridgeMini.tsx only:
- l.125: dt → `font-mono text-label uppercase text-faint`.
- l.122: add `items-baseline` to the dl grid, so the 10.5 px labels sit on the 13 px values' baseline.
- l.130: remove `uppercase` from the footer so it reads 'Opened by Rigsmith · typed by nobody' (§10.7). Check that the ui.foot string itself is in sentence case.
- **AD-03** (WP3, minor) — Home product mocks stretched to the 1152 px frame: the work-order id column takes 37% of the table and cold-chain temps are left-aligned
  - Archivos: website/src/home/mocks.tsx
  - Fix: mocks.tsx only.
1. WO_COLS (l.139): append `@min-[880px]:grid-cols-[minmax(220px,0.8fr)_72px_minmax(0,1.6fr)_112px_120px]`. The header shares WO_COLS, so it stays aligned. At 220 px the WO column still fits 'WO-2041' plus the FROM REEFER FAULT pill.
2. ColdChainMock: add `@min-[520px]:text-right` to:
   - the SETPOINT and RETURN AIR header spans (l.329-330);
   - the setpoint cell (l.339);
   - the return-air cell wrapper (l.340).
   Apply it only from 520 px: below that, the return cell is the flexible two-line column.
3. Do not change the Spark max-width (l.351).
- **CQ-09-a** (WP3, minor) — `as AreaCopy[]` cast in features/copy.ts turns off checking of area ids, so a typo compiles and crashes /features
  - Archivos: website/src/features/copy.ts
  - Fix: features/copy.ts l.116: `] satisfies AreaCopy[],`. Then run npx tsc --noEmit -p .
- **CQ-13-a** (WP3, minor) — Unused useId import in mocks.tsx
  - Archivos: website/src/home/mocks.tsx
  - Fix: mocks.tsx l.12: import { type ReactNode } from 'react'.
- **HV-02-c** (WP4, major) — Proof and Price H2s break mid-sentence ('…is / simulated. These / numbers aren't.', 'La demo de arriba es / simulada. Estos números no.', 'Se cobra por / unidad. No / por persona.')
  - Archivos: website/src/home/InstrumentBand.tsx, website/src/home/PriceBand.tsx
  - Fix: - InstrumentBand.tsx l.219: title={<Sentences text={t.title} />}
- PriceBand.tsx l.142: <Sentences text={t.title} />

Export the always-block Sentences from Bilingual.tsx (WP4) and reuse it, or copy it locally. It splits on '. ', re-adds the period, wraps each sentence in <span className='block'> and keeps the ' ' between spans, so copy and accessible name are unchanged. EN and ES.
- **CP-01-b** (WP4, minor) — Home PriceBand at ≥300 units shows '300+ units? Volume pricing — talk to us.' with no way to talk while CONTACT_EMAIL is empty
  - Archivos: website/src/home/PriceBand.tsx
  - Fix: PriceBand.tsx:
- Add volumeNoContact: `${ENTERPRISE_FROM}+ units? Volume pricing.` (EN) and `¿${ENTERPRISE_FROM}+ unidades? Precio por volumen.` (ES).
- In volumeNote (l.117-129), render before + link + after only when `contact` is set; otherwise render t.volumeNoContact.
- The invisible ghost reuses volumeNote, so the reserved height stays correct.

Do not add an Enterprise-trial sentence ('Full pricing →' already covers that path). The new ES string goes to ES-REVIEW.
- **CQ-08** (WP4, minor) — FinalCta promises 'English or Spanish' contact whenever an email exists, ignoring FLAGS.spanishSupport (latent truth-gate leak)
  - Archivos: website/src/home/FinalCta.tsx
  - Fix: FinalCta.tsx:
- Import FLAGS next to contactHref (l.24).
- Add talkNoEs: 'Talk to us' (EN, after l.49) and 'Hablemos' (ES, after l.57).
- Inside the existing contact link, render {FLAGS.spanishSupport ? t.talk : t.talkNoEs}. Use the flag as a condition, not with ===, because each flag is typed `false`.

Nothing visible changes today.
- **CQ-06-a** (WP4, minor) — Proof gauges are keyed by their translated label, so EN↔ES remounts them and replays the count-up from 0
  - Archivos: website/src/home/InstrumentBand.tsx
  - Fix: InstrumentBand.tsx l.227-228: t.gauges.map((g, i) => <ProofGauge key={i} g={g} />).

The EN and ES arrays share order and countTo, so useCountUp does not re-run and useInView({ once }) stays satisfied.
- **PV-10-a** (WP4, minor) — Proof gauge tick rail (fixed 128 px) overflows its cell at ≤330 px
  - Archivos: website/src/home/InstrumentBand.tsx
  - Fix: InstrumentBand.tsx l.186: change the rail span classes from 'mt-auto flex items-end gap-[4px] pt-3' to 'mt-auto flex w-full max-w-[128px] items-end justify-between pt-3'.

Verified by injection: at 320 the rails end inside their cells (2.8 px gaps); 390 and 1440 look the same as today (4 px gaps). Do not refactor onto the shared Gauge.
- **CQ-05-a** (WP4, minor) — Proof gauges construct a new Intl.NumberFormat on every count-up frame
  - Archivos: website/src/home/InstrumentBand.tsx
  - Fix: InstrumentBand.tsx l.148-153: cache one formatter per decimals value.
const NF = new Map<number, Intl.NumberFormat>(); function fmtNum(n: number, d: number) { let f = NF.get(d); if (!f) NF.set(d, (f = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }))); return f.format(n) }

The output is identical.
- **CP-04-a** (WP4, minor) — Straight apostrophes in Home EN copy (Compare, PlatformDiagram, Bilingual, InstrumentBand) next to curly ones elsewhere
  - Archivos: website/src/home/Compare.tsx, website/src/home/PlatformDiagram.tsx, website/src/home/Bilingual.tsx, website/src/home/InstrumentBand.tsx
  - Fix: Replace U+0027 with ’ (U+2019); wording unchanged:
- Compare.tsx: l.41 someone’s, l.44 shop’s, l.51 shop’s
- PlatformDiagram.tsx l.45: haven’t
- Bilingual.tsx l.29: Here’s
- InstrumentBand.tsx l.53: aren’t (source consistency)

ES untouched.
- **HV-02-e** (WP5, minor) — ES Pricing H1 breaks mid-sentence on phones ('Por unidad. Todo / incluido. Sin / letra pequeña.')
  - Archivos: website/src/pages/Pricing.tsx
  - Fix: Pricing.tsx, using no-break spaces inside each sentence:
- EN l.21: 'Per asset. All in. No fine print.'
- ES l.26: 'Por unidad. Todo incluido. Sin letra pequeña.'

The third ES sentence keeps one break opportunity, before 'pequeña.', because it needs 293 px and only 288 are available at 320.

Expected result:
- 360–430: 'Por unidad. / Todo incluido. / Sin letra pequeña.'
- 320 only: 'Sin letra / pequeña.'
- Desktop: 2 sentence-aligned lines.

Check EN and ES at 320 / 360 / 390 / 768 / 1440.
- **CP-01-c** (WP5, minor) — Pricing calculator and FAQ prompt visitors to 'talk to us' / 'tell us' with no contact channel while CONTACT_EMAIL is empty
  - Archivos: website/src/pricing/Calculator.tsx, website/src/pricing/Faq.tsx
  - Fix: 1. Calculator.tsx:
   - Add volume.noContact: `${ENTERPRISE_FROM}+ assets? Volume pricing.` (EN) / `¿${ENTERPRISE_FROM}+ unidades? Precio por volumen.` (ES).
   - Use it in the visible span (l.182-192) and in the announce() string (l.114) whenever `mail` is null. The stacked invisible cell keeps the reserved height.
2. Faq.tsx (lowest priority):
   - When contactHref() is null, end the ELD answer at '…built to add yours fast.' / '…sumar el tuyo rápido.'.
   - Append ' Tell us what you run.' / ' Cuéntanos cuál usas.' (l.42, l.82) only when an email exists.

The new ES strings go to ES-REVIEW.
- **PV-08-b** (WP5, minor) — Pricing CTA plate switches to a row at md and squeezes the heading at tablet width
  - Archivos: website/src/pricing/PricingCta.tsx
  - Fix: PricingCta.tsx:
- l.28: change md:flex-row md:items-center md:justify-between md:gap-12 to lg:flex-row lg:items-center lg:justify-between lg:gap-12.
- l.35: change the StartFree className from 'md:w-auto md:flex-none' to 'sm:w-auto lg:flex-none', so the button is not full width when stacked at 640–1023.
- **CP-04-c** (WP5, minor) — FAQ answers use straight apostrophes (reefers', app's)
  - Archivos: website/src/pricing/Faq.tsx
  - Fix: Faq.tsx: l.52 reefers’, l.56 app’s (U+2019). Wording unchanged; ES untouched.
- **CQ-06-b** (WP6, minor) — About numbers band: gauges keyed by translated label replay the count-up on EN↔ES
  - Archivos: website/src/about/ProofBand.tsx
  - Fix: ProofBand.tsx l.156-157: t.gauges.map((g, i) => <ProofGauge key={i} g={g} />).
- **PV-10-b** (WP6, minor) — About gauge tick rail (fixed 128 px) overflows its cell at ≤330 px
  - Archivos: website/src/about/ProofBand.tsx
  - Fix: ProofBand.tsx l.126: change the rail span from 'mt-auto flex items-end gap-[4px] pt-3' to 'mt-auto flex w-full max-w-[128px] items-end justify-between pt-3'. 390 and 1440 look the same as today.
- **CQ-05-b** (WP6, minor) — About gauges construct a new Intl.NumberFormat on every count-up frame
  - Archivos: website/src/about/ProofBand.tsx
  - Fix: ProofBand.tsx l.96-98: use the same per-decimals Map cache as WP4's CQ-05-a. The output is identical.
- **CQ-09-b** (WP6, minor) — `as GaugeData[]` cast in About's ProofBand turns off tone checking, so a typo compiles and crashes /about
  - Archivos: website/src/about/ProofBand.tsx
  - Fix: ProofBand.tsx l.63: `] satisfies GaugeData[],`. Then run npx tsc --noEmit -p .
- **AX-02** (integration, major) — Shift+Tab leaves the focused control under the sticky nav (and under the /features chip bar): no focus offset for sticky headers
  - Archivos: website/src/styles.css, website/src/features/FeatureIndex.tsx
  - Fix: One agent, both files.

1. website/src/styles.css: keep [id] { scroll-margin-top: 88px }. Do NOT add html { scroll-padding-top }. Right below that rule, add:
   main :focus-visible { scroll-margin-top: 88px; }
   main [data-sticky-bar] :focus-visible { scroll-margin-top: 0; }
   @media (max-width: 1023.98px) { main [data-sticky-bar] ~ * :focus-visible { scroll-margin-top: 140px; } }
   These rules are unlayered, and their specificity (0,2,1) beats [id]. The nav sits outside <main>, so focusing it never scrolls the page.
2. website/src/features/FeatureIndex.tsx l.157: add data-sticky-bar='' to the FeatureChips wrapper div. Its next sibling in Features.tsx is the content column, so the 140 px rule reaches it. Optionally add it to the desktop index <nav> (l.95) too.

No change is needed to the inline scrollMarginTop / --fx-anchor in Features.tsx, DayReplay.tsx or Integrations.tsx.

Re-run the forward and backward Tab walks on / (1440) and /features (390, 960):
- every focused control fully visible;
- 0 px jumps on nav and chip focus;
- #anchors still at 88 / 96 / 132 px.

## Diferidos (decisión del dueño, fuera de alcance u opcionales)

- **SPEC-SYNC** — Update the spec text for the deliberate deviations this plan makes: docs/WEBSITE-LIGHT-REDESIGN.md is outside website/. After the fixes land, the owner or orchestrator should update:
- §7.3: time-bounded hash retry instead of 30 frames; Back/Forward restores the position (PV-01, PV-02).
- §14.5: Suspense fallback min-h-[calc(100dvh-4rem)] and an eager NotFound (PF-02).
- §15.1: sw.js precaches HTML-referenced assets; CACHE v2 (PF-03).
- §17.1.c: no `always` on the /assets Cache-Control (PF-08).
- §4.1: new focus scroll-margin rules (AX-02).
- §7.1: new PrefKey 'rs-reload' (PF-01).
- §9.1: sentence break at every width, not only from md (HV-02).
- §10.7: COLD CHAIN pt-4 at ≥1100 (AD-09).
- §14.2: footer Contact shown only with contactHref() (CP-01-a).
- **ES-REVIEW** — Native Spanish review of the strings these fixes add: Owner-gated (§19.11, the pending native review is an accepted decision). Add these new or shortened strings to the review list; this is not a code task:
- PF-01 error panel: 'Esta página no cargó.' / 'Recargar' (EN 'This page didn’t load.' / 'Reload').
- CP-01-b/-c: '¿300+ unidades? Precio por volumen.' and the shortened FAQ ELD answer.
- CQ-08: 'Hablemos'.
- AX-09: aria-label 'Idioma'.
- **GAUGE-FORKS** — Merge the WP4/WP6 ProofGauge forks back into Foundation's Gauge/Cluster (instrument.tsx), delete the unused primitives, or fix the shared Gauge's label truncation (parts of CQ-05 and PV-10): Not a visible defect:
- Foundation's Gauge/Cluster are unused and tree-shaken. The 'UNITS IN PRODUC…' truncation at 390 exists only in that unused component.
- §0.2 explicitly allows local forks, and both files document why (2-line labels, dl semantics).
- Merging would touch F, WP4 and WP6 for no visible gain. The optional instrument.tsx:84 rail change has no effect while the component is unused.
- **CQ-13-photos** — Delete the deprecated PHOTOS export from config.ts (part of CQ-13): Contradicts the spec: §7.2 and F's acceptance in §17.1 ('PHOTOS sigue exportado') keep it exported as @deprecated. It has no runtime impact: no importer, tree-shaken, and no unsplash URL in the build.
- **CQ-09-opt** — Replace `as Chip[]` / `as Step[]` / `as Item[]` with `satisfies` in PlatformDiagram.tsx (WP4) and in FirstThirtyDays.tsx and Faq.tsx (WP5): Optional hygiene: these casts only hide missing string fields and cannot crash (verified). Not worth churning accepted WP4/WP5 files in this pass; the casts that can crash are fixed in CQ-09-a and CQ-09-b.
- **CQ-03-timing** — Unify the ratchet snap-back timing between FinalCta (416/1056 ms) and About's TheName (260 ms): Not a defect. §9.9 sets snap times only for FinalCta. About's 260 ms (the moment the wrench crosses 0°) is a documented WP6 choice the spec leaves open. The real CQ-03 bug, hover dead after a click, is fixed by MC-01.
- **AX-06-dialog** — Move focus into the mobile menu sheet / make it role=dialog aria-modal (part of AX-06): Not a defect. Focus staying on the visible 'Close menu' toggle, a Tab loop through the 5 items, and Esc returning focus together form the APG disclosure-navigation pattern, which is what §14.1 asks for. Only the inert background and the dangling aria-controls are fixed (AX-06 in F).
- **AD-04-others** — Retypeset the hero, Forge and Bilingual work-order cards to one shared recipe (part of AD-04): Rejected by verification:
- The Forge card is a cost breakdown; sans labels read better there than 10.5 px mono caps.
- Bilingual's mono WO id is allowed by §5.1.
- Changing the hero labels to 10.5 px / .12em risks label wrapping in the tight 1440×900 first-viewport instrument.
Only BridgeMini, the hero's static twin, is aligned (AD-04 in WP3).
- **AD-03-spark** — Remove the Spark max-w-[200px] and rebalance the Parts/PM mocks at 1152 px (part of AD-03): Rejected. Without the cap, the trend lines become 714×18 px flat rules and CI2244's rise almost disappears (sim-cc-1440.png). The full-width frame is spec-mandated (§9.4), so some empty space is inherent. Only the WO column rebalance and the right-aligned temps are kept (AD-03 in WP3).
- **CLEANUP-OPT** — Remove now-redundant local workarounds: Pricing's useMountHashScroll (WP5) and TheName's settle()/playKey reset (WP6): Optional after PV-01 and MC-01 land. Both workarounds are harmless if kept, and removing them touches accepted files for no visible change.

## Dependen del dueño (verificación)

- **CQ-12** — Values with a single source (price and trial, PROOF numbers, motion tokens) are re-typed as literals: Depends on §19.2 (the PROOF numbers and snapshot date) and §19.3 (price, minimum and trial). There is no defect today.

The literals are the spec's own copy: §14.4 for the meta tags, §13.1 for the About story, §11.2 for the DayReplay subtitle. index.html's meta (§17.1.a) cannot import constants at all.

'five terminals' / 'cinco terminales' and 'Thirty days' are written as words. Interpolating PROOF.terminals or TRIAL_DAYS would change the text, so the finding's claim that the text stays identical is wrong.

The motion literals equal their tokens, so that part is not a defect:
- 360 ms + cubic-bezier(0.2, 0.7, 0.2, 1) = --dur-quench + --ease-out-soft
- 340 ms = --dur-slow
- 3100 = DUR.forge

## Refutados (falsos positivos, no tocar)

- **CQ-07** — Home PriceBand re-implements the /pricing range control, and the two behave differently: The duplication is allowed by §0.2. §9.8 and §12.1.3 specify two different calculators (copy 'units' vs 'assets', different layout and notes) that never appear on the same page. None of the four divergences produces a defect:

(1) Calculator's `fast` flag staying true after a drag cannot be observed. Every later input sets it explicitly: Arrow keys set it true, PageUp/PageDown/Home/End set it false, and pointerdown sets it true.

(2) PageUp roll speed is a documented per-component choice (Calculator.tsx:95-96). §9.8 only asks for a fast roll while dragging.

(3) PriceBand's simple `${pct}%` fill edge always sits under the opaque 22 px thumb. The offset is 22·(0.5−f) px, never more than the 11 px radius, so it is invisible.

(4) PriceBand's polite live region announces only the newly shown note, once per threshold crossing. That is acceptable.

Moving the range model into lib/ would touch Foundation, WP4 and WP5 for no change a visitor could notice.
- **CQ-10** — The product-UI language rule (FLAGS.productUiEs → which copy, plus the lang attribute) is implemented three times: The three implementations behave identically. ShopBoard.tsx:85/103 and WorkOrder.tsx:84 derive the same product language and the same lang attribute as features/productUi.ts:12-21, all from the single FLAGS.productUiEs, so flipping the flag switches all of them together.

§8.1 places the rule, and the ready ES strings, in each component, so checking a flag flip is per component either way. Moving the hooks into i18n.tsx would touch Foundation, WP1, WP2 and WP3 for zero change in behaviour.
- **CQ-11** — BridgeMini re-types WO-2041 instead of reusing the bridge model and product copy: I compared BridgeMini's static WO-2041 field by field against the hero's PRODUCT copy and model. EN and ES match exactly: 'CI2244 · reefer trailer', 'Temp deviation · sev 3', 'set 34.0°F · return 48.6°F · mode Continuous', 'Check reefer unit immediately', '2:14:52 a.m. · by Rigsmith', the footer, and the 'FROM REEFER FAULT' pill.

§11.1 defines BridgeMini as a separate static figure, and the copy is fixed by the spec. Building it from experience/bridge's reducer and copy would tie WP3's Features chunk to WP1's internals for no visible gain.
- **CQ-14** — sw.js: app-shell assets are never precached, precached SHELL extras are never served, and cache writes are not tied to event lifetime: sw.js is the spec's exact 'minimal service worker' (§15.1) plus a correct isHtml guard. Measured on the scratch build with the SW registered on 127.0.0.1:
- after one visit, the cache holds the 4 SHELL entries;
- after a second visit, it also holds the entry JS, the CSS and 3 fonts;
- an offline reload of '/' renders the H1.
That is exactly §18's check ('/' works offline after one visit).

Precaching the hashed assets would need build-time manifest injection or a page-to-SW message, which is new machinery beyond the spec's minimal SW. Caching the SHELL extras without serving them is harmless. The cache.put that is not wrapped in waitUntil is a theoretical nit: the SW stays alive far longer than a millisecond-scale write.
- **CQ-15** — Missing Segmented and Pill props are patched by styling Foundation internals: This is a local adaptation allowed by §0.2, driven by the hero's red budget (§4.4 rule 6, §17.2) and the 44 px touch targets (§10.9). Checked in the browser: the hero severity tick computes to ink, rgb(24, 24, 27), while the footer Segmented keeps brand red, rgb(225, 25, 0), so the override works.

The outline badge reproduces Pill's box exactly: 8 px padding + 1 px border = 9 px horizontally, and 2 + 1 = 3 px vertically.

The primitives' signatures are frozen by §7, so a silent change to Segmented's DOM is hypothetical. Adding props would touch Foundation and the centerpiece at final QA with no visible change.
- **HV-04** — ProductTabs frame jumps 74 px on mobile when 'Unit profile' is selected: The growth reproduces: at 390 the frame is 454 px for 7 tabs and 528 for Unit profile. It also varies elsewhere: at 360, Work orders 479 and Unit profile 513; at 600, Unit profile 559; all 400 at ≥767. It is still not a defect worth routing:
1. It only happens after the visitor's own tap or arrow key. Input-initiated shifts are excluded from CLS, so the §16.1 budget is unaffected. The tab row and the frame top stay put; only the caption and link below move.
2. It is a documented WP3 trade-off (ProductTabs.tsx:277–280: reserve = the initial tab, and only Unit profile grows about 75 px after the click). It is inside §9.4, which asks for a reserved min-h ≥380 and lets mocks reflow on mobile.
3. The primary fix makes things worse. Simulated at 390 with min-h 484, all 8 tabs become 528 px for every phone visitor: the PM tracker rows grow from about 76 to about 94 px each, a sparse 4-row list, which works against §2.2 (mocks should look like the app, at cockpit density).
4. The alternative, a compact UnitProfileMock below the 600 px container, would have to drop the facts' sub-lines (about 64 px). Those lines tie the brake defect to WO-1201, so this is a redesign of the mock, not a bug fix.

Also, the '7 of 8 tabs equal' premise only holds at 390.
- **PV-09** — Internal page heroes sit at different heights (H1 jumps 16 px when switching pages): The numbers reproduce. Eyebrow top / H1 top:
- 1440: Features 129/158, Pricing and About 145/174.
- 390: Features 129/158, Pricing and About 113/142.

But §11.1.1 explicitly specifies the Features header as `py-16`, so the proposed change (pt-12 md:pt-20 on Features) contradicts the spec. The three headers are also built differently: Pricing is centered (H1 at x=321), About is a 5/7 split, Features is left-aligned with the index. No element keeps the same place across pages for it to visibly jump. A 16 px top-padding difference between different page layouts is taste, not a defect. No change.
- **AX-07** — Known issue confirmed: logo hover still attaches the rsRatchet animation under reduced effects: The only evidence is the computed animationName. Nothing visible happens (ax07-ratchet.mjs, real mouse hover on the nav logo, computed transform of .rs-wrench sampled every animation frame for about 2 s):
- **Full effects:** 30 of 50 frames rotated (the ratchet runs as intended).
- **OS reduced:** 0 of 122 frames had a non-identity transform.
- **Footer toggle on Reduced:** 0 of 122.

The 1 ms / single-iteration collapse is the spec's own reduced-effects mechanism: §4.1 verbatim CSS, and §6.5 says 'CSS: html[data-effects='reduced'] mata transiciones/animaciones'. Nothing listens for animationend/animationiteration on the wrench (grep), so there is no functional side effect either. 'Sin ratchet' is met as rendered. Adding `animation: none` would be harmless but fixes nothing a user can see.
- **AD-07** — PriceBand plate: invisible note slot leaves a 62 px hole above the CTA at the default 100 units: The 62 px gap is reproducible (a 26 px reserved slot plus mt-4 and mt-5).

But the plate follows the content order §9.8 lists: 'total con Odometer, líneas de mercado y ahorro, notas condicionales, StartFree + link'. The reserved slot is required so the conditional notes don't shift the layout (§16.1, CLS).

I simulated the proposed move. It does not remove the empty band, it relocates it: the gap between the $300 total and the divider grows to 54 px, and the CTA sits 20 px under 'You keep' (pb-1440-sim.png).

The current spacing reads as normal separation before the CTA. This is a taste call, and the fix contradicts the order the spec gives.
- **MC-02** — Under reduced effects, hovering any logo mark still starts rsRatchet (1 ms): The observation reproduces (mc02.mjs), with the same result for the OS setting and the footer toggle. Hovering the nav logo or the static FinalCta mark under reduced effects gives `animation-name: rsRatchet`, `animation-duration: 0.001s` and start/end events.

It is not a defect:
- **It is the spec's own CSS.** styles.css is byte-identical to the verbatim §4.1 file (I ran a diff), and §17.1 item 1 requires it "exactamente como §4.1". The 1 ms override is the spec's chosen §6.5 mechanism ("html[data-effects='reduced'] mata transiciones/animaciones").
- **Nothing visibly moves.** I sampled the wrench transform every frame for 500 ms during the hover: 0° over 32 frames in both modes, so §6.5's "sin ratchet" holds.
- **Nothing reacts to it.** No code listens to these events under reduced effects. FinalCta and TheName render static, non-button marks, no startRun runs, and no sparks canvas mounts.

The proposed rule would change a verbatim spec file with no visible benefit.
- **MC-04** — Hand-typed duration/easing literals bypass the DUR/EASE tokens; three non-token easings: I checked every cited line. None is a defect.

1. **Literals equal to the tokens:** 0.12, 0.22, 0.34, duration-[340ms], and Hero's `opacity 360ms cubic-bezier(0.2, 0.7, 0.2, 1)`. These match DUR.strike, DUR.mid, DUR.slow and DUR.quench with EASE.outSoft. The Strike sites already use EASE.strike with the spec's 80 ms stagger, so nothing renders differently.
2. **'ease-out' and 'linear' WAAPI calls:** the Hero LED halo (1.2 s), the BridgeRule ring flash (220 ms) and the Forge flare. These are keyframed opacity flashes whose shape comes from the offsets. The spec fixes only their durations (§9.1, §10.5, §9.3), and the code matches them.
3. **duration-200:** used on the Nav hairline, the PlatformDiagram dimming and the FAQ "+" icon. These are small transitions the spec does not specify.

§6.1 defines tokens but has no rule forbidding literals. The spec itself prescribes timings that are not tokens: Stamp 160 ms, firebox flare 160 ms, Bilingual roll 260 ms, Odometer 250 ms, Nav CTA 300 ms, Forge spring-back 300 ms, LED 1.2 s, return-to-band 2 s. So calling the tokens the "single source" overstates the spec.

The fix would touch 7 files across 5 owners at final QA with no visible change, so it is churn that adds regression risk. At most it is a cleanup for after launch.
- **PF-05** — Home's first render is one 600–870 ms main-thread task at 4x CPU (188 ms at 1x): all 9 sections are built and laid out before the H1 can paint: **The long task exists.** In my clean runs it was about 140 ms at 1x and 558–663 ms at 4x. Loaded runs are noise, up to 2–3.8 s at both sizes; my one apparent 390 px penalty vanished when desktop and mobile runs were alternated at low load (612 vs 584 ms).

**But §16.1's budget is met.**

| Condition (Home, low load) | LCP (H1, or the hero lead at 390) |
|---|---|
| 1x, no throttling | 0.40–0.43 s |
| 4x, no throttling, 1440 | 1.01–1.15 s |
| 4x, no throttling, 390 | 1.06 s |
| 1x + Fast 4G | 1.04 s |
| 4x + Fast 4G, 1440 | 1.44–1.48 s |

The budget is LCP ≤ 1.8 s on mid 4G. §16.1 has no TBT or long-task budget, and the JS budget is met (147.9 KB of 160).

**The proposed fix would make things worse.** A `<Deferred>` that mounts 7 sections on requestIdleCallback would run during El Puente's 4.3 s autoplay: rIC fires in the idle gaps between autoplay frames, and the IntersectionObserver variant with a 1-viewport margin mounts InstrumentBand and Forge right away anyway. Most of today's 600 ms (4x) commit and layout would then freeze the centerpiece mid-animation.

It also adds new risks:
- deep links to #forge, #product, #price and #start;
- find-in-page;
- reserved heights that differ by language and viewport.

The gain (≈100–300 ms earlier LCP, total blocking unchanged) does not justify changing the Home composition.

## Compuerta

No corrió en la Mac: hay que correr la compuerta final de la spec §18 (ver docs/WEBSITE-HANDOFF.md §2).
