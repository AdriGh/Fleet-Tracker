# Demo del Home — guion y especificación (fuente única de verdad)

Video de producto de ~56 s para la sección "Demo" del Home de rigsmith (sitio de marketing en `website/`).
Mezcla 3 tomas de ambiente generadas con IA (sin texto, sin logos) con escenas de producto hechas en
código (HTML/SVG renderizado cuadro por cuadro). Dos versiones: inglés (EN) y español (ES). Sin audio.

## 1. Formato
- 1920×1080, 30 fps, H.264 High, yuv420p, `-movflags +faststart`, sin pista de audio (`-an`).
- CRF ~20 (preset slow). Meta: ≤ 12 MB por idioma. También WebM VP9 (CRF ~34, `-b:v 0`, 2 pasadas si hace falta).
- Póster por idioma: 1280×720 en WebP (≤ 80 KB) y JPEG de respaldo, tomado del momento en que la WO
  ya se forjó en P1 (sin botón de play: el botón lo pone el sitio, abajo a la izquierda; esa esquina va
  libre, ver §3).
- Capítulos WebVTT por idioma (`chapters-en.vtt`, `chapters-es.vtt`) con los tiempos FINALES del armado.
- Transcripción/descripción por idioma en JSON (`transcript-en.json`, `transcript-es.json`): una entrada por
  capítulo con `start`, `title` y `text` (lo que se ve, en una o dos oraciones). El sitio la muestra como
  texto alternativo (WCAG 1.2.1) y como lista de capítulos clicables.

## 2. Línea de tiempo (segmentos y fundidos)
Cada segmento se renderiza aparte; el armado los une con fundidos cruzados de 0.5 s (`xfade=fade`).
Duración total = suma − 5 × 0.5 = 59 − 2.5 = 56.5 s.

| # | Segmento | Duración | Fuente |
|---|---|---|---|
| A1 | Noche, 2:14 a.m.: el reefer falla | 5.0 s | clip IA `a1` + overlay `t1` |
| P1 | El Puente: la falla abre la WO | 16.0 s | composición `p1` |
| A2 | Amanecer en el taller | 5.0 s | clip IA `a2` + overlay `t2` |
| P2 | El taller la cierra | 20.0 s | composición `p2` |
| A3 | De vuelta en la ruta | 5.0 s | clip IA `a3` + overlay `t3` |
| END | Cierre de marca | 8.0 s | composición `end` |

Los clips IA llegan como MP4 1080p (A1, A2, A3) de 5 s: tomas generadas con IA, sin texto, sin logos y
sin marcas reconocibles. No están en el repo (pesan y no son código): ver `README.md`, sección "Clips IA".
Gradación de los clips IA en el armado: leve desaturación y frío (ej. `eq=saturation=0.85:contrast=1.02`
+ `colorbalance` hacia azul acero en sombras), sin aplastar negros. Mismo tratamiento en las tres.

## 3. Lenguaje visual (tiene que verse como el producto y como el sitio "Forjado en luz")
Leer antes de diseñar: `website/src/styles.css` (tokens), `website/src/home/instrument.tsx`,
`website/src/home/mocks.tsx`, `website/src/experience/bridge/` (model.ts, HeatChart.tsx, ShopBoard.tsx,
BridgeRule.tsx, Instrument.tsx, copy.ts), `website/src/components/` (Logo.tsx, Odometer.tsx, sparks.tsx,
LiveDot.tsx, Hallmark.tsx), `docs/WEBSITE-LIGHT-REDESIGN.md` §2–§6 y §10.
- Fondo acero claro (`--color-bg`), placas blancas con hairline y sombra fría (`--shadow-plate`),
  grilla de plano tenue (`.rs-grid`), radios 22/28.
- Tinta `#18181b`, muted `#52525b`, faint `#6b6b76`. Rojo de marca (`--color-brand` / `brand-bright`)
  SOLO para: el cruce de la alarma, el badge FROM REEFER FAULT y nada más por cuadro (≤ 3 zonas).
- Calor (`heat` naranja) solo en movimiento, < 1.2 s, en bordes/trazos/chispas; se enfría con Newton
  (τ = 0.30 s cool, 0.12 s quench).
- Tipos: Space Grotesk (titulares y números grandes), Geist (texto), Geist Mono (labels en mayúsculas
  con tracking .16em, datos, horas). Fuentes locales: los woff2 de `@fontsource-variable`, copiados en
  `fonts/` con sus licencias.
- Escala de video: texto de cuerpo ≥ 28 px, labels ≥ 20 px, titulares 72–96 px. Nada de letra chica de UI.
- Movimiento con nombre (spec §6.2): Reveal, Sweep, Strike (120 ms), Cool (900 ms), Stamp, Trip (≤ 16
  chispas), Bead (600 ms), Quench (360 ms), Roll (dígitos tipo odómetro). Easings: strike
  cubic-bezier(.2,0,0,1), reveal (.16,1,.3,1), out-soft (.2,.7,.2,1). Cámara: a lo sumo un empuje lento
  (scale 1 → 1.04) por escena; sin giros 3D, sin blur animado.
