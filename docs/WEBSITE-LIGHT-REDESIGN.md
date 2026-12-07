# Rediseño claro del sitio Rigsmith — Spec de construcción

**Concepto:** *Forjado en luz* (Forged in Light). **Fecha:** 2026-11-29. **Alcance:** solo `website/` (sitio de marketing).
**Estado:** fuente única de verdad para la Foundation y los 6 paquetes paralelos (WP1–WP6). Si algo de este documento choca con una propuesta, un juicio o el código viejo, **gana este documento**.

---

## 0. Cómo usar este documento

### 0.1 Orden de trabajo
1. **Foundation (F)** corre **sola** y primero (§17.1). Entrega tokens, primitivas, i18n, Nav/Footer, PWA y stubs. Al terminar, la app compila y todas las rutas renderizan (las secciones viejas se verán "dark sobre claro" hasta que su paquete las reescriba: es esperado).
2. Después corren **WP1–WP6 en paralelo** (§17.2–17.7). Cada paquete edita **solo** sus archivos.

### 0.2 Reglas de propiedad (críticas: no hay git)
- Cada archivo tiene **un solo dueño** (tabla §17.0). Nadie edita un archivo ajeno, ni para "un fix chiquito".
- Un paquete solo crea archivos nuevos **dentro de su carpeta o prefijo asignado**.
- Si a un paquete le falta algo de una primitiva de Foundation, lo implementa **localmente dentro de su carpeta** y lo reporta en su resumen final. No edita `components/`, `lib/`, `ui.ts` ni `styles.css`.
- **Prohibido** `npm install`, agregar dependencias, tocar `package.json`/`package-lock.json` (salvo F, solo scripts).
- No editar nada fuera de `website/` (ni `frontend/`, ni `backend/`, ni `DESIGN.md`/`PRODUCT.md`).

### 0.3 Comandos (Mac sin git; Node en `~/.local/node`)
```sh
export PATH="$HOME/.local/node/bin:$PATH"
cd /Users/admin/Documents/rigsmith/website      # SIEMPRE desde website/ (npx desde la raíz intentaría descargar "tsc")
npx tsc --noEmit -p .                            # typecheck
npx vite build --outDir "<tu-scratchpad>/build-<ID>" --emptyOutDir   # en la fase paralela NUNCA al dist/ por defecto
npm run test                                     # node --test (reducers con tests)
```
- El dev server **ya corre** en `http://localhost:5175` (HMR). No levantes otro. Revisá tu ruta en EN y en `/es`.
- Si `tsc` o `vite build` fallan **solo** por archivos de otro paquete a medio hacer: esperá y reintentá; filtrá tus errores con `npx tsc --noEmit -p . 2>&1 | grep -E "<tus rutas>"`. No toques el archivo ajeno.

### 0.4 Material de referencia (solo lectura)
- Código actual de tus archivos (leelo antes de reescribir: datos, geometría y lógica se reutilizan).
- Copia prístina del sitio original: `/private/tmp/claude-501/-Users-admin-Library-Application-Support-Claude-scratch-workspaces-7a51c188-ddb2-4d6b-a975-a4d78629c635-a17af93f-7b4e-4e93-a6ae-1c19ed01d37a-scratch-2026-11-29-68ca04/1b08fe27-4fbf-4e27-851f-68e492e7d0ef/scratchpad/website-original/` (si no es accesible, el `website/` actual es idéntico al original hasta que F empiece).
- Capturas del sitio actual (dark): misma carpeta `.../scratchpad/baseline/`.
- Mockups del producto: `mockups/*.png` (cold-chain, work-order, unit-profile, maint-dashboard). Son **dark y con nombres reales**: tomá estructura y datos, nunca nombres de terceros.
- Diagrama del camión de la app: `frontend/src/components/TruckDiagram.tsx` + `frontend/src/truckZones.ts`.
- Tokens claros de la app: `frontend/src/index.css` (`:root`, líneas 1–131).

### 0.5 Idioma del copy
Este documento está en español; el **copy público** está en **inglés y español** tal cual figura acá. No lo reescribas. Si un texto no entra en el layout, achicá el layout o reportalo; no inventes copy nuevo.

---

## 1. Decisión: ganador e injertos

### 1.1 Ganador: P1 "Forged in Light" (24/30)
Ganó en marca (9) e ingeniería (8): un solo sistema une el nombre (smith, *forged right*), el moat (una excursión de temperatura de un reefer que abre una work order) y el "toque impactante" pedido (**el calor es el único evento de color y siempre se enfría**). Usa los tokens claros del DS sin inventar paleta, vuelve escaso al rojo, tiene el contrato de ingeniería más verificable (cero dependencias, reducer puro, sin loops infinitos, contraste probado frame a frame) y la mejor preparación nativa/PWA.

### 1.2 Fallas fatales y cómo se resuelven
| Falla (juez) | Resolución en este spec |
|---|---|
| H1 de P1 no dice "reefer"; el hero arranca con el escaneo de factura (comprador) | El **hero es el moat**: H1 de P2 *"A reefer faults at 2:14 a.m. The work order opens itself."* + el centerpiece interactivo (El Puente) **en el primer viewport**. La Forja (factura, 3.1 s reales) pasa a la sección 3. |
| Chispas/embers en hover, brillo y "quench" pueden leerse como juguete (comprador, marca) | **Sin embers en hover ni en CTAs.** Chispas solo en 4 momentos con tope (§6.4). Naranja solo en bordes/trazos y solo mientras algo se mueve. Nada queda "caliente" >1.2 s salvo que el dato esté de verdad fuera de rango. |
| Sin precio en el microcopy del hero (comprador) | Microcopy: *"30 days free · no card · then $3 per asset/mo"*. CTA con la oferta: *"Start free, 30 days"* (injerto P5). |
| StatCluster siempre oscuro en un sitio que el dueño pidió claro (marca) | El panel de instrumentos de marketing pasa a **placa clara**. El único objeto oscuro del sitio es el *firebox* de 48 px de La Forja. |
| Dos demos de reefer + demasiados dispositivos temáticos (marca) | Un solo demo de reefer (hero) y uno de factura (Forja). Se eliminan yunque oscuro, embers, "anvil" de pricing. |
| Scope de dos demos insignia; APIs compartidas sin congelar (eng) | Foundation congela **antes** las primitivas compartidas (§7). Cada demo es un módulo aislado (`experience/bridge`, `experience/forge`). |
| Handle SVG con `role="slider"` hecho a mano (eng) | **Input range nativo visualmente oculto** detrás del handle SVG (§10.6). |
| Presupuesto de motion optimista (drag necesita `domMax`) (eng) | `LazyMotion` + `domAnimation` (sin `drag`/`layout`); arrastres a mano con pointer events (§16). |
| Claims por delante del producto (todos) | Gates de verdad obligatorios (§3): ≤60 s (nunca "segundos"), sin "two-way", sin QuickBooks, sin "app en español", sin tarjetas de combustible ni proveedores de partes integrados, DVIR→WO es **un clic** (no automático). |
| Nombres reales en mocks (comprador, marca) | Todos los proveedores pasan a ficticios (§3, §9.4). Ninguna marca de ELD, competidor ni OEM de reefer en copy público. |

### 1.3 Injertos (qué se toma de cada propuesta)
- **P2 (Live Cockpit):** H1 con *2:14 a.m.* en Geist Mono y **LED** que se enciende cuando el demo dispara la falla; el demo como cockpit del moat **COLD CHAIN → BRIDGE → SHOP**; tarjeta de regla *"Reefer fault → work order · severity ≥ 2 · Ships off. You turn it on."*; *"LOGGED · 1 < 2 · no work order"*; cierre con *"Fields typed by hand: 0"* + CTA en el momento del pago; banda *"The demo above is simulated. These numbers aren't."*; comparación *"Same fault. Two shops."*; *"A day on Rigsmith"* como scrubber nativo (en Features); 404 *"This unit isn't on the map."*; nota del técnico en español con *"(translated for this page)"*; gate de UI de producto en español.
- **P3 (Cold Open):** escenario de **pre-enfriado** (tráiler vacío: excursión creíble, sin carga perdida); calculadora de precio en el Home; *"Your data exports to CSV any day you want it."*; números de prueba con fecha (*Snapshot: Nov 2026*); paso de tipografía para español (`:lang(es)`); línea roja que "aterriza" en la llave del logo en el cierre.
- **P4 (Shop Drawings):** *"Break it:"* como invitación a romper el demo; diagrama de integraciones con **un solo cable rojo** (falla de reefer → work order); bloque de contacto real en About; nube de revisión (opcional) en la elevación del rig.
- **P5 (Signal Red):** oferta dentro del botón (*Start free, 30 days*); *"Priced per unit. Not per person."* (adaptado: el precio es por activo, no por camión); momentos de verdad (alarma despejada ≠ WO cerrada; repetición = sin duplicado); **Odometer** de dígitos fijos; regla de presupuesto de rojo verificable.

### 1.4 Descartado (y por qué)
Mapa de corredor y binnacle oscuro (P2: sobrecarga y el mapa es soporte), historia pineada por scroll (P3: frágil en iOS, pasiva), rig explotado ilustrado (P4: depende de ilustración experta), slabs rojos a sangre y tipografía cinética por `font-weight` (P5: rojo deja de ser escaso; reflow), ticker infinito, `/live`/modo presentación (fase nativa futura), embers en hover (todos los jueces), Tauri/Electron ahora (fuera de fase).

---

## 2. Concepto y principios

**Rigsmith se vuelve un taller de acero claro:** placas blanco-zinc, hairlines de acero, Space Grotesk nítido y **una sola fuente de color: el calor**. Nada es rojo salvo la próxima acción, la selección o una alarma real. Nada está caliente salvo que algo acabe de pasar. Cuando un reefer se sale de rango, su línea de temperatura se pone al rojo, salta la chispa, la work order **se forja sola** en el tablero del taller (brilla y se enfría) y, al cerrarla, todo **se templa** y vuelve a acero. La metáfora no es decoración: el calor *es* la señal del producto.

Principios operativos:
1. **El dato vivo manda.** El primer viewport es un demo que hace el trabajo del producto, no una ilustración. Números de prueba = números reales con fecha.
2. **Familiaridad ganada.** Los demos y mocks se ven como la app (tokens claros del DS, densidad cockpit, mono tabular).
3. **Rojo con propósito y escaso.** Rojo = acción primaria, selección o peligro real. **≤3 zonas rojas por viewport.** Eyebrows, links y checks **no** son rojos.
4. **El calor informa y se enfría.** El naranja (`heat`) existe solo en movimiento (<1.2 s). Sin loops infinitos.
5. **Seguro por defecto y honesto.** Todo demo dice que es demo ("Demo data · time compressed", "Simulation — nothing is sent"). Nada de lo prometido se adelanta al código (§3).
6. **Bilingüe de verdad.** EN/ES completo en el sitio; la UI del producto se muestra como es hoy (inglés) hasta que exista la app en español.

---

## 3. Reglas de verdad (gates obligatorios)

Verificado contra el código el 2026-11-29. Cualquier copy que contradiga esta tabla es un bug.

| Tema | Verdad en el código | Se puede decir | **No** se puede decir |
|---|---|---|---|
| Falla de reefer → WO | `core/reefer_wo.py` + loop de `core/alerts.py` (`LOOP_SECONDS = 60`). Regla `reefer_fault_wo` **viene apagada**, `min_severity: 2` (1 info · 2 check · 3 urgente). Dedup por **unidad + código** mientras exista WO en `open/assigned/in_progress/completed`. Prioridad **High** si sev ≥ 3. Badge "from reefer fault". | "opens itself", "within one alert cycle (≤ 60 s) of the alarm reaching Rigsmith", "never a duplicate while one is open", "Ships off. You turn it on." | "seconds later", "instantly", "in 3 seconds", cualquier cronómetro sobre falla→WO. |
| Snapshot de la WO del reefer | El complaint lleva **setpoint, return y mode** + acción del operador. | Mostrar set / return / mode. | Inventar suction, discharge, refrigerante, etc. en la WO del demo. |
| Alarma de temperatura | Adapters OEM: alarma derivada `temp_deviation`, **sev 3**, cuando \|return − setpoint\| ≥ **8 °F** (default). | "Alarm at +8 °F off setpoint". | Códigos OEM concretos (A127, AL52…) como si fueran reales. Se usan **etiquetas descriptivas** ("Temp deviation · sev 3"). |
| Puerta / combustible | Simulador: "Door open while cooling" **sev 2**; "Fuel level low" **sev 1**. | Con mínimo 2, la puerta abre WO; con mínimo 3 se registra sin WO; combustible bajo se registra sin WO. | "Abrir la puerta nunca abre WO" (es falso con el default). |
| Control two-way OEM | Código existe (`set_setpoint` en lynx/thermoking) pero el acceso al API del dealer está **PENDIENTE** y puede ser add-on premium. | "OEM reefer telematics", "temps · alarms · fault codes". | "two-way control", "set setpoints remotely", "dos vías". |
| DVIR → WO | `UnitDrawer.tsx` crea la WO **con un clic** (`source: 'defect'`). No es automático. | "One click turns a DVIR defect into a work order, prefilled." | "DVIR defects open their own work orders". |
| PM reset | Al completar una WO **de PM** (con millaje) se registra el servicio. | "Closing a PM work order resets its interval." | "Closing any work order resets PM". |
| Escaneo de facturas | docscan (visión IA). Claim vigente del sitio: ~3 s. | "about 3 seconds", demo de 3.1 s en tiempo real. | Escaneo de facturas en español **hasta validar con ≥3 facturas reales** (`FLAGS.esInvoiceSample`). |
| Integraciones | ELD: Samsara y Motive con adapter; Geotab planificado. Reefer OEM: Lynx/TK/Traccar. **No hay** QuickBooks, ni tarjetas de combustible, ni proveedores de partes en vivo (marketplace = mock). Hay **exportación CSV** en muchas vistas. | "Your ELD / telematics", "OEM reefer telematics", "CSV ready for your books", "Running an ELD we haven't met yet? The adapter framework was built for exactly that." | "Any ELD", "Any TMS", "QuickBooks", "Fuel cards", "Parts suppliers", "Costs booked to your ledger". |
| Español | La app **no tiene i18n** (G7.2 = futuro). | Sitio EN/ES hoy; "the full Spanish app is on the way"; vista previa **etiquetada**. Soporte/onboarding en español **solo si** `FLAGS.spanishSupport` (pregunta abierta). | "native Spanish app", "Spanish down to tech notes" como algo ya entregado. |
| Nombres | Regla pública: nunca nombrar competidores. | "legacy suites", "market average", "$550+/mo legacy suites". | Samsara, Motive, Geotab, Fullbay, TrackFleet, SquareRigger, Fleetio; OEMs de reefer (Carrier, Lynx, Thermo King) **salvo** `FLAGS.namedReeferOems` (pregunta abierta); vendors reales (FleetPride, TA, Speedco, Sysco, Whole Foods, FinditParts, PartsTech, R&D Truck Repair). |
| Precio | `Pricing.tsx`: $3/activo/mes, mínimo **$49**, Enterprise **300+**, mercado $4–$6 (punto medio $5, jul 2026). | Tal cual, con la nota de mercado. **Desde 2026-12-01:** tres planes —Basic $2 (mín. $29), Fleet $3 (mín. $49), Premium $5 (mín. $99)—; Premium reemplaza a Enterprise y el volumen 300+ queda como nota (§12.1). | Precios inventados de competidores con nombre. |
| Números de prueba | Flota real: 430 unidades (140 tractores · 290 tráilers), 5 terminales, ~3 s escaneo, 94.2 % flota segura (+1.8 pts). | Con fecha: "Snapshot: Nov 2026" (`PROOF.asOf`, confirmar). | Presentar datos de demo como "replay" de la flota real. |

**Proveedores ficticios oficiales** (usar estos, siempre): *Brazos Diesel Works* (taller EN), *Taller Hermanos Ruiz* (taller ES), *Northline Reefer Service* (dealer de reefers), *Mesa Truck & Trailer* (reparación móvil), *In-house shop* / *Taller propio*. Técnico: *L. Cordero*. Manager: *M. Rivas*.

---

## 4. Tokens del tema claro

### 4.1 `website/src/styles.css` (archivo completo, Foundation lo escribe tal cual)
Notas: `@theme static` es obligatorio (Tailwind v4 borra variables no usadas por utilidades; los demos leen `var(--color-*)` en SVG/estilos inline). Verificado con Tailwind 4.3.2: compilan `text-h1`, `rounded-card`, `shadow-stage`, `bg-brand-soft`, `text-ok-ink`, `ease-strike`, etc.

```css
@import 'tailwindcss';
@import '@fontsource-variable/space-grotesk';
@import '@fontsource-variable/geist';
@import '@fontsource-variable/geist-mono';

/* Rigsmith — tema CLARO "Forjado en luz" (rediseño nov-2026).
   Valores = tokens light del DS (frontend/src/index.css :root) + rampa de calor.
   Los NOMBRES heredados del sitio dark se conservan (bg-panel, text-faint,
   bg-btn, ...) para que las utilidades existentes sigan compilando. */
@theme static {
  --font-display: 'Space Grotesk Variable', ui-sans-serif, system-ui, sans-serif;
  --font-sans: 'Geist Variable', ui-sans-serif, system-ui, sans-serif;
  --font-mono: 'Geist Mono Variable', ui-monospace, 'SF Mono', Menlo, monospace;

  /* --- Superficies (zinc, nunca beige) --- */
  --color-bg: #f5f5f6;
  --color-surface: #ffffff;
  --color-surface-2: #f1f1f3;
  --color-surface-3: #e8e8eb;
  --color-panel: #ffffff;
  --color-line: #ececef;
  --color-line-strong: #dcdce0;
  --color-line-heavy: #c4c4cc;
  --color-control: #8a8a94;

  /* --- Texto --- */
  --color-ink: #18181b;
  --color-ink-2: #3f3f46;
  --color-muted: #52525b;
  --color-faint: #6b6b76;

  /* --- Marca (rojo escaso: accion primaria, seleccion, peligro real) --- */
  --color-brand: #e11900;
  --color-brand-bright: #ff4438;
  --color-brand-soft: rgba(225, 25, 0, 0.09);
  --color-brand-deep: #b71400;
  --color-btn: #e11900;
  --color-btn-hover: #c21600;

  /* --- Calor (solo existe en movimiento o con dato fuera de rango) --- */
  --color-heat: #ff7a1a;
  --color-heat-core: #fff1dc;
  --color-heat-warm: #b45309;
  --color-anvil: #131316;
  --color-anvil-line: #27272b;

  /* --- Instrumento / estado: graficos (>=3:1 sobre blanco) --- */
  --color-gauge-ok: #16a34a;
  --color-gauge-warn: #b45309;
  --color-gauge-info: #0891b2;
  --color-gauge-danger: #dc2626;
  /* --- Tintas de estado: texto (>=4.5:1 sobre blanco y sobre su tinte 10%) --- */
  --color-ok-ink: #166534;
  --color-warn-ink: #8a6200;
  --color-info-ink: #0e6f8a;
  --color-danger-ink: #b91c1c;

  /* --- Tipografia --- */
  --text-h1: clamp(2.5rem, 1.2rem + 3.4vw, 4rem);
  --text-h1--line-height: 1;
  --text-h1--letter-spacing: -0.035em;
  --text-h1--font-weight: 700;
  --text-h2: clamp(1.875rem, 1.3rem + 1.8vw, 3rem);
  --text-h2--line-height: 1.05;
  --text-h2--letter-spacing: -0.03em;
  --text-h2--font-weight: 700;
  --text-h3: 1.25rem;
  --text-h3--line-height: 1.25;
  --text-h3--letter-spacing: -0.02em;
  --text-h3--font-weight: 600;
  --text-lead: 1.1875rem;
  --text-lead--line-height: 1.55;
  --text-body: 1rem;
  --text-body--line-height: 1.6;
  --text-small: 0.875rem;
  --text-small--line-height: 1.5;
  --text-ui: 0.8125rem;
  --text-ui--line-height: 1.4;
  --text-eyebrow: 0.6875rem;
  --text-eyebrow--line-height: 1.2;
  --text-eyebrow--letter-spacing: 0.16em;
  --text-eyebrow--font-weight: 500;
  --text-label: 0.65625rem;
  --text-label--line-height: 1.2;
  --text-label--letter-spacing: 0.12em;
  --text-label--font-weight: 500;
  --text-price: clamp(3rem, 2.2rem + 2.6vw, 4rem);
  --text-price--line-height: 1;
  --text-price--letter-spacing: -0.03em;
  --text-price--font-weight: 700;

  /* --- Radios (nombres propios: no pisan los de Tailwind) --- */
  --radius-btn: 11px;
  --radius-card: 16px;
  --radius-stage: 22px;
  --radius-plate: 28px;

  /* --- Elevacion clara --- */
  --shadow-plate: 0 1px 2px rgba(24, 24, 27, 0.05), 0 1px 3px rgba(24, 24, 27, 0.05);
  --shadow-paper: 0 20px 40px -20px rgba(24, 24, 27, 0.28);
  --shadow-stage: 0 24px 60px -28px rgba(24, 24, 27, 0.28), 0 4px 14px -8px rgba(24, 24, 27, 0.1);
  --shadow-cta: 0 2px 8px -1px rgba(225, 25, 0, 0.35);
  --shadow-cta-hover: 0 8px 22px -8px rgba(225, 25, 0, 0.45);

  /* --- Easings --- */
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --ease-out-soft: cubic-bezier(0.2, 0.7, 0.2, 1);
  --ease-strike: cubic-bezier(0.2, 0, 0, 1);
  --ease-reveal: cubic-bezier(0.16, 1, 0.3, 1);
}

/* Duraciones (CSS). Espejo JS en src/lib/motion.ts */
:root {
  --dur-strike: 120ms;
  --dur-fast: 150ms;
  --dur-mid: 220ms;
  --dur-slow: 340ms;
  --dur-quench: 360ms;
  --dur-reveal: 600ms;
  --dur-cool: 900ms;
  --dur-forge: 3100ms;
  --heat: 0;
}

html {
  scroll-behavior: smooth;
  /* non-static: evita el warning de useScroll({target}) de motion */
  position: relative;
  color-scheme: light;
  -webkit-text-size-adjust: 100%;
}
body {
  margin: 0;
  background: var(--color-bg);
  color: var(--color-ink);
  font-family: var(--font-sans);
  font-size: 16px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
:where(h1, h2, h3) {
  text-wrap: balance;
}
:where(p, li) {
  text-wrap: pretty;
}
[id] {
  scroll-margin-top: 88px;
}
/* Foco con teclado (Shift+Tab) debajo de barras fijas (QA AX-02): el control enfocado queda
   bajo el nav de 64 px y, en /features <1024, también bajo la barra de chips (64 + ~68).
   Sin html { scroll-padding-top }: haría saltar la página 276–462 px al enfocar.
   Especificidad (0,2,1) > [id]; el nav está fuera de <main>, así que enfocarlo no scrollea. */
main :focus-visible {
  scroll-margin-top: 88px;
}
main [data-sticky-bar] :focus-visible {
  scroll-margin-top: 0;
}
@media (max-width: 1023.98px) {
  main [data-sticky-bar] ~ * :focus-visible {
    scroll-margin-top: 140px;
  }
}
/* Anillo de foco global (no se apaga con utilidades: es intencional) */
:focus-visible {
  outline: 2px solid var(--color-brand);
  outline-offset: 2px;
}
::selection {
  background: rgba(225, 25, 0, 0.16);
  color: var(--color-ink);
}
.tnum {
  font-variant-numeric: tabular-nums;
}

/* Espanol corre 15-25% mas largo: el H1 baja ~8% */
:lang(es) .text-h1 {
  font-size: clamp(2.25rem, 1.1rem + 3.1vw, 3.7rem);
}

/* Texto que se "enfria": color = mezcla brand-deep -> ink segun --heat (0..1).
   ForgeCard escribe --heat en su raiz. Sin color-mix: queda ink. */
.rs-hot {
  color: var(--color-ink);
  color: color-mix(in oklab, var(--color-brand-deep) calc(var(--heat) * 100%), var(--color-ink));
}

/* Grilla de plano de taller (solo detras de los dos demos) */
.rs-grid {
  background-image:
    linear-gradient(var(--color-line) 1px, transparent 1px),
    linear-gradient(90deg, var(--color-line) 1px, transparent 1px);
  background-size: 32px 32px;
  mask-image: radial-gradient(ellipse 70% 60% at 50% 40%, #000 30%, transparent 75%);
}

/* Fila de chips con scroll horizontal interno (nunca scroll de pagina) */
.rs-scroll-x {
  overflow-x: auto;
  scrollbar-width: none;
  scroll-snap-type: x proximity;
  mask-image: linear-gradient(to right, transparent 0, #000 12px, #000 calc(100% - 24px), transparent 100%);
}
.rs-scroll-x::-webkit-scrollbar {
  display: none;
}

/* Slider nativo (calculadoras, scrubber). El componente pone --fill: NN% */
.rs-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 44px;
  background: transparent;
  cursor: pointer;
  --fill: 50%;
}
.rs-range::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: 999px;
  background: linear-gradient(to right, var(--color-ink) var(--fill), var(--color-surface-3) var(--fill));
}
.rs-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 22px;
  height: 22px;
  margin-top: -8px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--color-ink);
  box-shadow: var(--shadow-plate);
}
.rs-range::-moz-range-track {
  height: 6px;
  border-radius: 999px;
  background: var(--color-surface-3);
}
.rs-range::-moz-range-progress {
  height: 6px;
  border-radius: 999px;
  background: var(--color-ink);
}
.rs-range::-moz-range-thumb {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--color-ink);
}
.rs-range:focus-visible {
  outline: none;
}
.rs-range:focus-visible::-webkit-slider-thumb {
  outline: 2px solid var(--color-brand);
  outline-offset: 2px;
}
.rs-range:focus-visible::-moz-range-thumb {
  outline: 2px solid var(--color-brand);
  outline-offset: 2px;
}

/* LED: 3 pulsos y queda fijo (WCAG 2.2.2) */
.rs-led {
  position: relative;
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: currentColor;
}
.rs-led[data-pulse='true']::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: 0 0 0 0 currentColor;
  animation: rsPulse 1.2s var(--ease-out-soft) 3;
}
@keyframes rsPulse {
  0% {
    box-shadow: 0 0 0 0 currentColor;
    opacity: 0.6;
  }
  100% {
    box-shadow: 0 0 0 7px currentColor;
    opacity: 0;
  }
}

/* Firma del logo: la llave ratchetea alrededor del anillo hex */
.rs-wrench {
  transform-box: view-box;
  transform-origin: 67px 150px;
}
.rs-logo:hover .rs-wrench {
  animation: rsRatchet 1.6s cubic-bezier(0.34, 1.56, 0.64, 1) 1;
}
.rs-logo.rs-logo-auto .rs-wrench {
  animation: rsRatchet 1.6s cubic-bezier(0.34, 1.56, 0.64, 1) 3;
}
@keyframes rsRatchet {
  0%,
  100% {
    transform: rotate(0deg);
  }
  12% {
    transform: rotate(-24deg);
  }
  26% {
    transform: rotate(3deg);
  }
  34% {
    transform: rotate(0deg);
  }
  52% {
    transform: rotate(-24deg);
  }
  66% {
    transform: rotate(3deg);
  }
  74% {
    transform: rotate(0deg);
  }
}

/* Efectos reducidos: SO (prefers-reduced-motion) o toggle del footer.
   EffectsProvider pone data-effects="reduced" en <html> en ambos casos. */
@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
}
html[data-effects='reduced'] {
  scroll-behavior: auto;
}
html[data-effects='reduced'] *,
html[data-effects='reduced'] *::before,
html[data-effects='reduced'] *::after {
  animation-duration: 1ms !important;
  animation-iteration-count: 1 !important;
  transition-duration: 1ms !important;
}

/* Alto contraste pedido por el usuario */
@media (prefers-contrast: more) {
  :root {
    --color-faint: #52525b;
    --color-line: #a1a1aa;
    --color-line-strong: #8a8a94;
  }
}
```

