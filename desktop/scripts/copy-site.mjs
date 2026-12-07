// Compila el sitio (website/) y copia website/dist → desktop/site, que es lo que
// empaqueta la app de escritorio.
// De /media/ (videos del Home) no copia los MP4 ni los JPEG: el Chromium de Electron siempre
// elige la fuente WebM (va primero, VP9) y el WebP del <picture>, así que nunca los pediría y
// solo inflarían el paquete (18.3 MB con los medios finales; hasta ~25 MB con los máximos del
// presupuesto).
//   npm run site                         compila y copia
//   node scripts/copy-site.mjs --no-build   solo copia el website/dist que ya existe
import { execSync } from 'node:child_process'
import { cpSync, existsSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const website = path.resolve(desktop, '..', 'website')
const dist = path.join(website, 'dist')
const out = path.join(desktop, 'site')

if (!process.argv.includes('--no-build')) {
  if (!existsSync(path.join(website, 'node_modules'))) execSync('npm ci', { cwd: website, stdio: 'inherit' })
  execSync('npm run build', { cwd: website, stdio: 'inherit' })
}
if (!existsSync(path.join(dist, 'index.html'))) {
  console.error(`No existe ${path.join(dist, 'index.html')}: compila el sitio primero (npm run build en website/).`)
  process.exit(1)
}
rmSync(out, { recursive: true, force: true })
const skipMedia = /[\\/]media[\\/][^\\/]+\.(mp4|jpe?g)$/i
cpSync(dist, out, { recursive: true, filter: (src) => !skipMedia.test(src) })
console.log(`Sitio copiado: ${dist} → ${out}`)