- Etiqueta de demo en cada escena de producto: EN "Demo data · time compressed" — ES "Datos de demo ·
  tiempo comprimido". Va arriba, en la cabecera de la placa, como en el instrumento del hero del sitio
  (`experience/bridge/Instrument.tsx`): la pastilla `tag` de `ui.ts` (mono en mayúsculas, faint sobre
  surface-2), primera a la izquierda, y después el LiveDot con el eyebrow. Entra con la placa, antes que
  cualquier dato, y no se mueve más: cuando la placa se condensa a la derecha para el título, queda en el
  mismo lugar, arriba a la izquierda, alineada con el título (la placa condensada no tiene ancho para ella).
- Esquina inferior izquierda libre en las escenas de producto (el póster sale de P1): ahí el sitio pone el
  botón de play, que desde 640 px de ancho tapa hasta el 46 % del ancho × 22 % del alto del cuadro
  (x ≤ 883, y ≥ 842 a 1920×1080). Ahí no va ninguna etiqueta, eje ni dato: el gráfico de P1 termina, con
  sus tiempos, en y 822. Más angosto, el botón es un círculo de 60 × 60 px desde la esquina, que en
  proporción crece: por debajo de ~490 px de ancho toca la esquina del eje de P1 (el "00:00"; más chico,
  también el "30", la línea base y, a 320 px, "00:45" y "Setpoint 34.0 °F"), con letra de 3 a 5 px a esos
  anchos. Liberarla pediría achicar el gráfico ~25 %: queda así (README, "Decisiones tomadas"). Al
  reproducir no hay botón: los controles nativos tapan la franja de abajo.
- La UI del producto (gráfico, tarjetas, tablero) va en inglés en las dos versiones (la app no tiene
  español todavía). Solo los títulos, subtítulos y el label de demo se traducen en ES.

## 4. Reglas de verdad (no negociables; spec §3 del sitio)
- Falla → WO: "opens itself" / "se abre sola", "within one alert cycle (≤ 60 s)". Nunca "instantly",
  "seconds later", "al instante", "segundos después", ni un cronómetro sobre falla → WO.
- La WO de reefer muestra setpoint, return y mode + la acción del operador. Nada de suction, discharge,
  refrigerante ni códigos OEM.
- Alarma: "Temp deviation · sev 3" cuando |return − setpoint| ≥ 8 °F ("Alarm at +8 °F").
- Escaneo de facturas: "about 3 seconds" / "unos 3 segundos"; la animación del escaneo dura 3.1 s reales.
- Sin control two-way, sin nombres de competidores, OEMs de reefer, marcas de camiones ni vendors reales.
- Nombres ficticios oficiales: Northline Reefer Service (dealer), Brazos Diesel Works, Mesa Truck & Trailer,
  técnico L. Cordero, manager M. Rivas. Unidades ficticias: Trailer 4127 (la del reefer), Tractor 212,
  Trailer 3310, Tractor 118. WO del reefer: #1042.
- Sin precios del plan ni dominio/URL en el video.
- La etiqueta de demo (§3) se ve siempre que haya datos de producto en cuadro: nunca tapada, nunca oculta
  y nunca en la franja de abajo, que tapan el botón de play del sitio y los controles del reproductor.

## 5. Escenas

### A1 + overlay t1 (5.0 s) — "2:14 a.m."
Clip IA: reefer blanco de noche bajo la lluvia, empuje lento hacia la unidad; la luz roja del panel parpadea.
Overlay (transparente, abajo a la izquierda, con un velo oscuro degradado solo detrás del texto):
- eyebrow mono: `02:14 · TRAILER 4127`
- título display (blanco): EN "A reefer faults at 2:14 a.m." — ES "Un reefer falla a las 2:14 a.m."
Entra con Reveal a 0.4 s, sale con fade en el último 0.5 s (lo cubre el fundido).

### P1 (16.0 s) — "El Puente"
- 0.0–1.0 Placa blanca entra (Reveal) sobre la grilla de plano, con la etiqueta de demo al comienzo de la
  cabecera. Eyebrow: `COLD CHAIN · TRAILER 4127 · LIVE` con LiveDot.
- 1.0–6.0 HeatChart: la línea de return se dibuja de izquierda a derecha (eje 00:00 → 02:14), setpoint
  34.0 °F punteado faint, umbral 42.0 °F (= +8 °F) en hairline con label "Alarm at +8 °F". A la derecha,
  lecturas grandes: RETURN sube con Roll de 34.6 °F a 42.3 °F; SET 34.0 °F; MODE Continuous.
- ~5.5 Trip: la línea se pone roja sobre el umbral (relleno rojo tenue bajo la curva), ≤ 16 chispas de
  calor que se enfrían, el chip "Temp deviation · sev 3" entra con Stamp; el LED junto a `02:14` se prende
  rojo con halo que se apaga en 1.2 s (el punto queda rojo mientras dura la alarma).