### 4.2 Tabla de tokens (heredados re-valorados y nuevos)
| Token (utilidad) | Valor | Rol | Texto / no-texto |
|---|---|---|---|
| `bg` | `#f5f5f6` | Página "acero blanco" (DS `--bg`). Zinc frío, nunca beige. | fondo |
| `surface` | `#ffffff` | Placas, cards, stage de demos, WO. Única superficie donde se permite rojo `#e11900` en texto chico. | fondo |
| `surface-2` | `#f1f1f3` | Tracks, segmented, chrome de mocks, columna legacy, footer. | fondo |
| `surface-3` | `#e8e8eb` | Presionado, pozos, ticks apagados. **Sin `faint` encima.** | fondo |
| `panel` | `#ffffff` | **Re-valorado:** antes binnacle oscuro, ahora placa de instrumento **clara**. Alias semántico de surface. | fondo |
| `line` | `#ececef` | Divisores dentro de placas, reglas de tabla. | decorativo |
| `line-strong` | `#dcdce0` | Bordes de placas/cards sobre `bg`, hairline del nav. | decorativo |
| `line-heavy` *(nuevo)* | `#c4c4cc` | Paths de diagramas, conduit, subrayados de links. | decorativo |
| `control` *(nuevo)* | `#8a8a94` | Bordes que identifican un control, ejes, setpoint, líneas de cota. | no-texto ≥3:1 (blanco/bg/surface-2) |
| `ink` | `#18181b` | Titulares, valores, botón ink, checks. | texto |
| `ink-2` *(nuevo)* | `#3f3f46` | Cuerpo largo, línea de dato "en rango". | texto |
| `muted` | `#52525b` | **Re-valorado:** leads y texto secundario (antes `#a1a1aa`). | texto |
| `faint` | `#6b6b76` | **Re-valorado:** labels mono, eyebrows, captions. | texto (no sobre surface-3) |
| `brand` | `#e11900` | Relleno de CTA, tick de selección, anillo de foco, alarma, display rojo ≥24 px. | texto **solo** sobre `#fff` o ≥24 px |
| `brand-bright` | `#ff4438` | **Re-valorado como no-texto:** punta de la línea caliente, núcleo del firebox, beads, LED, haz de escaneo. | **solo no-texto** |
| `brand-soft` | `rgba(225,25,0,.09)` | **Re-valorado:** tinte de selección/hover/fila en alarma (antes color de texto). | fondo |
| `brand-deep` | `#b71400` | **Todo texto rojo chico** en cualquier superficie clara; CTA presionado. | texto |
| `btn` / `btn-hover` | `#e11900` / `#c21600` | Botón primario (label blanco 4.84 / 6.16). | fondo |
| `heat` *(nuevo)* | `#ff7a1a` | Cabeza de chispa, borde caliente. **Solo en movimiento.** | decorativo |
| `heat-core` *(nuevo)* | `#fff1dc` | Brillo blanco-caliente detrás del texto durante el forjado. | fondo transitorio |
| `heat-warm` *(nuevo)* | `#b45309` | Dato "calentándose" (fuera de banda, bajo la alarma). | no-texto y texto (5.02) |
| `anvil` / `anvil-line` *(nuevos)* | `#131316` / `#27272b` | **Solo** el firebox de La Forja. | fondo |
| `gauge-ok/warn/info/danger` | `#16a34a` / `#b45309` / `#0891b2` / `#dc2626` | **Re-valorados:** gráficos de estado (ticks, LEDs, rieles, sparklines). | no-texto |
| `ok-ink/warn-ink/info-ink/danger-ink` *(nuevos)* | `#166534` / `#8a6200` / `#0e6f8a` / `#b91c1c` | Texto de estado (pills, valores). | texto |

### 4.3 Contraste (WCAG 2.x, calculado)
**Texto** (≥4.5:1 texto normal; ≥3:1 texto ≥24 px o ≥18.66 px bold):

| Token texto | bg `#f5f5f6` | surface `#fff` | panel `#fff` | surface-2 `#f1f1f3` | surface-3 `#e8e8eb` | brand-soft s/blanco `#fceae8` |
|---|---|---|---|---|---|---|
| ink `#18181b` | 16.26 | 17.72 | 17.72 | 15.71 | 14.49 | 15.25 |
| ink-2 `#3f3f46` | 9.59 | 10.44 | 10.44 | 9.26 | 8.54 | 8.99 |
| muted `#52525b` | 7.09 | 7.73 | 7.73 | 6.85 | 6.32 | 6.65 |
| faint `#6b6b76` | 4.83 | 5.26 | 5.26 | 4.67 | **4.30 ✗** | 4.53 |
| brand `#e11900` | **4.44 ✗** | 4.84 | 4.84 | **4.29 ✗** | **3.96 ✗** | **4.16 ✗** |
| brand-deep `#b71400` | 6.19 | 6.74 | 6.74 | 5.98 | 5.52 | 5.80 |
| ok-ink `#166534` | 6.54 | 7.13 | 7.13 | 6.32 | 5.83 | — |
| warn-ink `#8a6200` | 5.04 | 5.49 | 5.49 | 4.86 | **4.49 ✗** | — |
| info-ink `#0e6f8a` | 5.27 | 5.74 | 5.74 | 5.09 | 4.69 | — |
| danger-ink `#b91c1c` | 5.94 | 6.47 | 6.47 | 5.74 | 5.29 | — |
| heat-warm `#b45309` | 4.61 | 5.02 | 5.02 | 4.45 ✗ | — | — |

Otros pares: blanco sobre `btn` 4.84 · sobre `btn-hover` 6.16 · sobre `brand-deep` 6.74 · sobre `ink` 17.72 · sobre `anvil` 18.54. Sobre `heat-core`: ink 15.92 · brand-deep 6.06 (ningún frame del forjado baja de AA). `muted` sobre brand-soft 6.65.
**Pills** (tinte 10 % sobre blanco): danger-ink 5.54 · ok-ink 6.40 · info-ink 5.10 · warn-ink sobre `heat-warm/10` 4.80 · brand-deep sobre `brand-soft` 5.80 · muted sobre `surface-2` 6.85 · blanco sobre `brand` (badge sólido) 4.84. El DS `#15803d` falla al 10 % (4.50) → se usa `#166534`.

**No-texto** (≥3:1 para gráficos con significado y bordes de controles):

| Color | vs blanco | vs bg | vs surface-2 |
|---|---|---|---|
| brand-bright `#ff4438` | 3.42 | 3.14 | 3.03 |
| brand `#e11900` (foco) | 4.84 | 4.44 | 4.29 |
| control `#8a8a94` | 3.42 | 3.14 | 3.03 (✗ 2.80 sobre surface-3) |
| gauge-ok `#16a34a` | 3.30 | 3.02 | **2.92 ✗** |
| gauge-warn `#b45309` | 5.02 | 4.61 | 4.45 |
| gauge-info `#0891b2` | 3.68 | 3.38 | 3.26 |
| gauge-danger `#dc2626` | 4.83 | 4.43 | 4.28 |
| line-heavy / line-strong / line | 1.73 / 1.37 / 1.18 | — | — (solo decorativos) |
| heat `#ff7a1a` | 2.61 | — | — (solo decorativo, en movimiento) |

### 4.4 Reglas de uso (obligatorias)
1. **Texto rojo chico = `text-brand-deep` siempre.** `text-brand` solo para display ≥24 px (p. ej. *"forged right."*) o texto sobre `#fff`. `brand-bright` **nunca** es texto.
2. `faint` nunca sobre `surface-3` ni sobre tintes sobre `bg`. `warn-ink` nunca sobre `surface-3`.
3. Pills y gráficos de estado van **sobre placas blancas** (los tintes se calcularon sobre blanco). `gauge-ok` no sobre `surface-2`.
4. Un control nunca depende solo de hairlines: borde `control`, cambio de relleno o thumb ink.
5. El color nunca es la única señal: toda alarma/estado lleva texto (y cuando cabe, glifo).
6. **Presupuesto de rojo:** ≤3 zonas rojas por viewport (CTA primario, zona de alarma, selección). Eyebrows = `faint`; checks = `ink`; links = `ink` subrayado `line-heavy`.
7. **Sin hex en TSX** (salvo `components/sparks.tsx`, que necesita strings para canvas): usar utilidades o `var(--color-*)`. **Sin paleta default de Tailwind** (`red-500`, `zinc-400`…).
8. Migración de clases viejas: `text-brand-bright` → `text-brand-deep` (texto) o `bg-brand-bright` (gráfico); `hover:text-brand-soft` → `hover:decoration-ink`; `bg-panel` ya es blanco; literales dark (`#232327`, `#27272b`, `#35353b`, `#a1a1aa`, `#6b6b76` inline, `#f4f4f5`, `#fb7185`, `#34d399`, `#fbbf24`, `#38bdf8`) → tokens (`line`, `line-strong`, `surface-3`, `muted`, `faint`, `ink`, `gauge-*`/`*-ink`).

---

## 5. Tipografía, ritmo, radios, elevación, foco, selección, textura

### 5.1 Tipografía (mismas 3 familias, autohospedadas vía @fontsource; latin cubre ñ á é í ó ú ü ¿ ¡)
| Uso | Clase | Valores |
|---|---|---|
| H1 | `font-display text-h1` | clamp(40→64 px), lh 1.0, −0.035em, 700. En `:lang(es)` clamp(36→59 px). Medido: *"The work order opens itself."* = 800 px a 64 px; *"La orden de trabajo se abre sola."* = 934 px → entran en una línea dentro del shell de 1152 px. |
| H1 de páginas internas (Features, Pricing, About, 404) | `font-display font-bold leading-none tracking-[-0.035em] text-[clamp(2.25rem,1.4rem+2.6vw,3.5rem)]` | 36→56 px. **No** combinar con `text-h1` (dos font-size en conflicto). |
| H2 | `font-display text-h2` | clamp(30→48 px), lh 1.05, −0.03em, 700. `max-w-[22ch]`–`[26ch]` según layout. |
| H3 | `font-display text-h3` | 20 px, lh 1.25, −0.02em, 600. |
| Lead | `text-lead text-muted` | 19 px / 1.55, máx 62ch. |
| Cuerpo | `text-body text-ink-2` | 16 px / 1.6, máx 64ch. |
| Small | `text-small` | 14 px / 1.5. |
| UI (demos/mocks) | `text-ui` | 13 px / 1.4 (densidad cockpit). |
| Eyebrow | `font-mono text-eyebrow uppercase text-faint` | 11 px, 0.16em, 500. **Nunca rojo.** |
| Label de dato | `font-mono text-label uppercase text-faint` | 10.5 px, 0.12em, 500. |
| Precio | `font-display text-price tnum` | clamp(48→64 px), 700. Poster `$3` del Home: `clamp(4.5rem, 3rem + 5vw, 7.5rem)` arbitrario. |
| Datos | `font-mono tnum` | VINs, códigos, WO, temperaturas, $, millas: **siempre** mono o `tnum`. Signo menos verdadero `−` (U+2212), `°F`. |

Pesos permitidos: 400/500/600/700. `text-wrap: balance` en títulos (global) y `pretty` en párrafos. Botones sin ancho fijo (el español corre 15–25 % más largo). H1 nunca hace fade-in (es el LCP).

### 5.2 Ritmo y layout
- Shell: `mx-auto w-full max-w-[1200px] px-4 sm:px-6` (16 px de gutter a 390 px). Grilla de 12 columnas, `gap-6` (24 px).
- Espaciado (múltiplos de 4): 4 · 8 · 12 · 16 · 24 · 32 · 40 · 48 · 64 · 96.
- Secciones: `py-16 md:py-24`. Cabecera de sección → contenido: `mt-10 md:mt-12`. Padding de placas: `p-5 md:p-6`.
- Ritmo de bandas del Home: bg → **banda blanca** (`bg-surface` con `border-y border-line-strong`) → bg … (ver §9).
- Sin scroll horizontal de página a 390 px (los scrollers internos usan `.rs-scroll-x`).
- Ventana mínima para la futura app de escritorio: **1024×700** sin contenido cortado.

### 5.3 Radios
`rounded-btn` 11 px (botones, segmented) · `rounded-card` 16 px (cards, placas, mocks) · `rounded-stage` 22 px (stage de demos, frames grandes) · `rounded-plate` 28 px (placa del CTA final) · `rounded-full` (pills, LEDs) · `rounded-[10px]` (firebox). Pills `999px`.

### 5.4 Elevación (clara: sombras frías, nada decorativo)
`shadow-plate` (cards en reposo) · `shadow-paper` (factura "papel" rotada) · `shadow-stage` (stage de los dos demos) · `shadow-cta` / `shadow-cta-hover` (solo el botón primario). No hay glows rojos de fondo.

### 5.5 Foco, selección, textura
- **Foco:** global `:focus-visible { outline: 2px solid brand; outline-offset: 2px }` (4.84:1 vs blanco, 4.44 vs bg). No se apaga con utilidades. Elementos SVG que reciben foco por proxy (handle del demo) dibujan su propio anillo `brand` de 2 px.
- **Selección de texto:** `rgba(225,25,0,.16)` con texto ink.
- **Selección de UI** (tab activo, opción elegida): placa blanca + label ink + **tick inferior de 2 px `brand`**. Nunca relleno rojo.
- **Textura:** se elimina el grano. Única textura: `.rs-grid` (grilla de plano de 32 px, línea `line`, enmascarada radialmente) **solo** detrás del Puente y de La Forja.

---

## 6. Sistema de movimiento

### 6.1 Tokens
Duraciones (CSS `--dur-*`, JS `DUR` en `lib/motion.ts`): strike 120 ms · fast 150 · mid 220 · slow 340 · quench 360 · reveal 600 · cool 900 · forge 3100 (= el claim real de ~3 s, en tiempo real).
Easings: `ease-strike` cubic-bezier(.2,0,0,1) (golpes, sellos) · `ease-reveal` (.16,1,.3,1) (entradas) · `ease-out-soft` (.2,.7,.2,1) (UI, datos) · `ease-spring` (.34,1.56,.64,1) (solo press de botones).
**Enfriamiento de Newton:** `heat(t) = e^(−t/τ)`, τ = 0.30 s (cool, ~900 ms) y τ = 0.12 s (quench, ~360 ms). Implementado como `animate(heat, 0, { duration, ease: coolingEase })` con `coolingEase = t => (1 − e^(−3t)) / (1 − e^(−3))`.

### 6.2 Patrones con nombre (cada uno atado a un evento del producto)
| Patrón | Evento | Coreografía |
|---|---|---|
| **Reveal** | sección entra | opacity 0→1 + y 16→0, 600 ms, una vez (`viewport once, amount .2`). Nunca en H1 ni en el stage del hero. |
| **Sweep** | la IA lee líneas | haz de 1 px `brand-bright` + estela 24 px `brand-soft`, translateY lineal. |
| **Strike** | un campo aterriza | opacity 0→1, y −6→0, 120 ms, `ease-strike`. |
| **Cool** | la card se asienta | `--heat` 1→0 en 900 ms (Newton). Capas de brillo/borde solo por **opacity**. |
| **Stamp** | hallmark/sello | scale 1.12→1, rotate −4°→−2°, opacity 0→1, 160 ms, `ease-strike`. |
| **Trip** | cruce del umbral | chip de falla (ink) + ≤16 chispas en el cruce + LED del H1 + relleno rojo del área. |
| **Bead** | ciclo de alertas | punto 6 px `brand-bright` por el conduit, translateX 600 ms `ease-out-soft`. |
| **Quench** | WO completada | calor colapsa en 360 ms; la línea vuelve a banda en 2 s. |
| **Roll** | número operativo | Odometer: columnas de dígitos, translateY 600 ms (250 ms en manipulación directa), stagger 40 ms derecha→izquierda. |
| **Ratchet** | cierre de marca | `rsRatchet` 1.6 s × 3 (finito). |

### 6.3 Reglas
- Animar solo **transform, opacity** y atributos SVG escritos por ref (`d`, `cy`, `x`). Nunca width/height/top/left/box-shadow/filter.
- **Ningún loop infinito.** El hero corre una vez; beads 3 ciclos; LED 3 pulsos; ratchet 3 ciclos; video de fondo del hero 3 vueltas (§9.1.1). Se eliminan el loop de 7 s del hero actual y los SMIL `indefinite` de PlatformDiagram y LiveMapMock (WCAG 2.2.2).
- **Naranja (`heat`) solo en movimiento** y solo en bordes/trazos/chispas. Nada queda caliente >1.2 s salvo un dato genuinamente fuera de rango (la línea del reefer sigue roja mientras está en alarma).
- Sin scroll-jacking, sin pinning, sin parallax, sin tilt 3D, sin blur animado, sin cursores custom.
- Autoplays: solo cuando el stage está ≥50 % visible y la pestaña visible; **una vez**; cualquier input del visitante lo corta y salta al estado final del guion. Excepción: el video de fondo del hero (decorativo, mudo, §9.1.1) no es un guion y el input no lo corta: corre mientras el hero está en vista y la pestaña visible, da 3 vueltas y tiene su propio botón de pausa; con efectos reducidos no existe.
- Timers y rAF se limpian en unmount (StrictMode monta dos veces en dev).

### 6.4 Presupuesto de chispas (`useSparks`)
Pool único de 64 partículas. Solo estos eventos: **Trip** del Puente (16) · **Total** de La Forja (8) · cada snap-back del ratchet del CTA final (6 × 2 por ciclo × 3 ciclos) · click en la marca de About (6). Nada más. Si alguien lo describe como "fuego", se corta a la mitad.

### 6.5 Efectos reducidos
Se activa con `prefers-reduced-motion: reduce` **o** con el toggle del footer "Effects: Reduced" (persistido). Comportamiento global:
- Cada componente renderiza su **estado final más informativo** (definido por sección). Sin autoplay, sin chispas (la capa ni se monta), sin roll, sin count-up, sin reveal, sin beads, sin ratchet.
- Los controles siguen funcionando; los cambios son **instantáneos** y se anuncian igual.
- CSS: `html[data-effects='reduced']` mata transiciones/animaciones. JS: `useReducedEffects()` (nunca `useReducedMotion` directo).

---

## 7. Primitivas compartidas (contrato que entrega Foundation)

Firmas exactas. Los paquetes **importan** estas piezas y no las reimplementan. Todo es TS estricto, sin dependencias nuevas.

### 7.1 `src/lib/`
```ts
// lib/storage.ts — localStorage siempre en try/catch (privado, bloqueado, Electron)
export function readPref(key: string): string | null
export function writePref(key: string, value: string | null): void   // null => removeItem
// Claves: 'rs-lang' | 'rs-lang-hint' | 'rs-effects' | 'rs-reload' (ms de la última recarga
//   automática por un chunk viejo; main.tsx, QA PF-01)
// sessionStorage (solo esta pestaña), mismas garantías (QA PV-02):
export function readSession(key: string): string | null
export function writeSession(key: string, value: string | null): void // null => removeItem
// Claves: 'rs-scroll' (posición de scroll por entrada del historial; ScrollManager) |
//   'rs-hero-video' ('paused' mientras el visitante tiene pausado el fondo del hero; §9.1.1)

// lib/format.ts — formatos US en ambos idiomas (Intl 'en-US')
export function fmtUSD(n: number, opts?: { cents?: boolean }): string   // '$1,284.50' | '$300'
export function fmtInt(n: number): string                                // '305,800'
export function fmtTemp(f: number): string                               // '48.6°F' | '−9.4°F' (U+2212)
export function fmtDelta(d: number): string                              // '+14.6°' | '−2.0°'
export function fmtClock(totalSeconds: number, opts?: { seconds?: boolean }): string // 8047 -> '2:14 a.m.' | '2:14:07 a.m.'

// lib/pricing.ts — única fuente de precio (sale de pages/Pricing.tsx actual)
// Tres planes desde 2026-12-01 (dueño): Basic, Fleet (el que se vende), Premium (§12.1).
export type PlanId = 'basic' | 'fleet' | 'premium'
export const PLANS = { basic: { perAsset: 2, min: 29 }, fleet: { perAsset: 3, min: 49 }, premium: { perAsset: 5, min: 99 } } as const
export const PLAN_ORDER = ['basic', 'fleet', 'premium'] as const
export function planPrice(plan: PlanId, assets: number): number        // max(min del plan, assets*perAsset del plan)
export function minAssetsFor(plan: PlanId): number                      // ceil(min/perAsset): basic 15, fleet 17, premium 20
export function planSavings(plan: PlanId, assets: number): number      // max(0, market - planPrice)
export const PER_ASSET = 3, FLEET_MIN = 49, ENTERPRISE_FROM = 300, MARKET_PER_ASSET = 5, TRIAL_DAYS = 30  // PER_ASSET/FLEET_MIN = PLANS.fleet
export const MARKET_RANGE = [4, 6] as const
export const MARKET_AS_OF = { en: 'Jul 2026', es: 'jul 2026' } as const
export const MIN_ASSETS_FOR_PER_ASSET = 17                               // ceil(49/3)
export function fleetPrice(assets: number): number                       // max(FLEET_MIN, assets*PER_ASSET)
export function marketPrice(assets: number): number                      // assets*MARKET_PER_ASSET
export function savings(assets: number): number                          // max(0, market - fleet)

// lib/motion.ts
export const DUR: { strike: .12; fast: .15; mid: .22; slow: .34; quench: .36; reveal: .6; cool: .9; forge: 3.1 }
export const EASE: { strike: [.2,0,0,1]; reveal: [.16,1,.3,1]; outSoft: [.2,.7,.2,1]; spring: [.34,1.56,.64,1] }
export function coolingEase(t: number): number

// lib/platform.ts
export function isElectron(): boolean            // /Electron/i en userAgent
export function isStandalone(): boolean          // display-mode standalone || Electron
export function finePointer(): boolean           // matchMedia('(pointer: fine)')
export function canUseServiceWorker(): boolean   // PROD && 'serviceWorker' in navigator && https: && !Electron
```

### 7.2 `src/config.ts`
```ts
export const APP_URL = '…'                       // sin cambios
/** @deprecated El rediseño no carga fotos externas. No importar (queda por compatibilidad del Hero viejo). */
export const PHOTOS = { … }                      // sin cambios de valores
export const CONTACT_EMAIL = ''                  // DUEÑO: completar. Vacío => no se renderiza ningún "Talk to us"
export function contactHref(): string | null     // `mailto:${CONTACT_EMAIL}` o null
export const PROOF = {
  units: 430, trucks: 140, trailers: 290, terminals: 5, scanSeconds: 3,
  fleetSafePct: 94.2, fleetSafeDeltaPts: 1.8, asOf: { en: 'Nov 2026', es: 'nov 2026' },
} as const
export const FLAGS = {
  productUiEs: false,      // UI del producto en ES dentro de demos/mocks (G7.2). Hasta entonces: inglés + lang="en"
  esInvoiceSample: false,  // muestra "Factura (ES)" en La Forja (requiere validar ≥3 facturas reales)
  spanishSupport: false,   // permite decir "onboarding y soporte en español"
  namedReeferOems: false,  // permite nombrar OEMs de reefer en copy público
} as const
```

