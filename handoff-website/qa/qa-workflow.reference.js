export const meta = {
  name: 'rigsmith-global-qa',
  description: 'Rigsmith light site: cross-cutting QA in 8 dimensions, adversarial verification, triage by file owner, parallel fixes, integration, final release gate',
  phases: [
    { title: 'Review', detail: '8 independent QA dimensions over every route (read-only)' },
    { title: 'Verify', detail: 'an adversarial skeptic per dimension reproduces every finding' },
    { title: 'Triage', detail: 'dedupe, resolve conflicts, route each item to exactly one file owner' },
    { title: 'Fix', detail: 'one fixer per owner group in parallel (disjoint files), then cross-owner integration' },
    { title: 'Gate', detail: 'release gate: tsc, tests, greps, real dist build, all routes x 3 sizes, regressions' },
  ],
}

const REPO = '/Users/admin/Documents/rigsmith'
const SITE = REPO + '/website'
const SPEC = REPO + '/docs/WEBSITE-LIGHT-REDESIGN.md'
const SP = '/private/tmp/claude-501/-Users-admin-Documents-rigsmith/1b08fe27-4fbf-4e27-851f-68e492e7d0ef/scratchpad'
const QA = SP + '/qa'

const OWN = {
  F: 'website/index.html, website/vite.config.ts, website/tsconfig.json, website/nginx.conf, website/public/**, website/src/styles.css, website/src/ui.ts, website/src/main.tsx, website/src/App.tsx, website/src/config.ts, website/src/components/**, website/src/lib/**, website/src/home/instrument.tsx, website/src/pages/Home.tsx, website/src/pages/NotFound.tsx',
  WP1: 'website/src/home/Hero.tsx, website/src/experience/bridge/**',
  WP2: 'website/src/home/Forge.tsx, website/src/experience/forge/**',
  WP3: 'website/src/home/ProductTabs.tsx, website/src/home/mocks.tsx, website/src/pages/Features.tsx, website/src/features/**',
  WP4: 'website/src/home/InstrumentBand.tsx, website/src/home/PlatformDiagram.tsx, website/src/home/Bilingual.tsx, website/src/home/Compare.tsx, website/src/home/PriceBand.tsx, website/src/home/FinalCta.tsx',
  WP5: 'website/src/pages/Pricing.tsx, website/src/pricing/**',
  WP6: 'website/src/pages/About.tsx, website/src/about/**',
}
const OWNERS_TEXT = Object.entries(OWN).map(([k, v]) => '- ' + k + ': ' + v).join('\n')

const CTX = `You are part of the FINAL QA team for the light-theme redesign of the Rigsmith marketing website (Vite 5 + React 18 + TypeScript + Tailwind v4 + motion 11) at ${SITE}. Foundation and all six work packages (WP1 Hero + El Puente, WP2 La Forja, WP3 Product tabs + Features page, WP4 Home narrative, WP5 Pricing, WP6 About) are built; each package was independently reviewed and fixed in isolation. Your job is cross-cutting QA of the whole site as ONE product: it is the owner's showcase (they asked for "un sitio genial": a light palette with an impactful touch, plus an interactive experience).

THE SPEC IS THE SINGLE SOURCE OF TRUTH: ${SPEC} (written in Spanish; public copy is EN + ES exactly as written there). Read §0-§8 and §14-§18, plus the sections relevant to your role. Spec beats intuition; where it is silent, choose what best serves the concept and say so. Product facts: ${REPO}/PRODUCT.md. Shared-API digest: ${SP}/foundation-api-digest.md (then read the real source; never guess an API).

Decisions already taken (never report these as findings):
- The ES tagline is "Tu flota, forjada como se debe." (owner decision).
- Owner-gated items (§19) are not bugs: CONTACT_EMAIL is empty (so no "Talk to us"), every FLAGS.* is false, the PROOF numbers and snapshot date, pricing values ($49 minimum, Enterprise from 300), the generic "OEM reefer telematics", the four fictional vendors, the APP_URL host, the pending native Spanish review. Report only a concrete UX defect they cause (for example a link that lands on an empty anchor).
- WP1: after the visitor completes the work order at 1440x900, the closure and its CTA may fall below the fold (accepted: the visitor has interacted).
- The Home PriceBand range keeps min 10 / step 5 per §9.8 (16 and 17 being unreachable is accepted).
- The red budget (§4.4 rule 6) is counted BY ROLE: at most 3 red zones per viewport = primary CTA, alarm zone, selection. A spec-mandated red element counts within its role (the hero LED and the WO badge/hallmark belong to the alarm story; the §9.2 accent gauge LED + ticks are one zone). The Rigsmith logo mark does not count.
- shot.mjs now emulates the browser language (default en-US). The Spanish hint bar ("¿Prefieres español?") appears only for es-* browsers on EN pages (use --lang es-419) — intended.
- The dev-only console warning from motion about reduced motion is not an error.

Environment:
- macOS, no git. Node: export PATH="$HOME/.local/node/bin:$PATH". ALWAYS cd ${SITE} before node/npm/npx. Never npm install, never add dependencies, never edit package.json, package-lock.json or Dockerfile, never write outside website/ except your scratch folder ${QA}/<YOUR_LABEL>/ (mkdir -p). Reading anything in the repo is fine.
- Commands: npx tsc --noEmit -p .  |  npm run test  |  npx vite build --outDir "${QA}/<YOUR_LABEL>/dist" --emptyOutDir (never the default dist/ unless your role explicitly says so).
- The Vite dev server (HMR) is ALREADY running at http://localhost:5175 — use it; never start or kill it. Only if it is down twice, 30 s apart, start it with: (cd ${SITE} && nohup npm run dev -- --port 5175 --strictPort > ${QA}/devserver.log 2>&1 &) — --strictPort makes a duplicate start fail harmlessly.
- Routes: / /features /pricing /about, /es /es/features /es/pricing /es/about; 404s: /no-such-unit and /es/no-existe.
- Visual tool: node "${SP}/shot.mjs" <url> <out.png> [--size 1440x900,390x844] [--full] [--reduced] [--dark] [--lang en-US|es-419] [--cpu 4] [--wait ms] [--scrollto y] [--selector css] [--eval "async js body; return value"]. It prints JSON {files, logs}: console errors/warnings/exceptions plus your eval's return value. Open every PNG you need with the Read tool to actually LOOK at it. Each run starts with a fresh profile (no storage persists). --reduced emulates the OS setting from first paint; to test the footer Effects toggle, click its 'Reduced' option inside --eval (it applies live). Overflow check: "return document.documentElement.scrollWidth > innerWidth". For custom CDP scripts (keyboard walks, perf traces, network logs, https), copy shot.mjs into your scratch folder and adapt it.
- Run browser jobs ONE AT A TIME (8 threads / 16 GB shared by up to 6 agents); prefer viewport shots with --scrollto over giant --full captures. If a timing-sensitive check looks off, re-run it before concluding (the machine can be loaded).
- NEVER use the in-app browser pane tools (mcp__Claude_Browser__*): that pane is the user's live view.

File ownership (spec §17.0, paths relative to the repo) — used to route fixes:
${OWNERS_TEXT}`

