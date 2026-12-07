# Videos del Home: fuente

Fuente de los dos videos del Home del sitio: el **demo** de 1 minuto (`home/DemoReel.tsx`) y el **fondo
del hero** (`home/HeroBackdrop.tsx`). Lo publicado está en `website/public/media/` (las rutas, en
`website/src/home/media.ts`); esta carpeta sirve para rehacerlo.

Fuente de verdad del demo: [`storyboard.md`](storyboard.md) (escenas, tiempos, textos EN/ES, reglas de
verdad y lenguaje visual). Los comandos se corren desde esta carpeta (`website/video-src/`) y todas las
rutas de este README son relativas a ella.

- No hay rutas de ninguna máquina: las herramientas se buscan solas en los lugares de instalación
  estándar o se fijan con variables de entorno (ver abajo). La lógica de rutas está en `config.mjs` y, para
  el hero, al comienzo de `encode-hero.sh`.
- Lo pesado queda fuera de git (`.gitignore`): `render/` (escenas e intermedios), `clips/` (clips IA,
  default de `RS_CLIPS_DIR`) y `out/` (salida, default de `RS_OUT_DIR`). Si van en otro lado, apuntar las
  variables (o `--a1/--a2/--a3` y `--out`) a una carpeta que no se suba al repo.
- No es parte del sitio: `tsconfig.json` incluye solo `src/`, los tests son `src/**/*.test.ts`, el build
  parte de `index.html` y Tailwind no escanea esta carpeta (`@source not` en `src/styles.css`).

| Archivo | Qué hace |
|---|---|
| `storyboard.md` | Guion y especificación del demo |
| `config.mjs` | Rutas de herramientas y carpetas (env `RS_*` o búsqueda automática), formato (1920×1080, 30 fps) y escenas |
| `index.html`, `comp.css`, `comp.js` | Escenario fijo de 1920×1080. `window.__setup({ scene, lang })` monta una escena y `window.__render(t)` dibuja el cuadro en `t` segundos. `window.__ready` queda en `true` cuando cargaron las fuentes y la escena está montada |
| `render.mjs` | Chromium (playwright-core) cuadro por cuadro → PNG por stdin a ffmpeg (no escribe cuadros en disco) |
| `assemble.mjs` | Normaliza y gradúa los clips IA, les pone los overlays, une todo con fundidos de 0.5 s, escribe lo que usa el sitio y verifica la salida |
| `encode-hero.sh` | Codifica el fondo del hero (MP4, WebM y póster) desde su clip IA |
| `fonts/` | Space Grotesk, Geist y Geist Mono (woff2 de `@fontsource-variable`, con sus licencias OFL) |

Escenas del demo: `p1` (16 s), `p2` (20 s) y `end` (8 s) son opacas; `t1`, `t2` y `t3` (5 s) son
overlays transparentes que van encima de los clips IA `a1`, `a2` y `a3`.

Regla de la composición: **todo es función pura de `t`**. No hay transiciones ni animaciones CSS,
`requestAnimationFrame`, timers ni `Date`; cada cuadro se calcula entero desde `t` (easings del sitio,
enfriamiento de Newton, chispas con física cerrada y semilla fija, odómetros con la semántica de
`Odometer.tsx`). Por eso se puede renderizar cualquier cuadro suelto, en cualquier orden.

## Requisitos

- Node 24 (sin `npm install`: playwright-core se carga por ruta).
- playwright-core y un Chromium (`chrome.exe` o `chrome-headless-shell.exe`).
- ffmpeg con libx264, libvpx-vp9 y libwebp.
- bash para `encode-hero.sh` (en Windows, el de Git).

Variables de entorno (todas opcionales; las rutas relativas son relativas a la carpeta desde donde se corre):

```sh
RS_FFMPEG=/ruta/a/ffmpeg                         # si falta: imageio-ffmpeg de un Python de %LOCALAPPDATA%, o ffmpeg del PATH
RS_PLAYWRIGHT_CORE=/ruta/a/node_modules/playwright-core   # si falta: el instalado junto al repo, o el más nuevo de la caché de npx
RS_CHROME=/ruta/a/chrome                         # si falta: el Chromium más nuevo de la carpeta de navegadores de Playwright
RS_CLIPS_DIR=./clips                             # clips IA: a1.mp4, a2.mp4, a3.mp4 y hero.mp4
RS_HERO_CLIP=./clips/hero.mp4                    # solo encode-hero.sh (default: RS_CLIPS_DIR/hero.mp4)
RS_OUT_DIR=./out                                 # salida del armado y del hero
RS_RENDER_DIR=./render                           # escenas renderizadas
```