### 7.3 `src/components/` (además de Nav, Footer, Logo, Reveal)
```ts
// i18n.tsx
export type Lang = 'en' | 'es'
export type Bilingual<T> = { en: T; es: T }
export function LangProvider(p: { children: ReactNode }): JSX.Element   // lang = /^\/es(\/|$)/ ? 'es':'en'; pone <html lang>
export function useLang(): Lang
export function useCopy<T>(copy: Bilingual<T>): T
export function useLocalize(): (to: string) => string    // '/pricing#calculator' -> '/es/pricing#calculator' en ES; externos intactos
export function LangLink(p: Omit<LinkProps, 'to'> & { to: string }): JSX.Element
export function LangNavLink(p: Omit<NavLinkProps, 'to'> & { to: string }): JSX.Element
export function pathForLang(pathname: string, lang: Lang): string
export function stripLang(pathname: string): string

// LangSwitch.tsx — dos <Link> de react-router (renderizan <a href> reales, crawleables) EN | ES, con hreflang, lang y
//   aria-current; preservan ruta y hash; al click guardan 'rs-lang'
export function LangSwitch(p: { size?: 'sm' | 'md'; className?: string }): JSX.Element
// LangHint.tsx — barra descartable "¿Prefieres español? Ver en español →" (solo EN, navigator.language es*, sin pref guardada)
export function LangHint(): JSX.Element | null

// effects.tsx — envuelve <MotionConfig reducedMotion={reduced ? 'always' : 'never'}> y pone html[data-effects]
export function EffectsProvider(p: { children: ReactNode }): JSX.Element
export function useReducedEffects(): boolean                    // SO || toggle
export function useEffectsSetting(): { mode: 'full' | 'reduced'; system: boolean; setMode(m: 'full' | 'reduced'): void }

// sparks.tsx — un canvas fijo full-viewport, pointer-events none, aria-hidden, DPR ≤2, rAF solo con partículas vivas
export function SparkProvider(p: { children: ReactNode }): JSX.Element
export function SparkLayer(): JSX.Element | null                // null con efectos reducidos
export function useSparks(): (at: { x: number; y: number }, opts?: { count?: number; angle?: number; spread?: number }) => void
//   at = coordenadas de viewport (clientX/Y). count 1..16 (clamp). angle en grados (−90 = hacia arriba). No-op si reducido.
//   Física: gravedad 1200 px/s², drag 3/s, velocidad 180–420 px/s, vida 280–620 ms, trazo 1.5 px;
//   color por vida restante #ff7a1a → #e11900 → #b71400 → transparente.

// forge.tsx — calor de una card
export function useHeat(): { heat: MotionValue<number>; strike(): void; quench(): void; reset(): void }
//   strike: heat=1 y enfría (τ .30, 900 ms). quench: colapsa (τ .12, 360 ms). Reducido: siempre 0, sin animar.
export function ForgeCard(p: { heat?: MotionValue<number>; as?: 'div' | 'article' | 'section'; className?: string;
  children: ReactNode; 'aria-labelledby'?: string; 'aria-label'?: string }): JSX.Element
//   Card blanca rounded-card border-line-strong + 2 capas aria-hidden: brillo (radial heat-core) y borde caliente
//   (inset 1.5px heat + halo naranja suave). Ambas solo animan opacity = heat. Escribe --heat en su raíz.
export function HotText(p: { children: ReactNode; className?: string }): JSX.Element  // <span className="rs-hot">

// Hallmark.tsx — sello del herrero (mono 10.5/600, uppercase .14em, borde 1.5 px, rotate −2°). Solo sobre blanco.
export function Hallmark(p: { show: boolean; children: ReactNode; tone?: 'brand' | 'ink'; className?: string }): JSX.Element | null

// DimensionLine.tsx — cota de plano (HTML/CSS): ticks + línea control + label mono faint centrado con halo
export function DimensionLine(p: { label: ReactNode; orientation?: 'h' | 'v'; className?: string }): JSX.Element

// Odometer.tsx — dígitos en columnas (1ch, tnum), aria-hidden + valor sr-only. Sin transición si reducido.
export function Odometer(p: { value: number; format: (n: number) => string; className?: string; fast?: boolean }): JSX.Element

// LiveDot.tsx — LED de 7 px (.rs-led); pulse = 3 pulsos
export function LiveDot(p: { tone?: 'brand' | 'ok' | 'steel'; pulse?: boolean; className?: string }): JSX.Element

// Segmented.tsx — radiogroup accesible: role=radiogroup/radio, roving tabindex, ←→↑↓ Home End, la selección sigue al foco
export function Segmented<T extends string>(p: { value: T; onChange(v: T): void; label: string;
  options: Array<{ value: T; label: ReactNode; lang?: string; disabled?: boolean }>; size?: 'sm' | 'md'; className?: string }): JSX.Element
//   Visual: track surface-2 + borde line; opción elegida = placa blanca, label ink, tick inferior 2 px brand. sm = 36 px, md = 44 px.

// SectionHead.tsx
export function SectionHead(p: { id?: string; eyebrow?: ReactNode; title: ReactNode; sub?: ReactNode;
  align?: 'left' | 'center'; as?: 'h1' | 'h2'; className?: string; children?: ReactNode }): JSX.Element

// StartFree.tsx — CTA primario a APP_URL. Label default EN "Start free, 30 days" / ES "Empieza gratis, 30 días" + flecha.
//   variant 'brand' se registra en el registro de CTAs primarios (para el Nav). 'ink' no se registra.
export function StartFree(p: { label?: string; size?: 'md' | 'lg'; variant?: 'brand' | 'ink'; fullWidth?: boolean; className?: string }): JSX.Element

// primaryCta.tsx — un IntersectionObserver (rootMargin '-64px 0px 0px 0px')
export function PrimaryCtaProvider(p: { children: ReactNode }): JSX.Element
export function usePrimaryCtaRef<T extends Element>(): (el: T | null) => void
export function useInPagePrimaryVisible(): boolean

// LiveRegion.tsx — región polite sr-only por demo; junta mensajes en ventanas de 800 ms
export function useAnnouncer(): { announce(msg: string): void; region: JSX.Element }

// ScrollManager.tsx — (QA PV-01, PV-02) history.scrollRestoration = 'manual'; guarda scrollY por entrada
//   del historial (memoria + sessionStorage 'rs-scroll'). Atrás/Adelante y recarga: vuelve al instante a
//   la posición guardada de esa entrada (reintenta cada frame hasta que la ruta lazy tiene ese alto).
//   Hash: busca el ancla cada frame hasta que exista y scrollea (mismo path: suave; path nuevo o carga:
//   instantáneo). Los reintentos paran a los 10 s (performance.now()), en la navegación siguiente o con
//   cualquier input del visitante (wheel, touchstart, pointerdown, keydown). Cambio de ruta sin hash:
//   arriba instantáneo; cambio SOLO de idioma (stripLang igual): no mueve el scroll.
// ErrorBoundary.tsx — (QA PF-01) RouteBoundary: límite de error de las rutas dentro de <main>. Un chunk
//   lazy que no carga o un error de render muestra "This page didn’t load. / Esta página no cargó." +
//   botón "Reload / Recargar" (location.reload()); Nav, LangHint y Footer siguen montados. Se limpia
//   solo al cambiar de pathname (prop resetKey, sin `key`: EN↔ES no remonta el Home).
//   export function RouteBoundary(p: { children: ReactNode }): JSX.Element
// Meta.tsx — por ruta e idioma: document.title, meta description, <link rel=canonical>, <link rel=alternate hreflang=en|es|x-default>
```
`Logo.tsx` agrega `tone?: 'ink' | 'paper'` (default `'ink'`: R `var(--color-ink)`, llave `var(--color-brand)`; `'paper'`, solo para fondos oscuros: R `var(--color-surface-2)`, llave `var(--color-brand-bright)`), `playKey?: number` (cambiarlo remonta el SVG y reinicia el ratchet) y exporta `MARK_HEX_RING = { x: 0.283, y: 0.75 }` (centro del anillo hex como fracción del cuadro de la marca, para disparar chispas). Las firmas actuales (`RigsmithMark({className, auto})`, `Logo({withWordmark, className})`) se mantienen.

### 7.4 `src/ui.ts` (exports existentes re-valorados + nuevos)
```ts
export const shell = 'mx-auto w-full max-w-[1200px] px-4 sm:px-6'
export const section = 'py-16 md:py-24'
export const band = 'border-y border-line-strong bg-surface'
export const eyebrow = 'font-mono text-eyebrow uppercase text-faint'
export const h2 = 'font-display text-h2 text-ink'
export const lead = 'text-lead text-muted'
const btnBase = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-btn px-5 text-[15px] font-semibold ' +
  'transition-[transform,background-color,border-color,box-shadow,color] duration-150 ease-spring active:translate-y-px ' +
  'disabled:pointer-events-none disabled:opacity-50'
export const btnPrimary = `${btnBase} bg-btn text-white shadow-cta hover:-translate-y-px hover:bg-btn-hover hover:shadow-cta-hover active:bg-brand-deep`
export const btnInk = `${btnBase} bg-ink text-white hover:-translate-y-px hover:bg-ink-2`
export const btnGhost = `${btnBase} border border-line-strong bg-surface text-ink hover:-translate-y-px hover:border-control hover:bg-surface-2`
export const btnQuiet = 'inline-flex min-h-11 items-center gap-1.5 px-1 text-small font-semibold text-ink-2 underline decoration-line-heavy underline-offset-4 hover:text-ink hover:decoration-ink'
export const link = 'font-semibold text-ink underline decoration-line-heavy decoration-1 underline-offset-4 transition-colors hover:decoration-ink'
export const plate = 'rounded-card border border-line-strong bg-surface'
export const stage = 'rounded-stage border border-line-strong bg-surface shadow-stage'
export const chip = 'inline-flex min-h-8 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 font-mono text-[11px] text-ink-2'
export const tag = 'inline-flex items-center rounded-md bg-surface-2 px-2 py-0.5 font-mono text-label uppercase text-faint'
```

### 7.5 `src/home/instrument.tsx` (Foundation; API idéntica, tonos claros)
- `TONES` (claves iguales): `neutral` → `var(--color-control)` · `danger` → `var(--color-gauge-danger)` · `ok` → `var(--color-gauge-ok)` · `warn` → `var(--color-gauge-warn)` · `info` → `var(--color-gauge-info)` · `accent` → `var(--color-brand)`. Sin glow.
- `Gauge`: celda `bg-panel px-5 pb-3.5 pt-4`; label `font-mono text-label uppercase text-faint`; valor `font-display text-[1.75rem] font-bold tracking-[-0.02em] text-ink tnum`; sub `font-mono text-[11px] text-muted`; 22 ticks de 2 px (apagado `var(--color-surface-3)`, alto 7→10). Count-up existente (reducido = valor final).
- `Cluster`: `grid gap-px overflow-hidden rounded-card border border-line-strong bg-line`.
- `Pill` (kinds existentes + nuevos), clases de tinte al 10 % sobre blanco:

| kind | clases | label |
|---|---|---|
| `safe` `ok` `ready` `completed` | `bg-gauge-ok/10 text-ok-ink` | SAFE · OK · READY · COMPLETED |
| `resolved` `assigned` `progress` | `bg-gauge-info/10 text-info-ink` | RESOLVED · ASSIGNED · IN PROGRESS |
| `unsafe` `overdue` | `bg-gauge-danger/10 text-danger-ink` | UNSAFE · OVERDUE |
| `open` `low` `upcoming` | `bg-heat-warm/10 text-warn-ink` | OPEN · LOW · UPCOMING |
| `alarm` `high` | `bg-brand-soft text-brand-deep` | ALARM · HIGH |
| `draft` `normal` | `bg-surface-2 text-muted` | DRAFT · NORMAL |
| `reefer` | `bg-brand text-white` (sólido) | FROM REEFER FAULT |

Pill: `inline-flex items-center whitespace-nowrap rounded-full px-[9px] py-[3px] text-[11.5px] font-bold tracking-[0.02em]`. Las labels de Pill son **UI de producto** (inglés mientras `FLAGS.productUiEs` sea false).

---

## 8. Bilingüe EN/ES

**Decisión: sí, sitio completo en EN y ES desde el lanzamiento.** El bilingüe es diferencial del producto (PRODUCT.md) y el toggle es en sí una demo.

### 8.1 Mecanismo
- **Rutas:** inglés en `/`, `/features`, `/pricing`, `/about`; español en `/es`, `/es/features`, `/es/pricing`, `/es/about` (mismos slugs). `*` → 404 en el idioma del path. nginx ya cae al `index.html` para `/es/*`.
- **`LangProvider`** (en `App`, dentro del router) deriva el idioma del path, pone `<html lang>` y expone `useLang()`. **Sin auto-redirect.**
- **Toggle `LangSwitch`** en Nav (desktop y mobile) y Footer: dos links reales (crawleables, compartibles) que preservan ruta y hash; al clickear guardan `rs-lang` (try/catch).
- **`LangHint`:** si el path es EN, no hay `rs-lang` ni `rs-lang-hint`, y `navigator.language` empieza con `es`, muestra bajo el nav: *"¿Prefieres español? Ver en español →"* + botón *"No, gracias"* (guarda `rs-lang-hint=dismissed`).
- **Copy inline por componente** (sin diccionarios centrales; evita choques entre paquetes):
```ts
const EN = { title: 'Same fault. Two shops.', sub: '…' }
const ES: typeof EN = { title: 'La misma falla. Dos talleres.', sub: '…' }
// dentro del componente:
const t = useCopy({ en: EN, es: ES })
```
`const ES: typeof EN` obliga a tener las mismas claves (falla `tsc` si falta una). **No** declarar `EN` con `as const` (obligaría a ES a repetir los mismos literales). Para textos con variables, usar funciones: ``total: (n: string) => `${n}/mo` `` (y su par ES con `/mes`).
- **Links internos** siempre con `LangLink`/`useLocalize()` (`/pricing` → `/es/pricing`). Links externos (`APP_URL`, mailto) con `<a>` simple.
- **Meta por idioma** (`Meta.tsx`): títulos y descripciones de §14.4, `hreflang` en/es/x-default, `og:locale` estático en index.html.
- **UI de producto dentro de demos y mocks** (labels de WO, pills, columnas): **inglés** mientras `FLAGS.productUiEs === false`; el contenedor lleva `lang="en"` cuando la página es ES. Todo lo demás (títulos, instrucciones, botones del demo, toasts, anuncios aria-live, captions, aria-labels) se traduce. Cuando el flag se active, cada componente ya debe tener el string ES listo (escribilo ahora).
- Notas mixtas: la nota del técnico se muestra **tal como la escribió** (español, `lang="es"`) en ambos idiomas; en EN se agrega debajo *"(translated for this page: …)"*.
- Números y unidades: formato US en ambos idiomas (`$1,284.50`, `48.6°F`, `305,800 mi`, `2:14 a.m.`).

### 8.2 Guía de estilo del español (piso de taller en EE. UU.)
- **Tuteo** (tú). Nunca voseo (*sos, tenés*) ni España (*vale, ordenador, coger*). Frases cortas, directas, de taller. No traducir palabra por palabra.
- Vocabulario fijo: work order → **orden de trabajo** (en IDs se queda *WO-2041*, femenino: "la WO-2041"); shop → **taller**; mechanic → **mecánico**; technician → **técnico**; parts → **partes** (no "refacciones"); labor → **mano de obra**; shop supplies → **insumos**; invoice → **factura**; purchase order → **orden de compra (OC)**; on hand → **en existencia**; reorder point → **punto de reorden**; driver → **chofer**; dispatcher → **despachador**; fleet → **flota**; unit/asset → **unidad**; trailer → **tráiler**; reefer → **reefer** (primera mención: "caja refrigerada" si hace falta); setpoint → **setpoint**; return air → **aire de retorno**; supply air → **aire de suministro**; fault → **falla**; fault code → **código de falla**; alarm → **alarma**; severity → **severidad**; schedule → **agendar**; assign → **asignar**; in progress → **en proceso**; completed → **completada**; free trial → **prueba gratis**; AI → **IA**.
- Se quedan igual: **DVIR, PM, DOT, ELD, CSV, WO, PO**.
- Tagline: **"Tu flota, forjada como se debe."** (confirmado por el dueño, 2026-11-29). En displays grandes puede partir en dos líneas ("Tu flota, / forjada como se debe."): el layout debe tolerarlo sin achicar la tipografía.
- Revisión final de todo el ES por el dueño o un revisor nativo de taller en EE. UU. antes de publicar.

---

## 9. Home — sección por sección

Composición de `pages/Home.tsx` (Foundation), en este orden:

| # | Componente (dueño) | id | Fondo |
|---|---|---|---|
| 1 | `home/Hero.tsx` (WP1) | `top` + `reefer-bridge` | bg + video de fondo detrás del titular (`home/HeroBackdrop.tsx`, §9.1.1) + `.rs-grid` detrás del instrumento |
| 2 | `home/InstrumentBand.tsx` (WP4) | `proof` | banda blanca |
| 3 | `home/DemoReel.tsx` (WP4) | `demo` | bg (reproductor 16:9 en un stage blanco, §9.2b) |
| 4 | `home/Forge.tsx` (WP2) | `forge` | bg + `.rs-grid` detrás del stage |
| 5 | `home/ProductTabs.tsx` (WP3) | `product` | bg |
| 6 | `home/PlatformDiagram.tsx` (WP4) | `platform` | banda blanca |
| 7 | `home/Bilingual.tsx` (WP4) | `bilingual` | bg |
| 8 | `home/Compare.tsx` (WP4) | `compare` | bg |
| 9 | `home/PriceBand.tsx` (WP4) | `price` | banda blanca |
| 10 | `home/FinalCta.tsx` (WP4) | `start` | bg (placa blanca) |

### 9.1 Hero + El Puente (WP1) — ver detalle del instrumento en §10
**Propósito:** pasar el test de 5 segundos (qué es, por qué importa, qué hago) y dejar que el visitante **active el moat** en el primer viewport.

**Layout desktop (≥1024):** fila 1 (12 col): eyebrow + H1 a ancho completo (una oración por bloque `<span className="block">` **a todo ancho**, no solo desde `md`, con el `' '` entre bloques en el texto: 2 líneas desde `md` y 4 alineadas a las oraciones en el celular, nunca un corte a mitad de oración; en ES, "a las" va con espacio duro U+00A0 para que la línea no termine en la preposición — QA HV-02). Fila 2 (`mt-6`, `md:grid-cols-12 md:items-end`): lead en col 1–7 (máx 62ch); col 8–12 alineado a la derecha: CTAs, microcopy y sello de prueba. Fila 3 (`mt-8`): el instrumento a ancho del shell (§10). Padding `pt-10 md:pt-14 pb-16 md:pb-24`. A 1440×900 el instrumento entero queda en el primer viewport (≈ 64 nav + 366 bloque de texto [56 pad + 30 eyebrow + 128 H1 + 24 + 96 fila lead/CTA + 32] + 446 instrumento ≈ 876 px); a 1280×720 se ven el gráfico y la WO. Si el bloque de texto crece (p. ej. con `LangHint`), se acepta que el borde inferior del instrumento quede bajo el pliegue; nunca achicar el H1 para compensar.
**Mobile (390):** eyebrow, H1 (40 px, 4 líneas), lead, CTAs apilados a ancho completo (`StartFree fullWidth`, ghost debajo), microcopy, sello; el instrumento debajo (autoplay al entrar ≥50 %).

**Copy**
| Elemento | EN | ES |
|---|---|---|
| Eyebrow | FLEET MAINTENANCE · SHOP × COLD CHAIN | MANTENIMIENTO DE FLOTA · TALLER × CADENA DE FRÍO |
| H1 | A reefer faults at **[LED]2:14 a.m.** The work order opens itself. | Un reefer falla a las **[LED]2:14 a.m.** La orden de trabajo se abre sola. |
| Lead | Rigsmith is the shop software that talks to your reefers. A fault opens its own work order — unit, fault and temps attached — and your shop closes it like any other job. All on the ELD you already pay for. | Rigsmith es el software de taller que le habla a tus reefers. Una falla abre su propia orden de trabajo —con la unidad, la falla y las temperaturas— y tu taller la cierra como cualquier otro trabajo. Todo sobre el ELD que ya pagas. |
| CTA primario | Start free, 30 days → | Empieza gratis, 30 días → |
| CTA ghost | Watch it happen ↓ | Míralo pasar ↓ |
| Microcopy | 30 days free · no card · then $3 per asset/mo | 30 días gratis · sin tarjeta · luego $3 por unidad al mes |
| Sello | LIVE IN PRODUCTION · 430 UNITS · 5 TERMINALS | EN PRODUCCIÓN · 430 UNIDADES · 5 TERMINALES |

**H1:** `2:14 a.m.` va en `<time dateTime="02:14">` con `font-mono font-semibold text-[0.9em] tracking-[-0.02em] tnum`, envuelto con el LED en `whitespace-nowrap`. El LED (aria-hidden, 0.18em, redondo) tiene 3 estados: `off` (`line-heavy`), `alarm` (`brand-bright` + halo `0 0 .35em rgba(255,68,56,.6)` que se apaga a los 1.2 s; el punto queda rojo mientras la alarma de temperatura esté activa), `cool` (vuelve a `line-heavy` en 360 ms al completar). Con efectos reducidos arranca en `alarm` estático (coincide con el cuadro final).
**"Watch it happen ↓":** scrollea a `#reefer-bridge` y, si no hay efectos reducidos, hace `RESET` + autoplay. Con reducidos: scrollea y enfoca el título del instrumento.
**Reuso:** nada del Hero viejo salvo `APP_URL` (se retiran foto de Unsplash, glow, tilt 3D y loop de 7 s). No importar `PHOTOS`.

#### 9.1.1 Video de fondo del hero (`home/HeroBackdrop.tsx` + `home/HeroVideo.tsx`)
**Propósito:** poner el titular en el lugar real del producto (tráilers refrigerados en un andén) sin competir con El Puente: decorativo, mudo, corto, detrás del texto y **nunca el LCP**.
**Archivos:** `home/HeroBackdrop.tsx` (la puerta: decide si el video existe y guarda su estado; va en el JS inicial), `home/HeroVideo.tsx` (capa, `<video>` y botón: chunk lazy de 1.6 KB gzip que se pide recién cuando el video se puede montar; quien no lo ve no lo baja), `home/loadIdle.ts` (`useLoadIdle`: `window load` + idle, compartido con el demo), `lib/heroVideo.ts` (la decisión, pura, con `heroVideo.test.ts`), `home/media.ts` (rutas, tiempos y `releaseVideo`), `public/media/hero-loop.v1.webm` (VP9) + `hero-loop.v1.mp4` (H.264) + `hero-loop-poster.v1.webp` (el primer cuadro, que es igual al último). 1280×720, 24 fps, 10 s, sin audio. `hero-loop-poster.v1.jpg` es el respaldo que deja el encode: el código no lo usa y no entra al paquete de escritorio.
**Cuándo existe el `<video>`** (`heroVideoBlocker`, en este orden): nunca con efectos reducidos (SO o toggle del footer), con Save-Data (`navigator.connection.saveData` o `prefers-reduced-data`), con una conexión que no sea `4g` (si el navegador no la informa, no bloquea) ni en viewports de menos de 768 px; con la pestaña oculta espera a que vuelva. Save-Data y la conexión cuentan solo hasta que el clip se pide (`requested`): una vez pedido en esta vista, que la conexión caiga no lo desmonta (ya está bajado o bajando). Se monta recién después de `window load` + `requestIdleCallback` (tope 2 s; sin la API, 200 ms). Si después aparece un motivo (toggle "Reduced", ventana angosta, la conexión cae antes del pedido), se desmonta con su botón.
**Estado:** la intención (reproducir / pausado / terminado), las vueltas hechas, si el clip ya se pidió y si falló viven en `HeroBackdrop` (`playback`), no en la capa: un remontaje (ventana angosta y de vuelta) no despausa ni reinicia las 3 vueltas. La pausa del visitante se guarda en sessionStorage (`rs-hero-video`, §7.1): vuelve pausado después de navegar o de recargar; "Play" borra la marca.
**Reproducción:** `muted playsInline`, sin `controls` ni `loop`, capa `aria-hidden`. `preload="none"` y sin póster hasta que se activa (hero en vista + pestaña visible); ahí pasa a `preload="auto"`, toma el póster y arranca. El póster (~33 KB) casi nunca llega a verse (la capa entra con el primer cuadro listo); un navegador sin WebP no muestra póster y no cambia nada. WebM primero (`type='video/webm; codecs="vp9"'`), MP4 de respaldo. El `error` de un `<source>` llega al `onError` del `<video>` (React lo reenvía): solo cuentan el del propio `<video>` y el del último `<source>` (MP4); el del WebM no, porque el navegador pasa solo al MP4. Si ninguna fuente sirve, no quedan ni video ni botón. **3 vueltas** encadenadas en `ended` y queda quieto en el último cuadro (WCAG 2.2.2, §6.3). Se pausa fuera de vista (IntersectionObserver) y con la pestaña oculta, y sigue al volver salvo que el visitante lo haya pausado. Entra con un fade de opacidad de 600 ms (`ease-out-soft`) cuando el primer cuadro está listo (`loadeddata`). Al desmontarse, `releaseVideo` quita los `src` y llama `load()`: un `<video>` fuera del DOM sigue bajando hasta el GC.
**Botón de pausa/reproducción** (mientras exista el video): círculo de 36 px con área de toque de 44 px, `bg-surface/85` + `backdrop-blur-sm`, borde `line-strong`, ícono `ink-2`; a la derecha, alineado con el borde del shell y a la altura del eyebrow; es el primer foco del hero. Después de las 3 vueltas ofrece "Play" (otras 3).
**Composición:** la capa ocupa la franja a todo ancho del eyebrow + H1 (la sección es `isolate` y la capa `-z-10`: pinta detrás de todo el texto, nunca encima) y baja 84 px más (`mt-6` + 60 px dentro de la fila del lead y los CTAs), donde se desvanece: termina antes de la grilla del instrumento, que queda limpia. El video va en una caja anclada a la derecha que empieza en `max(fin de la columna del lead − 40 px, borde del shell + 440 px)` (nunca antes del final del eyebrow), con fundido de 160 px a la izquierda y de 132 px abajo (máscaras CSS); `object-fit: cover`, `object-position: 50% 100%` y espejado (`scaleX(-1)`: el tráiler más cercano queda a la derecha). Encima, un velo de `--color-bg` al 50 % en toda la capa. Sin `mask-image` el video queda recortado sin fundido y el velo sigue ahí: falla del lado seguro.
**Contraste (medido con los 240 cuadros de los dos archivos):** con Playwright el navegador pinta la capa con el video en negro, lo que da el peso real del video en cada píxel (máscaras + velo); con PIL se compone sobre `bg` el peor caso por píxel (el mínimo de cada canal en todos los cuadros del WebM y del MP4) y, por cada línea de texto, se toma el píxel más oscuro de su caja (contra capturas reales: diferencia media ≤ 1.6 niveles). En 18 configuraciones (768×1024 a 2560×1440, EN/ES, con y sin `LangHint`): peor línea del H1 **4.18:1** (texto grande, mínimo 3:1); el lead, con 3 % de video como mucho, ≥ 6.85:1; eyebrow, microcopy y sello quedan fuera del video (4.83:1, 7.09:1 y placa blanca). No hizo falta re-gradar el clip; si el clip cambia de luz o de encuadre, se repite la medición.
**LCP:** el H1 sigue siendo el LCP (1440×900: la primera línea del H1, 65 682 px²; el video no apareció como candidato en ninguna configuración, 9 s sin input). La entrada desde opacity 0 es parte del contrato: en una prueba sin el fade, el póster del video pasó a ser el LCP (200 178 px² a 1.1 s). No montarlo visible ni quitar el fade. Re-medido 2026-12-05 con el chunk lazy, en 10 configuraciones (1920×1080 a 390×844, EN/ES, con y sin efectos reducidos): el LCP es siempre texto del hero (una línea del H1 desde 1280 px; el lead a 1024 px o menos), nunca el video ni un póster, con el mismo elemento, tamaño y CLS que el build sin videos.

| Elemento | EN | ES |
|---|---|---|
| Botón (pausa) | Pause background video | Pausar el video de fondo |
| Botón (reproducir) | Play background video | Reproducir el video de fondo |

### 9.2 Prueba: "The demo above is simulated. These numbers aren't." (WP4, `InstrumentBand.tsx`)
**Layout:** banda blanca `py-16 md:py-20`. Arriba: eyebrow + H2 a la izquierda (col 1–7), sub a la derecha (col 8–12, `text-small text-muted`). Debajo (`mt-10`): `Cluster` claro con 4 `Gauge` (`grid-cols-2 lg:grid-cols-4`). Mobile 2×2.
| Elemento | EN | ES |
|---|---|---|
| Eyebrow | FROM PRODUCTION | DESDE PRODUCCIÓN |
| H2 | The demo above is simulated. These numbers aren't. | La demo de arriba es simulada. Estos números no. |
| Sub | Working numbers of the 430-unit fleet Rigsmith was built in. Snapshot: {PROOF.asOf.en}. | Números de trabajo de la flota de 430 unidades donde nació Rigsmith. Corte: {PROOF.asOf.es}. |
| Gauge 1 | Units in production · **430** · 140 trucks · 290 trailers · tone info, progress .78 | Unidades en producción · 430 · 140 tractores · 290 tráilers |
| Gauge 2 | Terminals · **5** · one live dashboard · neutral, .36 | Terminales · 5 · un solo tablero en vivo |
| Gauge 3 | Invoice scan · **~3 s** · vendor, parts, labor filled in · accent, .14 | Escaneo de factura · ~3 s · proveedor, partes y mano de obra |
| Gauge 4 | Fleet safe · **94.2%** · +1.8 pts vs last month · ok, .94 | Flota segura · 94.2% · +1.8 pts vs. el mes pasado |
Valores desde `PROOF`. Interacción: count-up + ticks (existente). Reducido: estático.