const RULES = `REVIEWER RULES
- READ-ONLY for project files: never create, edit or delete anything under ${SITE}. Screenshots, scripts and builds go in ${QA}/<YOUR_LABEL>/.
- Report what is actually wrong, or clearly below the spec or a showcase-quality bar, with evidence you produced yourself. No speculation, no padding, no duplicates: one finding per root cause, listing every place it shows up.
- Each finding: id (your prefix + two digits, e.g. HV-01), severity (blocker = broken, incorrect, false claim, accessibility failure or a spec violation users will see; major = clearly below the spec or the quality bar; minor = polish), title, route (route + size + language where seen, or 'code'), files (website/... paths the fix must touch, best effort), evidence (file:line, screenshot path, eval output, measured numbers), fix (concrete, minimal, spec-consistent).
- coverage: state exactly what you checked (routes x sizes x languages, scripts run) and anything you could not check.`

const DIMS = [
  {
    key: 'home-visual', prefix: 'HV', label: 'qa-home-visual', title: 'Home visual and layout as one page',
    body: `DIMENSION: Home visual and layout, judged as ONE page (/ and /es). ID prefix HV-. Your label: qa-home-visual.
Spec: §2, §5 (type, rhythm, radii, elevation, focus), the §9 intro (band rhythm) and §9.1-§9.9, §10.7, §10.10, §16.1 (CLS).
Check, with screenshots you actually look at:
1. Every section in place at 1440x900 and 390x844, EN and ES — step down the page one viewport at a time with --scrollto and a --wait long enough for autoplays to finish — plus 1280x800, 1024x700 (the Electron minimum: layout must be correct from 1024x700, §15.2), 768x1024 and 360x740; spot-check 320x640.
2. Cross-section cohesion, which the package reviewers could not see: the band rhythm (bg / white band alternation), consistent vertical spacing between sections, one section-head system (faint eyebrow + H2 scale + lead width) used consistently, the same container width, gutters and left edges, consistent card radii, borders and shadows (§5.3-§5.4), button sizes, icon weights, hairlines; no double borders or awkward gaps at section boundaries; how the page ends (FinalCta into Footer).
3. First viewport: at 1440x900, EN (/ with --lang en-US) and ES (/es), the H1 sits on two lines and the whole instrument is visible. With --lang es-419 on / the hint bar appears: note how far it pushes the instrument (informational unless it breaks the layout).
4. Text: no clipping or overlap, no awkward mid-phrase wraps (known candidate: the hero microcopy at 768-1023 px wraps '… then $3 / per asset/mo'), balanced headlines without orphans, longer Spanish strings still fit, tabular numerals where values change.
5. Horizontal overflow at every size (scrollWidth > innerWidth) and elements that extend past the viewport even when clipped.
6. Anchors: 'Watch it happen' and every other in-page link lands with the target heading visible below the 64 px sticky nav (scroll-margin).
7. CLS: PerformanceObserver('layout-shift', buffered) total across load plus a full scroll at 1440 and 390 (budget ≤0.02); name the shifting elements.
8. States: hover and focus visuals of buttons and cards (trigger via --eval: element.focus(), pointer events), ProductTabs switching without a frame jump, the Bilingual flip, the PriceBand Odometer without layout shift.
Known issues to confirm or refute: the hero microcopy wrap at 768-1023 px; the WP1 chip on the right covering a few px of the return line late in long sessions (cosmetic).`,
  },
  {
    key: 'pages-visual', prefix: 'PV', label: 'qa-pages-visual', title: 'Features, Pricing, About, 404: visual, layout, navigation',
    body: `DIMENSION: Features, Pricing, About and 404 — visual, layout and navigation, EN + ES. ID prefix PV-. Your label: qa-pages-visual.
Spec: §5, §11, §12, §13, §14 (Nav, Footer, 404, Meta, scroll), §15.2 item 5.
Check, with screenshots you actually look at:
1. Each page in place at 1440x900, 1024x700, 768x1024 and 390x844 (EN and ES), stepping down with --scrollto; spot-check 360x740 and 320x640. Horizontal overflow at every size.
2. Cohesion with the Home: the same section-head system, spacing rhythm, card styles, button sizes and container widths; the page heroes feel like one family.
3. Nav and Footer on every page: active state (ink underline, never red), the CTA ink/red switching (§14.1), the mobile menu at 390 and 768 (opens, Esc closes and returns focus, body scroll locked, contents translated), LangSwitch preserves path and hash, footer links (Integrations → /features#integrations; Contact → /about#contact lands on an empty anchor while CONTACT_EMAIL is empty — the fix is to hide that footer link until contactHref() exists), the footer Effects toggle layout.
4. Deep links on a COLD load (each shot.mjs run is a fresh profile): /features#integrations, /pricing#calculator, /pricing#faq, /about#rig, /es/pricing#calculator, /es/features#integrations — the target must end up visible below the sticky nav. Also client-side navigation: a route change scrolls to the top; browser back restores the position. Known issue to confirm: components/ScrollManager.tsx gives up after 30 frames, so cold-loaded deep links can stay at the top.
5. Features: sticky index + scrollspy at 1440 and 1024; sticky chip bar at 390 without page overflow; DayReplay; UnitDiagram hover/focus cards never clipped off-screen at 1024 and 390.
6. Pricing: plates, calculator, 30-day rail, FAQ open/close. About: the rig elevation legible at every size, callouts as a numbered list on mobile, the proof plate. Known issue to confirm: the shared Gauge (src/home/instrument.tsx) cuts long labels at 390 px.
7. 404 in EN and ES: copy per §14.3, grid + still control dot, the link goes back to the home of the right locale.`,
  },
  {
    key: 'a11y', prefix: 'AX', label: 'qa-a11y', title: 'Accessibility and keyboard (WCAG 2.2 AA)',
    body: `DIMENSION: Accessibility and keyboard (WCAG 2.2 AA) across all routes. ID prefix AX-. Your label: qa-a11y.
Spec: §4.3-§4.4 (contrast), §5.5 (focus), §8.1 (lang), §10.9, §14.1 (skip link, menu), and each section's accessibility notes.
Write CDP scripts (template: shot.mjs) and run them on all 10 routes (EN + ES + both 404s):
1. Structure: exactly one h1, no skipped heading levels, landmarks (header/nav/main/footer; multiple navs carry distinct labels), no duplicate ids, every aria-controls/aria-labelledby/aria-describedby target exists, no positive tabindex, every interactive element has an accessible name (no empty buttons or links; icon-only buttons labelled), ranges have labels and aria-valuetext where values need units, decorative SVGs aria-hidden and meaningful ones role=img with a name, html lang en/es, product-UI containers lang=en on /es, the Spanish tech note lang=es.
2. Contrast: compute every visible text node's colour against its effective background (walk ancestors to the first opaque background; flag text over gradients or images for a manual check): 4.5:1 for normal text, 3:1 for ≥24 px or ≥18.66 px bold. Non-text UI (control borders, range tracks and thumbs, toggle states, focus rings) ≥3:1 (§4.4 rule 4). Do it at 1440 on all routes and at 390 on / and /pricing. Report each failing selector with the measured ratio.
3. Keyboard: a full Tab walk of / (EN) and /es recording each focused element (tag, accessible name, rect, whether it is in the viewport, whether a visible focus indicator exists — computed outline/box-shadow — and whether it is hidden under the 64 px sticky nav). The order must follow the visual order; no traps; the skip link is the first stop and moves focus to #main. Operate every demo by keyboard: El Puente (break-it buttons, rule toggle, severity, chart range/stepper, Schedule → Start → Complete, reset), La Forja (forge / forge again), ProductTabs (arrows/Home/End), the Bilingual radiogroup (arrows), the PriceBand range (arrows/PageUp/PageDown), PlatformDiagram focus highlighting, the FinalCta mark (Enter/Space). Then the key widgets on /features (index, chip bar, DayReplay range with PageUp/PageDown between events, UnitDiagram zones + Esc), /pricing (calculator ±5/±50, FAQ Enter/Space) and /about (mark button). Mobile menu at 390: focus moves in, Esc closes and returns focus.
4. Live regions: list every aria-live / role=status / role=alert region per route. They must be empty on load and speak only on events, with coalesced messages (record textContent changes during an El Puente autoplay and a forge run).
5. Touch targets at 390x844: ≥24x24 for everything (WCAG 2.5.8) and ≥44x44 where the spec demands it (menu button, El Puente stepper, primary buttons).
6. Reflow at 320x640 (WCAG 1.4.10): no two-dimensional page scrolling. Text-spacing override (WCAG 1.4.12: line-height 1.5, letter-spacing .12em, word-spacing .16em, paragraph spacing 2em via an injected style): nothing clipped or overlapping on / and /pricing.
7. Reduced motion: --reduced (OS) shows final frames with no autoplay, sparks or loops; the footer shows 'Reduced · set by your system' / 'Reducidos · lo pide tu sistema' with 'On' disabled; the footer toggle switches effects live.
Known issue to confirm: under reduced effects the global .rs-logo:hover rule still attaches the rsRatchet animation (forced to 1 ms).`,
  },
  {
    key: 'perf-pwa', prefix: 'PF', label: 'qa-perf', title: 'Performance, production build, CSP, PWA, native readiness',
    body: `DIMENSION: Performance, production build, CSP, PWA and native (Electron) readiness. ID prefix PF-. Your label: qa-perf. Ports reserved for you: 4180 (http) and 4443 (https). Kill every server you start (by PID) before you finish.
Spec: §15 (PWA, and the Electron requirements in §15.2), §16 (budget, code rules, CSP), and §17.1's notes on fonts and the service worker.
Check:
1. Build: npx vite build --outDir "${QA}/qa-perf/dist" --emptyOutDir. Sizes with gzip -9: the initial JS of / (entry + every chunk actually requested when loading /), each lazy route chunk ≤45 KB, CSS ≤18 KB — compare with §16.1 (initial JS ≤160 KB). Which font files are actually downloaded on / and /es (should be latin only; Spanish accents are in latin); preload tags correct (as=font, type, crossorigin) and used (no 'preloaded but not used' warnings).
2. Runtime on the production build (npx vite preview --outDir <your dist> --port 4180 --strictPort, in the background): LCP and CLS per route at 1440x900 and 390x844 with --cpu 4 (PerformanceObserver, buffered); long tasks during load, during the El Puente autoplay and during a forge run; click-to-next-paint for 3-4 key interactions (proxy for INP ≤150 ms); idle cost once everything settles — instrument requestAnimationFrame/setTimeout/setInterval with Page.addScriptToEvaluateOnNewDocument and count callbacks over 3 s while idle at the top, mid-page and at the footer (should be ~0); rAF stops when the tab is hidden and when demos are off-screen; navigate client-side between routes 10 times and compare the JS heap (Runtime.getHeapUsage) for leaks; no console errors or warnings in production.
3. CSP: write a tiny Node static server (in your scratch folder) with SPA fallback that sends the exact CSP header strings from website/nginx.conf (and the /sw.js one); load every route and collect securitypolicyviolation events and CSP console errors. dist/index.html must have no inline scripts; no runtime eval or new Function.
4. PWA: manifest fields (name, short_name, start_url, scope, display, light theme_color/background_color, icons 192/512 including a maskable purpose) and the icons' real pixel sizes (sips -g pixelWidth -g pixelHeight); apple-touch-icon; theme-color meta. Service worker: canUseServiceWorker() requires https — create a self-signed cert with /usr/bin/openssl, serve your dist over https on 4443 with your Node server, launch Chrome (a copy of shot.mjs) with --ignore-certificate-errors, and verify registration, control after a reload, an offline reload of / and /es (Network.emulateNetworkConditions offline) and an offline client-side navigation to /features; the HTML caching strategy matches §15.1 (no stale HTML forever); the isHtml guard.
5. Electron readiness (§15.2): zero external requests at runtime (log Network.requestWillBeSent on every route: everything same-origin), no window.location assignments that leave the site, BrowserRouter with absolute routes, storage only via lib/storage, experience/bridge and experience/forge never import react-router nor touch window at module top level, layout correct at 1024x700, nothing hover-only.
6. nginx.conf: /assets/ Cache-Control immutable uses 'always' (it then also applies to 404s — drop 'always' there); CSP strings identical across blocks; headers lost through add_header inheritance in nested locations; gzip types; SPA fallback; consistent with the Dockerfile's build path.`,
  },
  {
    key: 'code', prefix: 'CQ', label: 'qa-code', title: 'Code quality, correctness and cross-package consistency',
    body: `DIMENSION: Code quality, correctness and consistency across packages. ID prefix CQ-. Your label: qa-code.
Read ALL of website/src (about 98 files) plus index.html, vite.config.ts, public/sw.js and nginx.conf. Spec: §7 (shared primitives contract), §8.1 (i18n mechanism), §15.2, §16.2 (code rules).
Check:
1. React correctness: effect dependencies; cleanup of timers, rAF, listeners and observers; StrictMode double-mount safety (dev runs StrictMode); stale closures in rAF/timer callbacks; setState after unmount; keys; refs.
2. State machines and pure logic: the bridge reducer/model, the forge timeline, pricing/calc, dayEvents — edge cases and invariants (read the tests; run npm run test).
3. TypeScript: any, unsafe casts, non-null assertions hiding real nulls, ts-ignore.
4. Cross-package duplication that should use shared primitives (reduced-effects checks, in-view/IntersectionObserver hooks, range-input keyboard handling, number or price formatting outside lib/format and lib/pricing, local copies of tokens), and local workarounds that become dead once a Foundation fix lands (for example WP6's workarounds for the Logo and Gauge quirks).
5. Dead code: unused exports, files and CSS classes in styles.css; the deprecated PHOTOS export in config.ts (is it still used?); stale comments that contradict the code (main.tsx says LazyMotion is non-strict because old sections still use motion.* — if no motion.* component remains, LazyMotion should become strict).
6. Tailwind v4 validity: collect every class token used in TSX/TS (className strings, helper args, template strings) and verify each utility actually exists in the built CSS (build to your scratch dist and search the generated CSS). A typo, or a token not defined in @theme, silently produces no style. Also flag classes built dynamically from variables (Tailwind cannot detect them).
7. i18n: user-facing strings outside useCopy on pages rendered in ES; internal links not via LangLink/useLocalize; the external-link (APP_URL) policy; ES objects typed 'typeof EN'.
8. Performance code: setState inside rAF loops (per-frame React renders), animated layout properties, will-change abuse, heavy SVGs re-rendering on every state change, non-passive scroll/touch listeners, ResizeObserver loops, IntersectionObserver/visibilitychange pausing per §16.2.
9. Security and robustness: dangerouslySetInnerHTML/innerHTML; storage only via lib/storage (try/catch); public/sw.js correctness (cache versioning, deleting old caches, navigation fallback, never caching opaque, cross-origin or error responses).
Report real defects and meaningful cleanups with file:line; skip pure style nits.`,
  },
  {
    key: 'copy', prefix: 'CP', label: 'qa-copy', title: 'Copy, truth gates and Spanish',
    body: `DIMENSION: Copy, truth gates and Spanish (EN + ES, every route and every state). ID prefix CP-. Your label: qa-copy.
Spec: §3 (truth gates), §8 (bilingual mechanism and the Spanish style guide §8.2), all copy in §9-§14 including §10 (El Puente strings, toasts, live messages) and §14.4 (meta). Product facts: ${REPO}/PRODUCT.md.
Method: (a) extract the visible text of every route in EN and ES with a CDP script (innerText of nav, main and footer) plus aria-label, title, alt and aria-valuetext attributes, document.title, meta description, og:* and link rel=canonical/alternate hreflang; (b) also read every copy source in src (useCopy EN/ES pairs, copy.ts files) to cover states that only appear after interaction (toasts, live announcements, tab panels, FAQ answers, menus, empty/error states).
Check:
1. EN and ES match the spec text exactly wherever the spec gives copy: report missing, changed or invented sentences (ignore purely typographic quote/dash variants when they are consistent).
2. Spanish style §8.2: tuteo everywhere (flag any voseo — sos, tenés, podés, querés, mirá, probá, hacé, elegí, escribilo… — and any Spain-only forms — vale, ordenador, coger, vosotros); the fixed vocabulary (orden de trabajo, taller, mecánico, técnico, partes, mano de obra, insumos, factura, orden de compra (OC), en existencia, punto de reorden, chofer, despachador, flota, unidad, tráiler, reefer, aire de retorno/suministro, falla, código de falla, alarma, severidad, agendar, asignar, en proceso, completada, prueba gratis, IA); feminine 'la WO-2041'; correct accents, ñ, ¿ and ¡; natural, short, shop-floor phrasing (flag word-for-word calques); one consistent translation per term across pages (e.g. a single Spanish label for 'Start free').
3. English: typos, grammar, consistent capitalization and terminology (unit vs asset, work order vs WO), consistent punctuation.
4. Untranslated strings on /es outside the product UI (the product UI stays English with lang=en while FLAGS.productUiEs is false): aria-labels, toasts, captions, buttons, alt text, document.title, 404, footer, menus, hint bar.
5. Truth gates (§3): the fault → work order time is never stated in seconds other than the '≤ 60 s · one alert cycle' formulation; DVIR → WO is 'one click', never 'opens itself'; no QuickBooks, TMS, fuel cards, parts suppliers, two-way control or native Spanish app; no competitor or reefer OEM names; vendors are only the four fictional ones; every claimed capability exists per PRODUCT.md.
6. Numbers consistent everywhere: proof (430 units = 140 tractors + 290 trailers, 5 terminals, 94.2 % (+1.8 pts), 'Nov 2026'), price ($3 per asset/mo, 30 days free, no card, $49 minimum, Enterprise from 300), and US number formats in both languages ($1,284.50, 48.6°F, 2:14 a.m.).
7. Meta per route exactly per §14.4 (title + description, EN and ES), canonical = origin + pathname, hreflang en/es/x-default correct on every route, html lang switches.`,
  },
  {
    key: 'motion-color', prefix: 'MC', label: 'qa-motion-color', title: 'Motion system, color discipline and red budget',
    body: `DIMENSION: Motion system, colour discipline and red budget. ID prefix MC-. Your label: qa-motion-color.
Spec: §2, §4.2-§4.4 (tokens, contrast, usage rules), §6 (motion tokens, named patterns, rules, sparks budget §6.4, reduced effects §6.5), §16.2.
Check:
1. Red budget on every route (EN; spot-check ES) at 1440x900 and 390x844, one viewport at a time after animations settle: a script collects visible elements whose computed color / background-color / border-color / fill / stroke is in the red family (brand #e11900, btn-hover #c21600, brand-bright #ff4438, brand-deep #b71400, danger #dc2626 and #b91c1c, brand-soft tints) and clusters their rects (≤40 px apart) into zones; LOOK at each screenshot and classify the zones by role (primary CTA / alarm zone / selection) using the counting decision above. Report viewports that exceed 3 roles or that use red decoratively.
2. §4.4 rule 1: small text (<24 px and not ≥18.66 px bold) computed in brand #e11900 on a non-white background, or brand-bright used as text anywhere.
3. Heat discipline: after motion settles nothing keeps the heat (#ff7a1a) or heat-core colours; orange appears only while something moves; WO cards cool back to white (~900 ms).
4. Motion: durations and easings come from lib/motion tokens or the CSS tokens (grep hardcoded ms, seconds and cubic-bezier in TSX/CSS and judge them); every animation is tied to a product event (§6.2); only transform/opacity animate (check motion props, CSS transitions and keyframes on width/height/top/left/filter/box-shadow — finite SVG stroke-dashoffset draws are acceptable); no infinite loops (after settling, document.getAnimations() has no running infinite animations, SMIL is finite, no rAF keeps running — instrument rAF); the autoplay-once rules (El Puente once, Forge once on view, PlatformDiagram beads stop after 3 cycles, the About mark runs 3 cycles on view, FinalCta never repeats on its own); the sparks budget §6.4 (count particles per burst per component).
5. Reduced effects (§6.5): the OS setting (--reduced) and the footer toggle switched mid-visit, on every route: no sparks, no autoplay, no loops, instant state changes, final frames shown.
6. Logo (components/Logo.tsx + styles.css), known issues to confirm: after any click on a mark the inline one-cycle animation sticks, so hovering no longer ratchets; the autoplay class blocks hover; under reduced effects .rs-logo:hover still attaches rsRatchet (1 ms).
7. Theme hygiene: leftover dark-theme CSS or classes in styles.css; theme-color and color-scheme light; under --dark emulation the light site must still render correctly (form controls and scrollbars light); selection colour and focus ring per §5.5.`,
  },
  {
    key: 'art', prefix: 'AD', label: 'qa-art', title: 'Art direction: holistic design critique',
    body: `DIMENSION: Art direction — a holistic design critique of the whole site as the owner's showcase. ID prefix AD-. Your label: qa-art.
Spec: §1-§2 (the "Forged in Light" concept: light zinc steel, heat is the only colour event and it always cools, red is scarce), §4-§6, §9-§14.
Look at the full site at 1440x900 and 390x844 (EN, plus ES for the hero and the final CTA), section by section in place (--scrollto), and at full-page captures to judge rhythm. Judge it as a senior art director at a top studio:
1. Impact: does the site feel premium, crafted and memorable — with the "impactful touch" the owner asked for — or are there generic, template-like moments? The first impression of each page hero; the page endings.
2. Hierarchy and rhythm along each page: monotony (every section the same eyebrow + H2 + paragraph + card grid), weight distribution, whitespace, changes of density, scale contrast between display and body type.
3. Consistency of the visual language: illustration styles (RigElevation, UnitDiagram, PlatformDiagram, product mocks, the El Puente chart) — stroke weights, corner treatments, label typography; icon weights; mono for data; eyebrow tracking; hairlines; shadows (§5.4); radii (§5.3).
4. Micro-details: optical alignment, baseline alignment in rows, number alignment, button padding, pill styles, link underline styles, hover states.
Deliver 5-12 findings: the weakest moments, each with a precise, scoped polish fix (the exact element and file, and the change: spacing, scale, weight, alignment, contrast of hierarchy, consistency) inside the existing tokens and copy. No new sections, no copy changes, no new dependencies, no dark sections (only the Forge firebox is dark), no re-architecture. Use major only when something clearly undermines the showcase; most will be minor.`,
  },
]

