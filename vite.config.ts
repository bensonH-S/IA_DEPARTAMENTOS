import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import type { IncomingMessage, ServerResponse } from 'node:http'

function normalizeBase(raw: string) {
  const trimmed = String(raw || '/formulario').trim() || '/formulario'
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return withSlash.endsWith('/') ? withSlash : `${withSlash}/`
}

/**
 * URL público: /formulario (sem barra).
 * Vite usa base /formulario/ para assets — reescreve só no servidor.
 */
function preferNoTrailingSlash(bare: string): Plugin {
  return {
    name: 'prefer-no-trailing-slash',
    configureServer(server) {
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const raw = req.url || ''
        const qIndex = raw.indexOf('?')
        const pathOnly = qIndex >= 0 ? raw.slice(0, qIndex) : raw
        const query = qIndex >= 0 ? raw.slice(qIndex) : ''

        // /formulario/ → /formulario
        if (pathOnly === `${bare}/`) {
          res.statusCode = 301
          res.setHeader('Location', `${bare}${query}`)
          res.end()
          return
        }

        // /formulario → Vite trata como /formulario/ (barra de endereço fica sem /)
        if (pathOnly === bare) {
          req.url = `${bare}/${query}`
        }

        next()
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiPort = env.PORT || '3004'
  const base = normalizeBase(env.PUBLIC_BASE_PATH || env.VITE_BASE_PATH || '/formulario')
  const bareBase = base.replace(/\/+$/, '') || '/formulario'

  return {
    base,
    plugins: [
      preferNoTrailingSlash(bareBase),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.png'],
        manifest: {
          name: 'Informática — Grupo Alvim',
          short_name: 'Informática',
          description: 'Agentes de IA nos departamentos — levantamento Informática',
          theme_color: '#1B2A6B',
          background_color: '#f3f1ec',
          display: 'standalone',
          start_url: bareBase,
          scope: `${bareBase}/`,
          lang: 'pt-BR',
          icons: [
            {
              src: 'favicon.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'favicon.png',
              sizes: '512x512',
              type: 'image/png',
            },
          ],
        },
        workbox: {
          navigateFallback: `${bareBase}/index.html`,
          navigateFallbackDenylist: [/^\/api\//, new RegExp(`^${bareBase}/api/`)],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        },
      }),
    ],
    envPrefix: ['VITE_', 'PUBLIC_'],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        [`${bareBase}/api`]: {
          target: `http://127.0.0.1:${apiPort}`,
          changeOrigin: true,
        },
        '/api': {
          target: `http://127.0.0.1:${apiPort}`,
          changeOrigin: true,
        },
      },
    },
  }
})
