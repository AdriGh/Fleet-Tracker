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