const FINDING = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
    title: { type: 'string' },
    route: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
    evidence: { type: 'string' },
    fix: { type: 'string' },
  },
  required: ['id', 'severity', 'title', 'route', 'files', 'evidence', 'fix'],
}
const FINDINGS = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    coverage: { type: 'string' },
    findings: { type: 'array', items: FINDING },
  },
  required: ['summary', 'coverage', 'findings'],
}
const VERDICTS = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          verdict: { type: 'string', enum: ['confirmed', 'refuted', 'owner_decision'] },
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          reason: { type: 'string' },
          refined_fix: { type: 'string' },
          files: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'verdict', 'severity', 'reason', 'refined_fix', 'files'],
      },
    },
  },
  required: ['summary', 'verdicts'],
}
const ITEM = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    merged_ids: { type: 'array', items: { type: 'string' } },
    severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
    title: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
    evidence: { type: 'string' },
    fix: { type: 'string' },
  },
  required: ['id', 'merged_ids', 'severity', 'title', 'files', 'evidence', 'fix'],
}
const TRIAGE = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    groups: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          owner: { type: 'string', enum: ['F', 'WP1', 'WP2', 'WP3', 'WP4', 'WP5', 'WP6'] },
          items: { type: 'array', items: ITEM },
        },
        required: ['owner', 'items'],
      },
    },
    integration: { type: 'array', items: ITEM },
    deferred: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, title: { type: 'string' }, reason: { type: 'string' } },
        required: ['id', 'title', 'reason'],
      },
    },
  },
  required: ['summary', 'groups', 'integration', 'deferred'],
}
const FIX = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    fixed: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, change: { type: 'string' } }, required: ['id', 'change'] } },
    skipped: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, reason: { type: 'string' } }, required: ['id', 'reason'] } },
    needs_other_owner: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, owner: { type: 'string' }, files: { type: 'array', items: { type: 'string' } }, change: { type: 'string' } },
        required: ['id', 'owner', 'files', 'change'],
      },
    },
    files_changed: { type: 'array', items: { type: 'string' } },
    checks: { type: 'string' },
    open_issues: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'fixed', 'skipped', 'needs_other_owner', 'files_changed', 'checks', 'open_issues'],
}
const GATE = {
  type: 'object',
  properties: {
    pass: { type: 'boolean' },
    summary: { type: 'string' },
    checks: { type: 'string' },
    sizes: { type: 'string' },
    screenshots: { type: 'array', items: { type: 'string' } },
    routes: { type: 'array', items: { type: 'object', properties: { route: { type: 'string' }, ok: { type: 'boolean' }, note: { type: 'string' } }, required: ['route', 'ok', 'note'] } },
    verified: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, ok: { type: 'boolean' }, note: { type: 'string' } }, required: ['id', 'ok', 'note'] } },
    regressions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          title: { type: 'string' },
          files: { type: 'array', items: { type: 'string' } },
          evidence: { type: 'string' },
          fix: { type: 'string' },
        },
        required: ['severity', 'title', 'files', 'evidence', 'fix'],
      },
    },
  },
  required: ['pass', 'summary', 'checks', 'sizes', 'screenshots', 'routes', 'verified', 'regressions'],
}