### 9.2b Demo: "From a 2:14 a.m. fault to a closed work order." (`DemoReel.tsx`)
**Propósito:** para quien quiere ver el producto funcionando antes de registrarse: el loop completo (alarma → la orden se abre sola → el taller la cierra) en un minuto, con capítulos y su texto.
**Layout:** sección bg `py-16 md:py-24`. `SectionHead` (máx. 720 px). Debajo (`mt-10 md:mt-12`), grilla `lg:grid-cols-12`: reproductor + leyenda en col 1–8; capítulos en col 9–12 (filas 1–2); transcripción (`<details>`) en col 1–8. Mobile: apilado en ese orden.
**Reproductor:** 16:9 con el alto reservado (`aspect-video` en un stage: `rounded-stage`, `border-line-strong`, `bg-surface`, `shadow-stage`): pasar del póster al video no mueve nada (CLS). **Antes del click no se pide ningún video ni VTT, y antes de `window load` + idle (`useLoadIdle`, §9.1.1) nada del demo:** después se ve el póster del idioma (`<picture>` WebP + JPEG, `loading="lazy"`, 1280×720, `alt=""`) y un botón grande y rojo abajo a la izquierda (desde `sm`, píldora con ▶ y el label; debajo de `sm`, círculo de 48 px con ▶ a 12 px de la esquina y el label solo para lectores de pantalla, `sr-only sm:not-sr-only`: el nombre accesible no cambia). Es la acción roja de la sección: el stage entero (póster y, después, video) se registra como CTA primario y el Nav pasa a ink mientras se ve, también con el video corriendo (≤ 3 zonas rojas). Todo el póster es el botón (nombre accesible = su label; `aria-describedby` = la leyenda). El click monta `<video controls playsInline muted preload="metadata">` con WebM y MP4 y `<track kind="chapters" default>` (el VTT del idioma), lo reproduce en el mismo gesto (`flushSync`) y pasa el foco al reproductor. Póster y video van con `rounded-[inherit]` y el anillo de foco hacia adentro (`outline-offset: -4px`): el `overflow-hidden` del stage recortaría el anillo de afuera.
**Capítulos:** salen de `transcript-{lang}.v1.json` (se pide después de load + idle y cuando la sección queda a 600 px; un fallo no queda cacheado). Cada uno es un `<button>` con el tiempo en mono (`<time dateTime="PT4.5S">0:04</time>`, `text-[12px] tnum faint`) y el título (`text-small font-medium ink`): salta a ese segundo y reproduce, también antes de tocar el botón grande (el foco queda en el capítulo). Se lee "Jump to 0:04, The work order opens itself" (prefijo y coma `sr-only`) y, al activarlo, la región polite (`useAnnouncer`) dice "Playing from 0:04: …" una vez que el video arrancó; mientras avanza la reproducción no se anuncia nada. El actual queda marcado (`aria-current="true"`, placa blanca con `border-line-strong shadow-plate` y tick de 2 px `bg-brand`) y sigue a la reproducción; cuando la lista llega (p. ej. después de cambiar de idioma con el video en pausa), el marcado se recalcula con el segundo actual. Mientras llega el JSON, 6 filas fantasma (`DEMO_VIDEO.chapters`; `invisible`, `aria-hidden`, la misma fila de una línea) reservan el alto exacto de la lista (303 px; el `min-h-[290px]` anterior quedaba corto): al llegar no se mueve nada. Si el JSON falta o no sirve, no hay lista y el video funciona igual.
**Transcripción:** `<details>` como el FAQ de Pricing ("+" que rota 45°): por capítulo, tiempo, título y texto. Con los capítulos, es la alternativa en texto del video (no tiene audio). Sin el JSON, el `<details>` muestra un resumen fijo del recorrido (en el código, EN/ES): la alternativa en texto no depende del fetch.
**Cambio de idioma:** cambia todo (póster, fuentes, VTT, capítulos y textos). Si el video ya estaba montado, el del otro idioma sigue en el mismo segundo y, si corría, sigue corriendo; el capítulo marcado se conserva por posición (los dos idiomas tienen los mismos tiempos).
**Efectos reducidos:** nada arranca solo (al cambiar de idioma queda en pausa en ese segundo); el click del visitante reproduce igual.

| Elemento | EN | ES |
|---|---|---|
| Eyebrow | PRODUCT TOUR · 1 MINUTE | RECORRIDO DEL PRODUCTO · 1 MINUTO |
| H2 | From a 2:14 a.m. fault to a closed work order. | De la falla de las 2:14 a.m. a la orden cerrada. |
| Lead | The reefer alarms, the work order opens itself, your shop closes it. One minute, start to finish. | El reefer da la alarma, la orden de trabajo se abre sola y tu taller la cierra. Un minuto, de principio a fin. |
| Botón (▶) | Play the tour (1 min) | Ver el recorrido (1 min) |
| Título de la lista | CHAPTERS | CAPÍTULOS |
| `<summary>` | Read what happens | Leer lo que pasa |
| Leyenda (mono faint) | DEMO DATA · TIME COMPRESSED · NO SOUND | DATOS DE DEMO · TIEMPO COMPRIMIDO · SIN SONIDO |
| Prefijo de cada capítulo (`sr-only`) | Jump to | Ir a |
| Anuncio al saltar (región polite) | Playing from {0:04}: {título} | Reproduciendo desde {0:04}: {título} |
| Resumen (sin JSON) | At 2:14 a.m., the reefer on Trailer 4127 crosses its alarm line (+8 °F off setpoint). Within one alert cycle (≤ 60 s), work order #1042 opens itself on the shop board. At dawn, the shop takes it: a technician is assigned, the invoice is read in about 3 seconds and the work order is completed. The trailer is back on the road, on the record. | A las 2:14 a.m., el reefer del tráiler 4127 pasa su línea de alarma (+8 °F sobre el setpoint). Dentro de un ciclo de alertas (≤ 60 s), la orden de trabajo #1042 se abre sola en el tablero del taller. Al amanecer, el taller la toma: se asigna a un técnico, la factura se lee en unos 3 segundos y la orden queda completada. El tráiler vuelve a la ruta, con todo registrado. |

En el H2, "2:14 a.m." va en `<time dateTime="02:14">` y no se corta; en ES, "las 2:14" y "a la orden" llevan espacios duros (U+00A0) para que ninguna línea termine en "las", "a" o "la".
**Medios (contrato con el equipo de video):** por idioma, `demo-{lang}.v1.webm` (VP9) + `.mp4` (H.264), 16:9 (1920×1080, 30 fps, 56.5 s = 1695 cuadros, sin audio); `poster-{lang}.v1.webp` + `.jpg` (1280×720, con la esquina inferior izquierda libre para el botón: desde 640 px de ancho la píldora tapa hasta el 46 % del ancho × 22 % del alto del reproductor, medido de 640 a 1920 px en EN y ES (peor caso: ES a 640 px, 45.4 % × 21.9 %; desde 1280 px, 35.5 % × 17.1 %); debajo de 640 px, el círculo tapa 60 × 60 px desde la esquina interior, hasta el 21 % × 38 % a 320 px. En esa zona no va nada que haya que leer: la etiqueta "Demo data · time compressed" / "Datos de demo · tiempo comprimido" (que también está en la leyenda de abajo) va arriba, primera en la cabecera del panel, como en el instrumento del hero, y el gráfico termina, con los tiempos del eje, antes del 78 % del alto: desde 640 px la zona queda vacía. Debajo de ~490 px de ancho el círculo todavía toca la esquina del eje (el "00:00"; más angosto, también el "30", la línea base y, a 320 px, "00:45" y "Setpoint 34.0 °F"), con letra de 3 a 5 px a esos anchos: liberarla pediría achicar el gráfico ~25 % (storyboard §3, en `website/video-src/`)); `chapters-{lang}.v1.vtt` (WebVTT, una cue por capítulo) y `transcript-{lang}.v1.json` (`[{ start, title, text }]`, `start` en segundos, los mismos tiempos en EN y ES). Los de `public/media/` son los finales (armado del 2026-12-05): MP4 8.73 MB (EN) y 8.85 MB (ES), WebM 4.35 y 4.44 MB, pósters WebP de 41.7 y 42.2 KB y JPEG de 77.1 y 77.6 KB. Su fuente (composición, armado y encode del hero) está en `website/video-src/`, con su README; los clips IA no van al repo. Un archivo publicado no se pisa nunca: todo cambio de contenido va con nombre nuevo (`.v2`) y se actualiza `home/media.ts` (nginx sirve `/media/` como inmutable por un año, §17.1.c).

### 9.3 La Forja — escaneo de factura (WP2, `Forge.tsx`)
**Propósito:** el segundo momento mágico (factura → WO en ~3 s, en tiempo real) y el momento de marca "forja".
**Layout desktop:** cabecera (`SectionHead`, máx 720 px). Stage (`stage` + `.rs-grid` detrás) de alto reservado `min-h-[440px]`, `p-6 md:p-8`:
- Barra superior (40 px): label `THE FORGE · SAMPLE INVOICE` (eyebrow) a la izquierda; a la derecha el selector de muestra (`Segmented` sm) **solo si** `FLAGS.esInvoiceSample`; si no, nada.
- Cuerpo: `grid grid-cols-[minmax(240px,300px)_48px_minmax(320px,440px)] justify-center items-center gap-10`:
  - **Factura** (papel): card blanca `rounded-card border border-line-strong shadow-paper -rotate-[1.5deg]` 260×~340, mono; encabezado proveedor + número; 6 líneas; total. Es arrastrable con puntero fino (mejora progresiva).
  - **Firebox:** `bg-anvil rounded-[10px] w-12` alto completo, borde `anvil-line`; núcleo = línea vertical de 2 px `brand-bright` al 35 % en reposo; en cada línea leída "flamea" (opacity 1 + halo `0 0 12px 2px rgba(255,68,56,.55)` por opacity, 160 ms). Label mono "AI" `text-faint` arriba (fuera del firebox).
  - **WO card:** `ForgeCard` con `useHeat`; campos con placeholders punteados (`border-b border-dashed border-line-heavy`) hasta que aterrizan.
- Debajo del cuerpo: `DimensionLine` de la factura a la WO con el **cronómetro** (`0.0 s` → `3.1 s`, mono tnum) como label; `Hallmark` en la esquina inferior derecha de la WO.
- Controles (debajo, izquierda): `Forge it` (`btnInk`) → después `Forge again ↺`; con puntero fino un hint `text-small text-faint`.
- Nota al pie (`text-small text-faint`).
**Mobile:** factura compacta (encabezado + 3 líneas + "+3 more") → firebox horizontal (ancho completo × 32 px) → WO a ancho completo → cota horizontal con cronómetro → botón a ancho completo. Sin drag en puntero grueso.

**Copy**
| Elemento | EN | ES |
|---|---|---|
| Eyebrow | AI INVOICE SCAN | ESCANEO DE FACTURAS CON IA |
| H2 | Drop the shop's invoice. The work order writes itself. | Suelta la factura del taller. La orden se llena sola. |
| Sub | PDF or a phone photo. Rigsmith reads the vendor, the unit, the parts and the labor, and fills every line in about three seconds. The original stays attached to the order. | PDF o una foto del teléfono. Rigsmith lee el proveedor, la unidad, las partes y la mano de obra, y llena cada línea en unos tres segundos. El original queda adjunto a la orden. |
| Botón | Forge it / Forge again ↺ | Forjarla / Otra vez ↺ |
| Hint drag | Or drag the invoice into the fire. | O arrastra la factura al fuego. |
| Caption cota | invoice → work order · real-time playback | factura → orden · en tiempo real |
| Hallmark | FORGED · 3.1 S | FORJADA · 3.1 S |
| Chips | Vendor matched · Unit 402 detected · 6 lines read | Proveedor reconocido · Unidad 402 detectada · 6 líneas leídas |
| Nota | Sample invoice from a fictional shop. In production a scan takes about 3 seconds. | Factura de muestra de un taller ficticio. En producción, un escaneo tarda unos 3 segundos. |
| Selector (si flag) | Shop invoice · Factura (ES) | Factura en inglés · Factura (ES) |

**Datos.** Factura EN (UI de documento, siempre en inglés): *Brazos Diesel Works · Invoice #48213 · Unit 402*: Brake chamber T30 (x2) **368.00** · Slack adjuster **96.40** · Shop labor 6.5 hr **617.50** · DEF filter **38.20** · Coolant hose **61.90** · Shop supplies **102.50** · Total **$1,284.50**. WO (UI de producto, EN mientras el flag esté apagado): *Work order · WO-1201* · Vendor *Brazos Diesel Works* · Unit *402* · Parts (4) *$564.50* · Labor · 6.5 hr *$617.50* · Shop supplies *$102.50* · Total *$1,284.50* · pill `ready`.
Factura ES (solo con `FLAGS.esInvoiceSample`): *Taller Hermanos Ruiz · Factura #2291 · Unidad T-118*: Zapatas de freno **214.00** · Tambor de freno **189.90** · Luces de gálibo (x4) **46.80** · Mano de obra 3.0 h **285.00** · Insumos **38.50** · Total **$774.20** → WO-1202 (Parts (3) $450.70 · Labor · 3.0 hr $285.00 · Shop supplies $38.50).
**Coreografía (3.1 s reales, desde que arranca):**
| ms | Evento |
|---|---|
| 0 | `aria-busy=true`; cronómetro arranca (rAF, escribe textContent por ref); haz de Sweep entra arriba de la factura |
| 0–1500 | el haz baja línea por línea (250 ms c/u); por línea: bead 4 px `brand-bright` de la factura al firebox (200 ms) y flamazo del núcleo |
| 450 | Strike *Vendor* (+ `strike()` de calor en la card) |
| 700 | Strike *Unit 402* |
| 900 → 1350 | *Parts* rueda con `Odometer` 368.00 → 464.40 → 502.60 → 564.50 (a 900/1050/1200/1350) |
| 1500 | Strike *Labor* |
| 1800 | Strike *Shop supplies* |
| 2000 | Strike *Total $1,284.50* + **8 chispas** desde el total; chips a 2050/2150/2250 |
| 2000–2900 | la card se enfría (Cool) |
| 3100 | `Hallmark` FORGED · 3.1 S (Stamp), pill READY, cronómetro se detiene en 3.1 s, `aria-busy=false`, anuncio |
**Autoplay:** una vez, 400 ms después de que el stage esté ≥50 % visible (si el visitante no interactuó). **Drag (puntero fino):** pointer events con `setPointerCapture`; la factura sigue al puntero (transform); si al soltar se solapa con el firebox → forja; si no → vuelve con spring (`animate`, 300 ms). `touch-action: none` solo en la factura y solo con puntero fino.
**A11y:** stage `role="group"` con `aria-labelledby` (H2); la factura es `<figure aria-label="Sample invoice: Brazos Diesel Works #48213, 6 lines, total $1,284.50">`; la WO usa `<dl>`; anuncio final EN *"Work order WO-1201 filled from the invoice in 3.1 seconds: 6 lines, total $1,284.50."* / ES *"La orden WO-1201 se llenó desde la factura en 3.1 segundos: 6 líneas, total $1,284.50."*
**Reducido:** estado final (WO llena, READY, sello visible, cronómetro "3.1 s" estático con caption "typical scan time" / "tiempo típico de escaneo"); "Forge again" re-renderiza el estado final sin animación.

### 9.4 Producto: "One dashboard. The whole shop loop." (WP3, `ProductTabs.tsx` + `mocks.tsx`)
**Layout:** cabecera izquierda (eyebrow + H2) y, debajo, la fila de tabs. Tablist **único** (ARIA tabs, roving tabindex, ←→ Home End) con dos grupos visuales: núcleo (5 tabs grandes, track `surface-2`, activo = placa blanca + tick brand) y, a la derecha o debajo, "Also in the box:" + 3 tabs chicos mono (soporte). Frame del navegador claro a ancho completo, `min-h-[380px]` reservado; caption debajo (`text-[15px] text-muted`) + link "See all features →".
**Mobile:** tabs en `.rs-scroll-x` con snap; mocks reflow (ocultar columnas secundarias <520 px vía container queries o clases responsive).
Los labels de tab son navegación del sitio (se traducen); el contenido del frame es UI de producto (inglés).

| Tab EN / ES | Caption EN | Caption ES | path |
|---|---|---|---|
| Work orders / Órdenes de trabajo | Multi-unit orders with parts, labor and a printable invoice that matches the shop's. | Órdenes multi-unidad con partes, mano de obra y una factura imprimible igual a la del taller. | work-orders |
| Parts & PO / Partes y OC | On-hand counts, reorder points and purchase orders in the same loop as the work. | Existencias, puntos de reorden y órdenes de compra en el mismo ciclo que el trabajo. | parts |
| PM / DOT | Preventive maintenance on real synced mileage, with alerts before a service is due. | Mantenimiento preventivo con el millaje real sincronizado y alertas antes de que venza. | pm |
| Unit profile / Perfil de unidad | Defects by zone, PM, DVIRs and work orders for every unit, in one honest record. | Defectos por zona, PM, DVIR y órdenes de cada unidad, en un solo registro honesto. | units/402 |
| Cold chain / Cadena de frío | Setpoint against return air for every reefer, from the OEM telematics it already has. | Setpoint contra aire de retorno de cada reefer, desde la telemática OEM que ya trae. | cold-chain |
| DVIR *(soporte)* | Inspections land from the ELD; one click turns a defect into a work order. | Las inspecciones llegan del ELD; un clic convierte un defecto en orden de trabajo. | dvir |
| Live map / Mapa en vivo *(soporte)* | Every unit on one map: location, duty status and fuel. | Cada unidad en un mapa: ubicación, estatus de servicio y combustible. | map |
| Driver notices / Avisos a choferes *(soporte)* | A heads-up to the driver when the shop needs the truck. Simulate is the default. | Un aviso al chofer cuando el taller necesita el camión. Simular es lo predeterminado. | notices |
Textos: eyebrow **THE PRODUCT / EL PRODUCTO**; H2 **One dashboard. The whole shop loop. / Un tablero. Todo el ciclo del taller.**; "Also in the box:" / "También incluido:"; link **See all features → / Ver todas las funciones →** (`LangLink` a `/features`). En `/es` agregar bajo el frame (una vez): *"La interfaz de la app hoy está en inglés; la versión en español viene en camino."* (`text-small text-faint`).
**Mocks (re-tono claro + datos ficticios; UI EN):**
- `BrowserFrame`: `rounded-stage border border-line-strong bg-surface shadow-stage`; barra `bg-surface-2 border-b border-line` con 3 puntos `bg-line-strong` y píldora URL blanca `font-mono text-label text-faint` "app.rigsmith.com/{path}".
- `MockHeader`: título `font-display text-[14px] font-semibold text-ink`, derecha `font-mono text-[10.5px] text-muted`, `border-b border-line`.
- `WorkOrdersMock`: WO-1201 · 402 · Brazos Diesel Works · $1,284.50 · OPEN; WO-2041 · CI2244 · Northline Reefer Service · $612.40 · IN PROGRESS + pill `reefer`; WO-1196 · 508 +2 · In-house shop · $1,976.25 · READY; WO-1195 · 219 · Mesa Truck & Trailer · $312.40 · READY. Pie: "Month to date · $4,185.55" + botón "Scan invoice" en `btnInk` chico (reserva el rojo).
- `PartsMock`: igual que hoy, tokens claros; LOW = pill `low`; pie "Low stock feeds QuickBuy. One click from shortage to purchase order."
- `PmMock`: 402 Oil & filter **overdue by 320 mi** (el único dato caliente, `danger-ink`) · 508 Chassis lube 1,240 mi left · T-231 Annual DOT inspection **due in 41 days** (es por fecha, no millas) · 117 Coolant flush 11,900 mi left. Pie: "Meters come from telematics. Nobody types an odometer again."
- `ColdChainMock`: cabecera "OEM telematics · refreshed every minute"; RF4187 −10.0 / −9.4 OK · **CI2244 34.0 / 48.6 ALARM** (dato caliente) · RF4192 36.0 / 36.8 OK; sparklines con `var(--color-gauge-*)`; pie "A reefer fault opens its own work order."
- `DvirMock`: 06:42 402 Brakes — air leak at chamber UNSAFE · 06:51 T-118 Marker lamp out RESOLVED · 07:03 219 No defects reported SAFE · 07:10 508 Tire tread low — RF outer OPEN; pie "Defects land from your ELD as drivers submit. One click turns one into a work order."
- `LiveMapMock`: grilla de puntos `line`, rutas `line-heavy`, puntos `gauge-ok`/`control`/`brand-bright`; pulso SMIL `repeatCount="3"`; etiqueta "402 · 61 mph · I-35 N"; cabecera "128 moving · 42 idle · 7 in shop".
- `ReportsMock`: igual, colores a tokens.
- `NoticesMock` *(nuevo)*: 3 avisos ("To driver of 402 · Bring the unit to Bay 3 after your run · SIMULATED"), toggle visible "Live send" apagado con etiqueta roja (`text-brand-deep`) "off by default"; pie "Simulate is the default. Real sends are labeled and start off."
- `UnitProfileMock` *(nuevo)*: unidad 402 "2021 sleeper tractor · 305,800 mi"; `UnitDiagram` (vista lateral del tractor, puerto de TruckDiagram con tokens claros `--truck-*` de la app: ok `#c4cedb`/`#8fa0b3`, defecto `#e6594c`/`#b1241a`, chasis `#b8c2d0` → declararlos como CSS vars locales del componente); zona `brakes` con defecto: "Brakes · air leak at chamber · DVIR 06:42 · WO-1201 open"; resto OK. Lista: Open defects (1) · Next PM: PM-A in 1,600 mi · Last DVIR: pre-trip 06:42 · Open work orders (1). Zonas enfocables (§11.3).
- Regla: **un solo dato caliente por mock**; sin nombres reales; colores solo por tokens.

### 9.5 Integraciones: "Runs on the ELD you already pay for." (WP4, `PlatformDiagram.tsx`)
**Layout:** banda blanca. Cabecera (máx 720 px). Desktop: SVG `viewBox 0 0 1160 560` (`role="img"` + `aria-label` completo). Chips de entrada a la izquierda (`x=30`, 222×60, `rx=12`, relleno `var(--color-surface)`, borde `var(--color-line-strong)`, título 13.5 px `var(--color-ink)`, sub mono 10 px `var(--color-faint)`); hub central (200×160, `rx=18`, blanco, borde 1.5 `var(--color-control)`, marca clara + "Rigsmith" + "ONE RECORD PER UNIT"); salidas a la derecha. Paths 1.25 px `var(--color-line-heavy)` dibujados con `pathLength` al entrar. Beads ink r=3, **3 ciclos** (SMIL `repeatCount="3"`), salvo el **único cable rojo**: entrada *OEM reefer telematics* → hub → salida *Work orders open themselves* (path y bead `var(--color-brand)`).
Geometría: `IN_Y = [100, 220, 340, 460]`, `IN_T = [250, 270, 290, 310]`, `OUT_Y = [100, 220, 340, 460]`, `OUT_S = [250, 270, 290, 310]` (mismas funciones `inPath/outPath`). Hover/foco en una entrada (los chips son `<g role="button" tabIndex={0}>` con `aria-describedby` a un texto oculto): sus paths pasan a ink 1.5 px, se reinician sus beads y las salidas que alimenta reciben contorno ink 1 px. Mapa: ELD → Defect→WO, PM, Cost · Reefer → Work orders open themselves · Invoices → Cost · Parts room → Cost.
**Mobile:** chips apilados (existente) con flechas `control`; el chip de reefer y su salida con borde `brand`.
| Elemento | EN | ES |
|---|---|---|
| Eyebrow | INTEGRATIONS | INTEGRACIONES |
| H2 | Runs on the ELD you already pay for. | Corre sobre el ELD que ya pagas. |
| Sub | No new hardware, no rip-and-replace. Adapters read the telematics you already have into one record per unit, and the shop works from that record. | Sin hardware nuevo y sin cambiarlo todo. Los adaptadores leen la telemática que ya tienes en un solo registro por unidad, y el taller trabaja sobre ese registro. |
| In 1 | Your ELD / telematics — odometer · DVIR · engine faults | Tu ELD / telemática — odómetro · DVIR · fallas de motor |
| In 2 | OEM reefer telematics — temps · alarms · fault codes | Telemática OEM del reefer — temperaturas · alarmas · códigos de falla |
| In 3 | Shop invoices — PDF or photo · AI-scanned | Facturas del taller — PDF o foto · escaneo con IA |
| In 4 | Your parts room — bins · on hand · reorder points | Tu cuarto de partes — ubicaciones · existencias · reorden |
| Hub | Rigsmith · ONE RECORD PER UNIT | Rigsmith · UN REGISTRO POR UNIDAD |
| Out 1 (rojo) | Work orders open themselves — from reefer faults | Órdenes que se abren solas — desde fallas del reefer |
| Out 2 | Defect → work order in one click — DVIR defects, prefilled | Defecto → orden en un clic — defectos del DVIR, prellenados |
| Out 3 | PM on real mileage — no manual meter entry | PM con millaje real — sin capturar odómetros |
| Out 4 | Cost per unit, ready for your books — reports · CSV export | Costo por unidad, listo para tu contabilidad — reportes · CSV |
| Nota | Running an ELD we haven't met yet? The adapter framework was built for exactly that. | ¿Tu ELD no está en la lista? El framework de adaptadores se hizo justo para eso. |
| Link | Explore integrations → (`/features#integrations`) | Ver integraciones → |
Reducido: diagrama estático dibujado, sin beads.

### 9.6 Bilingüe: "English in the office. Spanish on the shop floor." (WP4, `Bilingual.tsx`)
**Layout:** bg, `py-16 md:py-20`, split 6/6. Izquierda: eyebrow, H2, sub y 3 hechos en lista numerada mono (01/02/03, no cards). Derecha: `Segmented` md "English | Español" (local, no cambia el idioma del sitio) sobre una **card de WO de vista previa** (`ForgeCard` fría) con tag "Preview / Vista previa". Debajo, link para cambiar todo el sitio. Mobile: apilado (switch arriba de la card).
**Interacción:** el switch cambia labels y estados de la card **campo por campo** (roll vertical 260 ms, stagger 30 ms; reducido: instantáneo). La nota del técnico **no cambia** (`lang="es"`). El contenedor de la card lleva `lang` según la opción elegida.
| Elemento | EN | ES |
|---|---|---|
| Eyebrow | BILINGUAL | BILINGÜE |
| H2 | English in the office. Spanish on the shop floor. | Inglés en la oficina. Español en el taller. |
| Sub | Rigsmith is built for bilingual shops. This site is in English and Spanish today, and the full Spanish app — work orders, statuses and printouts — is on the way. Here's a preview. | Rigsmith está hecho para talleres bilingües. Este sitio ya está en inglés y español, y la app completa en español —órdenes, estados e impresiones— viene en camino. Aquí una vista previa. |
| 01 | Every page of this site, in English or Spanish. Switch any time in the top bar. | Cada página de este sitio, en inglés o en español. Cámbialo cuando quieras arriba. |
| 02 | Tech notes stay exactly as the tech wrote them. | Las notas del técnico se quedan tal como las escribió. |
| 03 | Spanish work orders and printouts arrive with the bilingual app. | Las órdenes y las impresiones en español llegan con la app bilingüe. |
| 04 (solo si `FLAGS.spanishSupport`) | Onboarding and support in Spanish. | Onboarding y soporte en español. |
| Link | Ver todo el sitio en español → (a `/es`, `lang="es"`) | See the whole site in English → (a `/`, `lang="en"`) |
Card (EN | ES): *Work order / Orden de trabajo* · *WO-1201* · Unit/Unidad *402* · Complaint/Falla reportada *Air leak at brake chamber, driver side. / Fuga de aire en la cámara de freno, lado del chofer.* · Status/Estado pill *IN PROGRESS / EN PROCESO* · Parts/Partes *Brake chamber T30 ×2 / Cámara de freno T30 ×2* · Labor/Mano de obra *Shop labor 6.5 h / Mano de obra 6.5 h* · Tech note/Nota del técnico (siempre así): *"Se cambiaron las dos cámaras de freno y se ajustó la matraca. Sin fugas."* + caption EN *(as written by the tech)* / ES *(tal como la escribió el técnico)*.