- 6.7–9.0 Bead: un punto de 6 px recorre un conduit hairline hacia la derecha, rumbo al tablero del taller.
  Label bajo el conduit (mono faint): `Alert cycle · ≤ 60 s`.
- 9.0–13.0 La WO se forja en la columna OPEN del tablero: tarjeta `#1042 · Trailer 4127`,
  "Reefer fault: Temp deviation", prioridad High, badge `FROM REEFER FAULT` (el rojo de la escena),
  filas `Setpoint 34.0 °F · Return 42.3 °F · Mode Continuous` y `Operator action: Check reefer unit
  immediately`. Borde de calor que se enfría en 900 ms (Cool).
- 13.0–16.0 Título grande a la izquierda (Strike por línea):
  EN "The work order opens itself." / sub "Within one alert cycle of the alarm reaching Rigsmith."
  ES "La orden de trabajo se abre sola." / sub "Dentro de un ciclo de alertas desde que la alarma llega a Rigsmith."

### A2 + overlay t2 (5.0 s) — "Amanecer"
Clip IA: el técnico sale del taller hacia el tráiler con la tablet, luz de amanecer.
- eyebrow: `06:40 · SHOP` — ES `06:40 · TALLER`
- título: EN "By dawn, it's already on the board." — ES "Al amanecer, ya está en el tablero."

### P2 (20.0 s) — "El taller la cierra"
- 0.0–1.0 Tablero del taller (placa, con la etiqueta de demo al comienzo de la cabecera) con 4 columnas:
  OPEN · ASSIGNED · IN PROGRESS · COMPLETED, con tarjetas
  de fondo atenuadas: `#1038 · Tractor 212 · PM A service` (badge PM, info), `#1040 · Trailer 3310 ·
  Brake light out` (badge FROM DEFECT, warn), `#1041 · Tractor 118 · Air leak, driver side` (sin badge).
  La #1042 (FROM REEFER FAULT) está en OPEN.
- 1.0–4.0 #1042 pasa a ASSIGNED; entra el mecánico: avatar `LC` + "L. Cordero".
- 4.0–6.5 Pasa a IN PROGRESS.
- 6.5–12.0 La Forja: entra a la derecha una factura (documento) de "Northline Reefer Service" con líneas.
  El Sweep (haz de 1 px rojo + estela suave) baja en 3.1 s reales; cada línea que toca aterriza con Strike
  en "Parts & labor" de la WO: `Return air temp sensor · 1 × $86.40`, `Diagnostic labor · 1.5 h × $125.00`,
  `Shop supplies · $12.50`. El total rueda (Roll) hasta `$286.40`. Label mono: `Read in 3.1 s`.
  (86.40 + 187.50 + 12.50 = 286.40.)
- 12.0–15.0 Pasa a COMPLETED; Quench (el calor colapsa en 360 ms); pill "Completed".
- 15.0–20.0 Título grande:
  EN "Your shop closes it like any other job." / sub "Invoices read in about 3 seconds. Every job on the record."
  ES "Tu taller la cierra como cualquier otro trabajo." / sub "Facturas leídas en unos 3 segundos. Cada trabajo queda registrado."

### A3 + overlay t3 (5.0 s) — "De vuelta en la ruta"
Clip IA: el tráiler sale del taller / se aleja por la ruta al amanecer.
- eyebrow: `08:15 · BACK ON THE ROAD` — ES `08:15 · DE VUELTA EN LA RUTA`
- título: EN "Fixed, on the record, back on the road." — ES "Reparado, registrado y de vuelta en la ruta."

### END (8.0 s) — cierre de marca
Fondo acero claro con la grilla de plano. Entra el logo de Rigsmith (el SVG de `components/Logo.tsx`; la
llave hace el ratchet 1 vez, finito), el nombre, y:
- eyebrow: EN `FLEET MAINTENANCE · SHOP × COLD CHAIN` — ES `MANTENIMIENTO DE FLOTA · TALLER × CADENA DE FRÍO`
- tagline display: EN "Your fleet, forged right." — ES "Tu flota, forjada como se debe."
- línea CTA (mono, sin botón): EN "Start free · 30 days · no card" — ES "Empieza gratis · 30 días · sin tarjeta"
Queda quieto el último 1.5 s.

## 6. Capítulos (tiempos del armado final, con fundidos de 0.5 s)
A1 0.0 · P1 4.5 · A2 20.0 · P2 24.5 · A3 44.0 · END 48.5 (fin 56.5).
| Capítulo | EN | ES |
|---|---|---|
| A1 | 2:14 a.m. — a reefer faults | 2:14 a.m. — un reefer falla |
| P1 | The work order opens itself | La orden de trabajo se abre sola |
| A2 | Dawn at the shop | Amanecer en el taller |
| P2 | The shop closes it | El taller la cierra |
| A3 | Back on the road | De vuelta en la ruta |
| END | Your fleet, forged right | Tu flota, forjada como se debe |