const reviewPrompt = (d) => `${CTX}

${RULES}

YOUR ROLE: independent QA REVIEWER — ${d.title}.
${d.body}

Return the structured report.`

const verifyPrompt = (d, review) => `${CTX}

YOUR ROLE: adversarial VERIFIER for the QA dimension "${d.title}". Your label: verify-${d.key}. You did not write these findings; your job is to stop false positives and bad fixes from reaching the fixers. READ-ONLY for project files (your scripts and screenshots go in ${QA}/verify-${d.key}/).
For EVERY finding below: reproduce it yourself (re-run the measurement or script, LOOK at your own screenshot, read the code at the cited lines). Then give one verdict per finding id:
- confirmed — real, reproducible and worth fixing. Write refined_fix: the minimal correct change, consistent with the spec and EN/ES parity, naming exact files (and lines where useful); list those files in 'files'. Re-rate the severity if it is mis-rated.
- refuted — cannot be reproduced, misreads the spec, is intended per the spec or the decisions above, or the proposed change would make things worse. Explain why.
- owner_decision — depends on an owner (§19) decision; say which decision.
Default to refuted when you cannot reproduce. Be especially skeptical of taste-only findings: confirm them only when the change is a clear improvement a careful designer would agree with and it stays inside the spec.

Reviewer's summary and coverage: ${JSON.stringify({ summary: review.summary, coverage: review.coverage })}

Findings:
${JSON.stringify(review.findings)}`

