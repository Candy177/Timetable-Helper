// Starts the API server. The React app talks to it under /api (Vite forwards the calls in development).
//   npm run dev:server   -> restarts on every change
//   npm run server       -> plain start (also serves the built app from /dist, after "npm run build")
import 'dotenv/config'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { warnIfNoAccounts } from './auth.js'
import { api, ensureSemester } from './routes.js'
import { toHttpError } from './validate.js'

const app = express()
app.use(express.json({ limit: '1mb' }))

// Express 5 passes errors from async route handlers to the error handler below by itself.
app.use('/api', api)
app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }))

// After "npm run build" the same server can host the app: open http://localhost:3001
const dist = fileURLToPath(new URL('../dist', import.meta.url))
if (existsSync(dist)) app.use(express.static(dist))

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const error = toHttpError(err)
  if (error.status >= 500) console.error(err)
  res.status(error.status).json({ error: error.message })
})

const port = Number(process.env.PORT) || 3001
app.listen(port, () => console.log(`API ready on http://localhost:${port}/api`))

// Check the database once at start, so a wrong setting shows up in this terminal right away.
ensureSemester()
  .then(() => console.log(`Connected to SQL Server (database ${process.env.DB_NAME || 'TimetableHelper'})`))
  .then(warnIfNoAccounts)
  .catch((err) => console.error(`Cannot connect to SQL Server: ${err.message}\nCheck the .env file, then restart.`))