Para ver qué encontró: `node -e "import('./config.mjs').then(c => console.log(c.FFMPEG, c.PLAYWRIGHT_CORE, c.CHROME))"`.

## Clips IA

Los planos de cámara son tomas generadas con IA (a partir de fotos fijas también generadas): sin marcas,
logos, texto ni vehículos reconocibles. En el demo, todo el texto lo pone la composición. **No van al
repo** (son medios, no código): se guardan aparte y, para trabajar, se copian en `./clips/` (en
`.gitignore`) con estos nombres, o se apunta `RS_CLIPS_DIR` a su carpeta.

| Archivo | Qué muestra | Cómo llegaron | Lo usa |
|---|---|---|---|
| `a1.mp4` | Un remolque refrigerado estacionado de noche, con lluvia (A1: "2:14 a.m.") | HEVC Main 10, 1920×1080, 24 fps, 5.04 s | `assemble.mjs` |
| `a2.mp4` | Un técnico camina hacia un remolque refrigerado en el portón del taller, al amanecer (A2) | ídem | `assemble.mjs` |
| `a3.mp4` | Un camión con remolque sale a la ruta al amanecer (A3) | ídem | `assemble.mjs` |
| `hero.mp4` | Remolques refrigerados en fila en los andenes de un depósito, de día (fondo del hero) | H.264, 1280×720, 24 fps, 241 cuadros (10.04 s), el último igual al primero | `encode-hero.sh` |

`a1`–`a3` tienen que durar al menos 5.0 s (`assemble.mjs` les normaliza códec, fps y tamaño; ver
abajo). `hero.mp4` necesita al menos 240 cuadros y el primero igual al último, para que la vuelta no
salte. Lo ideal es pedirlos a 30 fps (ver "Decisiones tomadas").

## Vista previa en el navegador

Abrir `index.html?scene=p1&lang=en&t=9.5` (con `&scrub=1` aparece un slider para recorrer la escena).
Escenas: `p1`, `p2`, `end`, `t1`, `t2`, `t3`; idiomas: `en`, `es`.

## Re-renderizar las escenas

```sh
node render.mjs --scene all --lang all --jobs 3        # las 6 escenas × 2 idiomas (~4 min)
node render.mjs --scene p2 --lang es                   # una escena
node render.mjs --scene p1,p2 --lang en,es             # listas separadas por comas
node render.mjs --scene p2 --lang en --from 6 --to 12  # un tramo → render/p2-en-6-12.mp4
node render.mjs --scene p1 --lang en --still 9.5,12    # cuadros sueltos → render/still-p1-en-9.5.png
```

Salida: `render/<scene>-<lang>.mp4` (H.264 yuv420p bt709, CRF 12, intermedio de alta calidad) y
`render/<scene>-<lang>.mov` (PNG RGBA, alfa recta) para los overlays.

## Re-armar el demo (un comando por idioma, ~4 min cada uno)

Con las 6 escenas del idioma ya renderizadas y los clips en `./clips/`:

```sh
node assemble.mjs --lang en
node assemble.mjs --lang es
```

La salida va a `./out/`. Opcional: `--a1/--a2/--a3 <clip>` y `--out <carpeta>` (por defecto
`RS_CLIPS_DIR/aN.mp4` y `RS_OUT_DIR`); `--lang all` arma los dos; `--no-webm` salta el VP9;
`--keep-master` conserva el intermedio `render/master-<lang>.mkv`.

Qué hace, en orden:

1. Revisa los clips IA: cada uno tiene que durar al menos 5.0 s (se tolera ~1 cuadro menos, que se
   completa repitiendo el último); si no, corta con un error que nombra el clip. Informa códec, formato
   de píxel, tamaño, fps y duración de cada uno, y qué le va a normalizar.
2. Normaliza cada clip (llegan HEVC Main 10, 24 fps, 5.04 s): 30 fps (el filtro `fps` repite 1 de cada
   4 cuadros), exactamente 5.0 s y 1920×1080 (si llegara otro tamaño o aspecto, escala para cubrir y
   recorta al centro).
3. Gradúa los tres igual, en RGB de 16 bits (sin perder los 10 bits de origen): desaturación 0.85 con
   los pesos de luma bt709 (como `eq=saturation`), contraste 1.02 con un leve levante de negros
   (≈ `eq=contrast=1.02:brightness=0.012`: el negro de video, 16, queda en 16–17; `eq=contrast=1.02` a
   secas lo bajaría a 13) y `colorbalance` hacia azul acero, sobre todo en sombras. Se cuantiza una sola
   vez: YUV 10 bits para el overlay y yuv420p 8 bits (con tramado) al final.