const triagePrompt = (items) => `${CTX}

YOUR ROLE: QA TRIAGE LEAD. Your label: triage. READ-ONLY for project files (read code as needed to decide file ownership).
Below are ${items.length} findings that independent skeptics confirmed, from 8 QA dimensions (items marked verification:"unverified" could not be verified — keep them but note it in their evidence). Produce the fix plan:
1. Merge duplicates (same root cause → one item: keep the clearest id as 'id', list the others in merged_ids, union the evidence, keep the strictest severity, write the best combined fix).
2. Resolve conflicts (two items asking for opposite changes): keep the spec-consistent one; move the other to deferred with the reason.
3. Route every item to EXACTLY ONE owner group by the files its fix must change, using the ownership map above. If a fix needs files of more than one owner, split it into independent per-owner items (same id + suffix -a, -b) when the parts are independent; otherwise put it in 'integration' (done later by a single agent that may edit any file). Items that need package.json, package-lock.json, Dockerfile or anything outside website/ go to deferred.
4. Put owner decisions (§19), items that contradict the decisions above, and anything out of scope in deferred, with the reason.
5. Order the items inside each group: blockers, then majors, then minors. Keep each item's fix concrete (files and the change).

Confirmed findings:
${JSON.stringify(items)}`

const fixPrompt = (g) => `${CTX}

YOUR ROLE: QA FIXER for owner group ${g.owner}. Your label: fix-${g.owner}. Files you may edit, create or delete: ${OWN[g.owner]}. Never touch any other file — other fixers are editing them concurrently. If a correct fix also needs a change in a file you do not own, do your part and return the rest in needs_other_owner with the exact change.
Items (each confirmed by an independent skeptic and triaged; ordered by severity):
${JSON.stringify(g.items)}

For each item: quickly confirm it (reproduce it or read the code); fix the root cause with the minimal, spec-consistent change, keeping EN/ES parity and every existing behaviour; if on inspection it is not real, or the fix would violate the spec, skip it and give the reason.
Then verify: tsc (your files clean), npm run test, the §18 greps on your files, a scratch build (sizes unchanged or better), shot.mjs before/after at the affected routes and sizes (EN and ES; --reduced where relevant) and interactions via --eval. If tsc or HMR fails only because of another fixer's half-written file, wait a minute and retry, filtering for your own errors.
Return the structured report ('fixed' with what changed per id, 'skipped' with reasons, 'needs_other_owner', 'files_changed' as website/... paths, 'checks' with real results).`

