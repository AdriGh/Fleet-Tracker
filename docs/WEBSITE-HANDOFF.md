# Traspaso: sitio claro + app de escritorio (de la Mac a Windows)

Fecha: 2026-11-30. Este documento resume en qué quedó el rediseño del sitio de
marketing (`website/`) y la app de escritorio (`desktop/`), y cómo seguir en otra
máquina. La **fuente de verdad del diseño es `docs/WEBSITE-LIGHT-REDESIGN.md`** (la spec).
El estado detallado del QA está en `handoff-website/qa/STATUS.md` (generado al
empaquetar; carpeta temporal, se borra al terminar).

---

## 1. Qué hay en el paquete

| Ruta | Qué es |
|---|---|
| `website/` | El sitio rediseñado completo: tema claro "Forged in Light", EN + ES (`/es`), El Puente (reefer → orden de trabajo), La Forja, Features, Pricing, About, PWA. **Reemplaza la carpeta entera** (se borró `src/home/FlowStory.tsx`). |
| `desktop/` | App de escritorio con Electron 45 para Mac y Windows (ver `desktop/README.md`). |
| `docs/WEBSITE-LIGHT-REDESIGN.md` | La spec: tokens, copy EN/ES, reglas de verdad, movimiento, accesibilidad, propiedad de archivos, checks. |
| `docs/WEBSITE-HANDOFF.md` | Este documento. |
| `.dockerignore` | Agrega `desktop` (no entra a la imagen Docker del producto). |
| `handoff-website/` | Temporal: resultados del QA (`qa/`), la herramienta de capturas (`tools/shot.mjs`, funciona con Chrome o Edge en Windows) y el digest de la API compartida. |

No incluye `node_modules`, `website/dist`, `desktop/site` ni `desktop/out` (se regeneran).

## 2. Estado

**Cierre en Windows (2026-11-30, branch `website-light-redesign`)** — los pendientes 1–4 de abajo
están hechos; falta solo el push (5), a decisión del dueño.
- Las 58 tareas de F y WP1–WP5 ya estaban completas en los 42 archivos del corte (revisadas una
  por una contra el código; ninguna a medias). Se hicieron WP6 (About: CQ-06-b, PV-10-b, CQ-05-b,
  CQ-09-b) y AX-02 (`styles.css` + `data-sticky-bar`). 63/63.
- Compuerta §18: `tsc` limpio, 49/49 tests, greps de §18 vacíos, build OK; JS inicial 147.3 KB gz,
  CSS 14.8, Features 14.0, About 9.2, Pricing 8.2. Las 10 rutas EN/ES a 1440×900, 1024×700 y
  390×844 sin scroll horizontal y con consola limpia; Tab y Shift+Tab completos en `/` y
  `/features` sin controles tapados; efectos reducidos (SO y toggle) en cuadro final sin
  animaciones; SW: `/`, `/es`, `/features` y `/es/about` cargan offline tras una visita; un chunk
  viejo recarga una vez y después muestra el panel de error con nav y footer.
- App de escritorio: `npm run package:win` + `npm run smoke` OK (9 rutas, CSP, red, 404/403, link
  externo). El smoke se colgaba en Windows (la ventana oculta no pintaba): arreglado en
  `desktop/main.js`, solo para el modo de pruebas.
- SPEC-SYNC aplicado en la spec (§4.1, §7.1, §7.3, §9.1, §10.7, §14.2, §14.5, §15.1, §16.1,
  §17.1.c); los bloques de `styles.css`, `sw.js` y `nginx.conf` coinciden byte a byte con los archivos.
- Sigue pendiente del dueño: ES-REVIEW de los strings nuevos (ver `STATUS.md`) y las preguntas de §7.
  `handoff-website/` ya se puede borrar cuando no haga falta como referencia.

**Hecho y verificado (en la Mac)**
- Foundation (tokens, primitivas, i18n, Nav/Footer, PWA) y los 6 paquetes de trabajo:
  cada uno construido, revisado por un agente independiente y corregido.
- Antes del QA global: `tsc` limpio, 49 tests OK, build OK y tamaños dentro del
  presupuesto de §16.1 (JS inicial 147.9 KB gz de 160; CSS 14.9 de 18; Features 14,
  Pricing 8.3, About 9.5 de 45 cada una). Los greps de §18 dan limpio.
