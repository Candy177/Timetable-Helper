// One shared connection pool to SQL Server, plus a helper for transactions.
// Settings come from the .env file (see .env.example).
import 'dotenv/config'

// DB_AUTH=windows uses your Windows login (needs the optional "msnodesqlv8" package).
// Anything else uses the SQL login in DB_USER / DB_PASSWORD.
const windowsAuth = process.env.DB_AUTH === 'windows'
export const sql = (await import(windowsAuth ? 'mssql/msnodesqlv8.js' : 'mssql')).default

function buildConfig() {
  const { DB_SERVER = 'localhost', DB_PORT, DB_INSTANCE, DB_NAME = 'TimetableHelper', DB_USER, DB_PASSWORD, DB_ENCRYPT, DB_TRUST_CERT } = process.env

  if (windowsAuth) {
    const server = DB_INSTANCE ? `${DB_SERVER}\\${DB_INSTANCE}` : DB_PORT ? `${DB_SERVER},${DB_PORT}` : DB_SERVER
    const driver = process.env.DB_ODBC_DRIVER || 'ODBC Driver 17 for SQL Server'
    return {
      connectionString: `Driver={${driver}};Server=${server};Database=${DB_NAME};Trusted_Connection=Yes;TrustServerCertificate=Yes;`,
      pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    }
  }

  const config = {
    server: DB_SERVER,
    database: DB_NAME,
    user: DB_USER,
    password: DB_PASSWORD,
    options: { encrypt: DB_ENCRYPT === 'true', trustServerCertificate: DB_TRUST_CERT !== 'false' },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    requestTimeout: 30000,
  }
  // A named instance (like SQLEXPRESS) and a fixed port cannot be used together.
  if (DB_PORT) config.port = Number(DB_PORT)
  else if (DB_INSTANCE) config.options.instanceName = DB_INSTANCE
  return config
}

let poolPromise = null

export function getPool() {
  if (!poolPromise) {
    const pool = new sql.ConnectionPool(buildConfig())
    pool.on('error', (err) => console.error('SQL pool error:', err.message))
    poolPromise = pool.connect().catch((err) => {
      poolPromise = null // try again on the next request
      throw err
    })
  }
  return poolPromise
}

// Runs fn(tx) inside one transaction: everything is saved together, or nothing is.
export async function withTransaction(fn) {
  const pool = await getPool()
  const tx = new sql.Transaction(pool)
  await tx.begin()
  try {
    const result = await fn(tx)
    await tx.commit()
    return result
  } catch (err) {
    try {
      await tx.rollback()
    } catch {
      // the transaction was already rolled back by SQL Server
    }
    throw err
  }
}
