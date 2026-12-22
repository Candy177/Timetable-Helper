// Passwords and sign-in sessions.
//
//  - Passwords are hashed with scrypt (built into Node). Nothing readable is stored in auth_users.
//  - A session is a signed token in an httpOnly cookie: { account id, session_version, expiry } + an HMAC made with AUTH_SECRET (.env).
//  - Every request loads the account again. An account that was disabled, deleted, or whose session_version changed
//    (password reset / password change / admin edit) is signed out on its next request.
//
// req.user = { id, username, role, doctorId (database id), doctorCode (staff code), name, nameAr }
import { createHmac, pbkdf2, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { getPool, sql } from './db.js'
import { HttpError } from './validate.js'

const scryptAsync = promisify(scrypt)
const pbkdf2Async = promisify(pbkdf2)
const COOKIE = 'unischedule_session'
const SESSION_HOURS = 12

let secret = process.env.AUTH_SECRET ?? ''
if (secret.length < 16) {
  secret = randomBytes(32).toString('hex')
  console.warn('AUTH_SECRET in .env is missing or shorter than 16 characters. A temporary one is used, so everyone is signed out whenever the server restarts.')
}

// ---------------------------------------------------------------- passwords

export async function hashPassword(password) {
  const salt = randomBytes(16)
  const key = await scryptAsync(password, salt, 64)
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`
}

// Accepts the hash made by hashPassword() above, and also the common spellings of the same idea
// (scrypt with 3 or 6 parts, pbkdf2 with 4; "$" or ":" between the parts; hex or base64), so accounts made earlier keep working.
const forms = (text) => [...new Set([Buffer.from(text, 'hex'), Buffer.from(text, 'base64'), Buffer.from(text, 'utf8')].map((b) => b.toString('hex')))].map((h) => Buffer.from(h, 'hex'))
const hashForms = (text) => (/^[0-9a-f]+$/i.test(text) && text.length % 2 === 0 ? [Buffer.from(text, 'hex')] : [Buffer.from(text, 'base64')]).filter((b) => b.length > 0)

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string') return false
  const parts = String(stored ?? '').split(/[$:]/).filter((part, i) => i > 0 || part !== '')
  const kind = parts[0]
  try {
    if (kind === 'scrypt' && (parts.length === 3 || parts.length === 6)) {
      const [salt, hash] = parts.length === 3 ? [parts[1], parts[2]] : [parts[4], parts[5]]
      const [N, r, p] = parts.length === 3 ? [16384, 8, 1] : parts.slice(1, 4).map(Number)
      for (const expected of hashForms(hash)) {
        for (const saltBytes of forms(salt)) {
          const actual = await scryptAsync(password, saltBytes, expected.length, { N, r, p, maxmem: 256 * 1024 * 1024 })
          if (timingSafeEqual(actual, expected)) return true
        }
      }
      return false
    }
    if (kind.startsWith('pbkdf2') && parts.length === 4) {
      const digest = kind.includes('512') ? 'sha512' : 'sha256'
      for (const expected of hashForms(parts[3])) {
        for (const saltBytes of forms(parts[2])) {
          const actual = await pbkdf2Async(password, saltBytes, Number(parts[1]), expected.length, digest)
          if (timingSafeEqual(actual, expected)) return true
        }
      }
    }
  } catch {
    return false
  }
  return false
}

// A password somebody chooses for themselves (not the administrator's first one).
export function newPasswordOf(value, label = 'The new password') {
  if (typeof value !== 'string' || value.length < 8) throw new HttpError(400, `${label} must be at least 8 characters`)
  if (value.length > 200) throw new HttpError(400, `${label} is too long (max 200)`)
  return value
}

// ---------------------------------------------------------------- session cookie

const sign = (payload) => {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
}

function unsign(token) {
  const [body, mac] = String(token ?? '').split('.')
  if (!body || !mac) return null
  const expected = createHmac('sha256', secret).update(body).digest()
  const given = Buffer.from(mac, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString())
  } catch {
    return null
  }
}

function readCookie(req, name) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return null
}

// user = the row the login route read from auth_users (needs id and session_version)
export const makeSession = (user) => sign({ uid: user.id, v: user.session_version, exp: Date.now() + SESSION_HOURS * 3600 * 1000 })

export function setSessionCookie(res, token) {
  const parts = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_HOURS * 3600}`]
  if (process.env.COOKIE_SECURE === 'true') parts.push('Secure') // set it when the site runs on https
  res.setHeader('Set-Cookie', parts.join('; '))
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`)
}

// ---------------------------------------------------------------- middleware

export async function requireAuth(req, res, next) {
  const session = unsign(readCookie(req, COOKIE))
  if (!session || !(session.exp > Date.now())) throw new HttpError(401, 'Please sign in')
  const pool = await getPool()
  const request = pool.request()
  request.input('id', sql.Int, session.uid)
  const r = await request.query(
    `SELECT u.id, u.username, u.role, u.doctor_id, u.is_active, u.session_version, d.staff_code, d.name_en, d.name_ar
     FROM auth_users u LEFT JOIN doctors d ON d.id = u.doctor_id
     WHERE u.id = @id`,
  )
  const row = r.recordset[0]
  if (!row || !row.is_active || row.session_version !== session.v) throw new HttpError(401, 'Please sign in')
  req.user = {
    id: row.id,
    username: row.username,
    role: row.role,
    doctorId: row.doctor_id ?? null,
    doctorCode: row.staff_code ?? null,
    name: row.name_en ?? row.username,
    nameAr: row.name_ar ?? row.name_en ?? row.username,
  }
  next()
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'Only an administrator can do this')
  next()
}

export function requireDoctor(req, res, next) {
  if (req.user?.role !== 'doctor' || !req.user.doctorId) throw new HttpError(403, 'Only a doctor account can do this')
  next()
}

// Printed at server start: without an account nobody can sign in.
export async function warnIfNoAccounts() {
  try {
    const r = await (await getPool()).request().query('SELECT COUNT(*) AS n FROM auth_users')
    if (r.recordset[0].n === 0) console.warn('No login accounts yet. Create the first administrator:\n  npm run create:admin -- <username> <password>')
  } catch {
    console.warn('The auth_users table is missing. Run database/006_accounts_requests_mssql.sql, then restart.')
  }
}
