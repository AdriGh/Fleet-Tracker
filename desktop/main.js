// Rigsmith Desktop — proceso principal de Electron.
//
// Envuelve el sitio de marketing (website/dist) como app nativa, según la spec
// docs/WEBSITE-LIGHT-REDESIGN.md §15.2:
//   - Sirve los archivos por el esquema app:// (registrado como estándar y seguro) con
//     fallback SPA a index.html, así BrowserRouter funciona con rutas absolutas
//     (/features, /es/pricing…) y la 404 del sitio sigue funcionando.
//   - Pone en cada respuesta la MISMA CSP que nginx (el index.html no lleva <meta> CSP).
//   - Cero requests externos: todo http(s)/ws se bloquea; los links a la app web
//     (APP_URL) o a mailto: se abren en el navegador del sistema.
//   - El service worker no se registra: lib/platform.ts detecta Electron por el userAgent.
//   - Videos del Home (website/public/media): el esquema tiene el privilegio `stream` y el
//     handler atiende pedidos por rangos (206 + Content-Range; 416 si el rango no sirve), que es
//     como Chromium pide audio y video para reproducir y para saltar a un segundo.
// Además recuerda tamaño/posición de la ventana y la última página (con su idioma).
import { app, BrowserWindow, Menu, dialog, nativeTheme, protocol, screen, session, shell } from 'electron'
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SCHEME = 'app'
const HOST = 'rigsmith'
const ORIGIN = `${SCHEME}://${HOST}`
// Misma CSP que website/nginx.conf: mantener los dos strings idénticos.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; " +
  "base-uri 'self'; form-action 'self'"
const BG = '#f5f5f6' // token bg del tema claro: sin flash blanco o negro al abrir
const MIN = { width: 1024, height: 700 } // §15.2: el layout es correcto desde 1024×700
const PREFERRED = { width: 1440, height: 900 }

// --dev-url=http://localhost:5175 carga el dev server de Vite (HMR). Solo sin empaquetar.
const devArg = process.argv.find((arg) => arg.startsWith('--dev-url='))
const DEV_ORIGIN = !app.isPackaged && devArg ? new URL(devArg.slice('--dev-url='.length)).origin : null
// Pruebas automáticas (scripts/smoke.mjs): ventana oculta, perfil aparte y links
// externos solo al log (no abre el navegador del usuario).
const HIDDEN = process.env.RIGSMITH_HIDDEN === '1'
const EXTERNAL_LOG_ONLY = process.env.RIGSMITH_EXTERNAL === 'log'
if (process.env.RIGSMITH_USER_DATA) app.setPath('userData', process.env.RIGSMITH_USER_DATA)
// Windows: la ventana oculta de las pruebas va fuera de pantalla (ver createWindow) y Chromium
// la daría por tapada (oclusión nativa): sin frames, las capturas quedaban a mitad de animación.
if (HIDDEN && process.platform === 'win32') app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

// El sitio compilado: copia empaquetada (desktop/site) o, en un checkout, website/dist.
const SITE_DIR = [path.join(HERE, 'site'), path.join(HERE, '..', 'website', 'dist')].find((dir) =>
  existsSync(path.join(dir, 'index.html')),
)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
}

// Tiene que ir antes de 'ready'. standard → URLs con origen propio (localStorage,
// rutas absolutas); secure → contexto seguro como https; stream → <video>/<audio> pueden leer
// las respuestas de a pedazos (con los pedidos por rangos de serveSite).
protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true, stream: true },
  },
])