### 9.7 Comparación: "Same fault. Two shops." (WP4, `Compare.tsx`)
**Layout:** dos columnas (`md:grid-cols-2 gap-4`), Rigsmith primero en mobile. Izquierda "With a legacy suite": `bg-surface-2 rounded-card border border-line`, pasos numerados mono, texto `muted`, glifo ✕ en `control`. Derecha "With Rigsmith": `bg-surface rounded-card border-[1.5px] border-ink`, pasos en ink, check ink. Última fila de cada columna: línea de precio mono. Debajo: `See pricing →` (`link`). Estático; reveal único. Sin rojo.
| | EN | ES |
|---|---|---|
| Eyebrow | WHY FLEETS SWITCH | POR QUÉ SE CAMBIAN LAS FLOTAS |
| H2 | Same fault. Two shops. | La misma falla. Dos talleres. |
| Sub | What happens after a reefer alarm at 2 a.m., with a legacy suite and with Rigsmith. | Lo que pasa después de una alarma de reefer a las 2 a.m., con un sistema legacy y con Rigsmith. |
| Col. izq. | With a legacy suite | Con un sistema legacy |
| L1 | The alarm shows up in a separate reefer portal — if someone's awake to see it. | La alarma aparece en otro portal de reefers, si alguien está despierto para verla. |
| L2 | Someone calls the driver, then the shop. | Alguien llama al chofer y luego al taller. |
| L3 | A work order gets typed by hand. | Alguien escribe la orden de trabajo a mano. |
| L4 | The shop's invoice gets typed again, line by line. | La factura del taller se vuelve a capturar, línea por línea. |
| L5 | The cost gets keyed a third time for the books. | El costo se captura por tercera vez para contabilidad. |
| Precio izq. | $550+/mo · user limits · typically annual contracts | $550+/mes · límite de usuarios · contratos normalmente anuales |
| Col. der. | With Rigsmith | Con Rigsmith |
| R1 | The fault opens the work order — unit, fault and temps attached. | La falla abre la orden de trabajo, con la unidad, la falla y las temperaturas. |
| R2 | The shop's invoice fills it in about 3 seconds. | La factura del taller la llena en unos 3 segundos. |
| R3 | Close it. The cost lands on the unit, ready for your books. | Ciérrala. El costo queda en la unidad, listo para tu contabilidad. |
| Precio der. | $3 per asset/mo · unlimited users · monthly | $3 por unidad al mes · usuarios ilimitados · mensual |
| Pie | Your data exports to CSV any day you want it. | Tus datos se exportan a CSV el día que quieras. |
| Link | See pricing → | Ver precios → |

### 9.8 Precio: "Priced per unit. Not per person." (WP4, `PriceBand.tsx`)
**Layout:** banda blanca, split 5/7 (mobile: póster y textos arriba, calculadora debajo a ancho completo, CTA `fullWidth`). Izquierda: póster `$3` (`font-display font-bold tnum text-[clamp(4.5rem,3rem+5vw,7.5rem)] leading-none tracking-[-0.04em] text-ink`) + "per asset / month" mono + H2 + sub. Derecha: placa (`plate p-6`) con calculadora: label, `input type=range` (`.rs-range`, min 10, max 500, step 5, default **100**, `--fill` inline, `aria-valuetext` "100 units, $300 a month"), total con `Odometer` (`fast` mientras se arrastra), líneas de mercado y ahorro, notas condicionales, `StartFree` + link a `/pricing`.
| | EN | ES |
|---|---|---|
| Eyebrow | PRICING | PRECIOS |
| H2 | Priced per unit. Not per person. | Se cobra por unidad. No por persona. |
| Sub | $3 per asset a month on Fleet — trucks, trailers and chassis. The shop, the cold chain and AI scanning, unlimited users, billed monthly. First 30 days free, no card. | $3 por unidad al mes con Fleet: tractores, tráilers y chasis. El taller, la cadena de frío y el escaneo con IA, usuarios ilimitados, cobro mensual. Los primeros 30 días son gratis, sin tarjeta. |
| Label | Units in your fleet | Unidades en tu flota |
| Total | {fmtUSD(fleetPrice)}/mo | {fmtUSD(fleetPrice)}/mes |
| Mercado | Market average at {n} units: {fmtUSD(marketPrice)}/mo | Promedio del mercado con {n} unidades: {fmtUSD(marketPrice)}/mes |
| Nota mercado | Per-asset tools at $4–$6, typically billed annually ({MARKET_AS_OF.en}). | Herramientas por unidad de $4 a $6, normalmente con cobro anual ({MARKET_AS_OF.es}). |
| Ahorro (`ok-ink`) | You keep {fmtUSD(savings)}/mo | Te ahorras {fmtUSD(savings)}/mes |
| < 17 unidades | Under 17 units the $49 minimum applies. | Con menos de 17 unidades aplica el mínimo de $49. |
| ≥ 300 | 300+ units? Volume pricing — talk to us. (link solo si `contactHref()`) | ¿300+ unidades? Precio por volumen: hablemos. |
| Link | See all three plans → | Ver los tres planes → |

### 9.9 CTA final: "Your fleet, forged right." (WP4, `FinalCta.tsx`)
**Layout:** placa `rounded-plate border border-line-strong bg-surface` centrada, `py-20 md:py-24 px-6`. Arriba, una línea vertical de 2 px × 96 px `bg-brand` (origen arriba) que "baja" y aterriza en la llave; la marca `RigsmithMark` 112 px (tone ink) como `<button aria-label="Ratchet the wrench">`; H2 (`clamp(2.25rem,1.6rem+2.4vw,3.5rem)`) con *"forged right."* en `text-brand` (display sobre blanco, 4.84); sub `lead`; CTAs centrados; link terciario. Una costura de 1 px `line-strong` en el borde inferior de la placa con un segmento central de 160 px que brilla (`heat`→`brand`) solo mientras la llave trabaja.
**Mobile:** `py-14 px-5`, marca 88 px, CTAs apilados a ancho completo, link terciario debajo.
**Interacción:** al 50 % en vista (una vez): la línea crece (scaleY 0→1, 600 ms `ease-reveal`) → la llave ratchetea **3 ciclos** (`auto`) → en cada snap-back (26 % y 66 % de cada ciclo de 1.6 s: t = 416, 1056, 2016, 2656, 3616, 4256 ms) un burst de **6 chispas** desde el anillo hex (`MARK_HEX_RING`) y la costura brilla y se enfría. Click/Enter en la marca: 1 ciclo + 6 chispas (cambia `playKey`). Reducido: todo estático (línea dibujada, sin chispas).
| | EN | ES |
|---|---|---|
| H2 | Your fleet, **forged right.** | Tu flota, **forjada como se debe.** |
| Sub | Thirty days free. No card, no contract — then $3 per asset a month. Connect the ELD you already have, scan your first invoice the same day, and let your reefers open their own work orders. | Treinta días gratis. Sin tarjeta y sin contrato; después, $3 por unidad al mes. Conecta el ELD que ya tienes, escanea tu primera factura el mismo día y deja que tus reefers abran sus propias órdenes. |
| CTAs | Start free, 30 days → · See pricing | Empieza gratis, 30 días → · Ver precios |
| Terciario (solo si `contactHref()`) | Talk to us — English or Spanish | Hablemos — en inglés o en español |
| aria marca | Ratchet the wrench | Girar la llave |

---

## 10. Centerpiece: El Puente (WP1)

### 10.1 Qué es
Un instrumento claro, del ancho del shell, que **es** el moat: **COLD CHAIN** (gráfico del aire de retorno del reefer CI2244) → **BRIDGE** (la regla real "Reefer fault → work order", severidad mínima, dedup) → **SHOP** (tablero con la WO que se forja sola y su ciclo de vida). Al entrar en vista corre una vez (~4.3 s): el retorno sube, cruza la alarma a las **2:14 a.m.**, salta la chispa, el bead recorre el conduit (un ciclo de alertas), **WO-2041 se forja** y se sella. Después el visitante manda: arrastra el aire de retorno, "rompe" el reefer de tres maneras, cambia la severidad mínima o apaga la regla, y agenda → empieza → completa la WO (temple). Todo replica `reefer_wo.py` / `alerts.py` (§3). Escenario: **pre-enfriado** de un tráiler vacío para una carga de producto de las 6:00 a.m. (excursión creíble, sin carga perdida).

### 10.2 Archivos (`website/src/experience/bridge/`, más `home/Hero.tsx`)
| Archivo | Contenido |
|---|---|
| `model.ts` | Tipos, constantes, línea base y escenarios (puro, sin DOM/React). Imports internos con extensión `.ts`. |
| `reducer.ts` | `bridgeReducer` + `initialState(mode)` (puro). |
| `reducer.test.ts` | `node:test` (corre con `npm run test`; tsc lo excluye). |
| `copy.ts` | Strings EN/ES del instrumento (`Bilingual`), incluidos los de UI de producto listos para `FLAGS.productUiEs`. |
| `useBridge.ts` | `useReducer` + drivers (autoplay, escenarios, devolución a banda), `MotionValue` del retorno, buffer de muestras, anuncios. |
| `HeatChart.tsx` | SVG del gráfico, handle, input range oculto, tabla alternativa. |
| `BridgeRule.tsx` | Tarjeta de regla, dedup, log, cota "≤ 60 s". |
| `ShopBoard.tsx` | Stepper, slot/ForgeCard de la WO, acciones, "Also open", cierre del ciclo. |
| `Instrument.tsx` | Layout (cabecera + 3 columnas), conduit + bead, región aria-live. Exporta `Instrument`. |
`Hero.tsx` usa `useBridge()` una sola vez y pasa estado al H1 (LED) y al `Instrument`.

### 10.3 Modelo y constantes
```ts
export const SETPOINT = 34.0            // °F (pre-enfriado para producto)
export const ALARM_DEV = 8              // alarma derivada temp_deviation (default de los adapters OEM)
export const CLEAR_DEV = 7              // histéresis: se despeja ≤ setpoint+7 (41.0 °F)
export const WARM_DEV = 4               // "calentándose" > setpoint+4 (38.0 °F)
export const RANGE = [30, 56] as const  // dominio del control
export const Y_DOMAIN = [26, 58] as const
export const SAMPLE_SEC = 120           // una muestra cada 2 min sim
export const WINDOW_SEC = 6 * 3600      // 6 h (2 h en mobile)
export const T0 = 7500                  // 02:05:00 en segundos sim
export type Sev = 1 | 2 | 3
export type AlarmKind = 'temp_deviation' | 'door_open' | 'fuel_low'
export const ALARM_SEV: Record<AlarmKind, Sev> = { temp_deviation: 3, door_open: 2, fuel_low: 1 }
export const OPERATOR_ACTION: Record<AlarmKind, string> = {
  temp_deviation: 'Check reefer unit immediately', door_open: 'Close door', fuel_low: 'OK to run' }   // UI de producto
export type WoStatus = 'open' | 'assigned' | 'in_progress' | 'completed'
export type ScenarioId = 'compressor' | 'door' | 'fuel'
// Línea base determinista (como core/reefer.py: ciclo de frío): 
export const baseline = (t: number) => SETPOINT + 0.4 + 1.2 * Math.sin((t / 900) * Math.PI)
export const supplyOf = (ret: number, t: number) => ret - (1.5 + 0.9 * Math.abs(Math.sin((t / 900) * Math.PI)))
```

### 10.4 Estado y acciones
```ts
export interface Alarm { kind: AlarmKind; severity: Sev; raisedAt: number; active: boolean }
export interface WorkOrder {
  id: string; kind: AlarmKind; severity: Sev; priority: 'high' | 'normal'; status: WoStatus
  openedAt: number; snapshot: { setpoint: number; ret: number; mode: 'Continuous' }
  assignedTo?: 'L. Cordero'; bay?: 'Bay 3'; scheduledFor?: number; startedAt?: number; completedAt?: number }
export type LogKind = 'alarm' | 'match' | 'below' | 'rule-off' | 'duplicate' | 'cleared' | 'assigned' | 'started' | 'completed'
export interface LogEntry { id: number; at: number; kind: LogKind; alarm?: AlarmKind; sev?: Sev; min?: Sev; wo?: string }
export type Toast = { kind: 'duplicate' | 'cleared-open' | 'below' | 'rule-off'; wo?: string; sev?: Sev; min?: Sev; at?: number } | null
export interface BridgeState {
  clock: number; ret: number; door: 'closed' | 'open'; fuel: number
  ruleOn: boolean; minSev: Sev
  alarms: Alarm[]; pending: AlarmKind[]
  wos: WorkOrder[]; activeWo: string | null; nextWoNum: number
  log: LogEntry[]; toast: Toast
  phase: 'idle' | 'autoplay' | 'scenario' | 'free'
  loopClosedAt: number | null      // epoch ms real del primer completado (para "Loop closed in m:ss")
  sessionStart: number | null      // epoch ms real del fin del autoplay o primer input
}
export type BridgeAction =
  | { type: 'SET_RETURN'; value: number }
  | { type: 'ADVANCE_CLOCK'; seconds: number }
  | { type: 'RAISE'; kind: 'door_open' | 'fuel_low' }
  | { type: 'ALERT_CYCLE' }
  | { type: 'SET_DOOR'; door: 'open' | 'closed' }
  | { type: 'SET_FUEL'; value: number }
  | { type: 'SET_RULE'; on: boolean }
  | { type: 'SET_MIN_SEV'; value: Sev }
  | { type: 'ADVANCE_WO'; id: string; now: number }
  | { type: 'SELECT_WO'; id: string }
  | { type: 'DISMISS_TOAST' }
  | { type: 'PHASE'; phase: BridgeState['phase']; now?: number }
  | { type: 'RESET'; mode: 'initial' | 'final' }
```
**Reglas del reducer (puras):**
- `SET_RETURN`: `ret = clamp(value, 30, 56)`. Si `ret ≥ SETPOINT+ALARM_DEV` y no hay alarma `temp_deviation` activa → crea alarma activa sev 3 en `clock`, la agrega a `pending`, log `alarm`. Si `ret ≤ SETPOINT+CLEAR_DEV` y la alarma de temperatura está activa → `active=false`, log `cleared`; si existe WO de temperatura en estado ≠ `completed` → `toast {kind:'cleared-open', wo, at: clock}`.
- `RAISE` (puerta/combustible): si no está activa → alarma activa con su sev, a `pending`, log `alarm`.
- `ALERT_CYCLE`: `clock += 45`. Para cada `pending`: si `!ruleOn` → log `rule-off` + toast `rule-off`; si `sev < minSev` → log `below` + toast `below {sev,min}`; si existe WO del mismo `kind` con status ∈ {open, assigned, in_progress, completed} → log `duplicate` + toast `duplicate {wo}`; si no → crea `WO-${nextWoNum}` (priority `high` si sev ≥ 3, si no `normal`; snapshot `{setpoint, ret, mode:'Continuous'}`), `activeWo` = esa, `nextWoNum++`, log `match`. Vacía `pending`.
- `ADVANCE_WO`: open→assigned (`assignedTo:'L. Cordero'`, `bay:'Bay 3'`, `scheduledFor: 12600` = 3:30 a.m., `clock += 360`, log `assigned`) → in_progress (`clock = max(clock, 12600)`, log `started`) → completed (`clock = max(clock, 17520)` = 4:52 a.m., log `completed`, `loopClosedAt ??= now`). El reducer **no** mueve el retorno: el driver lo hace (y eso despeja la alarma vía `SET_RETURN`).
- `SET_DOOR`/`SET_FUEL`: actualizan; cerrar puerta o cargar combustible ≥ 20 % desactivan su alarma.
- `log` máx 6 (más nuevo primero). `RESET('initial')`: clock 7500, ret 34.4, door closed, fuel 62, ruleOn **true**, minSev 2, vacío, `nextWoNum` 2041, phase idle. `RESET('final')` (cuadro de efectos reducidos): clock 8092 (2:14:52 a.m.), ret 48.6, alarma temp activa raisedAt 8047 (2:14:07), WO-2041 `open` high con snapshot {34.0, 48.6, Continuous}, log [match, alarm], `activeWo` WO-2041, phase free.
- Derivados (selectores): `ledOn` = alarma temp activa; `state` del retorno: `in-range` (≤ +4) / `warming` (+4…+8) / `alarm` (≥ +8 o alarma activa).
**Tests mínimos (`reducer.test.ts`):** cruce → alarma + pending; `ALERT_CYCLE` → WO-2041 high; segundo cruce con WO abierta → duplicate; con WO completed → duplicate; histéresis (41.5 no despeja, 41.0 sí) y toast `cleared-open`; puerta sev 2 con min 2 → WO normal; con min 3 → below; combustible sev 1 con min 2 → below; regla apagada → rule-off; `ADVANCE_WO` completo; `RESET('final')` igual al cuadro especificado.

### 10.5 Guion del autoplay (ms reales desde el arranque)
| ms | Reloj sim | Acción |
|---|---|---|
| 0 | 02:05:00 | `PHASE autoplay`; retorno 34.4, línea ink; LED de cabecera (steel) 3 pulsos |
| 0–1700 | → 02:13:30 | el reloj avanza lineal; retorno 34.4 → 41.4 (ease-in); por encima de 38.0 la línea se pone `heat-warm` |
| ~1800 | 02:14:07 | cruza 42.0 → `SET_RETURN` dispara la alarma → **Trip**: chip ink "TEMP DEVIATION · SEV 3 · 2:14 A.M." sellado en el cruce, **16 chispas** en el handle, área roja visible, LED del H1 enciende, log |
| 1900–2500 | — | **Bead** por el conduit (600 ms); a 2200 la tarjeta de regla destella "MATCH · 3 ≥ 2" (anillo ink 220 ms) |
| 2500 | 02:14:52 | `ALERT_CYCLE` → WO-2041; `strike()` del ForgeCard; campos con Strike cada 80 ms (id+badge, prioridad, unidad, falla, snapshot, acción, abierta) |
| 2500–3400 | — | Cool de la card |
| 3100 | — | `Hallmark` "OPENED ITSELF · ≤ 60 S" (Stamp); stepper en Open |
| 1900–4300 | → 02:18 | el retorno sigue 42.6 → 48.6 (ease-out) y se queda ahí (dato fuera de rango: la línea sigue roja) |
| 4300 | — | `PHASE free`; aparece el hint "Your turn — schedule it →" junto al botón de acción (fade 220 ms; se queda hasta que lo usen) |
Anuncio (coalescido, ~2600 ms): EN *"Reefer CI2244: temperature deviation alarm, severity 3. Work order WO-2041 opened automatically, priority high."* / ES *"Reefer CI2244: alarma por desvío de temperatura, severidad 3. Se abrió sola la orden WO-2041, prioridad alta."*
Cualquier input del visitante durante el autoplay: cancela timers, aplica `RESET('final')` y luego procesa el input.

### 10.6 Juego libre (interacciones)
1. **Aire de retorno** (handle en "ahora"): círculo SVG 14 px (relleno blanco, borde 2 px ink; en alarma borde `brand`) con área de toque 44×44 transparente (`touch-action: none` **solo** ahí) + línea vertical "now". Arrastre vertical con pointer events → `SET_RETURN` (escribe el MotionValue y el reducer; throttle por rAF). **Input range nativo** `sr-only` (min 30, max 56, step 0.5, `aria-label` "Return air" / "Aire de retorno", `aria-valuetext` EN *"Return air 41.5°F, 7.5° over setpoint, alarm at 42.0°F"* / ES *"Aire de retorno 41.5°F, 7.5° sobre el setpoint, alarma en 42.0°F"*); ↑/→ +0.5, ↓/← −0.5 (nativos), **PageUp/PageDown ±5** (onKeyDown propio), Home/End límites. Con foco en el input, el handle dibuja anillo `brand` 2 px.
2. **Stepper** `−5°` / `+5°` (`btnGhost` 44 px; principal en mobile). aria-label EN "Lower return air 5 degrees"/"Raise return air 5 degrees", ES "Bajar el aire de retorno 5 grados"/"Subir el aire de retorno 5 grados".
3. **"Break it:" / "Rómpelo:"** tres botones (deshabilitados mientras corre otro guion, `aria-disabled`):
   - **Compressor fails / Falla el compresor:** 2400 ms; reloj +12 min; retorno → máx(actual, 48.6) con ease-in-out (cruza la alarma si no estaba).
   - **Door left open / Puerta abierta:** `SET_DOOR open` + `RAISE door_open` (sev 2) al inicio; retorno +6 °F (tope 40.0) en 1500 ms; al final (sim +6 min) `SET_DOOR closed` y el retorno vuelve a la base en 1500 ms. Con min 2 → WO normal "Door open while cooling"; con min 3 → "LOGGED · 2 < 3".
   - **Fuel runs low / Poco combustible:** 900 ms; combustible 62 → 19 %; `RAISE fuel_low` (sev 1) → "LOGGED · 1 < 2" con el default.
   Cada `RAISE`/cruce dispara su `ALERT_CYCLE` después del bead (600 ms).
4. **Regla** (columna BRIDGE): switch On/Off (`role="switch"`, `aria-checked`) y "Severity ≥" con `Segmented` sm de 3 opciones compactas que muestran solo `1` `2` `3` (nombre accesible completo con texto `sr-only`: "1 · Info", "2 · Check", "3 · Urgent" / "1 · Info", "2 · Revisar", "3 · Urgente") y debajo una línea mono con el nivel elegido ("≥ 2 · Check" / "≥ 2 · Revisar"); caption *"Ships off. You turn it on."* / *"Viene apagada. Tú la activas."* y *"Applies to the next alarm."* / *"Aplica a la próxima alarma."*.
5. **Acción de la WO activa** (un único botón cuyo label cambia; el foco no se pierde): *Schedule it / Agendarla* → *Start the job / Empezar el trabajo* → *Complete / Completar*. Al empezar aparece la nota del técnico (`lang="es"`): *"Se cambió la bobina del clutch del compresor. La unidad ya baja temperatura; se reanudó el pre-enfriado."* (en EN, debajo: *"(translated for this page: Replaced the compressor clutch coil. Unit is pulling down; pre-cool resumed.)"*). Para puerta: *"Se ajustó el sensor de la puerta trasera y se revisó el sello."* / *"(…: Adjusted the rear door sensor and checked the seal.)"*; para combustible: *"Se cargó diésel al reefer."* / *"(…: Fueled the reefer.)"*.
   **Completar = Quench:** `quench()` en la card; el driver aplica la reparación según el tipo: temperatura → devuelve el retorno a 34.4 en 2 s (`SET_RETURN` en cada paso, la alarma se despeja sola por histéresis); puerta → `SET_DOOR closed` (si seguía abierta) y retorno a la base; combustible → `SET_FUEL 96`. En **toda** WO completada: badge pasa a contorno ink "from reefer fault" y `Hallmark` → "LOOP CLOSED · 0 FIELDS RE-TYPED" (tone ink). Si se despejó la alarma de temperatura, el LED del H1 pasa a `cool`. La **primera** vez que se completa una WO aparece el **cierre**: *"Loop closed in {m:ss}. Fields typed by hand: 0."* / *"Ciclo cerrado en {m:ss}. Campos escritos a mano: 0."* + (solo si la WO era de temperatura) *"The 6:00 a.m. load goes out cold."* / *"La carga de las 6:00 a.m. sale fría."* + `StartFree variant="ink"` (en el hero ya hay un CTA rojo en pantalla) + *Run it again ↺ / Repetirlo ↺* (`RESET('initial')` + autoplay; con reducidos `RESET('final')`). `{m:ss}` = `loopClosedAt − sessionStart`.
6. **Toasts** (dentro de la columna SHOP, `role="status"`, se cierran solos a 4 s o con ✕; un solo toast a la vez). Nombres de alarma para `{alarm}` y el log: `temp_deviation` → *Temp deviation / Desvío de temperatura*; `door_open` → *Door open while cooling / Puerta abierta con frío*; `fuel_low` → *Fuel level low / Combustible bajo*. `{time}` con `fmtClock`.
   - duplicate: EN *"Same unit, same fault: {wo} is already on the board. No duplicate."* / ES *"Misma unidad, misma falla: la {wo} ya está en el tablero. No se duplica."*
   - cleared-open: EN *"Alarm cleared at {time}. {wo} stays open until your shop closes it."* / ES *"Alarma despejada a las {time}. La {wo} sigue abierta hasta que tu taller la cierre."*
   - below: EN *"{alarm} · sev {sev} is below your minimum ({min}). Logged, no work order."* / ES *"{alarm} · sev {sev} está debajo de tu mínimo ({min}). Registrada, sin orden."*
   - rule-off: EN *"Rule is off: the alarm is logged and no work order opens."* / ES *"La regla está apagada: la alarma se registra y no se abre orden."*
7. **Log** (mono 10.5, máx 4 visibles): EN `02:14:07 ALARM · temp deviation · sev 3` · `02:14:52 MATCH 3 ≥ 2 → WO-2041` · `LOGGED · 1 < 2 · no work order` · `RULE OFF · logged, no work order` · `ALREADY ON THE BOARD · WO-2041` · `ALARM CLEARED` · `ASSIGNED · L. Cordero · Bay 3` · `IN PROGRESS` · `COMPLETED`. ES: `ALARMA · desvío de temp. · sev 3` · `COINCIDE 3 ≥ 2 → WO-2041` · `REGISTRADA · 1 < 2 · sin orden` · `REGLA APAGADA · registrada, sin orden` · `YA EN EL TABLERO · WO-2041` · `ALARMA DESPEJADA` · `ASIGNADA · L. Cordero · Bahía 3` · `EN PROCESO` · `COMPLETADA`.
8. **View as table / Ver como tabla:** reemplaza el SVG (misma caja) por `<table>` con caption EN *"Reefer CI2244 · last 6 hours · demo data"* / ES *"Reefer CI2244 · últimas 6 horas · datos de demo"*; columnas Time · Return °F · Supply °F · Setpoint °F · State (12 filas cada 30 min + "now").
9. **Reset demo / Reiniciar demo** (botón quieto, al final de la columna SHOP) + nota *"Simulation — nothing is sent."* / *"Simulación: no se envía nada."*
10. **Varias WOs:** el tablero muestra la activa expandida y hasta 2 más como filas compactas ("Also open: WO-2042 · Door open while cooling · NORMAL"); click en una fila → `SELECT_WO`. Más de 3 → "+N more".