const integrationPrompt = (items, followups, reports) => `${CTX}

YOUR ROLE: INTEGRATION FIXER. Your label: fix-integration. All owner-group fixers have finished; you are now the ONLY agent editing, so you may edit any file under website/ (still never package.json, package-lock.json or Dockerfile).
Work items:
(a) cross-owner items from triage, and items whose group fixer failed to run:
${JSON.stringify(items)}
(b) follow-up changes the group fixers could not make because the file belonged to another owner:
${JSON.stringify(followups)}
Also remove local workarounds that became dead because of a Foundation fix in this round, and make sure the fixers' changes fit together (read their reports below).
Same rules: confirm each item, fix the root cause minimally and consistently with the spec, keep EN/ES parity; then verify: tsc for the whole project, npm run test, the §18 greps, a scratch build, and shots of every affected route (EN and ES, 1440 and 390, --reduced where relevant).
Group fixer reports:
${JSON.stringify(reports)}`

const gatePrompt = (fixed, files, prev) => `${CTX}

YOUR ROLE: FINAL RELEASE GATE${prev ? ' (second run, after a final fix)' : ''}. Your label: ${prev ? 'gate-2' : 'gate'}. You must NOT edit source files. You MAY and MUST run the real production build: cd ${SITE} && npm run build (this writes website/dist — the release artifact).
Run the spec's §18 final QA:
1. npx tsc --noEmit -p . (zero errors); npm run test (all pass); all the §18 greps (report hits with your judgement); npm run build (no errors).
2. Sizes with gzip -9 against §16.1 (initial JS of /, every lazy chunk, CSS) — list them.
3. Every route (/, /features, /pricing, /about, /es, /es/features, /es/pricing, /es/about, /no-such-unit, /es/no-existe) at 1440x900, 1024x700 and 390x844 on the dev server: no horizontal overflow, no console errors or warnings (except the known dev-only motion reduced-motion warning). LOOK at the first viewport of each, and at least 4 mid-page viewports of / at 1440 and at 390.
4. Production console check: serve website/dist with npx vite preview --outDir dist --port 4190 --strictPort (in the background; kill it when done) and load every route: no errors.
5. Keyboard sanity on / (the first 40 Tab stops are visible and in a logical order) and reduced effects (OS and footer toggle) on / and /pricing.
6. Verify that every fixed item below is actually fixed (re-run its check) and look for regressions in the files changed this round.
7. Save final screenshots for the owner in ${QA}/final/ (mkdir -p; overwrite): home-1440.png (first viewport, --lang en-US), home-full-1440.png (--full), home-es-1440.png (/es first viewport), home-390.png, home-es-390.png, features-1440.png, pricing-1440.png, about-1440.png, pricing-390.png. List their paths in 'screenshots'.
pass = true only if zero blockers and zero majors remain (regressions or failed verifications).
Fixed items this round:
${JSON.stringify(fixed)}
Files changed this round:
${JSON.stringify(files)}
${prev ? 'Previous gate report (verify that its regressions are now fixed):\n' + JSON.stringify(prev) : ''}`