const STRINGS = {
  en: {
    about: (name) => `About ${name}`,
    services: 'Services',
    hide: (name) => `Hide ${name}`,
    hideOthers: 'Hide Others',
    showAll: 'Show All',
    quit: (name) => `Quit ${name}`,
    file: 'File',
    close: 'Close Window',
    edit: 'Edit',
    undo: 'Undo',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    selectAll: 'Select All',
    view: 'View',
    reload: 'Reload',
    actualSize: 'Actual Size',
    zoomIn: 'Zoom In',
    zoomOut: 'Zoom Out',
    fullScreen: 'Toggle Full Screen',
    devTools: 'Toggle Developer Tools',
    go: 'Go',
    home: 'Home',
    features: 'Features',
    pricing: 'Pricing',
    aboutPage: 'About',
    back: 'Back',
    forward: 'Forward',
    window: 'Window',
    minimize: 'Minimize',
    zoom: 'Zoom',
    front: 'Bring All to Front',
    credits: 'Shop software that talks to your reefers.',
    missingTitle: 'The site is not built yet',
    missingBody: 'Run "npm run site" in the desktop folder to build website/dist, then open the app again.',
  },
  es: {
    about: (name) => `Acerca de ${name}`,
    services: 'Servicios',
    hide: (name) => `Ocultar ${name}`,
    hideOthers: 'Ocultar otros',
    showAll: 'Mostrar todo',
    quit: (name) => `Salir de ${name}`,
    file: 'Archivo',
    close: 'Cerrar ventana',
    edit: 'Edición',
    undo: 'Deshacer',
    redo: 'Rehacer',
    cut: 'Cortar',
    copy: 'Copiar',
    paste: 'Pegar',
    selectAll: 'Seleccionar todo',
    view: 'Visualización',
    reload: 'Volver a cargar',
    actualSize: 'Tamaño real',
    zoomIn: 'Acercar',
    zoomOut: 'Alejar',
    fullScreen: 'Pantalla completa',
    devTools: 'Herramientas de desarrollo',
    go: 'Ir',
    home: 'Inicio',
    features: 'Funciones',
    pricing: 'Precios',
    aboutPage: 'Nosotros',
    back: 'Atrás',
    forward: 'Adelante',
    window: 'Ventana',
    minimize: 'Minimizar',
    zoom: 'Zoom',
    front: 'Traer todo al frente',
    credits: 'Software de taller que le habla a tus reefers.',
    missingTitle: 'Falta compilar el sitio',
    missingBody: 'Ejecuta "npm run site" en la carpeta desktop para compilar website/dist y vuelve a abrir la app.',
  },
}

// ---------------------------------------------------------------- protocolo app://

const textResponse = (status, text, extra = {}) =>
  new Response(text, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...extra },
  })

// Range: "bytes=inicio-fin", "bytes=inicio-" o "bytes=-últimos" (un solo rango, como lo pide
// Chromium para medios). null = sin rango usable → el archivo entero (200; RFC 9110 permite
// ignorar un Range con varios rangos o en otra unidad). 'unsatisfiable' → 416.
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '')
  if (!match || (match[1] === '' && match[2] === '')) return null
  let start
  let end
  if (match[1] === '') {
    const suffix = Number(match[2])
    if (suffix === 0) return 'unsatisfiable'
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1)
  }
  if (start >= size || start > end) return 'unsatisfiable'
  return { start, end }
}

