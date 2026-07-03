import express from 'express'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { env } from './env.js'
import eventsRouter from './routes/events.js'
import participantsRouter from './routes/participants.js'
import prizesRouter from './routes/prizes.js'
import wechatRouter from './routes/wechat.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const app = express()

const corsOrigin = env.clientOrigin === '*' ? true : env.clientOrigin

app.use(
  cors({
    origin: corsOrigin,
    credentials: true
  })
)
app.use(express.json({ limit: '2mb' }))
app.use(express.urlencoded({ extended: true }))

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

app.use('/api/events', eventsRouter)
app.use('/api/events/:eventId/participants', participantsRouter)
app.use('/api/events/:eventId/prizes', prizesRouter)
app.use('/api/wechat', wechatRouter)

// Production static assets (served by Vite build output)
const clientDist = path.resolve(__dirname, '../../client/dist')
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist))
  app.use('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'))
  })
}

export { app }
