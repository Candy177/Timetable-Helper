// Creates the first administrator, or resets an existing account to an active administrator with a new password.
//   npm run create:admin -- <username> <password>
import 'dotenv/config'
import { getPool, sql } from './db.js'
import { hashPassword } from './auth.js'

const [rawName, password] = process.argv.slice(2)
const username = (rawName ?? '').trim().toLowerCase()

if (!/^[a-z0-9._-]{3,80}$/.test(username) || !password || password.length < 8) {
  console.error('Usage: npm run create:admin -- <username> <password>\n  username: 3-80 letters, digits . _ -    password: at least 8 characters')
  process.exit(1)
}

try {
  const pool = await getPool()
  const request = pool.request()
  request.input('username', sql.NVarChar(80), username)
  request.input('hash', sql.NVarChar(200), await hashPassword(password))
  await request.query(
    `IF EXISTS (SELECT 1 FROM auth_users WHERE LOWER(username) = @username)
       UPDATE auth_users SET password_hash = @hash, role = 'admin', doctor_id = NULL, is_active = 1, session_version = session_version + 1
       WHERE LOWER(username) = @username
     ELSE
       INSERT INTO auth_users (username, password_hash, role, doctor_id, is_active) VALUES (@username, @hash, 'admin', NULL, 1)`,
  )
  console.log(`Administrator "${username}" is ready. Sign in with it.`)
  process.exit(0)
} catch (err) {
  console.error(`Could not create the administrator: ${err.message}`)
  process.exit(1)
}