async function serveSite(request) {
  const url = new URL(request.url)
  if (url.host !== HOST) return textResponse(404, 'Not found')
  let rel
  try {
    rel = decodeURIComponent(url.pathname)
  } catch {
    return textResponse(400, 'Bad request')
  }
  const root = SITE_DIR
  let file = path.resolve(root, '.' + rel)
  // Nada fuera de la carpeta del sitio, tampoco con ../ codificado.
  if (file !== root && !file.startsWith(root + path.sep)) return textResponse(403, 'Forbidden')
  let info = await stat(file).catch(() => null)
  if (info?.isDirectory()) {
    file = path.join(file, 'index.html')
    info = await stat(file).catch(() => null)
  }
  if (!info) {
    // Fallback SPA: una ruta sin extensión (/features, /es/pricing, /lo-que-sea) carga
    // index.html y decide el router (incluida la 404 del sitio). Un asset que no existe
    // (/assets/x.js) da 404 de verdad, nunca HTML con el MIME equivocado.
    if (path.extname(rel)) return textResponse(404, 'Not found')
    file = path.join(root, 'index.html')
    info = null
  }
  const headers = {
    'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  }
  // Pedidos por rangos (videos): solo sobre un archivo que existe (nunca sobre el fallback SPA).
  // El cuerpo va en stream: un video no se lee entero a memoria para mandar un pedazo.
  if (info) {
    headers['Accept-Ranges'] = 'bytes'
    const range = parseRange(request.headers.get('range'), info.size)
    if (range === 'unsatisfiable') return textResponse(416, 'Range not satisfiable', { 'Content-Range': `bytes */${info.size}` })
    if (range) {
      const body = Readable.toWeb(createReadStream(file, { start: range.start, end: range.end }))
      headers['Content-Range'] = `bytes ${range.start}-${range.end}/${info.size}`
      headers['Content-Length'] = String(range.end - range.start + 1)
      return new Response(body, { status: 206, headers })
    }
  }
  const body = await readFile(file)
  return new Response(body, { status: 200, headers })
}

// ---------------------------------------------------------------- navegación

function isInternal(rawUrl) {
  try {
    const url = new URL(rawUrl)
    return DEV_ORIGIN ? url.origin === DEV_ORIGIN : url.protocol === `${SCHEME}:` && url.host === HOST
  } catch {
    return false
  }
}

// La app web (APP_URL), mailto: y cualquier link de afuera van al navegador del sistema.
function openExternal(rawUrl) {
  let url
  try {
    url = new URL(rawUrl)
  } catch {
    return
  }
  if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) return
  if (EXTERNAL_LOG_ONLY) {
    console.log(`[external] ${url.href}`)
    return
  }
  shell.openExternal(url.href).catch(() => {})
}

const isSpanishPath = (pathname) => pathname === '/es' || pathname.startsWith('/es/')
const withoutLang = (pathname) => (isSpanishPath(pathname) ? pathname.slice(3) || '/' : pathname)
const inLang = (pathname, spanish) => (spanish ? (pathname === '/' ? '/es' : `/es${pathname}`) : pathname)

function locationOf(win) {
  try {
    return new URL(win.webContents.getURL())
  } catch {
    return new URL(`${ORIGIN}/`)
  }
}

function load(win, pathname, hash = '') {
  win.loadURL(`${DEV_ORIGIN ?? ORIGIN}${pathname}${hash}`)
}

// Mismo criterio que el LangSwitch del sitio: conserva la ruta y el hash.
function switchLanguage(win, spanish) {
  const here = locationOf(win)
  if (isSpanishPath(here.pathname) === spanish) return
  load(win, inLang(withoutLang(here.pathname), spanish), here.hash)
}

function goTo(win, pathname) {
  load(win, inLang(pathname, isSpanishPath(locationOf(win).pathname)))
}

// ---------------------------------------------------------------- estado de la ventana

const stateFile = () => path.join(app.getPath('userData'), 'window-state.json')

function readState() {
  try {
    const state = JSON.parse(readFileSync(stateFile(), 'utf8'))
    return state && typeof state === 'object' ? state : {}
  } catch {
    return {}
  }
}

function saveState(win) {
  if (!win || win.isDestroyed()) return
  const url = win.webContents.getURL()
  const state = {
    bounds: win.getNormalBounds(),
    maximized: win.isMaximized(),
    url: url.startsWith(`${ORIGIN}/`) ? url : undefined,
  }
  try {
    writeFileSync(stateFile(), JSON.stringify(state))
  } catch {
    // Sin estado guardado la próxima vez abre centrada en el inicio: no es crítico.
  }
}

let saveTimer
function scheduleSave(win) {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => saveState(win), 500)
}

function defaultBounds() {
  const area = screen.getPrimaryDisplay().workAreaSize
  return {
    width: Math.max(MIN.width, Math.min(PREFERRED.width, area.width)),
    height: Math.max(MIN.height, Math.min(PREFERRED.height, area.height)),
  }
}