4. Pone encima el overlay `t1/t2/t3` (PNG con alfa → yuva420p10 bt709, `overlay` en 10 bits).
5. Une A1 → P1 → A2 → P2 → A3 → END con `xfade=fade` de 0.5 s: 59 − 5 × 0.5 = **56.5 s**.
6. Escribe en `./out/`:
   - `demo-<lang>.mp4`: H.264 High 4.1, yuv420p, CRF 20 preset slow, GOP 2 s con keyframes en cada
     capítulo, `+faststart`, sin audio. Si pasara de 12 MB, sube el CRF de a 1.
   - `demo-<lang>.webm`: VP9, CRF 31, `-b:v 0`, `-tune-content film`, 2 pasadas. Es la fuente que ven
     Chrome, Edge y Firefox. Con los ajustes por defecto libvpx alisa el grano de los clips IA (se perdía
     la lluvia fina de A1 y el cielo de A3 quedaba plano) y bajar el CRF casi no lo arregla; `film` sí.
     El storyboard dice "CRF ~34".
   - `poster-<lang>.webp` (1280×720, la mejor calidad que entra en 80 KB) y `poster-<lang>.jpg`:
     el cuadro de 16.5 s (P1 a los 12.0 s, con la WO ya forjada). Sin botón de play: lo pone el sitio,
     abajo a la izquierda, y esa esquina va libre (storyboard §3).
   - `chapters-<lang>.vtt` y `transcript-<lang>.json` (`[{ start, title, text }]`) con los tiempos finales.
   - `contact-<lang>.jpg`: hoja de contacto con un cuadro por segundo y su tiempo (el encabezado lleva
     la duración y los cuadros medidos en el MP4). Es para revisar: no se publica.
7. Verifica: si el intermedio, el MP4 o el WebM no miden 56.5 s y 1695 cuadros, sale con error.

## Codificar el fondo del hero (~15 s)

```sh
bash encode-hero.sh                       # clips/hero.mp4 → out/hero-loop.v1.mp4 y .webm, out/hero-loop-poster.v1.webp y .jpg
bash encode-hero.sh hero-loop.v2          # con otro nombre (contenido nuevo = nombre nuevo, ver abajo)
bash encode-hero.sh hero-loop.v2 "eq=brightness=0.04:saturation=0.9"   # con un filtro de gradación de ffmpeg
```

Se queda con los primeros 240 cuadros (10.0 s a 24 fps: el 241 repite el primero) a 1280×720, sin audio.
MP4 H.264 High CRF 26 (maxrate 1200k, GOP 48, `+faststart`); WebM VP9 CRF 36 en 2 pasadas (el registro
de la primera va a una carpeta temporal); póster = el primer cuadro (WebP calidad 78 y JPEG de respaldo).
El publicado (`.v1`) va sin gradación.

## Valores esperados (los publicados, `.v1`)

| Qué | Valor |
|---|---|
| Demo: duración (MP4 y WebM) | 56.50 s · 1695 cuadros a 30 fps |
| Demo: formato | 1920×1080, H.264 High yuv420p bt709 / VP9 perfil 0, sin audio |
| Demo: peso | MP4 8.73 MB (EN) / 8.85 MB (ES), tope 12 MB · WebM 4.35 MB / 4.44 MB |
| Demo: póster | 1280×720, cuadro de 16.5 s · WebP 41.7 KB / 42.2 KB (tope 80 KB) · JPEG 77.1 KB / 77.6 KB |
| Demo: capítulos | A1 0.0 · P1 4.5 · A2 20.0 · P2 24.5 · A3 44.0 · END 48.5 (fin 56.5) |
| Demo: VTT y JSON | `chapters` 348 B / 369 B · `transcript` 1494 B / 1587 B |
| Hero: duración y formato | 10.0 s · 240 cuadros a 24 fps · 1280×720, sin audio |
| Hero: peso | MP4 556 KB · WebM 192 KB (tope 1.5 MB por formato) · póster WebP 33 KB, JPEG 53 KB |

KB y MB son de 1024 (como los informa `assemble.mjs`). El WebM se puede rehacer con otros bytes (el
contenedor lleva un identificador al azar) y los mismos cuadros.

## Integración en el sitio

`website/src/home/media.ts` lee de `public/media/` los nombres con versión. `assemble.mjs` escribe sin
versión y se renombra al copiar; `encode-hero.sh` ya escribe con versión:

| En `out/` | En `public/media/` |
|---|---|
| `demo-<lang>.mp4`, `demo-<lang>.webm` | `demo-<lang>.v1.mp4`, `demo-<lang>.v1.webm` |
| `poster-<lang>.webp`, `poster-<lang>.jpg` | `poster-<lang>.v1.webp`, `poster-<lang>.v1.jpg` |
| `chapters-<lang>.vtt`, `transcript-<lang>.json` | `chapters-<lang>.v1.vtt`, `transcript-<lang>.v1.json` |
| `hero-loop.v1.mp4`, `.webm`, `hero-loop-poster.v1.webp`, `.jpg` | los mismos nombres |

