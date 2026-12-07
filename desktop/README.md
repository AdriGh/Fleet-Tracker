# Rigsmith Desktop

El sitio de marketing (`website/`) como app de escritorio nativa para Mac y Windows,
con Electron 45. Es el mismo sitio, ya compilado, servido desde dentro de la app:
funciona sin conexión y no hace ningún request a internet.

## Cómo funciona

- `main.js` sirve `site/` (una copia de `website/dist`) por el esquema `app://rigsmith`,
  registrado como estándar y seguro, con fallback SPA a `index.html`. Las rutas del
  sitio (`/features`, `/es/pricing#calculator`, la 404) funcionan igual que en la web.
- Cada respuesta lleva la **misma CSP que `website/nginx.conf`** (si cambia allá,
  cambiarla acá en `CSP`).
- **Cero red:** todo `http(s)`/`ws` se bloquea. Los links a la app web (`APP_URL`, "Log in",
  "Start free") y los `mailto:` se abren en el navegador del sistema.
- El service worker del sitio no se registra (`lib/platform.ts` detecta Electron).
- **Videos del Home** (`/media/`, spec §9.1.1 y §9.2b): el esquema `app://` tiene el
  privilegio `stream` y el handler atiende pedidos por rangos (`206` con `Content-Range`,
  `416` si el rango no entra en el archivo), así `<video>` reproduce y salta a un capítulo
  igual que con nginx. MIME: `.mp4`, `.webm`, `.vtt`. `npm run site` no copia los `.mp4`
  ni los `.jpg` de `/media/`: el Chromium de Electron siempre elige la fuente WebM (va
  primero) y el WebP del póster, así que nunca los pediría (con los medios finales serían
  18.3 MB de más en el paquete; hasta ~25 MB con los máximos del presupuesto).
- Recuerda tamaño, posición y la última página abierta (con su idioma). La primera vez
  abre en español si el sistema está en español.
- Menú: **Visualización → English / Español** (cambia de idioma sin perder la página),
  **Ir → Inicio, Funciones, Precios, Nosotros** (⌘1–⌘4 / Ctrl+1–4), Atrás ⌘[ y Adelante ⌘].
  El menú sigue el idioma del sistema.
- Seguridad: `contextIsolation`, `sandbox`, sin `nodeIntegration`, sin permisos (cámara,
  notificaciones…), sin `<webview>`, navegación limitada a `app://rigsmith` y fusibles de
  Electron (sin modo Node, sin `NODE_OPTIONS` ni `--inspect`, solo carga desde `app.asar`;
  en Mac además valida la integridad del asar).

## Uso

Requisitos: Node.js ≥ 22.12 y npm. Todo se corre dentro de `desktop/`.

```sh
npm install                          # dependencias de desarrollo (Electron, packager)
node node_modules/electron/install.js   # baja el binario de Electron (~100 MB, una vez)
npm run site                         # compila website/ y lo copia a desktop/site
npm start                            # abre la app
```

| Comando | Qué hace |
|---|---|
| `npm run site` | `npm run build` en `website/` y copia `website/dist` → `desktop/site`. |
| `npm start` | Abre la app con el sitio de `desktop/site` (o, si no está, `website/dist`). |
| `npm run dev` | Abre la app contra el dev server de Vite (`http://localhost:5175`, con HMR). Antes: `npm run dev -- --port 5175` en `website/`. |
| `npm run package:mac` | Compila el sitio y genera `out/Rigsmith-darwin-x64/Rigsmith.app`, más `.zip` y `.dmg`. `--arch=arm64` para Apple Silicon. |
| `npm run package:win` | Genera `out/Rigsmith-win32-x64/Rigsmith.exe` y un `.zip`. Mejor correrlo en Windows; desde Mac también funciona. |
| `npm run smoke` | Prueba automática: abre la app oculta, recorre las 9 rutas y falla si hay errores, violaciones de CSP, requests a la red, un link externo que navegue dentro de la app o un video que no se sirva por rangos (`206`). Capturas en `out/smoke/`. Para la app empaquetada: `npm run smoke -- --app=out/Rigsmith-darwin-x64/Rigsmith.app/Contents/MacOS/Rigsmith` (Mac) o `npm run smoke -- --app=out/Rigsmith-win32-x64/Rigsmith.exe` (Windows; ahí la ventana "oculta" se muestra fuera de pantalla, sin foco, porque Windows no pinta una ventana que nunca se mostró). `--show` la deja visible. |
| `npm run icons` | Regenera `build/icon.icns`, `icon.ico` e `icon.png` desde los SVG de `build/` (solo Mac). |

Empaquetar para otra plataforma o arquitectura baja ese binario de Electron
(~100 MB) la primera vez.

## Distribución

- **Mac:** la app lleva firma *ad-hoc*: corre en la máquina donde se construyó, pero
  si se reparte por internet Gatekeeper la bloquea. Para distribuirla hace falta firmarla
  con un *Developer ID* de Apple y notarizarla (`osxSign` / `osxNotarize` de
  `@electron/packager`).
- **Windows:** sin certificado de firma de código, SmartScreen avisa la primera vez
  ("Más información → Ejecutar de todos modos").
- `site/` y `out/` son generados (no se versionan). `desktop/` está excluido del contexto
  de Docker del producto (`.dockerignore` raíz).