### 10.7 Layout del instrumento
- Contenedor `id="reefer-bridge"`, `stage overflow-hidden`, `aria-labelledby` a un H2 `sr-only`: EN *"Interactive demo: a reefer fault opens a work order"* / ES *"Demo interactiva: una falla de reefer abre una orden de trabajo"*.
- **Cabecera** (44 px, `border-b border-line`, px-5): izquierda `LiveDot tone="steel" pulse` + "INTERACTIVE DEMO" / "DEMO INTERACTIVA" (eyebrow) + separador + `text-ui text-ink-2` "CI2244 · Reefer trailer · Pre-cooling in Yard 2" / "CI2244 · Caja refrigerada · Pre-enfriando en el patio 2"; derecha reloj `font-mono text-[13px] tnum text-ink` + `tag` "Demo data · time compressed" / "Datos de demo · tiempo comprimido".
- **Cuerpo ≥1100 px:** `grid-cols-[minmax(0,6.6fr)_minmax(0,2.4fr)_minmax(0,4fr)] divide-x divide-line`, `min-h-[400px]` (a 1152 px: gráfico ≈ 585 px, puente ≈ 213 px, taller ≈ 354 px).
  - **COLD CHAIN** (p-4/5; ≥1100 `pt-4` como BRIDGE y SHOP, así los tres eyebrows comparten la línea — QA AD-09): eyebrow "COLD CHAIN · RETURN AIR VS SETPOINT" / "CADENA DE FRÍO · AIRE DE RETORNO VS SETPOINT" + leyenda (Return air / Aire de retorno · Supply / Suministro · Setpoint 34.0°F · Alarm +8°F / Alarma +8°F); fila de estado mono 11 "Door closed · Fuel 62% · Continuous" / "Puerta cerrada · Diésel 62% · Continuo"; SVG (`viewBox 0 0 600 210`, `aspect-[600/210]`); fila lectura: valor `font-display text-[32px] font-semibold tnum` (ink en rango, `text-heat-warm` calentándose, `text-brand` en alarma — display ≥24 px OK) + delta mono 12 ("+14.6° over setpoint" / "+14.6° sobre el setpoint") + stepper + "View as table"; fila escenarios: "Break it:" + 3 botones.
  - **BRIDGE** (p-4): eyebrow "BRIDGE" / "EL PUENTE"; tarjeta de regla (`plate p-3`): título `text-ui font-semibold` "Reefer fault → work order" / "Falla de reefer → orden de trabajo", switch, "Severity ≥" + Segmented, captions; chip `chip` "No duplicates · unit + fault" / "Sin duplicados · unidad + falla"; `DimensionLine` "≤ 60 s · one alert cycle" / "≤ 60 s · un ciclo de alertas" a la altura del conduit; log abajo.
  - **SHOP** (p-4): eyebrow "SHOP · TERMINAL 2 BOARD" / "TALLER · TABLERO TERMINAL 2"; stepper horizontal 4 puntos con labels (Open · Assigned · In progress · Completed / Abierta · Asignada · En proceso · Completada; el actual en ink con tick brand); slot `min-h-[220px]`: vacío = borde punteado `line-heavy` + *"A work order will open here."* / *"Aquí se va a abrir una orden de trabajo."*; WO = `ForgeCard`; acción + hint; filas "Also open"; toast; cierre; reset + nota.
- **WO card (UI de producto, EN mientras el flag esté apagado; `lang="en"` en `/es`):** fila 1 `WO-2041` (`font-display text-[18px] font-semibold`) + `Pill reefer` + `Pill high`; `<dl>` en `text-ui`: Unit *CI2244 · reefer trailer* · Fault *Temp deviation · sev 3* · Snapshot *set 34.0°F · return 48.6°F · mode Continuous* · Operator action *Check reefer unit immediately* · Opened *2:14:52 a.m. · by Rigsmith*; pie mono `text-label text-faint` *"Opened by Rigsmith · typed by nobody"*; `Hallmark` abajo a la derecha. Strings ES listos para el flag: Unidad / Falla / Lecturas / Acción del operador / Abierta / "Desvío de temperatura · sev 3" / "Revisar la unidad de inmediato" / "por Rigsmith" / "La abrió Rigsmith · nadie tecleó nada" / "POR FALLA DE REEFER" / "ALTA".
- **Conduit (solo ≥1100):** línea horizontal 1 px `bg-line-heavy` a la altura `y(42.0)` del gráfico (calculada del tamaño renderizado del SVG con `ResizeObserver` sobre la raíz del instrumento), desde el borde derecho del gráfico hasta el borde izquierdo del slot de WO, por detrás de las tarjetas. Bead: un punto de 6 px con `translateX` (600 ms). Posiciones x desde `offsetLeft` de las columnas (recalculadas por el mismo RO).
- **Tablet 768–1099:** gráfico a ancho completo (fila 1); fila 2: BRIDGE (1/3) | SHOP (2/3). Sin conduit ni bead (la tarjeta de regla destella igual). Breakpoint propio con la variante arbitraria `min-[1100px]:` de Tailwind (no existe por defecto).
- **Mobile <768:** una columna: cabecera (2 líneas), gráfico `viewBox 0 0 360 200` con ventana de **2 h**, lectura + stepper, escenarios en `.rs-scroll-x`, BRIDGE como franja (título + switch en una línea, Segmented md 44 px, captions), SHOP (stepper de 4 puntos compacto, WO a ancho completo, acción a ancho completo `min-h-12`), tabla/reset.

### 10.8 Gráfico (`HeatChart.tsx`)
- Escala: `x(t) = padL + (t − (now − WINDOW)) / WINDOW · w`; `y(T) = padT + (58 − T) / 32 · h` (padT 10, padB 22, padL 34, padR 16). Grilla horizontal cada 8 °F (`line`), labels Y mono 10 `faint` (26/34/42/50/58), labels X "−6h −4h −2h now" / "−6h −4h −2h ahora" (mobile "−2h −1h now").
- Banda en rango (setpoint ±4) relleno `surface-2`; setpoint dashed `control` (4 3); línea de alarma dashed `brand` 1 px con label mono `text-brand-deep` "ALARM +8°F" / "ALARMA +8°F" sobre halo blanco (en el `<text>`: `paint-order: stroke; stroke: var(--color-surface); stroke-width: 4px; stroke-linejoin: round`).
- **Línea de retorno** (1.75 px): `stroke="url(#heat)"` con `linearGradient gradientUnits="userSpaceOnUse"` **vertical** con paradas duras en `y(38)` y `y(42)`: arriba de 42 `var(--color-brand)`, entre 38 y 42 `var(--color-heat-warm)`, debajo `var(--color-ink-2)`. El color depende de la temperatura sin cálculo por frame.
- **Área de alarma:** path del área entre la línea y `y(42)`, recortado (`clipPath`) a la región por encima de la alarma, relleno `var(--color-brand)` opacidad 0.12.
- **Suministro:** 1.25 px `var(--color-gauge-info)`.
- **Punta:** círculo r=3 en el extremo "now" con `var(--color-brand-bright)` cuando está en alarma (si no, ink-2).
- **Rendimiento:** buffer de muestras en un ref (181 puntos a 2 min); el MotionValue del retorno y el reloj escriben `d`, `cy` y `x` por `ref.setAttribute` dentro de `motionValue.on('change')`/rAF — **cero renders de React por frame**. React solo renderiza en eventos discretos.
- `<svg role="img" aria-labelledby>` con `<title>` y `<desc>` actualizados en eventos (no por frame): EN *"Return air 48.6°F, 14.6° over setpoint. Alarm active since 2:14 a.m."* / ES *"Aire de retorno 48.6°F, 14.6° sobre el setpoint. Alarma activa desde las 2:14 a.m."*

### 10.9 Accesibilidad (resumen verificable)
- Orden de Tab = orden visual: range del retorno → stepper → "View as table" → escenarios → switch de regla → severidad → acción de la WO → filas "Also open" → reset.
- Una región `aria-live="polite"` (`useAnnouncer`) por instrumento; solo eventos (alarma, WO abierta, duplicado, debajo del mínimo, regla apagada, alarma despejada, asignada, en proceso, completada). Nunca valores por frame.
- Foco nunca se mueve solo. Todos los targets ≥44 px en táctil (≥24 px en desktop). Estado nunca solo por color (texto en pills, labels en el gráfico, valuetext).
- La nota en español lleva `lang="es"`; la UI de producto en `/es` lleva `lang="en"`.

### 10.10 Efectos reducidos y mobile
- **Reducido:** sin autoplay; arranca en `RESET('final')` (línea sobre la alarma, chip colocado, WO-2041 abierta con badge, sello, LED del H1 encendido sin halo). Escenarios y devoluciones aplican su resultado al instante (las muestras de la rampa se agregan de una). Sin chispas, sin bead, sin brillo ni enfriamiento. Toasts y anuncios igual.
- **Mobile:** autoplay cuando el gráfico está ≥50 % visible. El stepper es el camino principal; el arrastre funciona solo sobre el handle (nunca atrapa el scroll de la página).

### 10.11 Presupuesto
Módulo `experience/bridge` + Hero ≤ 26 KB gz. Ningún re-render por frame. rAF solo mientras corre un guion o hay arrastre. Pausar (no correr guiones) si la pestaña está oculta.

---

## 11. Features (WP3, `pages/Features.tsx` + `src/features/`)

### 11.1 Estructura
1. **Cabecera** (`py-16`): eyebrow FEATURES / FUNCIONES; H1 de página interna (§5.1) **The whole shop loop, in one place. / Todo el ciclo del taller, en un solo lugar.**; lead **Core first: the shop and the cold chain, wired together. Then everything that keeps a fleet legal and moving. / Primero el núcleo: el taller y la cadena de frío, conectados. Después, todo lo que mantiene a la flota en regla y rodando.**
2. **Índice:** desktop ≥1024: columna izquierda de 220 px, `sticky top-24`, grupos "Core / Núcleo" y "Supporting / Soporte"; scrollspy con IntersectionObserver; activo = ink + barra izquierda 2 px `brand` + `aria-current="true"`. Mobile: barra de chips `.rs-scroll-x`, `sticky top-16` con `bg-bg/90 backdrop-blur`.
3. **Áreas núcleo** (alternan texto | mock en `BrowserFrame`; checks ink; un chip de dato duro):

| id | Kicker EN / ES | Título EN / ES | Cuerpo EN / ES | Bullets EN / ES | Visual |
|---|---|---|---|---|---|
| `reefer-wo` | THE BRIDGE · REEFER → WORK ORDER / EL PUENTE · REEFER → ORDEN | A reefer fault opens its own work order. / Una falla de reefer abre su propia orden de trabajo. | Set the minimum severity once. Every fault that meets it becomes a work order with the unit, the fault and the temps attached, and never a duplicate while one is open. / Defines la severidad mínima una vez. Cada falla que la alcanza se vuelve una orden con la unidad, la falla y las temperaturas, y nunca se duplica mientras haya una abierta. | Severity threshold you control (1 info · 2 check · 3 urgent) / Umbral de severidad que tú controlas (1 info · 2 revisar · 3 urgente) · One open work order per unit and fault / Una orden abierta por unidad y falla · Opens within one alert cycle (≤ 60 s) of the alarm reaching Rigsmith / Se abre dentro de un ciclo de alertas (≤ 60 s) desde que la alarma llega a Rigsmith · Ships off: nothing opens until you turn the rule on / Viene apagada: nada se abre hasta que activas la regla | `BridgeMini` (nuevo, estático): fila de alarma CI2244 → chip de regla "sev 3 ≥ 2" → WO-2041 con `Pill reefer` (ForgeCard fría). Link: **Run it yourself on the home page → / Pruébalo tú mismo en el inicio →** (`/#reefer-bridge`). Chip: "from reefer fault" |
| `work-orders` | AI INVOICE SCAN · WORK ORDERS / ESCANEO CON IA · ÓRDENES | Scan the invoice. The work order writes itself. / Escanea la factura. La orden se escribe sola. | Drop the shop's PDF or a photo. The AI reads it, matches your units and fills the whole order. / Suelta el PDF del taller o una foto. La IA lo lee, reconoce tus unidades y llena toda la orden. | Vendor, units, parts and labor filled in about 3 seconds / Proveedor, unidades, partes y mano de obra en unos 3 segundos · Multi-unit invoices split into parent and child orders (4 / 4.1) without duplicating cost / Facturas multi-unidad separadas en orden madre e hijas (4 / 4.1) sin duplicar costo · Printable invoice that matches the shop's, with your own numbering / Factura imprimible igual a la del taller, con tu propia numeración · The original PDF stays attached / El PDF original queda adjunto | `WorkOrdersMock`; chip "~3 s per invoice" |
| `parts` | PARTS · VENDORS · POs / PARTES · PROVEEDORES · OC | The parts room, accounted for. / El cuarto de partes, en orden. | On-hand counts, reorder points and purchasing in the same loop as the work orders. / Existencias, puntos de reorden y compras en el mismo ciclo que las órdenes. | Inventory with bins, on hand and reorder points / Inventario con ubicaciones, existencias y reorden · Low stock feeds QuickBuy: one click from shortage to purchase order / El stock bajo alimenta QuickBuy: de faltante a orden de compra en un clic · Receiving updates stock and cost / Recibir actualiza stock y costo · Parts used on work orders draw from inventory at real cost / Las partes usadas salen del inventario a costo real | `PartsMock` |
| `pm` | PM · DOT | Preventive maintenance on real mileage. / Mantenimiento preventivo con millaje real. | Odometers sync from telematics. Alerts fire before a service is due, not after. / Los odómetros se sincronizan desde la telemática. Las alertas llegan antes de que venza un servicio. | No manual meter entry / Sin capturar odómetros · Alerts ahead of every interval, per unit / Alertas antes de cada intervalo, por unidad · Annual DOT inspections on the same board / Inspecciones DOT anuales en el mismo tablero · Closing a PM work order resets its interval / Cerrar una orden de PM reinicia su intervalo | `PmMock` |
| `units` | UNIT PROFILES / PERFILES DE UNIDAD | Every unit, one honest record. / Cada unidad, un solo registro honesto. | Defects by zone, PM, DVIRs and work orders for every truck and trailer, on the same diagram your mechanics use. / Defectos por zona, PM, DVIR y órdenes de cada tractor y tráiler, sobre el mismo diagrama que usan tus mecánicos. | Defect zones on a truck or trailer diagram / Zonas de defecto en el diagrama del tractor o tráiler · PM due, last DVIR and open work orders at a glance / PM pendiente, último DVIR y órdenes abiertas de un vistazo · One click turns a DVIR defect into a work order / Un clic convierte un defecto del DVIR en orden · CSV export of everything / Exportación CSV de todo | `UnitProfileMock` (interactivo, §11.3) |
| `cold-chain` | COLD CHAIN / CADENA DE FRÍO | Every reefer, watched around the clock. / Cada reefer, vigilado día y noche. | Setpoint against return and supply air for every unit, from the OEM telematics the reefer already has. / Setpoint contra aire de retorno y de suministro de cada unidad, desde la telemática OEM que el reefer ya trae. | Setpoint vs return and supply, refreshed every minute / Setpoint vs retorno y suministro, actualizado cada minuto · 24-hour temperature history and excursions / Historial de 24 h y excursiones · Door-open and fuel alerts / Alertas de puerta abierta y combustible · Faults feed the bridge above / Las fallas alimentan el puente de arriba | `ColdChainMock` |

4. **Soporte** (`id="supporting"`, una fila densa de 4 tarjetas compactas, `plate p-5`, sin iconos idénticos de relleno: cada una con su mini-dato mono):
   - DVIR — EN *Inspections land from the ELD as drivers sign; defects flagged by severity.* / ES *Las inspecciones llegan del ELD al firmar el chofer; defectos marcados por severidad.* — dato "today 128 · 3 open defects".
   - Live map / Mapa en vivo — *Every unit on one map: location, duty status and fuel.* / *Cada unidad en un mapa: ubicación, estatus y combustible.* — "128 moving · 7 in shop".
   - Driver notices / Avisos a choferes — *A heads-up to the driver when the shop needs the truck. Simulate is the default; real sends are labeled and start off.* / *Un aviso al chofer cuando el taller necesita el camión. Simular es lo predeterminado; los envíos reales van etiquetados y nacen apagados.* — "last notice 2:20 p.m."
   - Reports / Reportes — *Spend by category, unit and month, with CSV export.* / *Gasto por categoría, unidad y mes, con exportación CSV.* — "$18,940 YTD".
5. **"A day on Rigsmith"** (`id="day"`, §11.2).
6. **Integraciones** (`id="integrations"`): H2 **Plugs into what you already run. / Se conecta a lo que ya usas.**; sub igual a §9.5; 4 categorías de entrada como chips (mismos textos de §9.5) + 4 salidas; nota del ELD de §9.5. **Sin** TMS, QuickBooks, tarjetas de combustible ni proveedores de partes.
7. **CTA** (placa blanca): **See it on your own fleet. / Míralo con tu propia flota.** · *Thirty days free, no card. Connect your ELD and scan your first invoice today.* / *Treinta días gratis, sin tarjeta. Conecta tu ELD y escanea tu primera factura hoy.* · `StartFree` + `See pricing / Ver precios`.

### 11.2 "A day on Rigsmith" — scrubber (`features/DayReplay.tsx`, `features/dayEvents.ts`)
Reemplaza al `FlowStory` (se borra `home/FlowStory.tsx`). **Datos de ejemplo** (etiqueta visible "Example day · demo data" / "Día de ejemplo · datos de demo").
- Layout desktop: izquierda (5/12) eyebrow, H2 **A day on Rigsmith. / Un día en Rigsmith.**, sub **Scrub through one real-shaped day at a 430-unit fleet. / Recorre un día típico en una flota de 430 unidades.**, y la lista ordenada de eventos como botones; derecha (7/12) placa con el **reloj** grande (`Odometer`, hora 12 h) y una **tira de estado** de 6 celdas (DVIR · Work orders · Invoice · Reefer · Shop · Cost) que muestra el estado vigente al tiempo `t`. Debajo, a ancho completo: `input type=range` (`.rs-range`, min 360, max 1260, step 1 = minutos de 06:00 a 21:00) con muescas de eventos (aria-hidden) + botón **Play the day / Reproducir el día** (15 s, pausable; oculto con reducidos).
- Teclado: nativo del range + **PageUp/PageDown** saltan al evento siguiente/anterior; `aria-valuetext` = hora + evento vigente. Los botones de evento mueven el range.
- Eventos (hora · EN · ES):
  - 6:42 a.m. · DVIR from the ELD: unit 402, brake chamber air leak. · DVIR desde el ELD: unidad 402, fuga de aire en la cámara de freno.
  - 6:44 a.m. · One click: the defect becomes WO-1201, prefilled. · Un clic: el defecto se vuelve la WO-1201, prellenada.
  - 11:20 a.m. · PM-A comes due on unit 508. Synced mileage, no meter typed. · Vence el PM-A de la unidad 508. Millaje sincronizado, sin capturar odómetro.
  - 2:15 p.m. · Brazos Diesel Works' invoice scanned into WO-1201: 6 lines, $1,284.50, 3.1 s. · Se escanea la factura de Brazos Diesel Works en la WO-1201: 6 líneas, $1,284.50, 3.1 s.
  - 2:32 p.m. · Reefer RF4187 alarm: temp deviation, sev 3. · Alarma del reefer RF4187: desvío de temperatura, sev 3.
  - 2:33 p.m. · WO-2063 opens itself from the reefer fault. · La WO-2063 se abre sola desde la falla del reefer.
  - 4:55 p.m. · WO-2063 completed. Return air back in range. · WO-2063 completada. El aire de retorno vuelve a rango.
  - 9:00 p.m. · The day's cost lands on each unit; reports and CSV ready. · El costo del día queda en cada unidad; reportes y CSV listos.
- Reducido: sin "Play"; el range salta sin animar.

### 11.3 Diagrama de unidad (`features/UnitDiagram.tsx`)
Puerto de la vista lateral del tractor de `TruckDiagram.tsx` (y `trailerSide` si se usa) con tokens claros (`--truck-ok #c4cedb` / stroke `#8fa0b3`, `--truck-has #e6594c` / `#b1241a`, chasis `#b8c2d0`, definidos como CSS vars **locales** en el estilo inline del contenedor) y zonas enfocables: cada zona es `<g role="button" tabIndex={0} aria-label="Brakes: 1 open defect, air leak at chamber, DVIR 6:42 a.m., WO-1201 open">`; hover/foco muestra una tarjeta (dismissible con Esc, persiste mientras el puntero está encima: WCAG 1.4.13) y resalta la zona (contorno ink 1.5 px). Lista espejo `sr-only` con todas las zonas. Labels de zona = `ZONE_LABEL` del frontend (UI de producto, inglés).

---

## 12. Pricing (WP5, `pages/Pricing.tsx` + `src/pricing/`)

### 12.1 Secciones
1. **Cabecera:** eyebrow PRICING / PRECIOS; H1 de página interna (§5.1) **Per asset. Three plans. No fine print. / Por unidad. Tres planes. Sin letra pequeña.**; lead **Unlimited users on every plan, monthly billing, cancel anytime — and your first 30 days are free, no card. / Usuarios ilimitados en todos los planes, cobro mensual, cancela cuando quieras, y tus primeros 30 días son gratis, sin tarjeta.** (Desde 2026-12-01 hay tres planes —decisión del dueño—: ya no se dice "All in" ni "un plan con todo".)
2. **Planes** (`id="plans"`; tres placas en `lg:grid-cols-3` con subgrid de 6 filas —nombre · precio · sub · blurb · lista · CTA— para que todo quede alineado; debajo de lg, apiladas en `max-w-xl`, en el mismo orden del DOM). Tres planes (dueño, 2026-12-01), de menos a más; **Fleet es el que se vende** y va al medio, destacado. Precios y mínimos solo desde `lib/pricing` (`PLANS`). Todos con usuarios ilimitados y la misma prueba de 30 días:
   - **Basic** ($2 · mínimo $29): `bg-surface-2 border-line`; *"per asset / month · $29 minimum" / "por unidad / mes · mínimo $29"*; blurb *The shop on its own: work orders, PM and DVIR in one place, for fleets that don’t need the cold chain. / El taller solo: órdenes, PM y DVIR en un mismo lugar, para flotas que no necesitan la cadena de frío.*; lista: Work orders, parts & purchase orders / Órdenes, partes y órdenes de compra · PM/DOT, DVIR and unit profiles / PM/DOT, DVIR y perfiles de unidad · ELD sync / Sincronización con tu ELD · Reports with CSV export / Reportes con exportación CSV · Unlimited users. No per-seat pricing, ever / Usuarios ilimitados. Nunca por asiento; y una línea apagada con × *No cold chain, AI invoice scanning or live map / Sin cadena de frío, escaneo de facturas con IA ni mapa en vivo*. CTA de contorno (`btnGhost`, `<a href={APP_URL}>`) *"Start your free 30 days" / "Empieza tus 30 días gratis"*.
   - **Fleet** ($3 · mínimo $49): placa blanca `shadow-plate` con borde superior 2 px `brand`; chip `bg-brand-soft text-brand-deep` *"Recommended" / "Recomendado"*; nombre mono; precio en `text-price`; *"per asset / month · $49 minimum" / "por unidad / mes · mínimo $49"*; blurb *The shop and the cold chain, wired together, with AI invoice scanning. Billed monthly, cancel anytime. / El taller y la cadena de frío conectados, con escaneo de facturas con IA. Cobro mensual; cancela cuando quieras.*; lista con checks ink: Everything in Basic / Todo lo de Basic · Cold chain monitoring + reefer → work order / Monitoreo de cadena de frío + reefer → orden · AI invoice scanning included (fair use) / Escaneo de facturas con IA incluido (uso razonable) · Live map and driver notices / Mapa en vivo y avisos a choferes. CTA `StartFree label` *"Start your free 30 days" / "Empieza tus 30 días gratis"* `fullWidth` (el único rojo de la sección).
   - **Premium** ($5 · mínimo $99; reemplaza a la tarjeta Enterprise): `bg-surface-2 border-line`; blurb *Everything, with hands-on help: assisted migration, guided onboarding and priority support. / Todo, con ayuda de cerca: migración asistida, onboarding acompañado y soporte prioritario.*; lista: Everything in Fleet / Todo lo de Fleet · AI invoice scanning with no usage cap / Escaneo de facturas con IA sin tope de uso · Priority support and guided onboarding / Soporte prioritario y onboarding acompañado · Assisted data migration from your old suite / Migración asistida desde tu sistema anterior · Bring-your-own AI keys if you want them / Tus propias llaves de IA si las quieres. CTA de contorno como Basic.
   - Bajo las placas, nota centrada de volumen: *300+ assets? Volume pricing on any plan — talk to us. / ¿300+ unidades? Precio por volumen en cualquier plan: hablemos.* ("talk to us" es link solo con `contactHref()`; sin email: *…Volume pricing on any plan. / …Precio por volumen en cualquier plan.*).
3. **Calculadora** (`id="calculator"`, banda blanca, split): izquierda eyebrow DO THE MATH / HAZ LA CUENTA, H2 **What would your fleet pay? / ¿Cuánto pagaría tu flota?**, sub **Pick a plan and drag the slider. That number is the whole monthly bill, with every user included. / Elige un plan y mueve el control. Ese número es toda la cuenta del mes, con todos los usuarios incluidos.**, selector de plan `Segmented` md *Basic | Fleet | Premium* (rótulo PLAN; arranca en **Fleet**; al cambiar se anuncia "{Plan} plan: {total} a month"), label + range (10–500, step 5, default 100; ←→ ±5 nativo, PageUp/Down ±50 propio). Derecha: placa clara (no oscura) con "{Plan} plan · {n} assets / Plan {Plan} · {n} unidades", total `Odometer` `text-price`, sub (mínimo del plan —Basic desde 15 unidades, Fleet desde 17, Premium desde 20— / {precio} por unidad · primeros 30 días gratis / volumen ≥300), separador, "Market average at {n} assets / Promedio del mercado con {n} unidades" + valor, nota de mercado (§9.8), **You keep / Te ahorras** en `ok-ink` (Basic y Fleet). Premium nunca queda bajo el promedio del mercado: en esa misma celda (alto reservado) va *Premium adds assisted migration, priority support and AI scanning with no cap. / Premium suma migración asistida, soporte prioritario y escaneo con IA sin tope.*
4. **Your first 30 days** (`id="first-30-days"`): H2 **Switching is the easy part. / Cambiarse es lo fácil.**; un riel de acero (línea 1 px `control`) con 4 hitos sellados (sello mono con borde ink: DAY 1 · WEEK 1 · WEEKS 2–4 · DAY 30 / DÍA 1 · SEMANA 1 · SEMANAS 2–4 · DÍA 30) + título + cuerpo; horizontal en desktop, vertical en mobile. Textos EN actuales de `FIRST_30` + ES: *Connect and see your fleet — Plug in the ELD you already run. Units, drivers and odometers sync on their own.* / *Conecta y ve tu flota — Conecta el ELD que ya usas. Unidades, choferes y odómetros se sincronizan solos.* · *DVIR and PM run themselves — Inspections file as drivers sign. PM alerts fire on real synced mileage.* / *DVIR y PM andan solos — Las inspecciones se archivan al firmar el chofer. Las alertas de PM salen con el millaje real.* · *The shop loop closes — Scan invoices, work orders fill themselves, costs land in reports.* / *Se cierra el ciclo del taller — Escaneas facturas, las órdenes se llenan solas y los costos llegan a los reportes.* · *Turn the old suite off — Everything it did now lives in one dashboard your team actually likes.* / *Apaga el sistema viejo — Todo lo que hacía ahora vive en un tablero que a tu equipo sí le gusta.*
5. **FAQ** (`id="faq"`, banda blanca): H2 **The straight answers. / Respuestas directas.**; una sola placa con filas `details/summary` separadas por hairline; ícono `+` ink que rota 45° al abrir (reducido: sin transición). Preguntas (EN actual + ES) y dos nuevas:
   - Is there a contract? / ¿Hay contrato? — *No. Your first 30 days are free with no card, then every plan bills monthly and you can cancel anytime. Your data exports to CSV whenever you want it.* / *No. Tus primeros 30 días son gratis y sin tarjeta; después, todos los planes se cobran mes a mes y cancelas cuando quieras. Tus datos se exportan a CSV cuando quieras.*
   - How do you count assets? / ¿Cómo cuentan las unidades? — *Active trucks, trailers and chassis in your fleet. Archived units are free.* / *Tractores, tráilers y chasis activos en tu flota. Las unidades archivadas no se cobran.*
   - Are users really unlimited? / ¿De verdad los usuarios son ilimitados? — *Yes. Dispatchers, mechanics, drivers, office. Per-seat pricing is how legacy suites punish you for growing; we price per asset instead.* / *Sí. Despachadores, mecánicos, choferes, oficina. Cobrar por asiento es como los sistemas legacy te castigan por crecer; nosotros cobramos por unidad.*
   - Is the AI scanning extra? / ¿El escaneo con IA se cobra aparte? — *Not on Fleet or Premium: invoice scanning is included, under fair use on Fleet and with no cap on Premium, during the trial too. Basic doesn’t include it.* / *En Fleet y Premium, no: el escaneo de facturas está incluido, con uso razonable en Fleet y sin tope en Premium, también durante la prueba. Basic no lo incluye.*
   - Which ELDs do you support? / ¿Qué ELD soportan? — *Rigsmith is telematics-agnostic. Major ELDs sync today and the adapter framework was built to add yours fast. Tell us what you run.* / *Rigsmith no depende de una telemática. Los ELD principales ya se sincronizan y el framework de adaptadores se hizo para sumar el tuyo rápido. Cuéntanos cuál usas.*
   - How long does setup take? / ¿Cuánto tarda la instalación? — *An afternoon, not a quarter. Connect the ELD, invite your team, scan your first invoice the same day.* / *Una tarde, no un trimestre. Conecta el ELD, invita a tu equipo y escanea tu primera factura el mismo día.*
   - **Do I need anything for my reefers? / ¿Necesito algo para mis reefers?** — *Your reefers' OEM telematics subscription, which many newer units ship with. Rigsmith reads it; cold chain monitoring and reefer → work order are included in Fleet and Premium (not in Basic).* / *La suscripción de telemática OEM de tus reefers, que muchas unidades nuevas ya traen. Rigsmith la lee; el monitoreo de cadena de frío y reefer → orden están incluidos en Fleet y Premium (no en Basic).* (**gate:** confirmar con el dueño; si "Cold Chain Control" pasa a add-on, cambiar el mismo día).
   - **Is it in Spanish? / ¿Está en español?** — *This site, yes. The app's interface is in English today and the full Spanish app is on the way. Tech notes are stored exactly as written, in any language.* / *Este sitio, sí. La interfaz de la app hoy está en inglés y la app completa en español viene en camino. Las notas del técnico se guardan tal como se escriben, en cualquier idioma.*