// Tamaño y posición guardados, solo si la ventana sigue cayendo en una pantalla conectada.
function restoreBounds(saved) {
  const b = saved.bounds
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return defaultBounds()
  const width = Math.max(MIN.width, b.width)
  const height = Math.max(MIN.height, b.height)
  const area = screen.getDisplayMatching({ x: b.x, y: b.y, width, height }).workArea
  const visible =
    b.x < area.x + area.width - 80 &&
    b.x + width > area.x + 80 &&
    b.y >= area.y - 10 &&
    b.y < area.y + area.height - 80
  return visible ? { x: b.x, y: b.y, width, height } : { width, height }
}

// Primera apertura: como app nativa sigue el idioma del sistema (el sitio web no
// redirige nunca; acá no hay buscadores ni links compartidos de por medio). Después
// vuelve a la última página, con el idioma que el usuario eligió.
function startUrl(saved) {
  if (DEV_ORIGIN) return `${DEV_ORIGIN}/`
  if (typeof saved.url === 'string' && saved.url.startsWith(`${ORIGIN}/`)) return saved.url
  return app.getLocale().toLowerCase().startsWith('es') ? `${ORIGIN}/es` : `${ORIGIN}/`
}

// ---------------------------------------------------------------- menú

function buildMenu(t) {
  const isMac = process.platform === 'darwin'
  const win = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const withWin = (fn) => () => {
    const w = win()
    if (w) fn(w)
  }
  const sep = { type: 'separator' }
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about', label: t.about(app.name) },
              sep,
              { role: 'services', label: t.services },
              sep,
              { role: 'hide', label: t.hide(app.name) },
              { role: 'hideOthers', label: t.hideOthers },
              { role: 'unhide', label: t.showAll },
              sep,
              { role: 'quit', label: t.quit(app.name) },
            ],
          },
        ]
      : [{ label: t.file, submenu: [{ role: 'close', label: t.close }, { role: 'quit', label: t.quit(app.name) }] }]),
    {
      label: t.edit,
      submenu: [
        { role: 'undo', label: t.undo },
        { role: 'redo', label: t.redo },
        sep,
        { role: 'cut', label: t.cut },
        { role: 'copy', label: t.copy },
        { role: 'paste', label: t.paste },
        { role: 'selectAll', label: t.selectAll },
      ],
    },
    {
      label: t.view,
      submenu: [
        { id: 'lang-en', label: 'English', type: 'radio', click: withWin((w) => switchLanguage(w, false)) },
        { id: 'lang-es', label: 'Español', type: 'radio', click: withWin((w) => switchLanguage(w, true)) },
        sep,
        { role: 'reload', label: t.reload },
        sep,
        { role: 'resetZoom', label: t.actualSize },
        { role: 'zoomIn', label: t.zoomIn },
        { role: 'zoomOut', label: t.zoomOut },
        sep,
        { role: 'togglefullscreen', label: t.fullScreen },
        ...(app.isPackaged ? [] : [sep, { role: 'toggleDevTools', label: t.devTools }]),
      ],
    },
    {
      label: t.go,
      submenu: [
        { label: t.home, accelerator: 'CmdOrCtrl+1', click: withWin((w) => goTo(w, '/')) },
        { label: t.features, accelerator: 'CmdOrCtrl+2', click: withWin((w) => goTo(w, '/features')) },
        { label: t.pricing, accelerator: 'CmdOrCtrl+3', click: withWin((w) => goTo(w, '/pricing')) },
        { label: t.aboutPage, accelerator: 'CmdOrCtrl+4', click: withWin((w) => goTo(w, '/about')) },
        sep,
        {
          label: t.back,
          accelerator: 'CmdOrCtrl+[',
          click: withWin((w) => w.webContents.navigationHistory.canGoBack() && w.webContents.navigationHistory.goBack()),
        },
        {
          label: t.forward,
          accelerator: 'CmdOrCtrl+]',
          click: withWin(
            (w) => w.webContents.navigationHistory.canGoForward() && w.webContents.navigationHistory.goForward(),
          ),
        },
      ],
    },
    {
      label: t.window,
      role: 'window',
      submenu: isMac
        ? [{ role: 'minimize', label: t.minimize }, { role: 'zoom', label: t.zoom }, sep, { role: 'front', label: t.front }]
        : [{ role: 'minimize', label: t.minimize }, { role: 'close', label: t.close }],
    },
  ]
  return Menu.buildFromTemplate(template)
}

