// Empaqueta la app de escritorio con @electron/packager.
//   npm run package:mac   → out/Rigsmith-darwin-<arch>/Rigsmith.app, más .zip y .dmg
//   npm run package:win   → out/Rigsmith-win32-<arch>/Rigsmith.exe, más .zip
// Opciones: --arch=x64|arm64 (por defecto la de esta máquina) · --no-site (usa
// desktop/site tal cual, sin recompilar el sitio).
// Empaquetar para otra plataforma o arquitectura descarga ese binario de Electron
// (~100 MB) la primera vez. En Mac la app queda con firma ad-hoc: corre en esta
// máquina, pero para repartirla hace falta firmarla y notarizarla con una cuenta de
// Apple Developer (Gatekeeper la bloquea si se descarga de internet).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FuseV1Options, FuseVersion, flipFuses } from '@electron/fuses'
import { packager } from '@electron/packager'

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8'))
const option = (name, fallback) => {
  const hit = process.argv.find((arg) => arg.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}
const platform = option('platform', process.platform)
const arch = option('arch', process.arch)
const out = path.join(desktop, 'out')
const NAME = 'Rigsmith'

if (!['darwin', 'win32'].includes(platform)) {
  console.error(`Plataforma no soportada: ${platform} (usa darwin o win32).`)
  process.exit(1)
}
if (!process.argv.includes('--no-site')) {
  execFileSync(process.execPath, [path.join(desktop, 'scripts', 'copy-site.mjs')], { stdio: 'inherit' })
}
if (!existsSync(path.join(desktop, 'site', 'index.html'))) {
  console.error('Falta desktop/site: corre "npm run site" primero.')
  process.exit(1)
}

const [appDir] = await packager({
  dir: desktop,
  out,
  overwrite: true,
  platform,
  arch,
  name: NAME,
  executableName: NAME,
  appVersion: pkg.version,
  buildVersion: pkg.version,
  appBundleId: 'com.rigsmith.site',
  appCategoryType: 'public.app-category.business',
  appCopyright: `© ${new Date().getFullYear()} Rigsmith`,
  icon: path.join(desktop, 'build', platform === 'win32' ? 'icon.ico' : 'icon.icns'),
  asar: true,
  prune: true,
  junk: true,
  // Solo entra lo que corre: main.js, package.json y site/. La app no tiene dependencias
  // de runtime, así que node_modules (Electron, packager…) queda afuera entero.
  ignore: [
    /^\/node_modules($|\/)/,
    /^\/out($|\/)/,
    /^\/scripts($|\/)/,
    /^\/build($|\/)/,
    /^\/README\.md$/,
    /^\/\.gitignore$/,
  ],
  win32metadata: {
    CompanyName: 'Rigsmith',
    ProductName: NAME,
    FileDescription: NAME,
    InternalName: NAME,
    OriginalFilename: `${NAME}.exe`,
  },
})

// Fusibles de Electron (endurecimiento): sin modo Node, sin NODE_OPTIONS ni --inspect,
// sin privilegios extra para file:// y la app solo carga desde su app.asar.
const fuses = {
  version: FuseVersion.V1,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
}

if (platform === 'darwin') {
  const appPath = path.join(appDir, `${NAME}.app`)
  // En Mac, packager ya incrustó el digest de integridad del asar: se puede exigir.
  await flipFuses(appPath, {
    ...fuses,
    resetAdHocDarwinSignature: true,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  })
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'inherit' })

  const base = `${NAME}-${pkg.version}-mac-${arch}`
  const zip = path.join(out, `${base}.zip`)
  rmSync(zip, { force: true })
  execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', appPath, zip])

  // .dmg clásico: la app y un acceso directo a Aplicaciones para arrastrarla.
  const stage = mkdtempSync(path.join(tmpdir(), 'rigsmith-dmg-'))
  execFileSync('ditto', [appPath, path.join(stage, `${NAME}.app`)])
  symlinkSync('/Applications', path.join(stage, 'Applications'))
  const dmg = path.join(out, `${base}.dmg`)
  rmSync(dmg, { force: true })
  execFileSync('hdiutil', ['create', '-quiet', '-volname', NAME, '-srcfolder', stage, '-ov', '-format', 'UDZO', dmg])
  rmSync(stage, { recursive: true, force: true })
  console.log(`\nListo:\n  ${appPath}\n  ${zip}\n  ${dmg}`)
} else {
  await flipFuses(path.join(appDir, `${NAME}.exe`), fuses)
  const zip = path.join(out, `${NAME}-${pkg.version}-win-${arch}.zip`)
  rmSync(zip, { force: true })
  if (process.platform === 'win32') {
    execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${appDir}\\*' -DestinationPath '${zip}' -Force`,
    ])
  } else {
    execFileSync('ditto', ['-c', '-k', '--keepParent', appDir, zip])
  }
  console.log(`\nListo:\n  ${path.join(appDir, `${NAME}.exe`)}\n  ${zip}`)
}