6. **CTA final** (placa blanca): **Start free. Stay because it works. / Empieza gratis. Quédate porque funciona.** · *Thirty days free. No card, no call, no contract.* / *Treinta días gratis. Sin tarjeta, sin llamadas, sin contrato.* · `StartFree`.
Lógica de precio **solo** desde `lib/pricing.ts`.

### 12.2 Mobile (390 px)
Planes apilados (Fleet primero) a ancho completo; calculadora: textos, slider y placa de resultado apilados; riel de 30 días vertical (línea a la izquierda, hitos debajo uno de otro); FAQ a una columna con filas de ≥48 px; CTAs `fullWidth`. Sin scroll horizontal.

---

## 13. About (WP6, `pages/About.tsx` + `src/about/`)
1. **Cabecera + historia** (`id="story"`): eyebrow ABOUT / NOSOTROS; H1 de página interna (§5.1) **Forged inside a working fleet. / Forjado dentro de una flota que trabaja.**; 3 párrafos (`text-lead text-ink-2`, máx 62ch). EN = texto actual. ES:
   - *Rigsmith no se diseñó en una presentación. Empezó dentro de una operación real: 430 unidades en cinco terminales, un taller que pagaba más de $500 al mes por un sistema legacy y un flujo de cumplimiento sostenido con hojas de cálculo.*
   - *Así que se construyó al lado del taller, una función que sirve a la vez. Primero los tableros diarios de DVIR, porque ese era el incendio de cada mañana. Después el mantenimiento preventivo con millaje real sincronizado. Luego las órdenes de trabajo y el escaneo con IA que las escribe desde las propias facturas del taller en unos tres segundos. Pieza por pieza, al sistema viejo no le quedó nada por hacer.*
   - *Esa flota corre hoy en producción con Rigsmith. Los números de este sitio no son proyecciones: son sus números de trabajo.*
2. **Números** (banda blanca): `Cluster` claro con 4 `Gauge` (Units in production 430 · Terminals 5 · Invoice scan ~3 s "the bar for everything else / la vara para todo lo demás" · Fleet safe 94.2% "and climbing / y subiendo") + "Snapshot: {PROOF.asOf}".
3. **"The whole rig, one record"** (`id="rig"`, `about/RigElevation.tsx`): H2 **The whole rig, one record. / Todo el equipo, un solo registro.**; sub **Every part that can fail has a record behind it. / Cada pieza que puede fallar tiene un registro detrás.** Elevación lateral de **línea de acero** (trazos `var(--color-control)` 1.25 px, rellenos `var(--color-surface-2)`, sin sombreado): tractor = `truckSide` (frente a la izquierda) + tráiler = `trailerSide` (frente a la izquierda) colocado detrás del tractor, con el **cuerpo alargado ~1.9×** editando las x del cuerpo/puertas (nunca escalando círculos), y una caja de **unidad reefer** en la cara frontal del tráiler (≈ 20×50 en coordenadas del tráiler). `viewBox` ≈ `0 0 1000 260`. Tres callouts con líneas de cota/leader (`control` 1 px) y labels mono 11 con halo blanco:
   - Drive-axle brakes → *DVIR defect 06:42 → WO-1201* / *Frenos del eje motriz → defecto DVIR 06:42 → WO-1201*
   - Engine → *PM-A due in 1,600 mi* / *Motor → PM-A en 1,600 mi*
   - Reefer unit → *Temp deviation → WO-2041 (opened itself)* / *Unidad reefer → desvío de temperatura → WO-2041 (se abrió sola)* — este callout en `brand-deep` y, opcional, una **nube de revisión** (scallops, `brand`, 1.25 px) alrededor del reefer.
   `role="img"` con `aria-label` que resume los 3 registros + lista espejo `sr-only`. Mobile (<768): dibujo a ancho completo con marcadores ①②③ y los callouts como lista numerada debajo. Sin scroll horizontal.
4. **El nombre** (`id="name"`): marca 160 px como `<button aria-label="Ratchet the wrench / Girar la llave">` (click: 1 ciclo + 6 chispas; auto 3 ciclos al entrar); eyebrow THE NAME / EL NOMBRE; H2 **Rig, the machine. Smith, the craft. / Rig, la máquina. Smith, el oficio.**; cuerpo EN actual / ES *Un rig es el camión. Un smith es quien trabaja el metal hasta que queda bien. La marca dice lo mismo: una R facetada por el rig, con una llave combinada como asta, boca arriba y anillo abajo. Pon el cursor encima y ratchetea.* + *Your fleet, forged right. / Tu flota, forjada como se debe.*
5. **Valores** (`id="values"`): H2 **Three rules the product lives by. / Tres reglas que sigue el producto.**; **una** placa tipo hoja técnica con 3 filas numeradas (01/02/03 mono, título, cuerpo), no tres cards idénticas: Blue-collar first / Primero el taller — *Built beside the mechanics who use it, for hands that wear gloves. If a feature slows the shop down, it does not ship.* / *Hecho al lado de los mecánicos que lo usan, para manos con guantes. Si una función frena al taller, no sale.* · Transparent / Transparente — *Public pricing, monthly billing, and your data exports to CSV any day you want it. No quote calls, no hostage data.* / *Precios públicos, cobro mensual y tus datos se exportan a CSV el día que quieras. Sin llamadas para cotizar, sin datos secuestrados.* · Fast / Rápido — *A three-second invoice scan set the bar. Every screen is expected to keep up with the person using it.* / *Un escaneo de factura de tres segundos puso la vara. Cada pantalla tiene que seguirle el ritmo a quien la usa.*
6. **Contacto** (`id="contact"`): solo si `contactHref()` no es null: H2 **Talk to us — in English or Spanish. / Hablemos, en inglés o en español.**; *Running 300+ units, migrating from a legacy suite, or just want a walkthrough? Write us.* / *¿Tienes más de 300 unidades, vienes de un sistema legacy o quieres que te lo enseñemos? Escríbenos.*; botón ghost con el email. Si es null: no se renderiza (el `id` igual existe en un wrapper vacío para no romper anclas).
7. **CTA:** **Put it on your fleet. / Ponlo a trabajar en tu flota.** · *Free to start. If it does not earn its keep, export your data and walk.* / *Empezar es gratis. Si no se gana su lugar, exporta tus datos y listo.* · `StartFree` + `See the features / Ver las funciones`.
Sin fotos (ni Unsplash ni stock).
**Mobile (390 px):** historia a una columna; gauges 2×2; elevación con lista numerada debajo; "El nombre" con la marca (120 px) arriba del texto; hoja de valores a una columna; CTAs `fullWidth`.

---

## 14. Nav, Footer, 404, Meta, Scroll (Foundation)

### 14.1 Nav (`components/Nav.tsx`)
- 64 px, `sticky top-0 z-50`, fondo `bg-bg/85 backdrop-blur-[14px]`; hairline `border-b` transparente que pasa a `line-strong` después de 8 px de scroll.
- Izquierda: `Logo` (tone ink) → `LangLink to="/"`, aria-label "Rigsmith home / Inicio de Rigsmith".
- Centro (≥1024; debajo de eso van en el menú, porque en ES no entran a 768 px): `LangNavLink` Features · Pricing · About / Funciones · Precios · Nosotros (`text-small font-medium text-muted hover:text-ink`; activo ink con subrayado ink 2 px a 6 px de offset; nunca rojo).
- Derecha: `LangSwitch size="sm"` · "Log in / Entrar" (`<a href={APP_URL}>`, muted → ink) · CTA "Start free / Empieza gratis": **`btnInk` mientras `useInPagePrimaryVisible()`**, `btnPrimary` cuando es el único primario en vista (transición de color 300 ms).
- Mobile y tablet (<1024): logo · `LangSwitch` · (desde 640 px también el CTA compacto) · botón menú 44×44 (`aria-expanded`, `aria-controls`, aria-label "Open menu / Abrir menú" ↔ "Close menu / Cerrar menú"). Menú = hoja blanca a alto completo bajo el nav: links 20 px, "Log in", CTA primario a ancho completo; Esc cierra y devuelve el foco al botón; bloquea el scroll del body mientras está abierto.
- Skip link primer foco: "Skip to content / Saltar al contenido" → `#main`.
- `LangHint` debajo del nav cuando aplica.

### 14.2 Footer (`components/Footer.tsx`)
`bg-surface-2 border-t border-line-strong`. Columnas: marca (Logo + *Your fleet, forged right. Shop software that talks to your reefers — work orders, parts, PM/DOT and AI invoice scanning on the ELD you already pay for.* / *Tu flota, forjada como se debe. Software de taller que le habla a tus reefers: órdenes de trabajo, partes, PM/DOT y escaneo de facturas con IA, sobre el ELD que ya pagas.*) · Product / Producto (Features, Pricing, Integrations → `/features#integrations`) · Company / Empresa (About, y Contact → `/about#contact` **solo si `contactHref()` no es null**: sin email ese ancla está vacía, así que la columna lista solo About / Nosotros y el link vuelve solo cuando el dueño define `CONTACT_EMAIL` — QA CP-01-a) · Language / Idioma (`LangSwitch size="md"`). Fila inferior: *© {año} Rigsmith. All rights reserved. / © {año} Rigsmith. Todos los derechos reservados.* · *Log in to the app / Entrar a la app* · **Effects / Efectos**: `Segmented` sm *On | Reduced* / *Activados | Reducidos* (`label` "Motion effects / Efectos de movimiento"); si el SO pide movimiento reducido, mostrar *Reduced · set by your system* / *Reducidos · lo pide tu sistema* y deshabilitar "On".

### 14.3 404 (`pages/NotFound.tsx`)
H1 **This unit isn't on the map. / Esta unidad no está en el mapa.** · *The page you're looking for moved or never existed.* / *La página que buscas se movió o nunca existió.* · link **Back to home → / Volver al inicio →**. Un punto `control` quieto sobre una grilla `.rs-grid` (sin animación).

### 14.4 Meta por ruta (`components/Meta.tsx`)
| Ruta | Title EN | Description EN | Title ES | Description ES |
|---|---|---|---|---|
| `/` | Rigsmith — Shop software that talks to your reefers | Work orders, parts, PM/DOT and AI invoice scanning for trucking fleets — and reefer faults that open their own work orders. On the ELD you already pay for. $3 per asset/mo, 30 days free. | Rigsmith — Software de taller que le habla a tus reefers | Órdenes de trabajo, partes, PM/DOT y escaneo de facturas con IA para flotas, y fallas de reefer que abren su propia orden. Sobre el ELD que ya pagas. $3 por unidad al mes, 30 días gratis. |
| `/features` | Features — Rigsmith | Reefer → work order, work orders with AI invoice scan, parts and POs, PM/DOT, unit profiles and cold chain in one dashboard. | Funciones — Rigsmith | Reefer → orden de trabajo, órdenes con escaneo de facturas con IA, partes y OC, PM/DOT, perfiles de unidad y cadena de frío en un tablero. |
| `/pricing` | Pricing — Rigsmith | From $2 per asset a month. Three plans, unlimited users, monthly billing. First 30 days free, no card. | Precios — Rigsmith | Desde $2 por unidad al mes. Tres planes, usuarios ilimitados, cobro mensual. Primeros 30 días gratis, sin tarjeta. |
| `/about` | About — Rigsmith | Built inside a working 430-unit fleet with five terminals. | Nosotros — Rigsmith | Hecho dentro de una flota real de 430 unidades y cinco terminales. |
| 404 | Not found — Rigsmith | — | No encontrada — Rigsmith | — |
`canonical` = `location.origin + pathname`; alternates `hreflang="en"` (sin `/es`), `hreflang="es"` (con `/es`), `x-default` (EN).

### 14.5 App y scroll
`App.tsx`: `EffectsProvider > LangProvider > PrimaryCtaProvider > SparkProvider >` [skip link, `ScrollManager`, `Meta`, `Nav`, `LangHint`, `<main id="main">` con `RouteBoundary` (§7.3, QA PF-01) > `Suspense` (fallback `<div className="min-h-[calc(100dvh-4rem)]" />`: el alto del viewport menos el nav de 64 px; con `min-h-[60vh]` el footer se pintaba en el primer viewport y después saltaba, CLS 0.32) y `Routes`, `Footer`, `SparkLayer`]. Rutas EN y ES explícitas (`/`, `/features`, `/pricing`, `/about`, `/es`, `/es/features`, `/es/pricing`, `/es/about`, `*`). `Home` y `NotFound` eager (NotFound pesa ~0.7 KB gz y, lazy, su llegada movía el footer); `Features`, `Pricing`, `About` con `React.lazy` (QA PF-02, para cumplir CLS ≤ 0.02 de §16.1). Se quita la clase `grain`.
`main.tsx` escucha `vite:preloadError` (chunk con el hash de un deploy anterior): si hay red, recarga **una** vez cada 30 s como máximo, y solo si la marca `rs-reload` se puede guardar y releer (storage bloqueado = nunca hay bucle); si no recarga, el error llega a `RouteBoundary` (QA PF-01).

---

## 15. Preparación nativa (PWA ahora; escritorio después)

**Decisión:** las piezas PWA **se construyen ahora** (no requieren descargas): manifest, íconos y un service worker mínimo, registrado **solo en producción**. **No** se instala Electron ni Tauri en esta fase.

### 15.1 PWA (Foundation)
- `public/manifest.webmanifest`:
```json
{
  "name": "Rigsmith — Fleet maintenance",
  "short_name": "Rigsmith",
  "description": "Shop software that talks to your reefers.",
  "lang": "en",
  "start_url": "/",
  "scope": "/",
  "display": "standalone",
  "background_color": "#f5f5f6",
  "theme_color": "#f5f5f6",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```
- Íconos: `public/icons/icon.svg` (cuadro a sangre `#131316`, marca al 80 % centrada; verificado: cabe en la zona segura maskable, radio máx 172 px de 204.8):
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="512" height="512">
  <rect width="200" height="200" fill="#131316"/>
  <g transform="translate(22 23) scale(0.8)">
    <g transform="translate(8 0) skewX(-7)">
      <path fill="#f4f4f5" d="M88 34 H130 Q154 34 154 57 V79 Q154 96 136 101 L164 152 L138 160 L110 104 H88 V82 H118 Q128 82 128 73 V63 Q128 56 118 56 H88 Z"/>
      <path fill="#ff4438" fill-rule="evenodd" transform="rotate(-45 65 40)" d="M51 58 L51 36 L58 26 L72 26 L79 36 L79 58 Z M58 26 H72 V43 Q72 50 65 50 Q58 50 58 43 Z"/>
      <path fill="#ff4438" d="M57 50 H74 L71.5 136 H59.5 Z"/>
      <path fill="#ff4438" fill-rule="evenodd" d="M67 133 L81.7 141.5 V158.5 L67 167 L52.3 158.5 V141.5 Z M67 141 L74.8 145.5 V154.5 L67 159 L59.2 154.5 V145.5 Z"/>
    </g>
  </g>
</svg>
```
  Generar PNG (macOS, sin descargas; probado):
```sh
cd /Users/admin/Documents/rigsmith/website/public/icons
qlmanage -t -s 512 -o . icon.svg && mv icon.svg.png icon-512.png
sips -z 192 192 icon-512.png --out icon-192.png
sips -z 180 180 icon-512.png --out apple-touch-icon.png
```
  El favicon (`favicon.svg`/`favicon.png`, tile oscuro) se conserva: es el ícono de marca, no el tema.
- `public/sw.js` (mismo origen, sin dependencias). **QA PF-03:** la primera visita carga JS, CSS y fuentes *antes* de que el SW controle la página, así que el `install` precarga lo que referencia el HTML de la shell (entry JS, CSS, las 2 fuentes precargadas) y, en un `try/catch` que nunca rompe la instalación, los chunks de las rutas lazy (los `import()` del entry) y geist-mono latin. Sin eso, recargar offline después de **una** visita quedaba en blanco (falla el check de §18). `CACHE` pasa a `rigsmith-v2`. No hay rama cache-first para las rutas de `SHELL` (fijaría el manifest y los íconos contra el `no-cache` de nginx). Solo HTML reemplaza la shell (`isHtml`):
```js
/* Rigsmith — service worker mínimo (same-origin). Subir CACHE si cambia la lógica. */
const CACHE = 'rigsmith-v2'
const SHELL = ['/', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png']
const MAX_ASSETS = 80

// La primera visita carga JS, CSS y fuentes ANTES de que este SW controle la página: si no
// se precargan acá, recargar offline después de UNA visita quedaba en blanco (§18). Se leen
// de la shell recién cacheada y salen del caché HTTP (assets con hash = inmutables).
async function precache(c) {
  const html = await (await c.match('/')).text()
  const entry = [...new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css|woff2)/g) || [])]
  await c.addAll(entry) // entry JS + CSS + las 2 fuentes precargadas: sin esto no hay offline
  // Extra (un fallo nunca rompe la instalación): chunks de las rutas lazy (los import() del
  // entry) y geist-mono latin (la 3.ª fuente; solo el subset latin, no todos).
  try {
    const extra = new Set()
    for (const url of entry) {
      if (!/\.(?:js|css)$/.test(url)) continue
      const res = await c.match(url)
      if (!res) continue
      const text = await res.text()
      const found = url.endsWith('.js')
        ? [...text.matchAll(/import\("\.\/([\w.-]+\.js)"\)/g)].map((m) => '/assets/' + m[1])
        : text.match(/\/assets\/[\w-]+-latin-wght-normal-[\w-]+\.woff2/g) || []
      for (const u of found) if (!entry.includes(u)) extra.add(u)
    }
    await Promise.all([...extra].map((u) => c.add(u).catch(() => {})))
  } catch {
    /* sin extras: las rutas lazy se cachean al visitarlas */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL).then(() => precache(c)))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function trim(cache) {
  const keys = await cache.keys()
  const assets = keys.filter((r) => new URL(r.url).pathname.startsWith('/assets/'))
  for (const r of assets.slice(0, Math.max(0, assets.length - MAX_ASSETS))) await cache.delete(r)
}

// Solo HTML puede reemplazar la shell: navegar directo a /favicon.svg, /sw.js o al manifest no la pisa.
function isHtml(res) {
  return (res.headers.get('content-type') || '').includes('text/html')
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // nunca terceros (APP_URL, etc.)

  if (req.mode === 'navigate') {
    // HTML: red primero; sin red, la última shell (la SPA resuelve la ruta).
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && isHtml(res)) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put('/', copy))
          }
          return res
        })
        .catch(() => caches.match('/').then((hit) => hit || Response.error())),
    )
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    // Assets con hash: inmutables -> cache primero.
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE).then((c) => c.put(req, copy).then(() => trim(c)))
            }
            return res
          }),
      ),
    )
  }
})
```
- `/media/` (videos, pósters, VTT y JSON del Home, §9.1.1 y §9.2b) **no pasa por el SW**: la rama cache-first es solo `/assets/` y los videos llegan por rangos (206), que Cache Storage no guarda. Van directo a la red y al caché HTTP (inmutables, §17.1.c). Offline no hay videos: el hero queda sin fondo y el demo muestra el botón sobre el marco. `CACHE` no cambia.
- Registro en `main.tsx`: `if (canUseServiceWorker()) window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })`. Nunca en dev, nunca en `http:`, nunca en Electron.

### 15.2 Requisitos para envolverlo después en Electron (`app://` sirviendo `dist/` con fallback SPA)
1. **Cero requests externos** en runtime: fuentes autohospedadas, sin fotos remotas, sin analytics. La única salida es la navegación a `APP_URL` (links `<a>` comunes: el main de Electron las intercepta con `will-navigate`/`setWindowOpenHandler` → `shell.openExternal`). Nunca `window.location = …` para salir del sitio.
2. **Router:** `BrowserRouter` con rutas absolutas (`base: '/'`) funciona bajo un esquema `app://` registrado como estándar y seguro con fallback a `index.html`. No usar `HashRouter` ni rutas relativas a `location.origin`.
3. **CSP en Electron:** la pone el handler del protocolo (headers de respuesta) con el mismo string de nginx. **No** agregar `<meta http-equiv="Content-Security-Policy">` al `index.html` (rompería el HMR/React Refresh de Vite en dev).
4. **Storage** siempre vía `lib/storage.ts` (try/catch). Nada crítico depende de storage.
5. **Input-agnóstico:** todo funciona con mouse, touch y teclado; nada solo-hover. Layout correcto desde **1024×700**.
6. **Detección:** `isElectron()`/`isStandalone()` en `lib/platform.ts` (el SW no se registra en Electron).
7. **Módulos portables:** `experience/bridge` y `experience/forge` no importan el router ni dependen de `window` fuera de efectos: podrán ser la pantalla de onboarding/demo offline de la app de escritorio.
8. **Videos (`/media/`):** el esquema `app://` se registra con `stream: true` y el handler responde pedidos por rangos (206 + `Content-Range`; 416 fuera del archivo); sin eso `<video>` no puede saltar a un capítulo. MIME de `.mp4`, `.webm` y `.vtt` en `desktop/main.js`; `npm run smoke` verifica el 206. `npm run site` (`desktop/scripts/copy-site.mjs`) no copia los `.mp4` ni los `.jpg` de `/media/`: el Chromium de Electron reproduce el WebM y muestra el WebP (con los medios finales, 18.3 MB menos en el paquete; hasta ~25 MB con los máximos de §16.1).
9. Futuro (fuera de esta fase): prerender de las 8 rutas a HTML estático con `react-dom/server` (SEO de `/es`), app de escritorio, firma de código.

---

## 16. Performance y CSP

### 16.1 Presupuesto (Home, gzip)
| Ítem | Presupuesto | Notas |
|---|---|---|
| JS inicial de `/` (entry + chunks de Home) | **≤ 160 KB** | Medido 2026-12-05 (gzip -9): 152.2 KB con los videos del Home (antes 147.6 KB); la capa del video del hero (`HeroVideo`, 1.6 KB) es un chunk lazy que se pide después de load + idle y solo si el video puede existir, y no cuenta acá. Features/Pricing/About con `React.lazy`; la 404 va eager (§14.5, QA PF-02). |
| Chunk de cada ruta lazy | ≤ 45 KB | |
| CSS total | ≤ 18 KB | Medido 2026-12-05: 15.2 KB. |
| Fuentes | 3 woff2 latin (22 + 29 + 30 KB) | Precarga de Space Grotesk y Geist latin (plugin §17.1). |
| Imágenes en Home | 0 en el HTML y el JS | Solo SVG inline. Los pósters de los videos viven en `/media/` y no se piden de entrada: el del hero al activar el video; los del demo después de load + idle (`img` lazy). |
| Medios del Home (`/media/`, fuera del JS inicial) | Video del hero ≤ 1.5 MB por formato · demo ≤ 12 MB por idioma y formato · cada póster ≤ 80 KB | Finales: hero (10 s) WebM 192 KB / MP4 556 KB; demo (56.5 s) WebM 4.35 MB EN / 4.44 MB ES y MP4 8.73 MB EN / 8.85 MB ES; pósters: hero 33 KB (WebP; JPEG de respaldo 53 KB) y demo 41.7 / 42.2 KB WebP y 77.1 / 77.6 KB JPEG (EN / ES). Ningún medio entra al JS ni pasa por `/assets/`. |
| LCP | ≤ 1.8 s (4G medio) | LCP = texto, sin fade: el H1 (a 1024 px o menos, el lead). El video del hero no es candidato: monta después de load + idle y entra desde opacity 0 (§9.1.1). |
| CLS | ≤ 0.02 | Alturas reservadas: instrumento (`min-h`), stage de la Forja, frame de producto (`min-h-[380px]`), mocks, reproductor del demo (`aspect-video`) y lista de capítulos (6 filas fantasma mientras llega el JSON). |
| INP | ≤ 150 ms | Por frame vía MotionValues/refs; React solo en eventos. |
Medir: `npx vite build --outDir …` y `gzip -9 -c <archivo> | wc -c`.

### 16.2 Reglas de código
- `LazyMotion features={domAnimation}` en `main.tsx`. **Importar `m` (no `motion`)** de `'motion/react'` para componentes animados. Prohibido `drag`, `layout`, `layoutId`, `onPan` (no están en `domAnimation`): arrastres con pointer events.
- Usar `useReducedEffects()` (nunca `useReducedMotion`).
- Sin clases construidas dinámicamente (`text-${tone}`): Tailwind no las detecta. Usar strings completos o `var()` inline.
- rAF solo mientras hay trabajo; pausar fuera de vista (IntersectionObserver) y con pestaña oculta (`visibilitychange`).
- Sin `setInterval` para animación. Sin librerías nuevas.