**Un archivo publicado no se pisa nunca.** nginx sirve `/media/` como inmutable por un año: quien ya lo
cargó seguiría viendo el viejo. Si cambia el contenido, va con nombre nuevo (`.v2`) y se cambian las rutas
en `media.ts` (las 6 por idioma de `demoMedia()` o las de `HERO_VIDEO`; si es el video del hero, también
`desktop/scripts/smoke.mjs`, que lo pide para verificar el 206).

## Dónde tocar

- Textos (títulos, subtítulos, etiqueta de demo): `COPY` en `comp.js`. La UI del producto va en inglés en
  las dos versiones (storyboard §3).
- Tiempos de cada escena: en `buildP1`, `buildP2`, `buildEnd` y `buildOverlay` de `comp.js` (cada
  momento está anotado con los segundos del storyboard).
- Cabecera de las placas (etiqueta de demo, LiveDot y eyebrow): `placeHead` en `comp.js`; geometría del
  gráfico de P1: `G`, justo antes de `buildP1`.
- Capítulos y transcripción: `CHAPTERS` en `assemble.mjs`; cuadro del póster: `POSTER_T`.
- Gradación de los clips: `GRADE` en `assemble.mjs`; calidad del WebM: `VP9_CRF` y `encodeWebm`.

## Decisiones tomadas (para revisar si cambia el criterio)

- **Etiqueta de demo arriba:** "Demo data · time compressed" / "Datos de demo · tiempo comprimido" va
  primera en la cabecera de la placa, como la pastilla `tag` del instrumento del hero, y no abajo: la
  esquina inferior izquierda es del botón de play del sitio y la franja de abajo, de los controles. No se
  mueve en toda la escena: cuando la placa se condensa a la derecha para el título, queda arriba a la
  izquierda, alineada con el título (en la placa condensada no entra: P2 deja 406 px y la etiqueta en ES
  mide ~507 px). En el sitio el `tag` va al final de la cabecera; aquí va al comienzo para no moverse.
- **Esquina del póster libre:** el gráfico de P1 sube (base del gráfico en y 786, tiempos hasta y 822):
  desde 640 px de ancho, la zona del botón (46 % × 22 % desde la esquina) queda vacía en todo P1, póster
  incluido. Debajo de ~490 px el círculo de 60 px todavía toca la esquina del eje (storyboard §3), con
  letra de 3 a 5 px a esos anchos: liberarla pedía achicar el gráfico ~25 % y se prefirió el gráfico.
- **Rojo en END:** "forged right." / "forjada como se debe." va en tinta, no en rojo como en el CTA del
  sitio: el storyboard §3 reserva el rojo para el cruce de la alarma y el badge FROM REEFER FAULT (la
  llave del logo queda roja porque el §5 pide el SVG de `Logo.tsx` tal cual). Volver al rojo del sitio
  es una línea: `.tagline .hot { color: var(--brand) }` en `comp.css`.
- **END sin empuje de cámara:** escalar la capa hacía que Chromium re-rasterizara el texto y el bloque
  saltara ~1 px en algunos cuadros. El cierre queda quieto y nítido (el §3 permite "a lo sumo un empuje").
- **t2 abajo a la derecha:** en A2 el técnico camina por el tercio izquierdo y el título abajo a la
  izquierda le tapaba las piernas; t1 y t3 siguen abajo a la izquierda.
- **P2:** la #1038 (PM A service) arranca en COMPLETED, así la columna que queda a la vista en el cierre
  tiene dos tarjetas, como OPEN al final de P1. El título final queda quieto sus 5 s (storyboard
  15.0–20.0), sin empuje de cámara: escalar la capa daría el mismo salto de ~1 px que había en END.
- **WebM:** CRF 31 con `-tune-content film` (ver arriba). Medido sobre el mismo master, CRF 34 → 31 → 25
  casi no cambia el detalle fino de los clips IA; `film` es lo que lo recupera, sin tocar las escenas de
  producto. Aun así el WebM queda ~10–14 % por debajo del MP4 en detalle fino (antes, 15–21 %).
- **24 → 30 fps:** los clips IA se pasan a 30 fps repitiendo cuadros (sin interpolar, que inventa imagen
  en la lluvia y en las piernas). En los empujes lentos puede notarse una cadencia leve; lo ideal es
  pedirle al generador los clips a 30 fps.
- **"≤":** está dibujado en SVG (ningún subset de las fuentes del sitio trae el glifo).
