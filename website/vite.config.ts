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