- QA global en 8 dimensiones (visual Home, páginas, accesibilidad, copy y español,
  performance/PWA/nativo, movimiento y rojo, código, dirección de arte): 68 hallazgos →
  **55 confirmados** por verificadores escépticos, 12 refutados, 1 depende del dueño.
  El triage los redujo a 44 problemas raíz y 63 tareas por dueño de archivo
  (0 bloqueantes, 16 mayores, 47 menores).
- Correcciones del QA: **se cortaron a la mitad** (la laptop no daba más). Seis
  correctores (Foundation y WP1–WP5) dejaron cambios en 42 archivos sin llegar a reportar;
  About (WP6), la integración (AX-02) y la compuerta final no corrieron. Detalle y lista de
  archivos en `handoff-website/qa/INTERRUPTED.md`; las 63 tareas, en `handoff-website/qa/STATUS.md`.
- App de escritorio: Mac (`.app`, `.dmg`, `.zip`) y Windows (`.zip` con `Rigsmith.exe`)
  construidas y probadas con el sitio **anterior** a las correcciones del QA.

**Pendiente (en orden)**
1. Revisar y terminar las 63 tareas del QA: `STATUS.md` las lista todas como pendientes,
   pero muchas ya están hechas o a medias en los 42 archivos de `INTERRUPTED.md`. Luego
   About (WP6) y la integración AX-02 (foco con Shift+Tab debajo del nav fijo: regla en
   `styles.css` + atributo en la barra de chips de Features).
2. **Compuerta final de la spec §18:** `npx tsc --noEmit -p .`, `npm run test`, greps de
   §18, `npm run build`; las 10 rutas EN/ES (incluidas las 404) a 1440×900, 1024×700 y
   390×844 sin scroll horizontal ni errores de consola; recorrido con teclado del Home;
   efectos reducidos (sistema y toggle del footer); tamaños contra §16.1.
3. Reempaquetar la app de escritorio con el sitio final: `npm run package:win` en Windows
   (`npm run package:mac` solo en una Mac) y `npm run smoke`.
4. Actualizar la spec donde el QA cambió decisiones (ver "SPEC-SYNC" en `STATUS.md`).
5. Commit en un branch y, si quieres, push (con el branch en GitHub también se pueden
   usar sesiones de Claude Code en la nube).

## 3. Preparar Windows

1. Descarga el zip `rigsmith-website-handoff-2026-11-30.zip` y extráelo (clic derecho →
   *Extraer todo*). Queda la carpeta `rigsmith-website-handoff-2026-11-30`, por ejemplo en
   Descargas.
2. En la app de **Claude** → pestaña **Code**, abre una sesión nueva en la carpeta donde
   tienes (o quieres tener) el repo `AdriGh/Fleet-Tracker`. Si no lo tienes clonado, crea
   una carpeta vacía (por ejemplo `C:\dev\rigsmith`) y abre la sesión ahí.
3. Pega el prompt de §6. La sesión instala lo que falte, clona el repo si hace falta,
   crea un branch, copia el paquete, hace commit y sigue con lo pendiente.

Si prefieres instalar las herramientas tú (PowerShell):
```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
```
Node.js ≥ 22.12 (lo pide Electron 45). Para las capturas del QA sirve Google Chrome o el
Microsoft Edge que ya trae Windows (`handoff-website/tools/shot.mjs` busca los dos).

## 4. Comandos

```sh
# Sitio (dentro de website/)
npm ci
npm run dev -- --port 5175      # http://localhost:5175 (EN) y /es
npm run typecheck
npm run test
npm run build                   # website/dist

# App de escritorio (dentro de desktop/)
npm ci
node node_modules/electron/install.js   # baja el binario de Electron (~100 MB, una vez)
npm run site                    # compila website/ y lo copia a desktop/site
npm start                       # abre la app
npm run smoke                   # prueba automática (9 rutas, CSP, red, links externos)
npm run package:win             # out/Rigsmith-win32-x64/Rigsmith.exe + .zip

# Capturas para QA (desde la raíz del repo)
node handoff-website/tools/shot.mjs http://localhost:5175/ shot.png --size 1440x900,390x844
```

## 5. Decisiones ya tomadas (no volver a discutir)

- Tagline en español: **"Tu flota, forjada como se debe."** (dueño, 2026-11-29).
- Copy público en español: **tuteo neutro** (nunca voseo), vocabulario de taller de EE. UU. (§8.2).
- Nativo: **Electron** (no Tauri). La PWA queda además, instalable desde el navegador.
- La app de escritorio abre la primera vez en el idioma del sistema; el sitio web nunca
  redirige por idioma (solo muestra la barra "¿Prefieres español?").