function syncLanguageMenu(spanish) {
  const menu = Menu.getApplicationMenu()
  const item = menu?.getMenuItemById(spanish ? 'lang-es' : 'lang-en')
  if (item) item.checked = true
}

// ---------------------------------------------------------------- ventana

function createWindow() {
  const saved = HIDDEN ? {} : readState()
  const win = new BrowserWindow({
    ...restoreBounds(saved),
    minWidth: MIN.width,
    minHeight: MIN.height,
    show: false,
    backgroundColor: BG,
    title: 'Rigsmith',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      // Oculta (pruebas) debe seguir pintando y animando como una ventana visible.
      backgroundThrottling: !HIDDEN,
    },
  })
  if (!HIDDEN) {
    if (saved.maximized) win.maximize()
    win.once('ready-to-show', () => win.show())
  } else if (process.platform === 'win32') {
    // Windows no pinta una ventana que nunca se mostró: Page.captureScreenshot del smoke se
    // quedaba esperando un frame. Se muestra fuera de pantalla y sin tomar el foco (con la
    // oclusión nativa apagada arriba, pinta y anima como una ventana visible).
    win.setPosition(-32000, -32000)
    win.showInactive()
  }
  // La ventana oculta de las pruebas no guarda tamaño ni posición.
  win.on('resize', () => HIDDEN || scheduleSave(win))
  win.on('move', () => HIDDEN || scheduleSave(win))
  win.on('close', () => {
    clearTimeout(saveTimer)
    if (!HIDDEN) saveState(win)
  })
  const sync = () => syncLanguageMenu(isSpanishPath(locationOf(win).pathname))
  win.webContents.on('did-navigate', sync)
  win.webContents.on('did-navigate-in-page', () => {
    sync()
    if (!HIDDEN) scheduleSave(win)
  })
  win.loadURL(startUrl(saved))
  return win
}

// ---------------------------------------------------------------- endurecimiento

app.on('web-contents-created', (_event, contents) => {
  const guard = (event) => {
    if (!isInternal(event.url)) {
      event.preventDefault()
      openExternal(event.url)
    }
  }
  contents.on('will-navigate', guard)
  contents.on('will-redirect', guard)
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) contents.loadURL(url)
    else openExternal(url)
    return { action: 'deny' }
  })
})

function hardenSession() {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
  if (!DEV_ORIGIN) {
    // §15.2.1: el sitio no necesita red. Si algo intenta salir, se corta acá.
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_details, callback) =>
      callback({ cancel: true }),
    )
  }
}

// ---------------------------------------------------------------- ciclo de vida

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })

  app.whenReady().then(() => {
    const t = STRINGS[app.getLocale().toLowerCase().startsWith('es') ? 'es' : 'en']
    if (!SITE_DIR && !DEV_ORIGIN) {
      dialog.showErrorBox(t.missingTitle, t.missingBody)
      app.quit()
      return
    }
    protocol.handle(SCHEME, serveSite)
    hardenSession()
    // El sitio es solo claro: barra de título y controles nativos claros aunque el
    // sistema esté en modo oscuro.
    nativeTheme.themeSource = 'light'
    if (process.platform === 'win32') app.setAppUserModelId('com.rigsmith.site')
    app.setAboutPanelOptions({
      applicationName: 'Rigsmith',
      applicationVersion: app.getVersion(),
      version: '',
      copyright: `© ${new Date().getFullYear()} Rigsmith`,
      credits: t.credits,
    })
    Menu.setApplicationMenu(buildMenu(t))
    // Sin empaquetar, el Dock mostraría el ícono genérico de Electron.
    const devIcon = path.join(HERE, 'build', 'icon.png')
    if (!app.isPackaged && process.platform === 'darwin' && existsSync(devIcon)) app.dock?.setIcon(devIcon)
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