### 16.3 CSP (nginx) — cumplimiento
- Sin scripts inline, sin `eval`/`new Function`/`setTimeout(string)`, sin workers `blob:`, sin CDNs ni fuentes externas, sin imágenes remotas.
- Estilos inline permitidos (`style-src 'unsafe-inline'`): CSS vars y motion.
- SMIL permitido, siempre finito.
- SW y manifest del mismo origen.
- Videos, pósters, VTT y JSON del Home: mismo origen (`/media/`). `default-src 'self'` ya cubre `media-src` (sin directiva propia) y `connect-src 'self'` el `fetch` de la transcripción: la CSP no cambia.
- Nueva CSP (Foundation, §17.1): se quita `https://images.unsplash.com` de `img-src` y se agregan `worker-src 'self'` y `manifest-src 'self'` explícitos.

---

## 17. Work breakdown

### 17.0 Mapa de propiedad
| Dueño | Archivos |
|---|---|
| **F** | `website/index.html`, `website/package.json` (solo scripts), `website/tsconfig.json`, `website/vite.config.ts`, `website/nginx.conf`, `website/public/**`, `website/src/styles.css`, `website/src/ui.ts`, `website/src/main.tsx`, `website/src/App.tsx`, `website/src/config.ts`, `website/src/components/**`, `website/src/lib/**`, `website/src/home/instrument.tsx`, `website/src/pages/Home.tsx`, `website/src/pages/NotFound.tsx`. Crea stubs de `home/Forge.tsx`, `home/Bilingual.tsx`, `home/PriceBand.tsx` y luego los entrega. |
| **WP1** | `website/src/home/Hero.tsx`, `website/src/experience/bridge/**` |
| **WP2** | `website/src/home/Forge.tsx`, `website/src/experience/forge/**` |
| **WP3** | `website/src/home/ProductTabs.tsx`, `website/src/home/mocks.tsx`, `website/src/home/FlowStory.tsx` (borrar), `website/src/pages/Features.tsx`, `website/src/features/**` |
| **WP4** | `website/src/home/InstrumentBand.tsx`, `website/src/home/PlatformDiagram.tsx`, `website/src/home/Bilingual.tsx`, `website/src/home/Compare.tsx`, `website/src/home/PriceBand.tsx`, `website/src/home/FinalCta.tsx` |
| **WP5** | `website/src/pages/Pricing.tsx`, `website/src/pricing/**` |
| **WP6** | `website/src/pages/About.tsx`, `website/src/about/**` |
| Nadie | `website/Dockerfile`, `website/.dockerignore`, `website/package-lock.json`, todo fuera de `website/`. |

### 17.1 Foundation (sola, primero)
**Objetivo:** dejar el sistema claro, las primitivas congeladas y la app compilando, para que 6 paquetes trabajen sin pisarse.
1. `styles.css` exactamente como §4.1.
2. `ui.ts` como §7.4 (mantener `btnPrimary`, `btnGhost`, `shell`, `eyebrow` con esos nombres: los archivos viejos los importan).
3. `lib/` completo (§7.1). `config.ts` (§7.2): `APP_URL` igual; `PHOTOS` se conserva con `@deprecated` (el Hero viejo lo importa hasta que WP1 lo reescriba); agregar `CONTACT_EMAIL`, `contactHref`, `PROOF`, `FLAGS`.
4. `components/` (§7.3): i18n, LangSwitch, LangHint, effects, sparks, forge, Hallmark, DimensionLine, Odometer, LiveDot, Segmented, SectionHead, StartFree, primaryCta, LiveRegion, ScrollManager, Meta. Reescribir `Nav.tsx` (§14.1), `Footer.tsx` (§14.2), `Logo.tsx` (tono claro, `playKey`, `MARK_HEX_RING`, firmas viejas intactas), `Reveal.tsx` (`m.div`, y 16, `useReducedEffects`, misma API).
5. `home/instrument.tsx` en claro (§7.5) **con la misma API** (`TONES`, `Tone`, `useCountUp`, `Gauge`, `Cluster`, `Pill` + kinds nuevos).
6. `App.tsx` (§14.5) con rutas EN/ES, lazy, providers; quitar `grain`. `main.tsx` con `LazyMotion` y registro del SW (§15.1). `pages/NotFound.tsx` (§14.3).
7. `pages/Home.tsx` con el orden de §9 (imports por default de cada sección).
8. **Stubs** que compilan y renderizan un placeholder accesible (sección con su `id` y un `min-h` aproximado, sin texto falso): `home/Forge.tsx` (`id="forge"`, `min-h-[560px]`), `home/Bilingual.tsx` (`id="bilingual"`, `min-h-[420px]`), `home/PriceBand.tsx` (`id="price"`, `min-h-[420px]`), cada uno `export default function X() {…}`. Al terminar F, pasan a WP2/WP4.
9. `index.html` (§17.1.a), `vite.config.ts` (§17.1.b), `tsconfig.json` (agregar `"exclude": ["src/**/*.test.ts"]`), `package.json` scripts: `"typecheck": "tsc --noEmit -p ."`, `"test": "node --test \"src/**/*.test.ts\""` (sin tocar dependencias).
10. `public/`: manifest, `sw.js`, `icons/` (§15.1). `nginx.conf` (§17.1.c).

**17.1.a `index.html`**
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="color-scheme" content="light" />
    <meta name="theme-color" content="#f5f5f6" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <meta name="description" content="Work orders, parts, PM/DOT and AI invoice scanning for trucking fleets — and reefer faults that open their own work orders. On the ELD you already pay for. $3 per asset/mo, 30 days free." />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Rigsmith" />
    <meta property="og:title" content="Rigsmith — Shop software that talks to your reefers" />
    <meta property="og:description" content="A reefer faults at 2:14 a.m. The work order opens itself. Fleet maintenance on the ELD you already pay for." />
    <meta property="og:locale" content="en_US" />
    <meta property="og:locale:alternate" content="es_US" />
    <title>Rigsmith — Shop software that talks to your reefers</title>
  </head>
  <body>
    <noscript>Rigsmith needs JavaScript to show this page. / Rigsmith necesita JavaScript para mostrar esta página.</noscript>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

**17.1.b `vite.config.ts`** (probado: inyecta las 2 precargas en build)
```ts
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Precarga las 2 fuentes latin del primer render (H1 = LCP). Solo en build.
function preloadFonts(): Plugin {
  return {
    name: 'rs-preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {}).filter((f) =>
          /^assets\/(space-grotesk|geist)-latin-wght-normal-[\w-]+\.woff2$/.test(f),
        )
        return files.map((f) => ({
          tag: 'link',
          attrs: { rel: 'preload', href: `/${f}`, as: 'font', type: 'font/woff2', crossorigin: true },
          injectTo: 'head' as const,
        }))
      },
    },
  }
}

// Sitio de marketing (separado de /frontend, que es la app autenticada).
export default defineConfig({
  plugins: [react(), tailwindcss(), preloadFonts()],
  server: { port: 5175 },
})
```

**17.1.c `nginx.conf`**
```nginx
# nginx del sitio de marketing Rigsmith (estatico, detras del Traefik de Dokploy).
# OJO: un add_header dentro de un location ANULA los del server -> repetir los criticos.
# Mantener los strings de CSP identicos en todos los bloques.
server {
  listen 80;
  server_name _;
  root /usr/share/nginx/html;
  index index.html;

  gzip on;
  gzip_types text/css application/javascript application/json image/svg+xml application/manifest+json text/vtt;
  gzip_min_length 1024;

  add_header X-Content-Type-Options "nosniff" always;
  add_header X-Frame-Options "DENY" always;
  add_header Referrer-Policy "strict-origin-when-cross-origin" always;
  add_header Permissions-Policy "geolocation=(), camera=(), microphone=()" always;
  add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;

  location /assets/ {
    # Sin "always" (desvio de 17.1.c, misma intencion): solo las respuestas OK son inmutables; un 404 de un hash viejo no.
    add_header Cache-Control "public, max-age=31536000, immutable";
    add_header X-Content-Type-Options "nosniff" always;
    try_files $uri =404;
  }

  # Medios del Home (spec 9.1.1, 9.2b, 16.1): videos, posters, capitulos (VTT) y transcripciones.
  # Nombres versionados (.v1, .v2...): un archivo publicado nunca cambia de contenido -> inmutables.
  # Fuera de /assets/ a proposito: el SW no los toca (va directo a la red) y nginx atiende los
  # pedidos por rangos (Accept-Ranges / 206) solo, como con cualquier archivo estatico.
  # types{} propio: solo estos tipos; con nosniff, nada se adivina. Sin fallback a la SPA: un medio
  # que falta es 404 (nunca index.html con 200). Cache-Control sin "always": un 404 no es inmutable.
  # Contenido nuevo = nombre nuevo (.v2, y se actualiza src/home/media.ts): un archivo publicado
  # y despues pisado seguiria viejo en los caches durante todo el max-age.
  location /media/ {
    types {
      video/mp4 mp4;
      video/webm webm;
      text/vtt vtt;
      image/webp webp;
      image/jpeg jpg jpeg;
      application/json json;
    }
    charset utf-8;
    charset_types text/vtt application/json;
    add_header Cache-Control "public, max-age=31536000, immutable";
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "geolocation=(), camera=(), microphone=()" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;
    try_files $uri =404;
  }

  # HTML siempre revalidado (los assets con hash viejos desaparecen en cada deploy).
  location = /index.html {
    add_header Cache-Control "no-cache" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "geolocation=(), camera=(), microphone=()" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;
  }

  # Service worker: siempre revalidar.
  location = /sw.js {
    add_header Cache-Control "no-cache" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self'; connect-src 'self'" always;
    try_files $uri =404;
  }

  location = /manifest.webmanifest {
    types { application/manifest+json webmanifest; }
    add_header Cache-Control "no-cache" always;
    add_header X-Content-Type-Options "nosniff" always;
    try_files $uri =404;
  }

  # SPA: cualquier ruta (/features, /es/pricing, ...) cae al index.
  location / {
    try_files $uri $uri/ /index.html;
  }
}
```

**Aceptación F**
- `npx tsc --noEmit -p .` sin errores y `npx vite build` (a un outDir de scratch) OK; el build inyecta las 2 precargas de fuente.
- Las rutas `/`, `/features`, `/pricing`, `/about`, `/es`, `/es/features`, `/es/pricing`, `/es/about` y una inexistente renderizan sin errores de consola (las secciones viejas pueden verse a medio migrar; los stubs ocupan su lugar).
- Nav: links localizados, `LangSwitch` preserva ruta y hash, `<html lang>` correcto, CTA del nav ink cuando el CTA del hero (cuando exista) está en vista y rojo cuando no (probar con un `StartFree` temporal o con el de FinalCta viejo ya migrado; documentar cómo se probó), menú mobile accesible (Esc, foco).
- Footer: toggle de efectos persiste (`rs-effects`), pone `html[data-effects]` y respeta el SO.
- Todas las primitivas de §7 existen con **esas** firmas, compilan y tienen un uso de prueba mínimo verificado en el navegador (luego retirado): chispas visibles y en tope, `useHeat` brilla y se enfría, `Odometer` rueda, `Segmented` navega con flechas, `useAnnouncer` anuncia.
- `public/` tiene manifest, `sw.js`, `icons/icon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (tamaños verificados con `sips -g pixelWidth`). En dev el SW **no** se registra.
- `npm run test` corre (0 tests OK). Ninguna dependencia nueva. `PHOTOS` sigue exportado.
- Contraste y tokens exactamente como §4.

### 17.2 WP1 — Hero + El Puente (centerpiece)
**Archivos:** `website/src/home/Hero.tsx`, `website/src/experience/bridge/**`. **Ruta:** `/` y `/es`.
**Instrucciones:** construir §9.1 y todo §10. Reducer puro + tests primero (§10.3–10.4), después el gráfico (§10.8), el layout (§10.7), los drivers (§10.5–10.6) y la a11y (§10.9). Usar primitivas de F: `ForgeCard`/`useHeat`, `Hallmark`, `DimensionLine`, `LiveDot`, `Segmented`, `StartFree`, `useSparks`, `useAnnouncer`, `useCopy`, `useReducedEffects`, `fmtClock`/`fmtTemp`/`fmtDelta`, `DUR`/`EASE`/`coolingEase`, `Pill`. No importar `PHOTOS`. Copy exacto de §9.1 y §10. UI de producto de la WO en inglés con `lang="en"` en `/es` (`FLAGS.productUiEs`).
**Aceptación:**
- `npm run test` pasa con los casos de §10.4; el reducer no importa React ni DOM.
- A 1440×900 el H1 entra en 2 líneas (EN y ES) y el instrumento completo queda en el primer viewport; a 390 no hay scroll horizontal y el stepper funciona como camino principal.
- Autoplay una sola vez (~4.3 s) al ≥50 % en vista; secuencia y tiempos de §10.5; 16 chispas en el cruce; LED del H1 enciende; WO-2041 se forja y se sella "OPENED ITSELF · ≤ 60 S"; nunca aparece una afirmación en segundos sobre falla→WO.
- Juego libre completo: arrastre (solo el handle captura el puntero), teclado del range (incl. PageUp/PageDown ±5), stepper, 3 escenarios con los resultados de §3 (puerta con min 2 → WO normal; con min 3 → "LOGGED · 2 < 3"; combustible → "LOGGED · 1 < 2"), regla apagada, duplicado, alarma despejada con WO abierta, ciclo Schedule → Start → Complete con temple, cierre con "Fields typed by hand: 0", "Run it again", tabla alternativa, reset.
- Efectos reducidos: arranca en el cuadro final, todo instantáneo, sin chispas ni bead.
- A11y: orden de Tab de §10.9, `aria-valuetext`, anuncios coalescidos (nunca por frame), foco visible en el handle por proxy, targets ≥44 px en táctil.
- Cero renders de React por frame (verificar con React DevTools Profiler o contando renders con un ref en dev y retirarlo).
- Presupuesto de rojo: en el viewport del hero solo CTA primario, zona de alarma y la WO (badge+sello).
- Greps de §18 limpios para sus archivos; `tsc` sin errores propios; `vite build` OK; ≤26 KB gz.

### 17.3 WP2 — La Forja
**Archivos:** `website/src/home/Forge.tsx`, `website/src/experience/forge/**`. **Ruta:** `/` (y `/es`), `#forge`.
**Instrucciones:** construir §9.3. Timeline declarativo en `experience/forge/timeline.ts` (pasos `{ at, kind, … }` de la tabla de coreografía), reproducido con timeouts limpiables + cronómetro rAF por ref. Factura, firebox y WO en componentes separados dentro de `experience/forge/`. Drag a mano con pointer events (solo puntero fino) y botón como camino universal. Selector de muestra solo con `FLAGS.esInvoiceSample`. Reusar datos de `INVOICE_LINES`/`EXTRACT_CHIPS` del Hero viejo (leer la copia prístina o el `home/Hero.tsx` original antes de que WP1 lo reescriba; los datos están en §9.3).
**Aceptación:**
- Forjado de 3.1 s **reales** (cronómetro termina en 3.1 s ±0.05) con la coreografía de §9.3; 8 chispas solo en el total; `aria-busy` correcto; anuncio final EN/ES.
- Autoplay una vez al ≥50 % en vista; "Forge again" repite; arrastre al firebox forja y fuera del firebox vuelve; en táctil no hay arrastre y nada atrapa el scroll.
- Firebox es el único objeto oscuro del sitio; naranja solo en movimiento; la card vuelve a blanca en 900 ms.
- Mobile 390: orden apilado de §9.3, sin scroll horizontal. Reducido: estado final estático.
- Sin "Factura (ES)" visible con el flag apagado. Proveedor ficticio. UI de la WO en inglés (`lang="en"` en `/es`).
- `tsc`/build OK; greps limpios; ≤10 KB gz.

### 17.4 WP3 — Producto (tabs + mocks) y página Features
**Archivos:** `website/src/home/ProductTabs.tsx`, `website/src/home/mocks.tsx`, `website/src/home/FlowStory.tsx` (borrarlo cuando nada lo importe; F ya lo saca de Home), `website/src/pages/Features.tsx`, `website/src/features/**`. **Rutas:** `/` (`#product`), `/features`, `/es/features`.
**Instrucciones:** §9.4 (tabs, re-tono claro de **todos** los mocks, datos ficticios, `NoticesMock` y `UnitProfileMock` nuevos, pulso finito del mapa) y §11 completo (estructura, índice sticky/scrollspy, áreas, soporte, `DayReplay`, `UnitDiagram`, integraciones honestas, CTA). `BridgeMini` en `features/`. Exportar desde `mocks.tsx` los mismos nombres que hoy (`Spark`, `Rail`, `MockHeader`, `BrowserFrame`, `WorkOrdersMock`, `DvirMock`, `PmMock`, `ColdChainMock`, `LiveMapMock`, `PartsMock`, `ReportsMock`) + `NoticesMock`, `UnitProfileMock`.
**Aceptación:**
- Ningún hex literal ni color dark en `mocks.tsx`; un solo dato caliente por mock; sin nombres reales (FleetPride, TA Truck Service, R&D Truck Repair, Speedco, etc.); sin SMIL `indefinite`.
- Tabs: un solo tablist ARIA con roving tabindex (←→ Home End) sobre 8 tabs en dos grupos; caption por tab; aviso de UI en inglés en `/es`.
- Features: índice sticky con `aria-current` y scrollspy; chips en mobile; claims exactamente de §11 (DVIR→WO "one click", PM reset solo para PM, "≤ 60 s", sin TMS/QuickBooks/fuel cards/proveedores).
- `DayReplay`: range nativo 06:00–21:00, PageUp/PageDown por eventos, `aria-valuetext`, "Play the day" pausable de 15 s, reducido sin animación, etiqueta "Example day · demo data".
- `UnitDiagram`: zonas enfocables con tarjeta WCAG 1.4.13 y lista espejo.
- 1440 y 390 sin scroll horizontal; ES completo; `tsc`/build OK; greps limpios; chunk de Features ≤45 KB gz.

### 17.5 WP4 — Narrativa del Home
**Archivos:** `website/src/home/InstrumentBand.tsx`, `website/src/home/PlatformDiagram.tsx`, `website/src/home/Bilingual.tsx`, `website/src/home/Compare.tsx`, `website/src/home/PriceBand.tsx`, `website/src/home/FinalCta.tsx`. **Ruta:** `/` y `/es` (`#proof`, `#platform`, `#bilingual`, `#compare`, `#price`, `#start`).
**Instrucciones:** §9.2, §9.5, §9.6, §9.7, §9.8, §9.9 con su copy exacto. `PROOF` y `lib/pricing` como únicas fuentes. `PlatformDiagram`: geometría nueva, un solo cable rojo, beads finitos, foco/hover en entradas. `FinalCta`: línea que aterriza en la llave, ratchet ×3, chispas sincronizadas con `MARK_HEX_RING`, marca como botón. "Talk to us" solo con `contactHref()`.
**Aceptación:**
- Copy idéntico a §9 en EN y ES; ninguna mención de QuickBooks, TMS, fuel cards, proveedores, "two-way", "native Spanish app".
- `Bilingual`: toggle local (radiogroup) que cambia la card campo por campo, nota del técnico intacta con `lang="es"`, tag "Preview/Vista previa", link al otro idioma correcto.
- `PriceBand`: totales correctos en 10, 16, 17, 100, 300 y 500 unidades ($49 mínimo, notas condicionales), `Odometer` sin layout shift, `aria-valuetext`.
- `Compare` sin rojo; `InstrumentBand` con placa clara y fecha.
- `FinalCta`: chispas exactamente en los snap-backs (6 por burst), nada se repite solo; reducido estático.
- ≤3 zonas rojas por viewport en cada sección; 1440 y 390 sin scroll horizontal; `tsc`/build OK; greps limpios.

### 17.6 WP5 — Pricing
**Archivos:** `website/src/pages/Pricing.tsx`, `website/src/pricing/**`. **Rutas:** `/pricing`, `/es/pricing` (y `#calculator`, `#faq`).
**Instrucciones:** §12 completo. Placas claras (nada oscuro). Calculadora con `.rs-range` + `Odometer` + `lib/pricing`. Riel de 30 días sellado (horizontal/vertical). FAQ con `details/summary` accesible y las dos preguntas nuevas. Enterprise sin email → variante de §12.1.
**Aceptación:**
- Precios desde `lib/pricing.ts` (ninguna constante duplicada); casos 10/16/17/100/300/500 correctos.
- `#calculator` deep-link funciona desde el Home (`/pricing#calculator` y `/es/pricing#calculator`, también con carga lazy).
- Teclado: range (±5, PageUp/Down ±50), FAQ operable con Enter/Espacio; foco visible.
- Copy EN/ES exacto; gate del FAQ de reefers marcado en el código con un comentario `// GATE: confirmar con el dueño (§19)`.
- 1440/390 sin scroll horizontal; ≤3 zonas rojas por viewport; `tsc`/build OK; greps limpios; chunk ≤45 KB gz.

### 17.7 WP6 — About
**Archivos:** `website/src/pages/About.tsx`, `website/src/about/**`. **Rutas:** `/about`, `/es/about` (y `#contact`, `#rig`).
**Instrucciones:** §13 completo. `RigElevation` a partir de la geometría de `frontend/src/components/TruckDiagram.tsx` (copiar paths, no importar del frontend), línea de acero, callouts, nube de revisión opcional, versión mobile con lista. Marca 160 px como botón con chispas. Valores como hoja técnica. Contacto condicional.
**Aceptación:**
- Elevación legible a 1440 y 390 (sin scroll horizontal; callouts como lista en mobile), `role="img"` con resumen + lista espejo, sin parecer clip-art (trazos uniformes, proporciones de §13, alineaciones limpias).
- Historia EN intacta + ES de §13; `PROOF` con fecha.
- Sin fotos; sin "Contact" que apunte a sí mismo sin email (el bloque no se renderiza si `contactHref()` es null).
- Reducido estático; `tsc`/build OK; greps limpios; chunk ≤45 KB gz.

---

## 18. Checks automáticos y QA final

Correr desde `website/` (cada paquete sobre sus archivos; F sobre todo al final de su fase):
```sh
# 1) motion: usar m.*, nunca motion.* ni useReducedMotion fuera de effects.tsx
grep -rnE "\bmotion\.(div|span|p|h[1-6]|a|button|ul|ol|li|section|article|header|footer|aside|nav|main|figure|svg|path|g|circle|rect|line|polyline|text|img|label|input|dl|dt|dd)\b" src
grep -rn "useReducedMotion" src | grep -v "components/effects.tsx"
grep -rnE "\b(drag|layoutId|layout)=" src
# 2) color: sin hex en TSX (salvo sparks), sin paleta default de Tailwind, sin brand-bright como texto
grep -rnE "#[0-9a-fA-F]{3,8}\b" src --include=*.tsx | grep -v "components/sparks.tsx"
grep -rnE "\b(text|bg|border|fill|stroke|ring|from|to|via|outline|decoration)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-[0-9]{2,3}" src
grep -rn "text-brand-bright" src
# 3) loops infinitos
grep -rnE "repeatCount=\"indefinite\"|repeat: ?Infinity|infinite" src
# 4) verdad y nombres (case-sensitive)
grep -rnE "Samsara|Motive|Geotab|Fullbay|TrackFleet|SquareRigger|Fleetio|FleetPride|Speedco|TA Truck|FinditParts|PartsTech|QuickBooks|Sysco|Whole Foods|Carrier Lynx|Thermo King|\bLynx\b|Traccar|R&amp;D Truck|R&D Truck" src
grep -rniE "two-way|dos vías|bidirectional|any TMS|fuel card|tarjetas de combustible|parts suppliers|native spanish|español nativo|seconds later|segundos después" src
# 5) fotos externas
grep -rnE "PHOTOS|unsplash" src | grep -v "src/config.ts"
```
Falsos positivos (anclas tipo `#faded`, palabras como "infinite" en comentarios) se justifican en el resumen del paquete.

**QA final (orquestador, después de los 6 paquetes):** `npx tsc --noEmit -p .` y `npm run build` (al `dist/` real) sin errores; tamaños contra §16.1; las 9 rutas EN/ES a 1440×900, 1024×700 y 390×844 sin scroll horizontal ni errores de consola; recorrido solo con teclado del Home completo; efectos reducidos (toggle y SO); contar zonas rojas por viewport; leer todo el ES con la guía §8.2; en un build servido por https verificar que el SW registra y que `/` funciona offline después de una visita; videos del Home: el del hero aparece después de load, da 3 vueltas, queda quieto y se pausa con su botón (y no existe con efectos reducidos ni a menos de 768 px); el demo no pide ningún video antes del click y los capítulos saltan; en un navegador sin VP9 (o con el WebM bloqueado) los dos reproducen el MP4; ningún archivo de `/media/` ya publicado cambió de contenido (lo nuevo va con `.v2`, §9.2b).

---

## 19. Preguntas abiertas para el dueño
1. **Email (y teléfono) de contacto** para "Talk to us" (volumen 300+, migraciones de Premium). Sin esto no se muestra ningún camino de contacto.
2. **Números de prueba y fecha:** confirmar 430 unidades (140 tractores · 290 tráilers), 5 terminales, 94.2 % flota segura (+1.8 pts) y el corte "Nov 2026".
3. **Precio — tres planes decididos (2026-12-01):** Basic $2 (mín. $29), Fleet $3 (mín. $49), Premium $5 (mín. $99); Premium reemplaza a Enterprise. Falta confirmar el volumen desde **300** unidades y "unidades archivadas no se cobran".
3b. **El producto y los planes:** el sitio ya anuncia lo que separa a cada plan (Basic sin cadena de frío, sin escaneo con IA y sin mapa; Premium con IA sin tope, migración, onboarding y soporte prioritario). Confirmar que la app lo respeta (permisos por plan, tope de IA) antes de publicar: es la regla de verdad de §2.
4. **Español hoy:** ¿hay onboarding y soporte en español? (activa `FLAGS.spanishSupport`).
5. **OEMs de reefer:** ¿aprobación para nombrar públicamente las marcas de reefer? (activa `FLAGS.namedReeferOems`; por defecto "OEM reefer telematics").
6. **Escaneo en español:** validar el escáner con ≥3 facturas reales en español antes de activar `FLAGS.esInvoiceSample`.
7. **Cadena de frío en el plan de $3:** incluida en Fleet y Premium, no en Basic (2026-12-01). Si "Cold Chain Control" se vuelve add-on, Pricing, FAQ y Compare cambian el mismo día. Confirmar también la respuesta del FAQ "Do I need anything for my reefers?" (suscripción OEM a cargo del cliente).
8. **Tagline en español — RESUELTO (2026-11-29, decisión del dueño):** "Tu flota, forjada como se debe."
9. **Proveedores ficticios:** OK con Brazos Diesel Works, Taller Hermanos Ruiz, Northline Reefer Service y Mesa Truck & Trailer (si alguno coincide con un negocio real cercano a clientes, renombrar).
10. **Dominio final** (`APP_URL` apunta a un host sslip.io; los mocks muestran `app.rigsmith.com`): define canonical/hreflang y el futuro HSTS.
11. **Revisión del español** por un revisor nativo de taller en EE. UU. antes de publicar (el registro del sitio es tuteo neutro, no voseo).