const finalFixPrompt = (gate) => `${CTX}

YOUR ROLE: FINAL FIXER after the release gate. Your label: fix-gate. You are the only agent editing; you may edit any file under website/ (never package.json, package-lock.json or Dockerfile). Fix every regression and every failed verification in the gate report below (root cause, minimal, spec-consistent, EN/ES parity). Then re-run tsc, npm run test, the §18 greps, a scratch build and shots of the affected routes (EN and ES, 1440 and 390).
Gate report:
${JSON.stringify(gate)}`

// ---------------------------------------------------------------- Review + Verify
const perDim = await pipeline(
  DIMS,
  (d) => agent(reviewPrompt(d), { label: 'review:' + d.key, phase: 'Review', schema: FINDINGS }),
  async (review, d) => {
    if (!review) {
      log(d.key + ': review failed (no result)')
      return { key: d.key, review: null, verdicts: null, confirmed: [], owner: [], refuted: [] }
    }
    const findings = review.findings || []
    const sev = { blocker: 0, major: 0, minor: 0 }
    for (const f of findings) sev[f.severity] = (sev[f.severity] || 0) + 1
    log(d.key + ': ' + findings.length + ' findings (' + sev.blocker + ' blocker, ' + sev.major + ' major, ' + sev.minor + ' minor)')
    if (findings.length === 0) return { key: d.key, review, verdicts: null, confirmed: [], owner: [], refuted: [] }
    const v = await agent(verifyPrompt(d, review), { label: 'verify:' + d.key, phase: 'Verify', schema: VERDICTS })
    const byId = new Map(((v && v.verdicts) || []).map((x) => [x.id, x]))
    const confirmed = []
    const owner = []
    const refuted = []
    for (const f of findings) {
      const x = byId.get(f.id)
      if (!x) {
        confirmed.push({ ...f, dimension: d.key, verification: 'unverified' })
      } else if (x.verdict === 'confirmed') {
        confirmed.push({
          ...f,
          dimension: d.key,
          severity: x.severity || f.severity,
          files: x.files && x.files.length ? x.files : f.files,
          fix: x.refined_fix || f.fix,
          verification: 'confirmed: ' + x.reason,
        })
      } else if (x.verdict === 'owner_decision') {
        owner.push({ id: f.id, title: f.title, reason: x.reason })
      } else {
        refuted.push({ id: f.id, title: f.title, reason: x.reason })
      }
    }
    log(d.key + ': verified — ' + confirmed.length + ' confirmed, ' + refuted.length + ' refuted, ' + owner.length + ' owner decisions')
    return { key: d.key, review, verdicts: v, confirmed, owner, refuted }
  },
)

