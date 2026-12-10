import { serve } from '@hono/node-server'
import { app } from './app.ts'

// Amplify sets HOST and PORT.
serve({ fetch: app.fetch, hostname: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 3000) })
