import { getRequestListener } from '@hono/node-server'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Serves /api from server/app.ts inside the dev server, so `npm run dev` runs everything. */
function apiDevServer(): Plugin {
  return {
    name: 'api-dev-server',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        try {
          const { app } = (await server.ssrLoadModule('/server/app.ts')) as typeof import('./server/app.ts')
          await getRequestListener(app.fetch)(req, res)
        } catch (error) {
          next(error)
        }
      })
    },
  }
}

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), apiDevServer()],
  // Set by `local run` and by every deployment. Only these two reach the browser.
  define: {
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(process.env.AMPLIFY_BACKEND_URL ?? ''),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? ''),
  },
  build: { copyPublicDir: !isSsrBuild },
  test: { include: ['server/**/*.test.ts', 'src/**/*.test.ts'], environment: 'node', setupFiles: ['server/tests/setup.ts'] },
}))