const dims = perDim.filter(Boolean)
const allConfirmed = dims.flatMap((r) => r.confirmed)
const ownerDecisions = dims.flatMap((r) => r.owner)
const refutedAll = dims.flatMap((r) => r.refuted)
log('Total: ' + allConfirmed.length + ' confirmed, ' + refutedAll.length + ' refuted, ' + ownerDecisions.length + ' owner decisions')

// ---------------------------------------------------------------- Triage
let triage = null
if (allConfirmed.length > 0) {
  phase('Triage')
  triage = await agent(triagePrompt(allConfirmed), { label: 'triage', phase: 'Triage', schema: TRIAGE })
}
if (allConfirmed.length > 0 && !triage) log('Triage failed — the integration fixer will take every confirmed finding')

// ---------------------------------------------------------------- Fix
phase('Fix')
const groups = triage ? (triage.groups || []).filter((g) => g && OWN[g.owner] && g.items && g.items.length) : []
for (const g of groups) log('fix group ' + g.owner + ': ' + g.items.length + ' items')
const fixRuns = await parallel(
  groups.map((g) => () =>
    agent(fixPrompt(g), { label: 'fix:' + g.owner, phase: 'Fix', schema: FIX }).then((r) => ({ owner: g.owner, items: g.items, report: r })),
  ),
)
const reports = fixRuns.filter(Boolean)
const orphaned = []
groups.forEach((g, i) => {
  const run = fixRuns[i]
  if (!run || !run.report) orphaned.push(...g.items)
})
if (!triage && allConfirmed.length > 0) orphaned.push(...allConfirmed)
const followups = reports.flatMap((x) => (x.report && x.report.needs_other_owner) || [])
const integrationItems = [...((triage && triage.integration) || []), ...orphaned]
let integration = null
if (integrationItems.length || followups.length) {
  log('integration: ' + integrationItems.length + ' items + ' + followups.length + ' follow-ups')
  integration = await agent(integrationPrompt(integrationItems, followups, reports.map((x) => ({ owner: x.owner, report: x.report }))), {
    label: 'fix:integration',
    phase: 'Fix',
    schema: FIX,
  })
}

// ---------------------------------------------------------------- Gate
phase('Gate')
const allFixReports = [...reports.map((x) => x.report).filter(Boolean), ...(integration ? [integration] : [])]
const fixedList = allFixReports.flatMap((r) => r.fixed || [])
const filesChanged = Array.from(new Set(allFixReports.flatMap((r) => r.files_changed || [])))
log('fixed ' + fixedList.length + ' items across ' + filesChanged.length + ' files — running the release gate')
const gate = await agent(gatePrompt(fixedList, filesChanged, null), { label: 'gate', phase: 'Gate', schema: GATE })
let finalFix = null
let gate2 = null
if (gate && (!gate.pass || (gate.regressions || []).length || (gate.verified || []).some((v) => !v.ok))) {
  log('gate: ' + (gate.pass ? 'pass with minor issues' : 'FAIL') + ' — running a final fix and a second gate')
  finalFix = await agent(finalFixPrompt(gate), { label: 'fix:gate', phase: 'Gate', schema: FIX })
  gate2 = await agent(gatePrompt(finalFix ? finalFix.fixed : [], finalFix ? finalFix.files_changed : [], gate), { label: 'gate:2', phase: 'Gate', schema: GATE })
}
const finalGate = gate2 || gate

return {
  overview: {
    dimensions: dims.map((r) => ({
      key: r.key,
      findings: r.review ? (r.review.findings || []).length : null,
      confirmed: r.confirmed.length,
      refuted: r.refuted.length,
      owner_decisions: r.owner.length,
    })),
    groups: groups.map((g) => ({ owner: g.owner, items: g.items.length })),
    fixed: fixedList.length + (finalFix ? (finalFix.fixed || []).length : 0),
    skipped: allFixReports.flatMap((r) => r.skipped || []).concat(finalFix ? finalFix.skipped || [] : []),
    deferred: ((triage && triage.deferred) || []).concat(ownerDecisions),
    open_issues: allFixReports.flatMap((r) => r.open_issues || []).concat(finalFix ? finalFix.open_issues || [] : []),
    gate_pass: finalGate ? finalGate.pass : null,
    gate_summary: finalGate ? finalGate.summary : null,
    sizes: finalGate ? finalGate.sizes : null,
    screenshots: finalGate ? finalGate.screenshots : [],
    remaining_regressions: finalGate ? finalGate.regressions : null,
  },
  triage_summary: triage ? triage.summary : null,
  refuted: refutedAll,
  reviews: dims.map((r) => ({ key: r.key, summary: r.review ? r.review.summary : null, coverage: r.review ? r.review.coverage : null })),
  fix_reports: reports.map((x) => ({ owner: x.owner, report: x.report })),
  integration,
  gate,
  finalFix,
  gate2,
}