- Presupuesto de rojo (§4.4): se cuenta **por rol** (CTA primario, zona de alarma,
  selección), máximo 3 por viewport; el logo no cuenta.
- El slider de precio del Home va de 10 en pasos de 5 (§9.8): 16 y 17 no se pueden elegir.
- En El Puente, tras completar la orden a 1440×900 el cierre puede quedar bajo el pliegue.
- Lo que depende del dueño (§19) no es un bug: email de contacto vacío, flags apagados,
  números de prueba, precios, nombres de OEM, proveedores ficticios, dominio, revisión
  nativa del español.

## 6. Prompt para la sesión nueva en Windows

```text
Vengo de una sesión de Claude Code en una Mac y quiero seguir aquí, en Windows, con el
rediseño del sitio de marketing de Rigsmith (website/) y su app de escritorio (desktop/).
El paquete con todo está extraído en la carpeta rigsmith-website-handoff-2026-11-30
(búscala en Descargas; si no la encuentras, pregúntame dónde está).

1) Instala lo que falte en esta PC: Git y Node.js >= 22.12 (con winget). Para capturas
   sirve Chrome o Edge.
2) Prepara el repo en esta carpeta: si no está el repo AdriGh/Fleet-Tracker, clónalo de
   https://github.com/AdriGh/Fleet-Tracker. Crea el branch website-light-redesign. Si hay
   cambios sin commitear en website/, pregúntame antes de seguir. Copia del paquete:
   website/ (reemplaza la carpeta entera), desktop/, docs/WEBSITE-LIGHT-REDESIGN.md,
   docs/WEBSITE-HANDOFF.md, .dockerignore y handoff-website/. Muéstrame git status y haz
   un commit.
3) Lee docs/WEBSITE-HANDOFF.md, handoff-website/qa/INTERRUPTED.md y
   handoff-website/qa/STATUS.md (la spec, fuente de verdad, es
   docs/WEBSITE-LIGHT-REDESIGN.md) y sigue con lo pendiente:
   - en website/: npm ci, npm run typecheck, npm run test y npm run build;
   - termina el QA: las correcciones se cortaron a la mitad, así que revisa cada tarea de
     STATUS.md contra el código actual (hecha / a medias / sin empezar) y complétala;
     después About (WP6), la integración AX-02 y la compuerta final de la spec §18 (todas
     las rutas EN/ES a 1440x900, 1024x700 y 390x844, consola limpia, teclado, efectos
     reducidos, tamaños de §16.1), mirando capturas hechas con
     handoff-website/tools/shot.mjs;
   - en desktop/: npm ci, node node_modules/electron/install.js, npm run package:win y
     npm run smoke -- --app=out/Rigsmith-win32-x64/Rigsmith.exe;
   - actualiza la spec según "SPEC-SYNC" de STATUS.md.
Muéstrame capturas y un resumen al final. No hagas push sin preguntarme.
```

## 7. Preguntas abiertas para el dueño (spec §19)

1. Email (y teléfono) de contacto: sin él no aparece "Talk to us" ni el link "Contact" del footer.
2. Números de prueba y fecha (430 unidades, 140 tractores · 290 tráilers, 5 terminales, 94.2 %, "Nov 2026").
3. Precio: mínimo de $49, Enterprise desde 300 unidades, unidades archivadas gratis.
4. ¿Hay onboarding y soporte en español? (activa `FLAGS.spanishSupport`).
5. ¿Se pueden nombrar públicamente las marcas de reefer? (`FLAGS.namedReeferOems`).
6. Validar el escáner con ≥3 facturas reales en español antes de `FLAGS.esInvoiceSample`.
7. ¿La cadena de frío sigue incluida en el plan de $3?
9. ¿OK con los proveedores ficticios (Brazos Diesel Works, Taller Hermanos Ruiz, Northline Reefer Service, Mesa Truck & Trailer)?
10. Dominio final (`APP_URL` hoy apunta a un host sslip.io).
11. Revisión del español por alguien nativo de taller en EE. UU. antes de publicar.

Para distribuir la app de escritorio fuera de tus máquinas: certificado de firma de
código (Windows) y Developer ID + notarización de Apple (Mac).
